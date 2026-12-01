"use client";
import Link from "next/link";
import { useMemo, useState, type FormEvent } from "react";
import { ChevronRight, ThumbsDown, ThumbsUp } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ConfidencePips, ModelTag, NeedsAssessment } from "@/components/domain";
import { AsyncPanel, Panel } from "@/components/panels";
import { Button, ButtonLink, Card, Chip, ErrorState, LoadingBlock, Notice, PageHeader, SelectField, TextAreaField } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/cn";
import { acis } from "@/lib/endpoints";
import { CONFIDENCE_LABEL, formatDate, humanize } from "@/lib/format";
import type { CareerEntry, EvidenceType, MyDataSummary, Portfolio } from "@/lib/types";
import { useAsync } from "@/lib/useAsync";

const evidenceText = (n: number) => (n === 0 ? "Based on your assessment" : `${n} piece${n === 1 ? "" : "s"} of evidence over time`);

function RankedPortfolio({
  portfolio,
  selectedSlug,
  onSelect,
}: {
  portfolio: Portfolio;
  selectedSlug: string | null;
  onSelect: (e: CareerEntry) => void;
}) {
  const rows: { entry: CareerEntry; role: string; rank: number; tier: "primary" | "secondary" | "emerging" }[] = [];
  if (!portfolio.recommendation_allowed) {
    portfolio.emerging.forEach((e, idx) => rows.push({ entry: e, role: "Worth exploring", rank: idx + 1, tier: "emerging" }));
  } else {
    if (portfolio.primary) rows.push({ entry: portfolio.primary, role: "Primary direction", rank: 1, tier: "primary" });
    portfolio.secondary.forEach((e) => rows.push({ entry: e, role: "Secondary direction", rank: rows.length + 1, tier: "secondary" }));
    portfolio.emerging.forEach((e) => rows.push({ entry: e, role: "Emerging", rank: rows.length + 1, tier: "emerging" }));
  }

  if (rows.length === 0) {
    return <p className="rounded-md border border-dashed border-line px-4 py-3 text-sm text-ink-soft">No directions to show yet.</p>;
  }

  return (
    <div className="space-y-2.5">
      {!portfolio.primary && portfolio.recommendation_allowed && (
        <p className="rounded-md border border-dashed border-line px-4 py-3 text-sm text-ink-soft">No single direction stands out yet, and that&apos;s fine. More activity will make the picture clearer.</p>
      )}
      {rows.map(({ entry, role, rank, tier }) => {
        const active = selectedSlug === entry.slug;
        const segments = entry.confidence === "high" ? 3 : entry.confidence === "moderate" ? 2 : 1;
        return (
          <button
            key={entry.slug}
            type="button"
            onClick={() => onSelect(entry)}
            aria-pressed={active}
            className={cn(
              "w-full rounded-lg border p-3.5 text-left transition-colors",
              active ? "border-career bg-career-soft/60 ring-2 ring-career/25" : "border-line bg-card hover:border-career/40",
              tier === "primary" && !active && "border-career/35 bg-career-soft/30",
            )}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                <span
                  className={cn(
                    "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                    tier === "primary" ? "bg-career text-white" : tier === "secondary" ? "bg-career-soft text-career-ink" : "bg-ink/5 text-ink-soft",
                  )}
                >
                  #{rank}
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-faint">{role}</p>
                  <p className="font-display text-lg font-semibold leading-snug">{entry.career}</p>
                  <p className="mt-0.5 text-xs text-ink-faint">{evidenceText(entry.evidence_count)}</p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <ConfidencePips level={entry.confidence} />
                <ChevronRight className="h-4 w-4 text-ink-faint" aria-hidden />
              </div>
            </div>
            <div className="mt-2.5 grid grid-cols-3 gap-1.5 pl-10" aria-hidden>
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className={cn(
                    "h-1.5 rounded-full",
                    i < segments ? (tier === "primary" ? "bg-career" : "bg-career/70") : "bg-ink/10",
                  )}
                />
              ))}
            </div>
          </button>
        );
      })}
    </div>
  );
}

