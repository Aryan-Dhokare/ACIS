from sqlalchemy import select

from app import models as m
from app.synthetic_students import DEFAULT_PASSWORD, import_synthetic_students
from tests.helpers import ready_student


def _login(client, email, password=DEFAULT_PASSWORD):
    r = client.post("/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_synthetic_students_import_login_data_and_timeline(client, db):
    summary = import_synthetic_students(db)
    assert set(summary) == {"ananya", "rahul", "riya"}

    expected = {
        "ananya.synthetic@example.com": {
            "name": "Ananya Kulkarni",
            "stage": "build",
            "primary_slug": "biotech_researcher",
            "joined_year": "2022",
        },
        "rahul.synthetic@example.com": {
            "name": "Rahul Mehta",
            "stage": "grow",
            "primary_slug": "tax_consultant_auditor",
            "joined_year": "2020",
        },
        "riya.synthetic@example.com": {
            "name": "Riya Iyer",
            "stage": "build",
            "primary_slug": "architect",
            "joined_year": "2016",
        },
    }

    for email, exp in expected.items():
        h = _login(client, email)
        me = client.get("/auth/me", headers=h).json()
        assert me["email"] == email and me["full_name"] == exp["name"]

        prof = client.get("/profile", headers=h).json()["profile"]
        assert prof["onboarding_done"] is True and prof["stage"] == exp["stage"]
        assert prof["research_consent"] is True and prof["academics"]

        portfolio = client.get("/careers/portfolio", headers=h).json()
        assert portfolio["recommendation_allowed"] is True
        assert portfolio["primary"]["slug"] == exp["primary_slug"]

        assert client.get("/careers/history", headers=h).json()
        assert client.get("/growth/skills", headers=h).json()
        assert client.get("/growth/projects", headers=h).json()
        assert client.get("/growth/achievements", headers=h).json()
        assert client.get("/learning/preferences", headers=h).json()

        roadmaps = client.get("/roadmaps", headers=h).json()
        assert len(roadmaps) == 2 and sum(1 for r in roadmaps if r["active"]) == 1
        detail = client.get(f"/roadmaps/{roadmaps[0]['id']}", headers=h).json()
        assert detail["items"]

        assert client.get("/journal", headers=h).json()["total"] == 7
        assert client.get("/reflections", headers=h).json()["total"] == 4
        mems = client.get("/memory", headers=h).json()
        assert mems["total"] >= 5
        assert all(x["category"] in {"stable", "evolving", "episodic", "temporary"} for x in mems["items"])
        convs = client.get("/mentor/conversations", headers=h).json()
        assert convs["total"] == 3

        tl = client.get("/timeline?limit=200", headers=h).json()
        assert tl["total"] > 10
        years = {e["at"][:4] for e in tl["events"]}
        assert exp["joined_year"] in years and "2026" in years


def test_synthetic_student_import_is_idempotent_and_preserves_real_users(client, db):
    real_headers = ready_student(client, "Real Student")
    real_me = client.get("/auth/me", headers=real_headers).json()
    users_before = db.query(m.User).count()

    import_synthetic_students(db)
    counts_after_first = {
        cls.__name__: db.query(cls).count()
        for cls in (
            m.User, m.StudentProfile, m.AcademicRecord, m.Interest, m.AptitudeResult, m.PersonalityResult,
            m.StudentSkill, m.Project, m.Achievement, m.ResourceFeedback, m.LearningPreference,
            m.JournalEntry, m.Reflection, m.Memory, m.Roadmap, m.RoadmapItem,
            m.CareerHistory, m.CareerEvidence, m.Recommendation, m.RecommendationFeedback,
            m.MentorConversation, m.MentorMessage,
        )
    }
    assert counts_after_first["User"] == users_before + 3

    # Second run must not duplicate any rows or touch the real user
    import_synthetic_students(db)
    counts_after_second = {
        cls.__name__: db.query(cls).count()
        for cls in (
            m.User, m.StudentProfile, m.AcademicRecord, m.Interest, m.AptitudeResult, m.PersonalityResult,
            m.StudentSkill, m.Project, m.Achievement, m.ResourceFeedback, m.LearningPreference,
            m.JournalEntry, m.Reflection, m.Memory, m.Roadmap, m.RoadmapItem,
            m.CareerHistory, m.CareerEvidence, m.Recommendation, m.RecommendationFeedback,
            m.MentorConversation, m.MentorMessage,
        )
    }
    assert counts_after_second == counts_after_first

    real_user = db.scalars(select(m.User).where(m.User.id == real_me["id"])).one()
    assert real_user.email == real_me["email"] and real_user.full_name == "Real Student"
