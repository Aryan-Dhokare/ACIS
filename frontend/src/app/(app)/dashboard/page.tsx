"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, CheckCircle2, Clock, Compass, ExternalLink, Hammer, Target } from "lucide-react";
import { PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer, Tooltip } from "recharts";
import { ConfidencePips, NeedsAssessment, StageTracker } from "@/components/domain";
import { AsyncPanel, Panel } from "@/components/panels";
import { ButtonLink, Card, Chip, ErrorState, LoadingBlock, Notice } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { acis } from "@/lib/endpoints";
import { formatDate, humanize } from "@/lib/format";
import type { Roadmap } from "@/lib/types";
import { useAsync } from "@/lib/useAsync";

const DOMAIN_SHORT: Record<string, string> = {
  technology: "Tech",
  science: "Science",
  engineering: "Engineering",
  mathematics: "Maths",
  arts_design: "Design",
  business: "Business",
  healthcare: "Health",
  social_impact: "Social",
  writing_media: "Writing",
  law_governance: "Law",
};

const EVENT_DOT: Record<string, string> = {
  assessment: "bg-career",
  career: "bg-career",
  learning: "bg-learning",
  project: "bg-growth",
  achievement: "bg-growth",
  skill: "bg-growth",
  reflection: "bg-ink",
  journal: "bg-ink",
};

function greeting(name: string) {
  const h = new Date().getHours();
  return `${h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"}${name ? `, ${name.split(" ")[0]}` : ""}`;
}

