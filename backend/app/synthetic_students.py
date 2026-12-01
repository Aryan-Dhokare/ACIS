"""Idempotent importer for the synthetic student profiles in datasets/datasets/synthetic_students/."""
import csv
import json
import os
import re
from datetime import date, datetime, time, timedelta
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app import models as m
from app.domain import ALGORITHM_VERSION, KNOWLEDGE_BASE_VERSION, SUBJECT_DOMAINS
from app.security import hash_password
from app.services import career_model, journal_service, learning_model, mentor_service, orchestrator
from app.services.embeddings import embed

DATA_DIR = Path(__file__).resolve().parents[2] / "datasets" / "datasets"
SYNTHETIC_DIR = DATA_DIR / "synthetic_students"
DEFAULT_PASSWORD = os.environ.get("SYNTHETIC_STUDENT_PASSWORD", "Synthetic#2026")

EDUCATION_LEVEL_MAP = {
    "ananya": "graduate",
    "rahul": "working",
    "riya": "btech_4",
}

MEMORY_CATEGORY_MAP = {
    "preference": "stable",
    "interest": "stable",
    "constraint": "stable",
    "goal": "stable",
    "learning": "evolving",
    "skill_gap": "evolving",
    "experience": "episodic",
    "wellbeing": "episodic",
}

ACHIEVEMENT_KIND_MAP = {
    "internship": "internship",
    "competition": "competition",
    "project": "research",
    "certification": "certification",
}

CONFIDENCE_SCORE = {"high": 0.9, "moderate": 0.65, "low": 0.4}


def _dt(text: str, hour: int = 12) -> datetime:
    return datetime.combine(date.fromisoformat(text), time(hour, 0))


def _ym_dt(text: str, hour: int = 12) -> datetime:
    parts = [int(x) for x in text.split("-")]
    if len(parts) == 3:
        return datetime(parts[0], parts[1], parts[2], hour, 0)
    return datetime(parts[0], parts[1], 15, hour, 0)


def _achievement_date(item: dict) -> date:
    if item.get("period"):
        dates = re.findall(r"\d{4}-\d{2}-\d{2}", item["period"])
        if dates:
            return date.fromisoformat(dates[-1])
    if item.get("year"):
        return date(int(item["year"]), 6, 15)
    years = re.findall(r"\d{4}", str(item.get("years", "")))
    if years:
        return date(int(years[-1]), 6, 15)
    return date(2025, 6, 15)


