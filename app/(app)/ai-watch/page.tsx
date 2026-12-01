import Link from "next/link";
import { db } from "@/lib/db";
import { getSession, hasRole } from "@/lib/auth";
import { JURISDICTIONS, PAUSED_SECTIONS, STAGES, aiBriefing, aiDraft, isBuildingBriefing, linkName, monthLabel, plain, reviewSections, type AiIssue, type ModelReview } from "@/lib/aibriefing";
import { PublishDraft, ReviewButton } from "@/components/BriefingReview";
import { RebuildBriefing } from "@/components/RebuildBriefing";
import { CopyText } from "@/components/CopyText";

export const dynamic = "force-dynamic";
export const metadata = { title: "AI briefing" };

type Sig = AiIssue["signals"][number];
const ACTION: Record<Sig["action"], string> = { act: "bg-ink text-white", pilot: "bg-accent text-ink", watch: "bg-stone-200 text-stone-700" };
const STREAM: Record<Sig["stream"], string> = { competitor: "Competitor", regulation: "Regulation", capability: "Capability", vendor: "Vendor" };
const STATE: Record<(typeof JURISDICTIONS)[number], string> = { MA: "Massachusetts", NH: "New Hampshire", RI: "Rhode Island", ME: "Maine", Federal: "Federal and national" };
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return "source"; } };
function Badge({ a }: { a: Sig["action"] }) { return <span className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${ACTION[a]}`}>{a}</span>; }
function Src({ url, name }: { url: string; name?: string | null }) { return <a href={url} target="_blank" rel="noreferrer" title={url} className="whitespace-nowrap text-xs text-stone-500 underline decoration-stone-300 hover:text-stone-900">{(name || host(url)).slice(0, 40)}</a>; }
/** Text with its footnotes: each [[n]] marker becomes a small raised number linking to the source list at the foot of the page. */
function T({ t, dark }: { t?: string | null; dark?: boolean }) {
  if (!t) return null;
  const parts = t.split(/(\[\[\d+\]\])/);
  return <>{parts.map((x, i) => { const m = /^\[\[(\d+)\]\]$/.exec(x); return m ? <sup key={i} className="ml-0.5"><a href={`#fn-${m[1]}`} className={`rounded px-0.5 text-[10px] font-medium no-underline hover:bg-accent-soft hover:text-ink ${dark ? "text-stone-300" : "text-stone-500"}`}>{m[1]}</a></sup> : <span key={i}>{x}</span>; })}</>;
}
/** The links a statement rests on, as small source chips after it (issues written before footnotes). */
function Cites({ urls, refs }: { urls?: string[]; refs?: Record<string, string> }) {
  if (!urls?.length) return null;
  return <span className="ml-1 inline-flex flex-wrap gap-x-1.5 align-baseline">{urls.map((u) => <a key={u} href={u} target="_blank" rel="noreferrer" title={u} className="whitespace-nowrap rounded bg-stone-100 px-1.5 py-0.5 text-[11px] font-normal text-stone-600 hover:bg-stone-200 hover:text-stone-900">{linkName(refs, u).slice(0, 32)}</a>)}</span>;
}
function H({ children, sub }: { children: React.ReactNode; sub?: React.ReactNode }) { return <div><h2 className="text-lg font-semibold tracking-tight">{children}</h2>{sub && <p className="text-sm text-stone-500">{sub}</p>}</div>; }