function FitFactors({ entry, myData }: { entry: CareerEntry; myData: MyDataSummary | null }) {
  const gap = useAsync(() => acis.careers.skillGap(entry.slug).catch(() => null), [entry.slug]);

  const evidenceBars = useMemo(() => {
    const counts = new Map<string, number>();
    for (const ev of myData?.career_evidence ?? []) {
      if (ev.career_id === entry.career_id && ev.direction > 0) {
        counts.set(ev.source_type, (counts.get(ev.source_type) ?? 0) + 1);
      }
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([kind, count]) => ({ factor: humanize(kind), count }));
  }, [myData, entry.career_id]);

  const aptitudeBars = useMemo(() => {
    const latest = myData?.aptitude_results?.[myData.aptitude_results.length - 1]?.scores;
    if (!latest) return [];
    return Object.entries(latest).map(([k, v]) => ({
      aptitude: humanize(k),
      score: Math.round(v * 100) / 100,
    }));
  }, [myData]);

  const skills = gap.data?.skills ?? [];
  const met = skills.filter((s) => s.status === "met").length;
  const inProg = skills.filter((s) => s.status === "in_progress").length;
  const missing = skills.filter((s) => s.status === "missing").length;

  return (
    <Panel title="Career-fit factors" aside={<ModelTag model="career" />}>
      <div className="space-y-5">
        {skills.length > 0 && (
          <div>
            <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-2 text-sm">
              <span className="font-medium">Skill readiness for {entry.career}</span>
              <span className="text-xs text-ink-faint">{met} met · {inProg} in progress · {missing} to start</span>
            </div>
            <div className="flex h-2.5 overflow-hidden rounded-full bg-ink/10" role="img" aria-label={`Skills: ${met} met, ${inProg} in progress, ${missing} to start`}>
              <div className="bg-ok" style={{ width: `${(met / skills.length) * 100}%` }} />
              <div className="bg-growth" style={{ width: `${(inProg / skills.length) * 100}%` }} />
            </div>
          </div>
        )}

        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-faint">Evidence signals by source</p>
            {evidenceBars.length > 0 ? (
              <div className="h-44" role="img" aria-label={`Supporting evidence signals by source for ${entry.career}`}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={evidenceBars} layout="vertical" margin={{ left: 6, right: 14, top: 4, bottom: 4 }}>
                    <CartesianGrid stroke="#E4DDD0" horizontal={false} />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: "#47525E" }} />
                    <YAxis type="category" dataKey="factor" width={78} tick={{ fontSize: 11, fill: "#47525E" }} />
                    <Tooltip formatter={(v: unknown) => [`${v} item(s)`, "Evidence"]} />
                    <Bar dataKey="count" fill="#26418F" radius={[0, 3, 3, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="rounded-md border border-dashed border-line p-3 text-xs leading-relaxed text-ink-soft">
                Assessment-only fit so far. Projects, reflections, or clubs linked to this career will appear here as evidence signals.
              </p>
            )}
          </div>

          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-faint">Your aptitude profile (0–1)</p>
            {aptitudeBars.length > 0 ? (
              <div className="h-44" role="img" aria-label="Student aptitude assessment profile">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={aptitudeBars} layout="vertical" margin={{ left: 6, right: 14, top: 4, bottom: 4 }}>
                    <CartesianGrid stroke="#E4DDD0" horizontal={false} />
                    <XAxis type="number" domain={[0, 1]} tickCount={3} tick={{ fontSize: 11, fill: "#47525E" }} />
                    <YAxis type="category" dataKey="aptitude" width={78} tick={{ fontSize: 11, fill: "#47525E" }} />
                    <Tooltip formatter={(v: unknown) => [Number(v).toFixed(2), "Aptitude"]} />
                    <Bar dataKey="score" fill="#0E7C7B" radius={[0, 3, 3, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="rounded-md border border-dashed border-line p-3 text-xs leading-relaxed text-ink-soft">
                Aptitude factors appear once assessment results are loaded.
              </p>
            )}
          </div>
        </div>
      </div>
    </Panel>
  );
}

function Explanation({ entry, recId, onChanged }: { entry: CareerEntry; recId: number | null; onChanged: () => void }) {
  const rec = useAsync(() => (recId ? acis.careers.recommendation(recId) : Promise.resolve(null)), [recId]);
  const [sent, setSent] = useState<null | boolean>(null);
  const [err, setErr] = useState<string | null>(null);

  async function vote(helpful: boolean) {
    if (!recId) return;
    setErr(null);
    try { await acis.careers.feedback(recId, { helpful }); setSent(helpful); onChanged(); }
    catch (e) { setErr(e instanceof ApiError ? e.message : "Could not send your feedback."); }
  }

  return (
    <Card as="section" className="space-y-4 p-5 animate-fade-up">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-2xl font-semibold">{entry.career}</h2>
        <ConfidencePips level={entry.confidence} />
      </div>
      {!recId ? (
        <Notice tone="info">This is an emerging interest, so ACIS hasn&apos;t written a full explanation yet. It becomes a proper suggestion once there is more evidence, like a project or a reflection. You can also <Link className="font-semibold underline" href={`/mentor?q=${encodeURIComponent(`Why is ${entry.career} showing up for me?`)}`}>ask the mentor</Link>.</Notice>
      ) : (
        <AsyncPanel state={rec} rows={2} label="Loading explanation">
          {(r) => r && (
            <>
              <div><p className="eyebrow mb-1">Why you&apos;re seeing this</p><p className="leading-relaxed text-ink-soft">{r.why}</p></div>
              {r.evidence.length > 0 && <div><p className="eyebrow mb-1.5">What it&apos;s based on</p><ul className="list-disc space-y-1 pl-5 text-[15px] text-ink-soft">{r.evidence.map((e) => <li key={e}>{e}</li>)}</ul></div>}
              <div className="rounded-md bg-growth-soft px-4 py-3"><p className="eyebrow mb-1 !text-growth-ink">What could change this</p><p className="text-sm leading-relaxed text-growth-ink">{r.what_could_change}</p></div>
              <div className="border-t border-line pt-4">
                {sent === null ? (
                  <div className="flex flex-wrap items-center gap-3"><span className="text-sm font-medium">Does this feel right?</span>
                    <Button variant="secondary" onClick={() => vote(true)}><ThumbsUp className="h-4 w-4" aria-hidden />Yes, it fits</Button>
                    <Button variant="secondary" onClick={() => vote(false)}><ThumbsDown className="h-4 w-4" aria-hidden />Not really</Button></div>
                ) : <Notice tone="success">Thanks. Your feedback is saved and counts as gentle evidence. One answer never flips your picture.</Notice>}
                {err && <Notice tone="error" className="mt-2">{err}</Notice>}
              </div>
            </>
          )}
        </AsyncPanel>
      )}
      <div className="flex flex-wrap gap-2 border-t border-line pt-4">
        <ButtonLink href={`/skills?career=${entry.slug}`} variant="secondary">See the skill gap</ButtonLink>
        <ButtonLink href={`/compare?a=${entry.slug}`} variant="secondary">Compare with another</ButtonLink>
        <ButtonLink href="/roadmap" variant="ghost">Plan a roadmap</ButtonLink>
      </div>
    </Card>
  );
}

const EVIDENCE_TYPES: { value: EvidenceType; label: string }[] = [
  { value: "project", label: "A project I built" }, { value: "competition", label: "A competition or hackathon" },
  { value: "club", label: "A club or group I joined" }, { value: "activity", label: "Another activity" },
];

function AddEvidence({ onSaved }: { onSaved: () => void }) {
  const careers = useAsync(() => acis.careers.list(), []);
  const [slug, setSlug] = useState("");
  const [kind, setKind] = useState<EvidenceType>("project");
  const [feeling, setFeeling] = useState<"1" | "-1">("1");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!slug) { setMsg({ tone: "error", text: "Choose which career this relates to." }); return; }
    setBusy(true); setMsg(null);
    try {
      await acis.careers.addEvidence({ career_slug: slug, source_type: kind, direction: feeling === "1" ? 1 : -1, strength: 0.8, note: note.trim() });
      setNote(""); setMsg({ tone: "success", text: "Added. A single entry nudges your picture gently. Patterns over time matter most." }); onSaved();
    } catch (ex) { setMsg({ tone: "error", text: ex instanceof ApiError ? ex.message : "Could not save this." }); }
    finally { setBusy(false); }
  }

  return (
    <Panel title="Add something you did">
      <p className="mb-4 text-sm text-ink-soft">Did something that pointed you towards, or away from, a career? Tell ACIS. Real activity counts far more than clicks.</p>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
        <SelectField label="Related career" value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="Choose a career" options={(careers.data ?? []).map((c) => ({ value: c.slug, label: c.name }))} />
        <SelectField label="What was it?" value={kind} onChange={(e) => setKind(e.target.value as EvidenceType)} options={EVIDENCE_TYPES} />
        <SelectField label="How did it feel?" value={feeling} onChange={(e) => setFeeling(e.target.value as "1" | "-1")} options={[{ value: "1", label: "It pulled me towards this career" }, { value: "-1", label: "It pushed me away from it" }]} />
        <TextAreaField label="A note (optional)" rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
        <div className="sm:col-span-2">{msg && <Notice tone={msg.tone} className="mb-3">{msg.text}</Notice>}<Button type="submit" loading={busy}>Add to my profile</Button></div>
      </form>
    </Panel>
  );
}

