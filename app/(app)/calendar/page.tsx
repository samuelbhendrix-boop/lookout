import Link from "next/link";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { accountsInPlay } from "@/lib/marketdata/inplay";
import { REFRESH_DAYS } from "@/lib/marketdata/datasets";
import { competitorsOf } from "@/lib/homecharts";
import { aiBriefing, monthLabel, plain } from "@/lib/aibriefing";
import { Timeline } from "@/components/Timeline";

export const dynamic = "force-dynamic";
export const metadata = { title: "Calendar" };

type Item = { at: Date; type: "renewal" | "rates" | "data" | "briefing"; title: string; sub?: string; href?: string; weight?: number };
const TYPES: Record<Item["type"], { label: string; tone: string }> = {
  renewal: { label: "Renewal", tone: "bg-accent text-ink" },
  rates: { label: "Rates take effect", tone: "bg-ink text-white" },
  data: { label: "Data refresh", tone: "bg-stone-200 text-stone-700" },
  briefing: { label: "AI briefing", tone: "bg-stone-200 text-stone-700" },
};
const DATA_LABEL: Record<string, string> = { urrt: "ACA rate filings (CMS)", mlr: "Loss-ratio filings (CMS)", dol_5500: "Form 5500 filings (DOL)", qhp: "Exchange plan files (CMS)", ma_chia: "MA enrollment databook (CHIA)", rates: "Carrier price files", tic: "Carrier price-file indexes", hptx: "Hospital price files", mrfx: "Carrier price files (extended)" };