def _load_lookups(data_dir: Path) -> tuple[dict[str, str], dict[str, str]]:
    institutions = {}
    with open(data_dir / "institutions.csv", newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            institutions[r["slug"]] = r["name"]
    resource_titles = {}
    with open(data_dir / "resources.csv", newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            resource_titles[r["slug"]] = r["title"]
    return institutions, resource_titles


def _upsert_user(db: Session, data: dict, password: str) -> m.User:
    u_data = data["user"]
    sp_data = data["student_profile"]
    email = u_data["email"].strip().lower()
    user = db.scalars(select(m.User).where(m.User.email == email)).first()
    if user is None:
        user = m.User(email=email, password_hash=hash_password(password))
        db.add(user)
    elif not user.password_hash:
        user.password_hash = hash_password(password)
    user.full_name = sp_data["full_name"][:120]
    user.created_at = _dt(u_data["created_at"], hour=9)
    db.flush()
    return user


def _upsert_profile_and_academics(
    db: Session, user: m.User, key: str, data: dict, institutions: dict[str, str]
) -> m.StudentProfile:
    u_data = data["user"]
    sp_data = data["student_profile"]
    cur_edu = sp_data.get("current_education", {})
    dob = date.fromisoformat(sp_data["date_of_birth"])
    inst_name = institutions.get(cur_edu.get("institution_slug", ""), "")
    prog = cur_edu.get("programme", "")
    institution = f"{inst_name} ({prog})" if inst_name and prog else (inst_name or prog)

    profile = db.scalars(select(m.StudentProfile).where(m.StudentProfile.user_id == user.id)).first()
    if profile is None:
        profile = m.StudentProfile(user_id=user.id)
        db.add(profile)

    long_goals = data.get("goals", {}).get("long_term", [])
    profile.date_of_birth = dob
    profile.is_minor = orchestrator.age_on(dob) < 18
    gc = u_data.get("guardian_consent", {})
    profile.guardian_consent = bool(gc.get("date") or gc.get("required_at_signup"))
    profile.stage = data["meta"]["acis_timeline"]["current_stage_at_end"]
    profile.education_level = EDUCATION_LEVEL_MAP.get(key, "btech_3")
    profile.institution = institution[:160]
    profile.city = sp_data.get("city", "")[:80]
    profile.long_term_goal = long_goals[0]["goal"] if long_goals else ""
    profile.lifestyle = {}
    profile.financial_context = ""
    profile.onboarding_done = True
    profile.rapid_mode_used = False
    profile.research_consent = bool(u_data.get("research_export_opt_in", False))
    profile.created_at = _dt(u_data["created_at"], hour=9)
    db.flush()

    # Keep one record per distinct subject (preferring the latest board exam) so the UI edit form has unique keys.
    subjects: dict[str, tuple[float, str]] = {}
    for exam in data.get("education_history", {}).get("board_exams", []):
        term = exam.get("level", "")
        for subj, score in exam.get("subjects", {}).items():
            if subj.strip().lower() in SUBJECT_DOMAINS or len(exam.get("subjects", {})) <= 6:
                subjects[subj] = (float(score), term[:40])
    for subj, (score, term) in subjects.items():
        row = db.scalars(
            select(m.AcademicRecord).where(m.AcademicRecord.user_id == user.id, m.AcademicRecord.subject == subj)
        ).first() or m.AcademicRecord(user_id=user.id, subject=subj)
        row.score_percent = score
        row.term = term
        db.add(row)
    db.flush()
    return profile


def _import_assessments(db: Session, user: m.User, data: dict) -> None:
    latest_int = data["interests_timeline"][-1]
    int_dt = _dt(latest_int["date"], hour=10)
    for domain, level in latest_int["scores"].items():
        row = db.scalars(
            select(m.Interest).where(m.Interest.user_id == user.id, m.Interest.domain == domain)
        ).first() or m.Interest(user_id=user.id, domain=domain)
        row.level = float(level)
        row.created_at = int_dt
        db.add(row)

    for apt in data.get("aptitude_results", []):
        created = _dt(apt["date"], hour=10)
        row = db.scalars(
            select(m.AptitudeResult).where(m.AptitudeResult.user_id == user.id, m.AptitudeResult.created_at == created)
        ).first() or m.AptitudeResult(user_id=user.id, created_at=created)
        row.scores = apt["scores"]
        db.add(row)

    for per in data.get("personality_results", []):
        created = _dt(per["date"], hour=10)
        row = db.scalars(
            select(m.PersonalityResult).where(
                m.PersonalityResult.user_id == user.id, m.PersonalityResult.created_at == created
            )
        ).first() or m.PersonalityResult(user_id=user.id, created_at=created)
        row.scores = per["scores"]
        db.add(row)
    db.flush()


def _import_growth(db: Session, user: m.User, data: dict, skill_by_slug: dict[str, m.Skill]) -> None:
    for sk in data.get("skills", []):
        skill = skill_by_slug.get(sk["skill_slug"])
        if skill is None:
            continue
        latest = sk["level_history"][-1]
        row = db.scalars(
            select(m.StudentSkill).where(m.StudentSkill.user_id == user.id, m.StudentSkill.skill_id == skill.id)
        ).first() or m.StudentSkill(user_id=user.id, skill_id=skill.id)
        row.level = int(latest["level"])
        row.updated_at = _ym_dt(latest["date"], hour=14)
        db.add(row)

    ideas_by_title = {i.title: i.id for i in db.scalars(select(m.ProjectIdea))}
    for p in data.get("projects", []):
        started = datetime(int(p["year"]), 3, 1, 14, 0)
        done = p["status"] == "completed"
        completed = min(started + timedelta(days=45), datetime(2026, 11, 25, 16, 0)) if done else None
        desc = p["description"]
        if p.get("outcome"):
            desc = f"{desc} Outcome: {p['outcome']}"
        row = db.scalars(
            select(m.Project).where(m.Project.user_id == user.id, m.Project.title == p["title"][:200])
        ).first() or m.Project(user_id=user.id, title=p["title"][:200])
        row.description = desc
        row.idea_id = ideas_by_title.get(p.get("project_idea_ref"))
        row.status = "completed" if done else "in_progress"
        row.skill_slugs = p.get("skills", [])
        row.in_portfolio = done
        row.started_at = started
        row.completed_at = completed
        db.add(row)

    for act in data.get("activities_and_achievements", []):
        kind = ACHIEVEMENT_KIND_MAP.get(act.get("type", ""), "milestone")
        achieved_on = _achievement_date(act)
        title = act["name"][:200]
        parts = [act.get("role", ""), act.get("result", ""), act.get("period", "") or act.get("years", "")]
        desc = " · ".join(x for x in parts if x)
        row = db.scalars(
            select(m.Achievement).where(
                m.Achievement.user_id == user.id, m.Achievement.title == title, m.Achievement.achieved_on == achieved_on
            )
        ).first() or m.Achievement(user_id=user.id, title=title, achieved_on=achieved_on)
        row.kind = kind
        row.description = desc
        db.add(row)
    db.flush()


def _import_learning(
    db: Session, user: m.User, data: dict, resource_titles: dict[str, str], res_by_title: dict[str, m.Resource]
) -> None:
    for rf in data.get("resource_feedback", []):
        title = resource_titles.get(rf["resource_slug"])
        res = res_by_title.get(title) if title else None
        if res is None:
            continue
        created = _dt(rf["date"], hour=15)
        comment = rf.get("comment", "")
        if rf.get("completed"):
            status = "completed"
        elif any(w in comment.lower() for w in ("stopped", "skipped", "too long", "too much", "wanted more")):
            status = "abandoned"
        else:
            status = "started"
        row = db.scalars(
            select(m.ResourceFeedback).where(
                m.ResourceFeedback.user_id == user.id,
                m.ResourceFeedback.resource_id == res.id,
                m.ResourceFeedback.created_at == created,
            )
        ).first() or m.ResourceFeedback(user_id=user.id, resource_id=res.id, created_at=created)
        row.status = status
        row.rating = rf.get("rating")
        row.comment = comment
        db.add(row)

    latest_lp = data["learning_preferences"][-1]
    formats = set(latest_lp.get("preferred_formats", []))
    pref_values = {
        "video": 0.75 if ({"video", "short_video"} & formats) else 0.35,
        "reading": 0.75 if ({"reading", "short_readings", "research_papers", "case_studies"} & formats) else 0.4,
        "interactive": 0.75 if ({"interactive", "interactive_quizzes", "practice_questions", "worked_examples"} & formats) else 0.4,
        "project": 0.85 if (latest_lp.get("prefers_projects") or {"project", "lab_practice"} & formats) else 0.4,
        "theory": float(latest_lp.get("theory_tolerance", 0.5)),
        "long_sessions": min(1.0, max(0.1, float(latest_lp.get("session_minutes", 30)) / 60.0)),
        "difficulty": 0.6,
    }
    lp_dt = _dt(latest_lp["date"], hour=15)
    samples = max(1, len(data.get("resource_feedback", [])))
    for dim in learning_model.DIMENSIONS:
        row = db.scalars(
            select(m.LearningPreference).where(
                m.LearningPreference.user_id == user.id, m.LearningPreference.dimension == dim
            )
        ).first() or m.LearningPreference(user_id=user.id, dimension=dim)
        row.value = round(pref_values[dim], 3)
        row.samples = samples
        row.updated_at = lp_dt
        db.add(row)
    db.flush()


def _import_journals_reflections_memories_mentor(db: Session, user: m.User, data: dict) -> None:
    for j in data.get("journal_entries", []):
        created = _dt(j["date"], hour=19)
        text = j["text"]
        row = db.scalars(
            select(m.JournalEntry).where(
                m.JournalEntry.user_id == user.id, m.JournalEntry.created_at == created, m.JournalEntry.text == text
            )
        ).first() or m.JournalEntry(user_id=user.id, created_at=created, text=text)
        row.extracted = journal_service.analyse(db, text)
        row.embedding = embed(text)
        db.add(row)

    for r in data.get("reflections", []):
        created = _dt(r["date"], hour=20)
        ans = r.get("prompts_answered", {})
        surprised = ans.get("what_i_will_try_next", "")
        if r.get("period") and surprised:
            surprised = f"{r['period']} — next to try: {surprised}"
        row = db.scalars(
            select(m.Reflection).where(m.Reflection.user_id == user.id, m.Reflection.created_at == created)
        ).first() or m.Reflection(user_id=user.id, created_at=created)
        row.enjoyed = ans.get("what_energised_me", "")
        row.disliked = ans.get("what_drained_me", "")
        row.surprised = surprised
        row.interests_changed = "no"
        row.related_careers = []
        row.embedding = embed(" ".join([row.enjoyed, row.disliked, row.surprised]))
        db.add(row)

    for mem in data.get("memories", []):
        content = mem["content"]
        row = db.scalars(
            select(m.Memory).where(m.Memory.user_id == user.id, m.Memory.content == content)
        ).first() or m.Memory(user_id=user.id, content=content)
        row.category = MEMORY_CATEGORY_MAP.get(mem.get("category", ""), "stable")
        row.source = "student"
        row.confidence = CONFIDENCE_SCORE.get(str(mem.get("confidence", "")).lower(), 0.7)
        row.importance = 0.7
        row.tags = []
        row.created_at = _dt(mem["first_seen"], hour=12)
        row.embedding = embed(content)
        db.add(row)

    for conv in data.get("mentor_conversations", []):
        created = _dt(conv["date"], hour=18)
        title = conv["topic"][:80]
        c_row = db.scalars(
            select(m.MentorConversation).where(
                m.MentorConversation.user_id == user.id,
                m.MentorConversation.title == title,
                m.MentorConversation.created_at == created,
            )
        ).first() or m.MentorConversation(user_id=user.id, title=title, created_at=created)
        db.add(c_row)
        db.flush()

        for idx, msg in enumerate(conv.get("messages", [])):
            role = "user" if msg["role"] == "student" else "mentor"
            msg_dt = created + timedelta(minutes=idx)
            m_row = db.scalars(
                select(m.MentorMessage).where(
                    m.MentorMessage.conversation_id == c_row.id,
                    m.MentorMessage.created_at == msg_dt,
                    m.MentorMessage.role == role,
                )
            ).first() or m.MentorMessage(
                conversation_id=c_row.id, user_id=user.id, role=role, created_at=msg_dt
            )
            m_row.content = msg["text"]
            m_row.intent = mentor_service.detect_intent(msg["text"], 0) if role == "user" else ""
            m_row.sources = [{"type": "your_profile"}] if role == "mentor" else []
            m_row.llm_used = False
            db.add(m_row)
    db.flush()


def _import_roadmaps(
    db: Session,
    user: m.User,
    data: dict,
    career_by_slug: dict[str, m.Career],
    skill_by_slug: dict[str, m.Skill],
    resource_titles: dict[str, str],
    res_by_title: dict[str, m.Resource],
) -> None:
    ideas_by_title = {i.title: i.id for i in db.scalars(select(m.ProjectIdea))}
    for r in data.get("roadmaps", []):
        career = career_by_slug.get(r["target_career_slug"])
        if career is None:
            continue
        title = f"Roadmap to {career.name} ({r['stage'].title()} stage)"[:200]
        road = db.scalars(
            select(m.Roadmap).where(m.Roadmap.user_id == user.id, m.Roadmap.title == title)
        ).first() or m.Roadmap(user_id=user.id, career_id=career.id, title=title)
        road.career_id = career.id
        road.active = r.get("status") in ("active", "in_progress")
        road.created_at = _dt(r["created"], hour=11)
        db.add(road)
        db.flush()

        for pos, it in enumerate(r.get("items", [])):
            itype = it.get("type", "")
            ref_id = None
            if itype == "resource" and it.get("resource_slug"):
                res = res_by_title.get(resource_titles.get(it["resource_slug"], ""))
                kind = "resource" if res else "skill"
                ref_id = res.id if res else None
            elif itype in ("skill", "skill_gap") and it.get("skill_slug"):
                sk = skill_by_slug.get(it["skill_slug"])
                kind = "skill"
                ref_id = sk.id if sk else None
            elif itype == "project":
                matched_id = next((pid for t, pid in ideas_by_title.items() if t.lower() in it["title"].lower()), None)
                kind = "project" if matched_id else "skill"
                ref_id = matched_id
            else:
                kind = "skill"

            item = db.scalars(
                select(m.RoadmapItem).where(m.RoadmapItem.roadmap_id == road.id, m.RoadmapItem.position == pos)
            ).first() or m.RoadmapItem(roadmap_id=road.id, position=pos)
            item.kind = kind
            item.title = it["title"][:200]
            item.ref_id = ref_id
            item.done = it.get("status") == "done"
            db.add(item)
    db.flush()


def _upsert_evidence(
    db: Session, user_id: int, career_id: int, source_type: str, created_at: datetime, direction: int, strength: float, note: str
) -> None:
    row = db.scalars(
        select(m.CareerEvidence).where(
            m.CareerEvidence.user_id == user_id,
            m.CareerEvidence.career_id == career_id,
            m.CareerEvidence.source_type == source_type,
            m.CareerEvidence.created_at == created_at,
            m.CareerEvidence.note == note,
        )
    ).first() or m.CareerEvidence(
        user_id=user_id, career_id=career_id, source_type=source_type, created_at=created_at, note=note
    )
    row.direction = direction
    row.strength = strength
    db.add(row)


def _import_career_exploration(db: Session, user: m.User, data: dict, career_by_slug: dict[str, m.Career]) -> None:
    ce = data.get("career_exploration", {})
    snapshots = ce.get("recommendation_snapshots", [])

    # 1. Historical CareerHistory + Recommendation snapshots
    last_state: dict[int, tuple[str, str]] = {}
    rec_by_career_date: dict[tuple[str, str], m.Recommendation] = {}
    for snap in snapshots:
        snap_date = snap["date"]
        created = _dt(snap_date, hour=11)
        stage = snap.get("stage", "explore")
        for idx, tc in enumerate(snap.get("top_careers", [])):
            career = career_by_slug.get(tc["career_slug"])
            if career is None:
                continue
            level = tc["confidence"].lower()
            if stage == "explore":
                role, hist_level = "emerging", "emerging"
            elif idx == 0:
                role, hist_level = "primary", level
            elif level in ("high", "moderate") and idx <= 2:
                role, hist_level = "secondary", level
            else:
                role, hist_level = "emerging", level

            if last_state.get(career.id) != (role, hist_level):
                hist = db.scalars(
                    select(m.CareerHistory).where(
                        m.CareerHistory.user_id == user.id,
                        m.CareerHistory.career_id == career.id,
                        m.CareerHistory.created_at == created,
                    )
                ).first() or m.CareerHistory(user_id=user.id, career_id=career.id, created_at=created)
                hist.role = role
                hist.level = hist_level
                hist.reason = snap.get("why", "")
                db.add(hist)
                last_state[career.id] = (role, hist_level)

            rec = db.scalars(
                select(m.Recommendation).where(
                    m.Recommendation.user_id == user.id,
                    m.Recommendation.kind == "career",
                    m.Recommendation.target_id == career.id,
                    m.Recommendation.created_at == created,
                )
            ).first() or m.Recommendation(
                user_id=user.id, kind="career", target_id=career.id, created_at=created
            )
            rec.target_label = career.name
            rec.confidence = level
            rec.explanation = snap.get("why", "")
            rec.what_could_change = snap.get("what_could_change_it", "")
            rec.input_evidence = {"stage": stage, "snapshot_score": tc.get("score")}
            rec.algorithm_version = ALGORITHM_VERSION
            rec.model_version = "rule-based (no LLM)"
            rec.knowledge_base_version = KNOWLEDGE_BASE_VERSION
            db.add(rec)
            db.flush()
            rec_by_career_date[(tc["career_slug"], snap_date)] = rec

    # 2. Recommendation feedback + evidence
    for fb in ce.get("recommendation_feedback", []):
        slug = fb["career_slug"]
        career = career_by_slug.get(slug)
        if career is None:
            continue
        fb_dt = _dt(fb["date"], hour=16)
        helpful = fb["reaction"] in ("like", "interested")
        # Find nearest snapshot recommendation for that career on or before fb["date"]
        rec = rec_by_career_date.get((slug, fb["date"])) or db.scalars(
            select(m.Recommendation)
            .where(m.Recommendation.user_id == user.id, m.Recommendation.kind == "career", m.Recommendation.target_id == career.id)
            .order_by(m.Recommendation.created_at.desc())
        ).first()
        if rec is not None:
            fb_row = db.scalars(
                select(m.RecommendationFeedback).where(
                    m.RecommendationFeedback.user_id == user.id,
                    m.RecommendationFeedback.recommendation_id == rec.id,
                    m.RecommendationFeedback.created_at == fb_dt,
                )
            ).first() or m.RecommendationFeedback(
                user_id=user.id, recommendation_id=rec.id, created_at=fb_dt
            )
            fb_row.helpful = helpful
            fb_row.comment = fb.get("comment", "")
            db.add(fb_row)
        if fb["reaction"] != "neutral":
            _upsert_evidence(
                db, user.id, career.id, "activity", fb_dt, 1 if helpful else -1, 0.7,
                f"synthetic feedback: {fb['reaction']}"
            )

    # 3. Evidence from completed projects, activities, and latest reflections/journals for leading directions
    latest_top = snapshots[-1]["top_careers"] if snapshots else []
    lead_slugs = [c["career_slug"] for c in latest_top[:2]]
    for p in data.get("projects", []):
        if p["status"] != "completed":
            continue
        p_dt = datetime(int(p["year"]), 5, 1, 15, 0)
        for slug in lead_slugs[:1]:
            if slug in career_by_slug:
                _upsert_evidence(db, user.id, career_by_slug[slug].id, "project", p_dt, 1, 1.0, f"project: {p['title']}")

    for act in data.get("activities_and_achievements", []):
        act_dt = datetime.combine(_achievement_date(act), time(15, 0))
        stype = "competition" if act.get("type") == "competition" else "club" if "club" in act.get("type", "") else "activity"
        for slug in lead_slugs[:1]:
            if slug in career_by_slug:
                _upsert_evidence(db, user.id, career_by_slug[slug].id, stype, act_dt, 1, 0.9, f"activity: {act['name'][:120]}")

    for ref in data.get("reflections", [])[-2:]:
        ref_dt = _dt(ref["date"], hour=20)
        for idx, slug in enumerate(lead_slugs):
            if slug in career_by_slug:
                _upsert_evidence(db, user.id, career_by_slug[slug].id, "reflection", ref_dt, 1, 1.0 if idx == 0 else 0.7,
                                 f"reflection: {ref['date']}")

    for j in data.get("journal_entries", [])[-2:]:
        j_dt = _dt(j["date"], hour=19)
        if lead_slugs and lead_slugs[0] in career_by_slug:
            _upsert_evidence(db, user.id, career_by_slug[lead_slugs[0]].id, "journal", j_dt, 1, 0.8, f"journal: {j['date']}")

    db.flush()

    # 4. Step career_model.recompute_scores across historical dates up to data_as_of so stability rule converges naturally
    as_of = date.fromisoformat(data["meta"]["data_as_of"])
    step_dates = sorted({date.fromisoformat(s["date"]) for s in snapshots} | {as_of - timedelta(days=d) for d in range(8, -1, -1)})
    for d in step_dates:
        career_model.recompute_scores(db, user.id, today=d)
    cp = db.scalars(select(m.CareerProfile).where(m.CareerProfile.user_id == user.id)).one()
    cp.explore_mode = False
    db.flush()


def import_synthetic_students(db: Session, data_dir: Path | None = None, password: str = DEFAULT_PASSWORD) -> dict[str, dict]:
    """Import all synthetic student JSON files idempotently without disturbing real user records."""
    base_dir = data_dir or DATA_DIR
    synth_dir = base_dir / "synthetic_students"
    institutions, resource_titles = _load_lookups(base_dir)
    skill_by_slug = {s.slug: s for s in db.scalars(select(m.Skill))}
    career_by_slug = {c.slug: c for c in db.scalars(select(m.Career))}
    res_by_title = {r.title: r for r in db.scalars(select(m.Resource))}

    summary = {}
    for path in sorted(synth_dir.glob("*.json")):
        key = path.stem.lower()
        data = json.loads(path.read_text(encoding="utf-8"))
        user = _upsert_user(db, data, password)
        _upsert_profile_and_academics(db, user, key, data, institutions)
        _import_assessments(db, user, data)
        _import_growth(db, user, data, skill_by_slug)
        _import_learning(db, user, data, resource_titles, res_by_title)
        _import_journals_reflections_memories_mentor(db, user, data)
        _import_roadmaps(db, user, data, career_by_slug, skill_by_slug, resource_titles, res_by_title)
        _import_career_exploration(db, user, data, career_by_slug)
        summary[key] = {"user_id": user.id, "email": user.email, "full_name": user.full_name}

    db.commit()
    return summary
