"use client";
import { Suspense, useEffect, useMemo, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import {
  Bar, BarChart, CartesianGrid, Legend, PolarAngleAxis, PolarGrid, PolarRadiusAxis,
  Radar, RadarChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { NeedsAssessment, ModelTag } from "@/components/domain";
import { AsyncPanel, Panel, SkillBar, Stat } from "@/components/panels";
import { Button, Card, Chip, EmptyState, Notice, PageHeader, SelectField } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { acis } from "@/lib/endpoints";
import { humanize } from "@/lib/format";
import { SKILL_LEVELS } from "@/lib/labels";
import { useAsync } from "@/lib/useAsync";

function Skills() {
  const preset = useSearchParams().get("career") ?? "";
  const portfolio = useAsync(() => acis.careers.portfolio().catch(() => null), []);
  const careers = useAsync(() => acis.careers.list(), []);
  const mine = useAsync(() => acis.growth.skills(), []);
  const catalogue = useAsync(() => acis.growth.catalogue(), []);
  const [career, setCareer] = useState(preset);
  const gap = useAsync(() => (career ? acis.careers.skillGap(career) : Promise.resolve(null)), [career]);
  const [slug, setSlug] = useState("");
  const [level, setLevel] = useState("3");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (career || !portfolio.data) return;
    const first = portfolio.data.primary ?? portfolio.data.secondary[0] ?? portfolio.data.emerging[0];
    if (first) setCareer(first.slug);
  }, [portfolio.data, career]);

  const byCategory = useMemo(() => {
    const m = new Map<string, number[]>();
    for (const s of mine.data ?? []) m.set(s.category || "other", [...(m.get(s.category || "other") ?? []), s.level]);
    return [...m.entries()].map(([cat, lv]) => ({
      category: humanize(cat),
      level: Math.round((lv.reduce((a, b) => a + b, 0) / lv.length) * 10) / 10,
      count: lv.length,
    }));
  }, [mine.data]);

  const gapChartData = useMemo(() => {
    return (gap.data?.skills ?? []).slice(0, 8).map((s) => ({
      skill: s.skill.length > 20 ? `${s.skill.slice(0, 19)}…` : s.skill,
      fullSkill: s.skill,
      current: s.current_level,
      required: s.required_level,
    }));
  }, [gap.data]);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!slug) { setMsg({ tone: "error", text: "Choose a skill first." }); return; }
    setBusy(true); setMsg(null);
    try { await acis.growth.setSkill(slug, Number(level)); setMsg({ tone: "success", text: "Saved. Your skill gaps are updated." }); mine.reload(); gap.reload(); }
    catch (ex) { setMsg({ tone: "error", text: ex instanceof ApiError ? ex.message : "Could not save." }); } finally { setBusy(false); }
  }

  if (portfolio.data === null && !portfolio.loading && !preset) return <><PageHeader title="Skills" /><NeedsAssessment /></>;
  const order = gap.data?.skills ?? [];
  const learnFirst = new Set(order.filter((s) => s.status !== "met").slice(0, 3).map((s) => s.slug));
  const metCount = order.filter((s) => s.status === "met").length;
  const inProgCount = order.filter((s) => s.status === "in_progress").length;
  const missingCount = order.filter((s) => s.status === "missing").length;
  const sortedMine = [...(mine.data ?? [])].sort((a, b) => b.level - a.level || a.name.localeCompare(b.name));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Growth model · Skill Matrix"
        title="Skills dashboard"
        description="Where you stand against what a career asks for, and the skills worth learning first. Levels run from 1 (beginner) to 5 (expert) and are set by you."
      />

      <Card className="p-5">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Stat label="Skills tracked" value={mine.data?.length ?? 0} />
          <Stat label="Skills met" value={metCount} hint={gap.data?.career ? `for ${gap.data.career}` : undefined} />
          <Stat label="In progress" value={inProgCount} />
          <Stat label="To start" value={missingCount} />
        </div>
        {order.length > 0 && (
          <div className="mt-4">
            <div className="flex h-2.5 overflow-hidden rounded-full bg-ink/10" role="img" aria-label={`Skill readiness: ${metCount} met, ${inProgCount} in progress, ${missingCount} to start`}>
              <div className="bg-ok transition-[width] duration-500" style={{ width: `${(metCount / order.length) * 100}%` }} />
              <div className="bg-growth transition-[width] duration-500" style={{ width: `${(inProgCount / order.length) * 100}%` }} />
            </div>
            <div className="mt-2 flex flex-wrap gap-4 text-xs text-ink-faint">
              <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-ok" aria-hidden />Met ({metCount})</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-growth" aria-hidden />In progress ({inProgCount})</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-ink/20" aria-hidden />To start ({missingCount})</span>
            </div>
          </div>
        )}
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Skill gap comparison" aside={gap.data?.career && <span className="text-xs text-ink-faint">{gap.data.career}</span>}>
          {gapChartData.length > 0 ? (
            <div className="h-64" role="img" aria-label={`Your skill levels compared against required levels for ${gap.data?.career ?? "selected career"}`}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={gapChartData} layout="vertical" margin={{ left: 10, right: 16, top: 4, bottom: 4 }}>
                  <CartesianGrid stroke="#E4DDD0" horizontal={false} />
                  <XAxis type="number" domain={[0, 5]} ticks={[0, 1, 2, 3, 4, 5]} tick={{ fontSize: 11, fill: "#47525E" }} />
                  <YAxis type="category" dataKey="skill" width={128} tick={{ fontSize: 11, fill: "#47525E" }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="current" name="Your level" fill="#B96A0B" radius={[0, 3, 3, 0]} />
                  <Bar dataKey="required" name="Required" fill="#26418F" radius={[0, 3, 3, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="text-sm text-ink-soft">Choose a career below to visualise how your skills compare to its requirements.</p>
          )}
        </Panel>

        <Panel title="Skill profile by category" aside={<span className="text-xs text-ink-faint">Average level (1–5)</span>}>
          <AsyncPanel state={mine} rows={2}>
            {(rows) => rows.length === 0 ? (
              <p className="text-sm text-ink-soft">Record a skill below (or finish a project) to see your skill profile across categories.</p>
            ) : byCategory.length >= 3 ? (
              <div className="h-64" role="img" aria-label="Skill category radar chart">
                <ResponsiveContainer width="100%" height="100%">
                  <RadarChart data={byCategory} outerRadius="72%">
                    <PolarGrid stroke="#E4DDD0" />
                    <PolarAngleAxis dataKey="category" tick={{ fontSize: 11, fill: "#47525E" }} />
                    <PolarRadiusAxis domain={[0, 5]} tickCount={6} tick={{ fontSize: 9, fill: "#6F7A86" }} axisLine={false} />
                    <Radar name="Average level" dataKey="level" stroke="#B96A0B" strokeWidth={2} fill="#B96A0B" fillOpacity={0.22} />
                    <Tooltip formatter={(val: unknown) => [`${val} / 5`, "Avg level"]} />
                  </RadarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-64" role="img" aria-label="Average skill level by category">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={byCategory} margin={{ left: -20, right: 8 }}>
                    <CartesianGrid stroke="#E4DDD0" vertical={false} />
                    <XAxis dataKey="category" tick={{ fontSize: 11, fill: "#47525E" }} />
                    <YAxis domain={[0, 5]} ticks={[0, 1, 2, 3, 4, 5]} tick={{ fontSize: 11, fill: "#47525E" }} />
                    <Tooltip />
                    <Bar dataKey="level" name="Avg level" fill="#B96A0B" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </AsyncPanel>
        </Panel>
      </div>

      <div className="grid gap-5 lg:grid-cols-[3fr_2fr]">
        <Panel title="Skill gap">
          <SelectField label="Career to measure against" value={career} onChange={(e) => setCareer(e.target.value)} placeholder="Choose a career" options={(careers.data ?? []).map((c) => ({ value: c.slug, label: c.name }))} fieldClassName="mb-4" />
          {!career ? <EmptyState title="Choose a career" description="Pick one to see which skills it needs and where you stand." /> : (
            <AsyncPanel state={gap} rows={3} label="Loading skill gap">
              {(g) => g && (g.skills.length === 0 ? <p className="text-sm text-ink-soft">No skills are listed for this career yet.</p> : (
                <>
                  <p className="mb-3 text-xs text-ink-faint">{g.career}. Most important gaps first. “Learn first” marks the top three still open.</p>
                  <ul className="space-y-4">{g.skills.map((s) => (
                    <div key={s.slug} className="flex items-start gap-2">
                      <div className="flex-1"><SkillBar skill={s} /></div>
                      {learnFirst.has(s.slug) && <Chip tone="growth" className="mt-0.5 shrink-0">Learn first</Chip>}
                    </div>
                  ))}</ul>
                </>
              ))}
            </AsyncPanel>
          )}
        </Panel>

        <div className="space-y-5">
          <Panel title="Update a skill" aside={<ModelTag model="growth" />}>
            <form onSubmit={save} noValidate className="space-y-3">
              <SelectField label="Skill" value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="Choose a skill" options={(catalogue.data ?? []).map((s) => ({ value: s.slug, label: s.name }))} />
              <SelectField label="Your level" value={level} onChange={(e) => setLevel(e.target.value)} options={[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: `${n} · ${SKILL_LEVELS[n]}` }))} hint="Be honest. This only helps ACIS plan your next steps." />
              {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
              <Button type="submit" loading={busy} className="w-full">Save level</Button>
            </form>
          </Panel>
          <Panel title="Recorded skills" aside={<span className="text-xs text-ink-faint">{sortedMine.length} tracked</span>}>
            <AsyncPanel state={mine} rows={2}>
              {(rows) => rows.length === 0 ? <p className="text-sm text-ink-soft">You haven&apos;t recorded any skills yet. Add one above, or finish a project and ACIS will do it for you.</p> : (
                <ul className="divide-y divide-line text-sm">
                  {sortedMine.map((s) => (
                    <li key={s.slug} className="flex items-center justify-between gap-2 py-2">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{s.name}</p>
                        <p className="text-xs text-ink-faint">{humanize(s.category)}</p>
                      </div>
                      <Chip tone="growth">Level {s.level} · {SKILL_LEVELS[s.level]}</Chip>
                    </li>
                  ))}
                </ul>
              )}
            </AsyncPanel>
          </Panel>
        </div>
      </div>
    </div>
  );
}

export default function SkillsPage() { return <Suspense fallback={null}><Skills /></Suspense>; }