/** What is coming, by date: large renewals at competitors, filed rates taking effect, data refreshes and the next briefing. */
export default async function CalendarPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const session = (await getSession())!;
  const sp = await searchParams;
  const only = sp.t && sp.t in TYPES ? (sp.t as Item["type"]) : null;
  const now = new Date(), today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const horizon = new Date(today.getTime() + 210 * 864e5);
  const [{ match }, play, rates, imports, brief] = await Promise.all([
    competitorsOf(session.workspaceId),
    accountsInPlay(session.workspaceId, { days: 180, scope: "competitors" }),
    db.$queryRaw<Array<{ company: string; state: string; d: Date; w: number | null; plans: number }>>`
      SELECT company, state, "effectiveDate" AS d, (SUM("rateChange" * GREATEST(enrollment, 1)) / NULLIF(SUM(CASE WHEN "rateChange" IS NOT NULL THEN GREATEST(enrollment, 1) END), 0))::float AS w, COUNT(*)::int AS plans
      FROM "RatePlan" WHERE "effectiveDate" >= ${today} AND "effectiveDate" <= ${horizon} GROUP BY company, state, "effectiveDate"`,
    db.dataImport.findMany({ where: { status: "done", finishedAt: { not: null } }, select: { dataset: true, finishedAt: true } }),
    aiBriefing(),
  ]);
  const items: Item[] = [];
  for (const r of play.rows.filter((x) => x.score >= 2 && (x.persons ?? x.participants ?? 0) >= 250).sort((a, b) => (b.persons ?? b.participants ?? 0) - (a.persons ?? a.participants ?? 0)).slice(0, 50))
    items.push({ at: r.renewal, type: "renewal", title: `${r.sponsor} renews with ${r.carrier}`, sub: `${(r.persons ?? r.participants ?? 0).toLocaleString()} covered · score ${r.score} · ${r.state}`, href: `/employers?q=${encodeURIComponent(r.sponsor)}`, weight: r.persons ?? r.participants ?? 0 });
  // One line per competitor and date, naming the states.
  const byKey = new Map<string, { name: string; d: Date; plans: number; states: Map<string, { w: number; e: number }> }>();
  for (const r of rates) {
    const c = match(r.company); if (!c) continue;
    const k = `${c.id}|${r.d.toISOString().slice(0, 10)}`;
    const x = byKey.get(k) ?? byKey.set(k, { name: c.name, d: r.d, plans: 0, states: new Map() }).get(k)!;
    x.plans += r.plans;
    const st = x.states.get(r.state) ?? x.states.set(r.state, { w: 0, e: 0 }).get(r.state)!;
    if (r.w != null) { st.w += r.w * r.plans; st.e += r.plans; }
  }
  for (const x of byKey.values()) items.push({ at: x.d, type: "rates", title: `${x.name}: filed rates take effect`, sub: `${[...x.states.entries()].map(([st, v]) => `${st}${v.e ? ` ${v.w / v.e > 0 ? "+" : ""}${((100 * v.w) / v.e).toFixed(1)}%` : ""}`).join(" · ")} · ${x.plans} plans`, href: "/market", weight: x.plans });
  // Data refreshes that fall on the same day are one line.
  const refresh = new Map<string, { d: Date; names: string[] }>();
  const nextBy = new Map<string, Date>();
  for (const i of imports) { const due = new Date(i.finishedAt!.getTime() + REFRESH_DAYS * 864e5); const cur = nextBy.get(i.dataset); if (!cur || due < cur) nextBy.set(i.dataset, due); }
  for (const [ds, due0] of nextBy) { if (!DATA_LABEL[ds]) continue; const due = due0 < today ? today : due0; if (due > horizon) continue; const k = due.toISOString().slice(0, 10); (refresh.get(k) ?? refresh.set(k, { d: due, names: [] }).get(k)!).names.push(DATA_LABEL[ds]); }
  for (const x of refresh.values()) items.push({ at: x.d, type: "data", title: `Data refresh: ${x.names.length} ${x.names.length === 1 ? "source" : "sources"}`, sub: `${x.names.join(" · ")}. Loaded again if the publisher has a newer file.`, href: "/status" });
  const firstNext = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  items.push({ at: firstNext, type: "briefing", title: "Next AI briefing is drafted for review", sub: "Published once each section has been reviewed", href: "/ai-watch" });

  const shown = items.filter((i) => (!only || i.type === only) && i.at >= today && i.at <= horizon).sort((a, b) => a.at.getTime() - b.at.getTime());
  const months = new Map<string, Item[]>();
  for (const i of shown) { const k = i.at.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }); (months.get(k) ?? months.set(k, []).get(k)!).push(i); }
  const chip = (on: boolean) => `rounded-full px-2.5 py-1 ${on ? "bg-stone-900 text-white" : "bg-stone-100 hover:bg-stone-200"}`;
  const watch = brief ? [...brief.issue.outlook.watchNext.map((x) => plain(x.text)), ...brief.issue.regulation.filter((r) => /20(2[6-9])/.test(r.effective ?? "") && !/not confirmed/i.test(r.effective ?? "")).map((r) => `${r.jurisdiction}: ${plain(r.item).split(". ")[0]}. Key date: ${r.effective}`)].slice(0, 8) : [];

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <h1 className="h1">Calendar</h1>
        <p className="max-w-3xl text-sm text-stone-500">The next seven months on one timeline: larger renewals at competitors (250 or more covered, score 2 or more), filed rates taking effect, data refreshes and the next briefing. Renewal dates are projected from the policy date in the last filing.</p>
      </div>
      <div className="flex flex-wrap gap-1.5 text-xs">
        <Link href="/calendar" className={chip(!only)}>Everything</Link>
        {(Object.keys(TYPES) as Item["type"][]).map((t) => <Link key={t} href={`/calendar?t=${t}`} className={chip(only === t)}>{TYPES[t].label}</Link>)}
      </div>
      {!shown.length ? <div className="card p-6 text-sm text-stone-500">Nothing dated in this window.</div>
        : <Timeline items={shown.map((i) => ({ at: i.at.toISOString(), type: i.type, title: i.title, sub: i.sub, href: i.href, weight: i.weight ?? 0 }))} from={today.toISOString()} to={horizon.toISOString()} />}
      {shown.length > 0 && (
        <details data-no-toc>
          <summary className="cursor-pointer text-sm font-medium text-stone-700 hover:text-stone-900">Show everything as a list ({shown.length})</summary>
          <div className="mt-4 space-y-6">
          {[...months.entries()].map(([m, list]) => (
            <section key={m} className="space-y-2">
              <h2 className="text-lg font-semibold tracking-tight">{m} <span className="text-sm font-normal text-stone-400">{list.length}</span></h2>
              <ul className="card divide-y divide-stone-100 text-sm">
                {list.map((i, k) => (
                  <li key={k} className="grid grid-cols-[64px_128px_1fr] items-baseline gap-3 px-4 py-2">
                    <span className="tabular-nums text-stone-500">{i.at.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}</span>
                    <span><span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${TYPES[i.type].tone}`}>{TYPES[i.type].label}</span></span>
                    <span>{i.href ? <Link href={i.href} className="font-medium hover:underline">{i.title}</Link> : <span className="font-medium">{i.title}</span>}{i.sub && <span className="block text-xs text-stone-500">{i.sub}</span>}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          </div>
        </details>
      )}
      {watch.length > 0 && !only && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold tracking-tight">Dates to watch from the AI briefing</h2>
          <p className="text-xs text-stone-500">From the {monthLabel(brief!.month)} issue. These are in the briefing&apos;s own words and are not placed on the calendar above. <Link href="/ai-watch" className="underline">Open the briefing</Link></p>
          <ul className="card list-disc space-y-1.5 py-3 pl-9 pr-4 text-sm">{watch.map((w, i) => <li key={i}>{w}</li>)}</ul>
        </section>
      )}
    </div>
  );
}