const DECISION = { accept: "Accepted", modify: "Changed differently", reject: "Rejected" } as const;
/** In a draft: what the second model said about a section, what the third changed, and the owner's sign-off button. */
function Check({ id, month, done, mr, className = "" }: { id: string; month: string; done: boolean; mr?: ModelReview | null; className?: string }) {
  const sec = mr?.sections.find((x) => x.section === id), issues = (mr?.issues ?? []).filter((x) => x.section === id);
  const changed = issues.filter((x) => x.applied).length, stuck = issues.filter((x) => x.decision && x.decision !== "reject" && !x.applied).length;
  return (
    <div className={`flex flex-wrap items-start justify-between gap-3 rounded-lg border border-accent bg-accent-soft p-3 text-sm text-ink ${className}`}>
      <div className="min-w-0 flex-1">
        <p>
          {id === "so-what" && !mr?.sections.some((x) => x.section === "so-what") ? "Written by the first model after the check on this draft. No second model has read this box." : !mr?.reviewer ? "The second-model check did not run for this draft, so this section is the writer's text unchecked." : <><b>Second model {sec?.verdict === "disagree" ? "disagrees" : "agrees"}.</b> {sec?.note}</>}
          {issues.length > 0 && <> {issues.length} {issues.length === 1 ? "point" : "points"} raised, {changed} changed by the third model{stuck ? `, ${stuck} accepted but not applied: fix by rewriting or check by hand` : ""}.</>}
        </p>
        {issues.length > 0 && (
          <details className="mt-1.5">
            <summary className="cursor-pointer text-xs font-medium underline">Show what was questioned</summary>
            <ul className="mt-2 space-y-2.5 text-xs leading-relaxed">
              {issues.map((x, i) => (
                <li key={i} className="border-l-2 border-accent pl-2.5">
                  <div className="text-stone-600">&ldquo;{plain(x.quote)}&rdquo;</div>
                  <div><b>Second model ({x.severity}):</b> {x.problem}</div>
                  <div><b>Third model:</b> {x.decision ? `${DECISION[x.decision]}. ${x.reason ?? ""}` : "No decision recorded."}</div>
                  {x.applied && <div><b>Now reads:</b> {x.after ? plain(x.after) : "(removed)"}</div>}
                  {x.decision && x.decision !== "reject" && !x.applied && <div className="font-medium">The change could not be applied automatically. The original text is still in the draft.</div>}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
      <ReviewButton month={month} section={id} done={done} />
    </div>
  );
}

/** The monthly AI briefing: what changed in AI outside the company that should change what a commercial team does. */
export default async function AiBriefingPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const session = (await getSession())!;
  const admin = hasRole(session.role, "OWNER"); // only the workspace owner can rewrite, review and publish
  const [months, pub, draft] = await Promise.all([db.aiBriefing.findMany({ orderBy: { month: "desc" }, select: { month: true } }), aiBriefing(sp.m), admin ? aiDraft() : null]);
  // A draft is shown only to the owner, on request (or when nothing has been published yet). Everyone else sees the published issue.
  const viewDraft = !!draft && (sp.draft === "1" || !pub);
  const cur = viewDraft ? draft : pub;
  const reader = session.role === "BRIEFING"; // sees this page and nothing else
  const writing = isBuildingBriefing();
  if (!cur) {
    return (
      <div className="max-w-3xl space-y-4">
        <h1 className="h1">AI briefing</h1>
        <div className="card space-y-3 p-5 text-sm text-stone-600">
          <p>{writing ? "The first issue is being researched and written now. It takes several minutes; this page will show it when it's done." : "No issue has been published yet. The agent writes one each month on its own from the AI news it has screened and its own web research."}</p>
          <div className="flex flex-wrap items-center gap-3">{!reader && <Link href="/ai-watch/feed" className="underline">See all AI signals</Link>}{admin && <RebuildBriefing has={false} writing={writing} />}</div>
        </div>
      </div>
    );
  }
  const { issue: d, month } = cur;
  const need = viewDraft ? reviewSections(d) : [], okd = viewDraft ? draft!.approvals : {};
  const left = need.filter((x) => !okd[x.id]).length;
  const rv = (id: string, className?: string) => (viewDraft && need.some((x) => x.id === id) ? <Check id={id} month={month} done={!!okd[id]} mr={d.modelReview} className={className} /> : null);
  const day = (t: string | Date) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York" });
  const mr = d.modelReview, acted = (mr?.issues ?? []).filter((x) => x.applied).length;
  const fn = (d.footnotes?.length ?? 0) > 0;
  // Sources cited only by a section on hold are left off the list.
  const visible = { ...d, footnotes: null, modelReview: null, ...(PAUSED_SECTIONS.includes("bottom-line") ? { bottomLine: [] } : {}), ...(PAUSED_SECTIONS.includes("models") ? { modelGuide: [], modelNote: null } : {}), ...(PAUSED_SECTIONS.includes("ideas") ? { ideas: [] } : {}) };
  const shownNotes = new Set([...JSON.stringify(visible).matchAll(/\[\[(\d+)\]\]/g)].map((m) => Number(m[1])));
  const order: Sig["stream"][] = ["competitor", "regulation", "capability", "vendor"];
  const signals = d.signals.map((x, i) => ({ ...x, id: `s${i + 1}` })).sort((a, b) => order.indexOf(a.stream) - order.indexOf(b.stream));
  const at = (k: string) => signals.filter((x) => x.stage === k);
  const primary = STAGES.filter((x) => x.primary), support = STAGES.filter((x) => !x.primary);
  const busiest = [...STAGES].map((x) => ({ x, n: at(x.key).length })).sort((a, b) => b.n - a.n)[0];
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">AI briefing</p>
          <h1 className="h1">{monthLabel(month)}</h1>
          <p className="max-w-3xl text-sm text-stone-500">
            What changed in AI outside the company that should change what a commercial team does.{" "}
            {viewDraft ? <>This is a draft that only you can see. One AI model researched and wrote it on {day(cur.generatedAt)}, a second checked it against the sources and a third made the final edit. It is published only after you press &ldquo;I have reviewed this section&rdquo; on every section and then Publish.</>
              : d.humanReview ? <>How it works: one AI model researches and writes each issue, a second checks it against the sources, and a third makes the final edit. {d.humanReview.by} then reviewed every section and published it on {day(d.humanReview.at)}. Check the source before acting on anything here.</>
              : <>Researched and written by AI on {day(cur.generatedAt)}. This issue was published before human review was introduced and has not been reviewed by a person: check the source before acting on anything here.</>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {months.length > 1 && months.map((m) => <Link key={m.month} href={`/ai-watch?m=${m.month}`} className={`rounded-md px-2.5 py-1.5 ${m.month === month ? "bg-ink text-white" : "border border-stone-300 text-stone-700 hover:bg-stone-50"}`}>{monthLabel(m.month).replace(/ (\d{4})$/, " $1")}</Link>)}
          {admin && !viewDraft && month === months[0]?.month && !d.humanReview && !draft && <RebuildBriefing has writing={writing} month={month} mode="review" />}
          {admin && (viewDraft || month === months[0]?.month) && <RebuildBriefing has writing={writing} month={month} />}
        </div>
      </div>

      {admin && draft && !viewDraft && (
        <div className="card flex flex-wrap items-center justify-between gap-3 border-accent bg-accent-soft p-4 text-sm text-ink">
          <span>A draft of {monthLabel(draft.month)} is waiting for your review. Nobody else can see it until you publish it.</span>
          <Link href="/ai-watch?draft=1" className="btn text-sm">Review the draft</Link>
        </div>
      )}
      {viewDraft && (
        <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-ink px-4 py-3 text-sm text-white shadow">
          <div>
            <b className="text-accent">Draft, not published.</b> {need.length - left} of {need.length} sections reviewed.
            {mr?.reviewer ? <span className="text-stone-300"> Second model ({mr.reviewer}) raised {mr.issues.length} {mr.issues.length === 1 ? "point" : "points"}; third model ({mr.editor ?? "did not run"}) changed {acted}.{!mr.hadResearch && " The research notes had expired, so the check used the news list only."}</span> : <span className="text-stone-300"> The second-model check did not run.</span>}
            {mr?.summary && <div className="mt-0.5 text-xs text-stone-300">{mr.summary}</div>}
          </div>
          <div className="rounded-md bg-white px-2 py-1.5">{pub && <Link href="/ai-watch" className="mr-2 text-xs text-stone-600 underline">Back to the published issue</Link>}<PublishDraft month={month} ready={left === 0} left={left} /></div>
        </div>
      )}

      {/* So what: the memo-style top of the issue */}
      {d.soWhat && d.soWhat.points.length > 0 && (
        <section id="so-what" data-toc="So what" className="scroll-mt-6 rounded-xl bg-ink p-6 text-white md:p-7">
          {rv("so-what", "mb-4")}
          <p className="text-xs font-semibold uppercase tracking-wide text-accent">So what for {d.soWhat.for || "us"}</p>
          <p className="mt-2 max-w-4xl text-lg font-semibold leading-snug md:text-xl"><T t={d.soWhat.lead} dark /></p>
          <dl className="mt-5 grid gap-x-8 gap-y-4 md:grid-cols-2">
            {d.soWhat.points.map((x, i) => (
              <div key={i} className="border-t border-white/15 pt-3">
                <dt className="text-sm font-semibold text-accent">{x.who}</dt>
                <dd className="mt-1 text-sm leading-relaxed text-stone-200"><T t={x.text} dark /></dd>
              </div>
            ))}
          </dl>
          <p className="mt-5 text-xs text-stone-400">Reasoned from this issue and public facts about {d.soWhat.for || "the company"}. The agent knows nothing about internal plans or current practice.</p>
        </section>
      )}

      {/* Bottom line */}
      {d.bottomLine.length > 0 && !PAUSED_SECTIONS.includes("bottom-line") && (
        <section id="bottom-line" data-toc="Bottom line" className="scroll-mt-6 grid gap-4 md:grid-cols-3">
          {rv("bottom-line", "md:col-span-3")}
          {d.bottomLine.slice(0, 3).map((b, i) => (
            <div key={i} className="card p-5">
              <div className="mb-2 flex h-7 w-7 items-center justify-center rounded-full bg-accent text-sm font-semibold text-ink">{i + 1}</div>
              <h2 className="font-semibold leading-snug"><T t={b.title} /></h2>
              <p className="mt-1.5 text-sm leading-relaxed text-stone-700"><T t={b.text} />{!fn && <Cites urls={b.sourceUrls} refs={d.refs} />}</p>
            </div>
          ))}
        </section>
      )}

      {/* Value chain */}
      <section id="value-chain" data-toc="Value chain" className="scroll-mt-6 space-y-3">
        <H sub={`${d.cleared} signals cleared the filter from about ${d.reviewed} stories and pages reviewed.${busiest.n > 1 ? ` Most land on ${busiest.x.label.toLowerCase()}.` : ""}`}>Signals by value-chain stage</H>
        <div className="card overflow-x-auto p-4">
          <div className="grid min-w-[760px] grid-cols-5 gap-2">
            {primary.map((st, i) => {
              const xs = at(st.key);
              return (
                <div key={st.key} className="flex flex-col gap-2">
                  <div style={{ clipPath: `polygon(0 0, calc(100% - 14px) 0, 100% 50%, calc(100% - 14px) 100%, 0 100%${i ? ", 14px 50%" : ""})` }} className={`-mr-3 flex h-[68px] flex-col justify-center pr-5 ${i ? "pl-6" : "rounded-l-md pl-3"} ${xs.length ? "bg-ink text-white" : "bg-stone-200 text-stone-600"}`}><div className="text-sm font-semibold leading-tight">{st.label}</div><div className="text-xs opacity-80">{xs.length} {xs.length === 1 ? "signal" : "signals"}</div></div>
                  {xs.map((x) => <a key={x.id} href={`#${x.id}`} className="block rounded-md border border-stone-200 p-2.5 hover:border-stone-400"><Badge a={x.action} /><div className="mt-1 text-sm leading-snug">{plain(x.short)}</div></a>)}
                  {!xs.length && <div className="rounded-md border border-dashed border-stone-200 p-2.5 text-xs text-stone-400">No signals this month</div>}
                </div>
              );
            })}
          </div>
          <div className="mt-4 min-w-[760px] border-t border-stone-100 pt-3">
            <div className="mb-2 text-xs font-semibold text-stone-500">Support activities</div>
            <div className="grid grid-cols-3 gap-2">
              {support.map((st) => { const xs = at(st.key); return (
                <div key={st.key} className="text-sm"><span className="font-medium">{st.label}</span> <span className="text-stone-500">({xs.length})</span>
                  {xs.map((x) => <a key={x.id} href={`#${x.id}`} className="mt-1 flex items-start gap-2 hover:underline"><Badge a={x.action} /><span className="leading-snug">{plain(x.short)}</span></a>)}
                </div>); })}
            </div>
          </div>
          <p className="mt-3 text-xs text-stone-500">A blank stage may mean nothing happened, or that this month&apos;s research didn&apos;t reach it.</p>
        </div>
      </section>

      {/* Signal log */}
      <section id="signal-log" data-toc="Signal log" className="scroll-mt-6 space-y-3">
        <H sub="Each one with what it means for a regional commercial carrier, how soon it matters and what to do.">Signal log</H>
        {rv("signal-log")}
        <div className="card overflow-x-auto">
          <table data-static className="w-full min-w-[820px] text-sm">
            <thead><tr className="border-b border-stone-200 text-left text-xs text-stone-500"><th className="px-4 py-2.5 font-medium">Stream</th><th className="px-4 py-2.5 font-medium">Signal</th><th className="px-4 py-2.5 font-medium">So what for us</th><th className="px-4 py-2.5 font-medium">Horizon</th><th className="px-4 py-2.5 font-medium">Action</th></tr></thead>
            <tbody className="divide-y divide-stone-100">
              {signals.map((x) => (
                <tr key={x.id} id={x.id} className="scroll-mt-4 align-top target:bg-accent-soft">
                  <td className="px-4 py-3 text-xs font-medium text-stone-600">{STREAM[x.stream]}</td>
                  <td className="w-[34%] px-4 py-3"><div><T t={x.signal} /></div><div className="mt-1 flex flex-wrap gap-x-2 text-xs text-stone-500">{x.date && <span>{x.date}</span>}<Src url={x.sourceUrl} name={x.sourceName || linkName(d.refs, x.sourceUrl)} /></div></td>
                  <td className="w-[34%] px-4 py-3 text-stone-700"><T t={x.soWhat} /></td>
                  <td className="whitespace-nowrap px-4 py-3 text-stone-600">{x.horizon === "now" ? "Now" : x.horizon}</td>
                  <td className="px-4 py-3"><Badge a={x.action} />{x.actionNote && <div className="mt-1 text-xs text-stone-600">{plain(x.actionNote)}</div>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {d.leftOut && <p className="text-xs text-stone-500">Left out: <T t={d.leftOut} /></p>}
      </section>

      {d.partial && <div className="card border-accent bg-accent-soft p-4 text-sm text-ink">This issue is incomplete: the regulation tracker, wasn&apos;t written because the AI service stopped accepting requests partway through. They will be added automatically from the research already done, or an admin can use “Rewrite this issue”.</div>}

      {/* Regulation */}
      {!d.partial && <section id="regulation" data-toc="Regulation" className="scroll-mt-6 space-y-3">
        <H sub="Rules, bills, bulletins and enforcement on AI that touch commercial health insurance, in our four states first.">Regulation</H>
        {rv("regulation")}
        <div className="card divide-y divide-stone-100">
          {JURISDICTIONS.map((j) => {
            const rows = d.regulation.filter((r) => r.jurisdiction === j);
            return (
              <div key={j} className="flex flex-wrap gap-x-6 gap-y-2 p-4">
                <div className="w-40 shrink-0 text-sm font-semibold">{STATE[j]}</div>
                <div className="min-w-0 flex-1 basis-96 space-y-3">
                  {rows.map((r, i) => (
                    <div key={i} className="text-sm">
                      <div><T t={r.item} /></div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-600"><span className="rounded bg-stone-100 px-1.5 py-0.5 font-medium">{plain(r.status)}</span>{r.effective && <span>Key date: {plain(r.effective)}</span>}{r.touches && <span>Touches: {plain(r.touches)}</span>}<Src url={r.sourceUrl} name={r.sourceName || linkName(d.refs, r.sourceUrl)} /></div>
                    </div>
                  ))}
                  {!rows.length && <p className="text-sm text-stone-400">Nothing sourced this month. That means the research found no page to cite, not that there are no rules.</p>}
                </div>
              </div>
            );
          })}
        </div>
      </section>}

      {/* Models */}
      {!d.partial && !PAUSED_SECTIONS.includes("models") && <section id="models" data-toc="Models in Copilot" className="scroll-mt-6 space-y-3">
        <H sub={d.modelNote ? <><T t={d.modelNote} />{!fn && <Cites urls={d.modelNoteSources} refs={d.refs} />}</> : undefined}>Which model for which job, in Copilot</H>
        {rv("models")}
        {d.modelGuide.length > 0 && (
          <div className="card overflow-x-auto">
            <table data-static className="w-full min-w-[640px] text-sm">
              <thead><tr className="border-b border-stone-200 text-left text-xs text-stone-500"><th className="px-4 py-2.5 font-medium">Job</th><th className="px-4 py-2.5 font-medium">Pick</th><th className="px-4 py-2.5 font-medium">Why</th></tr></thead>
              <tbody className="divide-y divide-stone-100">{d.modelGuide.map((g, i) => <tr key={i} className="align-top"><td className="px-4 py-3">{plain(g.job)}</td><td className="whitespace-nowrap px-4 py-3 font-semibold">{plain(g.pick)}</td><td className="px-4 py-3 text-stone-700"><T t={g.why} />{!fn && <Cites urls={g.sourceUrls} refs={d.refs} />}</td></tr>)}</tbody>
            </table>
          </div>
        )}
      </section>}

      {/* Ideas */}
      {d.ideas.length > 0 && !PAUSED_SECTIONS.includes("ideas") && (
        <section id="ideas" data-toc="Ideas to try" className="scroll-mt-6 space-y-3">
          <H sub="Use only public information or your own non-member documents, and follow your company's rules on what can go into Copilot.">Ideas to try in Copilot</H>
          {rv("ideas")}
          <div className="grid gap-4 md:grid-cols-2">
            {d.ideas.map((x, i) => (
              <div key={i} className="card flex flex-col gap-2 p-5">
                <div className="flex flex-wrap items-center gap-2 text-xs"><span className="rounded bg-accent-soft px-2 py-0.5 font-medium text-ink">{plain(x.role)}</span><span className="text-stone-500">{x.effort[0].toUpperCase() + x.effort.slice(1)} effort</span></div>
                <h3 className="font-semibold leading-snug">{plain(x.title)}</h3>
                <p className="text-sm text-stone-700"><T t={x.what} />{!fn && <Cites urls={x.sourceUrls} refs={d.refs} />}</p>
                <div className="rounded-md bg-stone-50 p-3"><div className="mb-1 flex items-center justify-between text-xs font-semibold text-stone-500">Starter prompt<CopyText text={plain(x.prompt)} /></div><p className="whitespace-pre-wrap text-sm text-stone-800">{plain(x.prompt)}</p></div>
                {x.caution && <p className="text-xs text-stone-500">Caution: <T t={x.caution} /></p>}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Builders */}
      {d.builders.length > 0 && (
        <section id="builders" data-toc="What builders say" className="scroll-mt-6 space-y-3">
          <H sub="From the AI podcasts tracked this month. These are what people said, including predictions and opinions, not established facts.">What the builders are saying</H>
          {rv("builders")}
          <div className="card divide-y divide-stone-100">
            {d.builders.map((b, i) => (
              <div key={i} className="p-4 text-sm">
                <p className="text-stone-800"><T t={b.point} /></p>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-500">{b.kind && <span className="rounded bg-stone-100 px-1.5 py-0.5 font-medium text-stone-700">{b.kind}</span>}{b.speaker && <span>{b.speaker}</span>}<a href={b.link} target="_blank" rel="noreferrer" className="underline decoration-stone-300 hover:text-stone-900">{[b.show, b.episode].filter(Boolean).join(": ").slice(0, 90) || linkName(d.refs, b.link)}</a></div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Outlook */}
      <section id="outlook" data-toc="Outlook" className="scroll-mt-6 space-y-3">
        <H sub="How the picture moved this month, not just what happened.">What changed in the outlook</H>
        {rv("outlook")}
        <div className="grid gap-4 md:grid-cols-2">
          {([["Upgraded", d.outlook.upgraded], ["Unchanged", d.outlook.unchanged], ["Downgraded", d.outlook.downgraded]] as const).filter(([, t]) => t?.text).map(([k, t]) => <div key={k} className="card p-5"><h3 className="text-xs font-semibold uppercase tracking-wide text-stone-500">{k}</h3><p className="mt-1.5 text-sm text-stone-700"><T t={t!.text} />{!fn && <Cites urls={t!.sourceUrls} refs={d.refs} />}</p></div>)}
          {d.outlook.watchNext.length > 0 && <div className="card p-5"><h3 className="text-xs font-semibold uppercase tracking-wide text-stone-500">Watch next month</h3><ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-stone-700">{d.outlook.watchNext.map((w, i) => <li key={i}><T t={w.text} />{!fn && <Cites urls={w.sourceUrls} refs={d.refs} />}</li>)}</ul></div>}
        </div>
      </section>

      {fn && (
        <section id="sources" data-toc="Sources" className="scroll-mt-6 space-y-3">
          <H sub="Each raised number in the briefing points here.">Sources</H>
          <ol className="card grid gap-x-8 gap-y-1.5 p-5 text-sm md:grid-cols-2">
            {d.footnotes!.filter((f) => shownNotes.has(f.n)).map((f) => <li key={f.n} id={`fn-${f.n}`} className="flex scroll-mt-4 gap-2 rounded target:bg-accent-soft"><span className="w-6 shrink-0 text-right tabular-nums text-stone-500">{f.n}.</span><a href={f.url} target="_blank" rel="noreferrer" title={f.url} className="min-w-0 break-words underline decoration-stone-300 hover:text-stone-900">{f.name || linkName(d.refs, f.url)}<span className="text-stone-400"> · {host(f.url)}</span></a></li>)}
          </ol>
        </section>
      )}

      <p className="border-t border-stone-200 pt-4 text-xs text-stone-500">How this is built: the site screens AI news every few hours; once a month an agent ({cur.model}) researches {d.coverage.length ? d.coverage.join(", ").toLowerCase() : "each topic"} on the web, read {d.sources} pages{d.podcasts ? ` and ${d.podcasts} logged podcast claims` : ""}, and writes this issue.{mr?.reviewer ? ` A second model (${mr.reviewer}) then checked it against the same material and raised ${mr.issues.length} ${mr.issues.length === 1 ? "point" : "points"}; a third (${mr.editor ?? "not run"}) decided each one and changed the text in ${acted} ${acted === 1 ? "place" : "places"}.` : ""}{d.humanReview ? ` ${d.humanReview.by} reviewed each section before it was published.` : ""} Sentences that state a fact carry a footnote to the page they rest on; sentences without one are the agent&apos;s own reading. Any link that didn&apos;t come from a real search result, the news feed or the podcast log is removed before publishing, along with any signal or rule that rested on it{d.dropped ? ` (${d.dropped} removed this month)` : ""}. It knows nothing about internal plans or pilots.{!reader && <> <Link href="/ai-watch/feed" className="underline">See all AI signals</Link>.</>}</p>
    </div>
  );
}