export default function CareersPage() {
  const portfolio = useAsync(() => acis.careers.portfolio(), []);
  const log = useAsync(() => acis.research.log(100), []);
  const history = useAsync(() => acis.careers.history(), []);
  const myData = useAsync(() => acis.research.myData().catch(() => null), []);
  const [selected, setSelected] = useState<CareerEntry | null>(null);

  const recIds = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of log.data ?? []) if (r.kind === "career" && !m.has(r.target)) m.set(r.target, r.id);   // log is newest-first
    return m;
  }, [log.data]);
  const refreshAll = () => { portfolio.reload(); history.reload(); log.reload(); myData.reload(); };
  const current = selected ?? portfolio.data?.primary ?? portfolio.data?.emerging[0] ?? null;

  if (portfolio.error?.status === 409) return <><PageHeader title="Career directions" /><NeedsAssessment /></>;

  return (
    <div>
      <PageHeader eyebrow="Career model · Analysis" title="Career directions"
        description="Ranked directions, confidence indicators, and the evidence factors behind them. Select any direction to inspect why it fits and what could shift it."
        actions={<ButtonLink href="/assessment" variant="secondary">Retake assessment</ButtonLink>} />

      {portfolio.loading && !portfolio.data ? <LoadingBlock rows={4} label="Loading career directions" /> :
        portfolio.error && !portfolio.data ? <ErrorState error={portfolio.error} onRetry={portfolio.reload} /> :
        portfolio.data && (
          <div className="space-y-8">
            {portfolio.data.explore_message && <Notice tone="info">{portfolio.data.explore_message}</Notice>}
            <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
              <div className="space-y-4">
                <div className="flex items-baseline justify-between">
                  <h2 className="text-lg font-semibold">Ranked directions</h2>
                  <span className="text-xs text-ink-faint">Click to inspect</span>
                </div>
                <RankedPortfolio portfolio={portfolio.data} selectedSlug={current?.slug ?? null} onSelect={setSelected} />
              </div>

              <div className="space-y-5">
                {current ? (
                  <>
                    <Explanation key={current.slug} entry={current} recId={recIds.get(current.career) ?? null} onChanged={refreshAll} />
                    <FitFactors entry={current} myData={myData.data} />
                  </>
                ) : (
                  <Card className="p-6 text-sm text-ink-soft">Select a direction on the left to see why it appears.</Card>
                )}
              </div>
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <AddEvidence onSaved={refreshAll} />
              <Panel title="How your directions have changed" aside={<span className="text-ink-faint">Newest first</span>}>
                <AsyncPanel state={history} rows={2}>
                  {(rows) => rows.length === 0 ? <p className="text-sm text-ink-soft">Changes will appear here as your picture evolves.</p> : (
                    <ol className="relative ml-2 space-y-3 border-l border-line pl-4">{rows.slice(0, 12).map((h, i) => (
                      <li key={i} className="relative flex flex-wrap items-center justify-between gap-2 text-sm">
                        <span className={cn("absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full ring-2 ring-card", h.role === "primary" ? "bg-career" : h.role === "secondary" ? "bg-career/60" : "bg-ink/30")} aria-hidden />
                        <span><strong>{h.career}</strong> <span className="text-ink-soft">became {h.role === "emerging" ? "an emerging interest" : `a ${h.role} direction`}</span></span>
                        <span className="flex items-center gap-2"><Chip tone={h.role === "primary" ? "career" : "neutral"}>{CONFIDENCE_LABEL[h.level] ?? humanize(h.level)}</Chip><span className="text-xs text-ink-faint">{formatDate(h.at)}</span></span>
                      </li>
                    ))}</ol>
                  )}
                </AsyncPanel>
              </Panel>
            </div>
          </div>
        )}
    </div>
  );
}