export default function Dashboard() {
  const { user, profile } = useAuth();
  const portfolio = useAsync(() => acis.careers.portfolio(), []);
  const progress = useAsync(() => acis.growth.progress(), []);
  const roadmaps = useAsync(() => acis.roadmaps.list(), []);
  const myData = useAsync(() => acis.research.myData().catch(() => null), []);
  const recent = useAsync(() => acis.timeline({ limit: 3 }).catch(() => null), []);

  const primarySlug = portfolio.data?.primary?.slug ?? portfolio.data?.emerging?.[0]?.slug;
  const gap = useAsync(() => (primarySlug ? acis.careers.skillGap(primarySlug).catch(() => null) : Promise.resolve(null)), [primarySlug]);
  const exploring = portfolio.data ? !portfolio.data.recommendation_allowed : false;
  const ideas = useAsync(() => (exploring ? acis.growth.ideas({ max_difficulty: 1 }).catch(() => null) : Promise.resolve(null)), [exploring]);

  const activeRoadmap = roadmaps.data?.find((r) => r.active);
  const [roadmapDetail, setRoadmapDetail] = useState<Roadmap | null>(null);

  useEffect(() => {
    if (!activeRoadmap?.id) {
      setRoadmapDetail(null);
      return;
    }
    let live = true;
    acis.roadmaps.get(activeRoadmap.id).then((d) => live && setRoadmapDetail(d)).catch(() => live && setRoadmapDetail(null));
    return () => { live = false; };
  }, [activeRoadmap?.id]);

  const topDirection = portfolio.data?.primary ?? portfolio.data?.emerging?.[0] ?? null;
  const skillsList = gap.data?.skills ?? [];
  const skillsMet = skillsList.filter((s) => s.status === "met").length;
  const nextRoadmapItem = roadmapDetail?.items.find((i) => !i.effective_done) ?? null;

  const radarData = (() => {
    const raw = myData.data?.interests ?? [];
    if (!raw.length) return [];
    const latest = new Map<string, number>();
    for (const item of raw) latest.set(item.domain, item.level);
    return Object.entries(DOMAIN_SHORT).map(([domain, label]) => ({
      domain: label,
      full: humanize(domain),
      level: Math.round((latest.get(domain) ?? 0) * 100) / 100,
    }));
  })();
  const topInterests = [...radarData].sort((a, b) => b.level - a.level).filter((x) => x.level > 0).slice(0, 3);

  if (portfolio.error?.status === 409) {
    return (
      <div className="space-y-5">
        <header className="animate-fade-up">
          <p className="eyebrow mb-1">Overview</p>
          <h1 className="text-3xl font-semibold sm:text-4xl">{greeting(user?.full_name ?? "")}</h1>
        </header>
        <NeedsAssessment />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* 1. Compact welcome header */}
      <header className="flex flex-col gap-4 border-b border-line pb-5 animate-fade-up lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="eyebrow mb-1">Student overview</p>
          <h1 className="text-3xl font-semibold sm:text-4xl">{greeting(user?.full_name ?? "")}</h1>
        </div>
        {profile && <div className="w-full max-w-xl"><StageTracker stage={profile.stage} /></div>}
      </header>

      {(portfolio.error && portfolio.error.status !== 409) && <ErrorState error={portfolio.error} onRetry={portfolio.reload} />}

      {/* 2. 4 KPI cards */}
      <section aria-label="Key progress metrics" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="border-t-2 border-t-career p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-faint">Primary career</p>
          {portfolio.loading && !portfolio.data ? <LoadingBlock rows={1} /> : (
            <div className="mt-1.5 space-y-1.5">
              <p className="font-display text-xl font-semibold leading-snug">
                {portfolio.data?.primary ? portfolio.data.primary.career : portfolio.data?.emerging[0]?.career ?? "Not set yet"}
              </p>
              {topDirection && (
                <div className="flex items-center justify-between gap-2">
                  <ConfidencePips level={topDirection.confidence} />
                  <span className="text-xs text-ink-faint">{exploring ? "Explore stage" : `${topDirection.evidence_count} evidence`}</span>
                </div>
              )}
            </div>
          )}
        </Card>

        <Card className="border-t-2 border-t-growth p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-faint">Skills progress</p>
          {skillsList.length > 0 ? (
            <div className="mt-1.5 space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <p className="font-display text-2xl font-semibold leading-none">{skillsMet} <span className="text-sm font-normal text-ink-faint">/ {skillsList.length} met</span></p>
                <Link href="/skills" className="text-xs font-medium text-career hover:underline">Skills</Link>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-ink/10" role="progressbar" aria-label="Primary career skills met" aria-valuemin={0} aria-valuemax={skillsList.length} aria-valuenow={skillsMet}>
                <div className="h-full rounded-full bg-ok transition-[width] duration-500" style={{ width: `${Math.round((skillsMet / skillsList.length) * 100)}%` }} />
              </div>
              <p className="truncate text-xs text-ink-faint">For {gap.data?.career}</p>
            </div>
          ) : (
            <div className="mt-1.5">
              <p className="font-display text-2xl font-semibold leading-tight">{progress.data?.skills_tracked ?? 0}</p>
              <p className="text-xs text-ink-faint">Skills tracked</p>
            </div>
          )}
        </Card>

        <Card className="border-t-2 border-t-ok p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-faint">Completed projects</p>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <p className="font-display text-2xl font-semibold leading-none">{progress.data?.projects_completed ?? 0}</p>
            <Link href="/progress" className="text-xs font-medium text-growth-ink hover:underline">Progress</Link>
          </div>
          <p className="mt-2 text-xs text-ink-faint">
            {progress.data ? `${progress.data.projects_in_progress} in progress · ${progress.data.skills_tracked} skills` : "Projects & milestones"}
          </p>
        </Card>

        <Card className="border-t-2 border-t-learning p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-faint">Roadmap progress</p>
          {activeRoadmap ? (
            <div className="mt-1.5 space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <p className="font-display text-2xl font-semibold leading-none">{activeRoadmap.progress.percent}%</p>
                <Link href="/roadmap" className="text-xs font-medium text-learning-ink hover:underline">Roadmap</Link>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-ink/10" role="progressbar" aria-label="Active roadmap progress" aria-valuemin={0} aria-valuemax={activeRoadmap.progress.total} aria-valuenow={activeRoadmap.progress.done}>
                <div className="h-full rounded-full bg-learning transition-[width] duration-500" style={{ width: `${activeRoadmap.progress.percent}%` }} />
              </div>
              <p className="text-xs text-ink-faint">{activeRoadmap.progress.done} of {activeRoadmap.progress.total} steps done</p>
            </div>
          ) : (
            <div className="mt-1.5">
              <p className="font-display text-2xl font-semibold leading-tight">{exploring ? "Explore" : "0%"}</p>
              <p className="text-xs text-ink-faint">{exploring ? "Starts after Explore stage" : "No active roadmap yet"}</p>
            </div>
          )}
        </Card>
      </section>

      {/* 3. Career snapshot + 5. Interest profile radar */}
      <div className="grid gap-5 lg:grid-cols-12">
        <Panel
          title="Career snapshot"
          className="lg:col-span-7"
          aside={<Link href="/careers" className="inline-flex items-center gap-1 font-medium text-career hover:underline">Full analysis <ArrowRight className="h-3.5 w-3.5" aria-hidden /></Link>}
        >
          <AsyncPanel state={portfolio} rows={2} label="Loading career snapshot">
            {(p) => (
              <div className="space-y-3">
                {p.explore_message && <Notice tone="info">{p.explore_message}</Notice>}

                {p.recommendation_allowed ? (
                  <>
                    {p.primary ? (
                      <Link href="/careers" className="flex items-center justify-between gap-3 rounded-lg border border-career/30 bg-career-soft/50 px-4 py-3 transition-colors hover:border-career/60">
                        <div className="min-w-0">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-career-ink">Primary direction</span>
                          <p className="font-display text-xl font-semibold leading-snug">{p.primary.career}</p>
                        </div>
                        <ConfidencePips level={p.primary.confidence} />
                      </Link>
                    ) : (
                      <p className="rounded-md border border-dashed border-line px-4 py-3 text-sm text-ink-soft">No primary direction stands out yet. Add projects or reflections to sharpen the picture.</p>
                    )}

                    {p.secondary.length > 0 && (
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        {p.secondary.map((s) => (
                          <Link key={s.slug} href="/careers" className="flex items-center justify-between gap-2 rounded-md border border-line bg-card px-3.5 py-2.5 transition-colors hover:border-career/40">
                            <div className="min-w-0">
                              <span className="block text-[11px] font-semibold uppercase tracking-wider text-ink-faint">Secondary</span>
                              <p className="truncate font-display text-base font-semibold">{s.career}</p>
                            </div>
                            <ConfidencePips level={s.confidence} />
                          </Link>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {p.emerging.slice(0, 4).map((e) => (
                      <Link key={e.slug} href="/careers" className="flex items-center justify-between gap-2 rounded-md border border-line bg-card px-3.5 py-2.5 transition-colors hover:border-career/40">
                        <div className="min-w-0">
                          <span className="block text-[11px] font-semibold uppercase tracking-wider text-ink-faint">Worth exploring</span>
                          <p className="truncate font-display text-base font-semibold">{e.career}</p>
                        </div>
                        <ConfidencePips level={e.confidence} />
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            )}
          </AsyncPanel>
        </Panel>

        <Panel
          title="Interest profile"
          className="lg:col-span-5"
          aside={<span className="text-xs text-ink-faint">0 to 1 scale</span>}
        >
          {radarData.length > 0 ? (
            <div className="flex flex-col justify-between gap-2">
              <div className="h-52" role="img" aria-label="Interest profile radar chart across ten domains">
                <ResponsiveContainer width="100%" height="100%">
                  <RadarChart data={radarData} outerRadius="70%">
                    <PolarGrid stroke="#E4DDD0" />
                    <PolarAngleAxis dataKey="domain" tick={{ fontSize: 11, fill: "#47525E" }} />
                    <PolarRadiusAxis domain={[0, 1]} tickCount={3} tick={{ fontSize: 9, fill: "#6F7A86" }} axisLine={false} />
                    <Radar name="Interest" dataKey="level" stroke="#26418F" strokeWidth={2} fill="#26418F" fillOpacity={0.2} />
                    <Tooltip formatter={(val: unknown) => [Number(val).toFixed(2), "Interest"]} />
                  </RadarChart>
                </ResponsiveContainer>
              </div>
              {topInterests.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 border-t border-line pt-2.5">
                  <span className="text-xs text-ink-faint">Top:</span>
                  {topInterests.map((i) => <Chip key={i.domain} tone="career">{i.full}</Chip>)}
                </div>
              )}
            </div>
          ) : (
            <div className="flex h-44 flex-col justify-between rounded-md border border-dashed border-line p-4">
              <p className="text-sm text-ink-soft">Your interest radar appears here once assessment interests are recorded.</p>
              <ButtonLink href="/assessment" variant="secondary" className="self-start">Open assessment</ButtonLink>
            </div>
          )}
        </Panel>
      </div>

      {/* 4. Your next step + 6. Recent activity (latest 3) */}
      <div className="grid gap-5 lg:grid-cols-12">
        <Card as="section" className="flex flex-col justify-between border-career/30 bg-career-soft/30 p-5 lg:col-span-6">
          <div>
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Compass className="h-4 w-4 text-career" aria-hidden />
                <h2 className="text-lg font-semibold">Your next step</h2>
              </div>
              {activeRoadmap && <Chip tone="career">{activeRoadmap.career.name}</Chip>}
            </div>

            {exploring ? (
              ideas.data && ideas.data.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-ink-faint">Try a small experiment</p>
                  <p className="font-display text-xl font-semibold leading-snug">{ideas.data[0].title}</p>
                  <p className="text-sm text-ink-soft">{ideas.data[0].description}</p>
                </div>
              ) : (
                <p className="text-sm text-ink-soft">Explore stage is about trying small activities and noticing what energises you.</p>
              )
            ) : activeRoadmap ? (
              nextRoadmapItem ? (
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-faint">
                    {nextRoadmapItem.kind === "skill" ? <Target className="h-3.5 w-3.5 text-growth" aria-hidden />
                      : nextRoadmapItem.kind === "resource" ? <BookOpen className="h-3.5 w-3.5 text-learning" aria-hidden />
                      : <Hammer className="h-3.5 w-3.5 text-career" aria-hidden />}
                    <span>Next {nextRoadmapItem.kind} step</span>
                  </div>
                  <p className="font-display text-xl font-semibold leading-snug">{nextRoadmapItem.title}</p>
                  <p className="text-sm text-ink-soft">
                    {nextRoadmapItem.kind === "resource" && nextRoadmapItem.provider
                      ? `${nextRoadmapItem.provider} · ${activeRoadmap.title}`
                      : nextRoadmapItem.kind === "skill" && nextRoadmapItem.required_level !== undefined
                      ? `Current level ${nextRoadmapItem.current_level ?? 0} of ${nextRoadmapItem.required_level} · ${activeRoadmap.title}`
                      : activeRoadmap.title}
                  </p>
                </div>
              ) : roadmapDetail ? (
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-ok" aria-hidden />
                  <div>
                    <p className="font-display text-xl font-semibold">All steps complete</p>
                    <p className="mt-0.5 text-sm text-ink-soft">You finished every step in {activeRoadmap.title}. Ready to generate your next plan.</p>
                  </div>
                </div>
              ) : (
                <p className="font-display text-lg font-semibold">{activeRoadmap.title}</p>
              )
            ) : (
              <div className="space-y-1.5">
                <p className="font-display text-xl font-semibold">Build your learning roadmap</p>
                <p className="text-sm text-ink-soft">Turn your skill gaps into an ordered plan of skills, resources, and projects.</p>
              </div>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line/80 pt-3.5">
            {exploring ? (
              <ButtonLink href="/progress">Explore projects <ArrowRight className="h-4 w-4" aria-hidden /></ButtonLink>
            ) : activeRoadmap ? (
              <>
                <ButtonLink href="/roadmap">Continue roadmap <ArrowRight className="h-4 w-4" aria-hidden /></ButtonLink>
                {nextRoadmapItem?.kind === "resource" && nextRoadmapItem.url && (
                  <a href={nextRoadmapItem.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-semibold text-career hover:underline">
                    Open resource <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                  </a>
                )}
              </>
            ) : (
              <ButtonLink href="/roadmap">Build a roadmap <ArrowRight className="h-4 w-4" aria-hidden /></ButtonLink>
            )}
          </div>
        </Card>

        <Panel
          title="Recent activity"
          className="lg:col-span-6"
          aside={<Link href="/timeline" className="inline-flex items-center gap-1 font-medium text-career hover:underline"><Clock className="h-3.5 w-3.5" aria-hidden />Full timeline</Link>}
        >
          {recent.data && recent.data.events.length > 0 ? (
            <ol className="relative ml-2 space-y-3.5 border-l border-line pl-4">
              {recent.data.events.slice(0, 3).map((ev, idx) => (
                <li key={`${ev.at}-${idx}`} className="relative">
                  <span className={`absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full ring-2 ring-card ${EVENT_DOT[ev.type] ?? "bg-ink"}`} aria-hidden />
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-sm font-medium leading-snug">{ev.title}</p>
                    <span className="shrink-0 text-xs text-ink-faint">{formatDate(ev.at)}</span>
                  </div>
                  {ev.detail && <p className="mt-0.5 truncate text-xs text-ink-soft">{ev.detail}</p>}
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-ink-soft">Your latest assessments, projects, journals, and career updates will appear here.</p>
          )}
        </Panel>
      </div>
    </div>
  );
}
