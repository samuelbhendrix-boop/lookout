import Link from "next/link";
import { getSession } from "@/lib/auth";
import { CompanyLogo } from "@/components/CompanyLogo";
import { CompetitorTabs } from "@/components/CompetitorTabs";
import { PrintButton } from "@/components/PrintButton";
import { competitorsOf, filedRateChanges, networkPosition, rankCompetitors } from "@/lib/homecharts";
import { footprint } from "@/lib/marketdata/footprint";
import { accountFlows } from "@/lib/marketdata/flows";
import { canonicalCarrier } from "@/lib/marketdata/events";
import { storedStrategies } from "@/lib/strategy";
import { ourCompany } from "@/lib/us";

export const dynamic = "force-dynamic";
export const metadata = { title: "Battlecards" };

const k = (v: number) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e4 ? `${Math.round(v / 1e3)}K` : Math.round(v).toLocaleString());
const pc = (v: number | null | undefined, d = 1) => (v == null ? "—" : `${(v * 100).toFixed(d)}%`);
function Block({ title, children }: { title: string; children: React.ReactNode }) { return <section className="break-inside-avoid space-y-1.5"><h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">{title}</h2>{children}</section>; }
function Points({ items }: { items: string[] }) { return <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed">{items.map((x, i) => <li key={i}>{x}</li>)}</ul>; }

/** Battlecards: one page per competitor that a seller can read before a meeting, assembled from what the site already holds. */
export default async function BattlecardsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const session = (await getSession())!;
  const sp = await searchParams;
  const [{ comps, match }, order, us] = await Promise.all([competitorsOf(session.workspaceId), rankCompetitors(session.workspaceId), ourCompany(session.workspaceId)]);
  const list = order.map((id) => comps.find((c) => c.id === id)!).filter((c) => c && c.id !== us?.id);
  const c = list.find((x) => x.id === sp.c) ?? list[0] ?? null;
  if (!c) return <div className="space-y-4"><CompetitorTabs view="battlecards" sub="One page per competitor for a seller to read before a meeting." /><div className="card p-6 text-sm text-stone-500">Add competitors first.</div></div>;

  const [reads, fp, filedMA, net, flows] = await Promise.all([storedStrategies([c.id]), footprint(session.workspaceId), filedRateChanges(match, "MA"), networkPosition(match), accountFlows({})]);
  const read = reads.get(c.id), s = read && read !== "thin" ? read : null;
  const row = fp.rows.find((r) => r.id === c.id), mine = us ? fp.rows.find((r) => r.id === us.id) : null;
  const filed = filedMA.rows.find((r) => r.competitorId === c.id), filedUs = us ? filedMA.rows.find((r) => r.competitorId === us.id) : null;
  const fy = filedMA.years.at(-1), last = (r?: { values: Array<number | null> } | null) => r?.values.at(-1) ?? null;
  const pos = net.position.find((p) => p.competitorId === c.id), posUs = us ? net.position.find((p) => p.competitorId === us.id) : null;
  const name = canonicalCarrier(c.name) ?? c.name, usName = us ? canonicalCarrier(us.name) ?? us.name : null;
  const fl = flows.carriers.find((x) => x.carrier === name);
  const tookFromUs = usName ? flows.moves.filter((m) => m.from === usName && m.to === name) : [], weTook = usName ? flows.moves.filter((m) => m.to === usName && m.from === name) : [];
  const span = flows.years.length ? `${flows.years[0] - 1}–${flows.years.at(-1)}` : "";
  const states = row ? Object.keys(row.cells) : [];

  return (
    <div className="space-y-5">
      <div className="print:hidden"><CompetitorTabs view="battlecards" sub="One page per competitor for a seller to read before a meeting. Assembled from the strategy read, filings, price files and account history already on the site; nothing here is written fresh."><PrintButton /></CompetitorTabs></div>
      <div className="flex flex-wrap gap-1.5 text-xs print:hidden">
        {list.map((x) => <Link key={x.id} href={`/competitors/battlecards?c=${x.id}`} className={`rounded-full px-2.5 py-1 ${x.id === c.id ? "bg-stone-900 text-white" : "bg-stone-100 hover:bg-stone-200"}`}>{x.name}</Link>)}
      </div>

      <article className="card max-w-4xl space-y-5 p-6 print:border-0 print:p-0 print:shadow-none">
        <header className="border-b border-stone-200 pb-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">Battlecard{us ? ` · ${us.name} vs` : ""}</p>
          <p className="mt-1 flex items-center gap-2 text-2xl font-semibold tracking-tight"><CompanyLogo id={c.id} name={c.name} size={24} />{c.name}</p>
          {s ? <p className="mt-2 text-base leading-snug">{s.headline}</p> : <p className="mt-2 text-sm text-stone-500">No strategy read has been written for this competitor yet, so this card shows numbers only. <Link href={`/competitors/strategy?c=${c.id}`} className="underline print:hidden">Open its strategy page</Link></p>}
        </header>

        <Block title="The numbers">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <div className="rounded-lg bg-stone-50 p-3"><p className="text-xs text-stone-500">Insured members, New England{fp.year ? ` ${fp.year}` : ""}</p><p className="mt-1 text-xl font-semibold tabular-nums">{row?.lives ? k(row.lives) : "—"}</p><p className="text-xs text-stone-500">{row?.lives ? <>{pc(row.share)} share{row.growth != null ? `, ${row.growth > 0 ? "+" : ""}${Math.round(row.growth * 100)}% in a year` : ""}</> : "none filed"}{mine?.lives ? ` · you ${k(mine.lives)}` : ""}</p></div>
            <div className="rounded-lg bg-stone-50 p-3"><p className="text-xs text-stone-500">Filed rate change, MA{fy ? ` ${fy}` : ""}</p><p className="mt-1 text-xl font-semibold tabular-nums">{last(filed) != null ? `${last(filed)! > 0 ? "+" : ""}${pc(last(filed))}` : "—"}</p><p className="text-xs text-stone-500">individual and small group{last(filedUs) != null ? ` · you ${last(filedUs)! > 0 ? "+" : ""}${pc(last(filedUs))}` : ""}</p></div>
            <div className="rounded-lg bg-stone-50 p-3"><p className="text-xs text-stone-500">Hospital prices</p><p className="mt-1 text-xl font-semibold tabular-nums">{pos ? `${pos.median.toFixed(2)}× Medicare` : "—"}</p><p className="text-xs text-stone-500">{pos ? `median across ${pos.hospitals} hospitals` : "no rate file read"}{posUs ? ` · you ${posUs.median.toFixed(2)}×` : ""}</p></div>
            <div className="rounded-lg bg-stone-50 p-3"><p className="text-xs text-stone-500">Accounts lost per year</p><p className="mt-1 text-xl font-semibold tabular-nums">{fl && fl.start >= 20 ? pc(fl.lost / fl.start) : "—"}</p><p className="text-xs text-stone-500">{fl ? `won ${fl.won}, lost ${fl.lost}, ${span}` : "too few filings"}</p></div>
          </div>
          {usName && (tookFromUs.length > 0 || weTook.length > 0) && <p className="text-sm">Head to head, {span}: {c.name} took <b>{tookFromUs.length}</b> {tookFromUs.length === 1 ? "account" : "accounts"} from {us!.name} ({tookFromUs.reduce((t, m) => t + m.lives, 0).toLocaleString()} participants); {us!.name} took <b>{weTook.length}</b> from them ({weTook.reduce((t, m) => t + m.lives, 0).toLocaleString()}). <Link href={`/accounts/flows?c=${encodeURIComponent(name)}`} className="underline print:hidden">See the accounts</Link></p>}
          {states.length > 0 && <p className="text-xs text-stone-500">Insured business filed in: {states.join(", ")}.</p>}
        </Block>

        {s && <>
          {s.versusUs.length > 0 && <Block title={`How they compare with ${us?.name ?? "us"}`}><Points items={s.versusUs} /></Block>}
          <div className="grid gap-5 md:grid-cols-2">
            {s.productStrategy.length > 0 && <Block title="What they are selling"><Points items={s.productStrategy} /></Block>}
            {s.whereTheyPlay.length > 0 && <Block title="Where they play"><Points items={s.whereTheyPlay} /></Block>}
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            {s.pricing && <Block title="Price"><p className="text-sm leading-relaxed">{s.pricing}</p></Block>}
            {(s.distribution || s.partners) && <Block title="How they sell"><p className="text-sm leading-relaxed">{[s.distribution, s.partners].filter(Boolean).join(" ")}</p></Block>}
          </div>
          {s.ai.length > 0 && <Block title="AI: what they claim and plan"><Points items={s.ai} /></Block>}
          {s.recentMoves.length > 0 && <Block title="Recent moves"><Points items={s.recentMoves} /></Block>}
          {s.watch.length > 0 && <Block title="Watch for"><Points items={s.watch} /></Block>}
        </>}

        <footer className="border-t border-stone-200 pt-3 text-xs text-stone-500">
          Public information only: CMS loss-ratio and rate filings, carrier price files, Form 5500 filings and the carrier&apos;s own website.
          {s ? ` The written sections are an AI read of that evidence (${s.confidence} confidence), written ${new Date(s.generatedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}; check a claim on the competitor's pages before using it with a customer.` : ""} Printed {new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}.
        </footer>
      </article>
    </div>
  );
}
