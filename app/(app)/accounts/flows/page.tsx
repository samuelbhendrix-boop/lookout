import Link from "next/link";
import { getSession } from "@/lib/auth";
import { ourCompany } from "@/lib/us";
import { NE_STATES } from "@/lib/marketdata/products";
import { accountFlows, pairs, SIZES, type SizeKey } from "@/lib/marketdata/flows";
import { canonicalCarrier } from "@/lib/marketdata/events";
import { DataAsOf } from "@/components/DataAsOf";

export const dynamic = "force-dynamic";
export const metadata = { title: "Wins and losses" };

const n = (v: number) => v.toLocaleString();
const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)}%` : "—");

/** Wins and losses: which carriers employer accounts leave, and where they go. */
export default async function FlowsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const session = (await getSession())!;
  const sp = await searchParams;
  const state = NE_STATES.includes(sp.state ?? "") ? sp.state! : null;
  const size: SizeKey = sp.size && sp.size in SIZES ? (sp.size as SizeKey) : "all";
  const year = /^\d{4}$/.test(sp.year ?? "") ? Number(sp.year) : null;
  const [{ carriers, moves, years, total }, us] = await Promise.all([accountFlows({ state, year, size }), ourCompany(session.workspaceId)]);
  const usName = us ? canonicalCarrier(us.name) ?? us.name : null;
  const mine = usName ? carriers.find((c) => c.carrier === usName) ?? null : null;
  const focus = sp.c && carriers.some((c) => c.carrier === sp.c) ? sp.c : mine?.carrier ?? carriers[0]?.carrier ?? null;
  const focusRow = carriers.find((c) => c.carrier === focus) ?? null;
  const p = focus ? pairs(moves, focus) : { lostTo: [], wonFrom: [] };
  const qs = (o: Record<string, string | null>) => { const q = new URLSearchParams(); for (const [k, v] of Object.entries({ state, size: size === "all" ? null : size, year: year ? String(year) : null, c: sp.c ?? null, ...o })) if (v) q.set(k, v); const s = q.toString(); return `/accounts/flows${s ? `?${s}` : ""}`; };
  const chip = (on: boolean) => `rounded-full px-2.5 py-1 ${on ? "bg-stone-900 text-white" : "bg-stone-100 hover:bg-stone-200"}`;
  const top = carriers.slice(0, 8).map((c) => c.carrier);
  const cell = (from: string, to: string) => moves.filter((m) => m.from === from && m.to === to).length;
  const maxCell = Math.max(1, ...top.flatMap((a) => top.map((b) => (a === b ? 0 : cell(a, b)))));
  const shown = focus ? moves.filter((m) => m.from === focus || m.to === focus) : moves;
  const span = year ? `${year - 1} to ${year}` : years.length ? `${years[0] - 1} to ${years.at(-1)}` : "";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h1">Wins and losses</h1>
        <DataAsOf datasets={["dol_5500"]} />
        <p className="max-w-3xl text-sm text-stone-500">
          Employer accounts that changed medical carrier from one year&apos;s filing to the next: who lost them and who won them. From Form 5500 filings, so it covers fully insured plans with about 100 or more
          participants. A move to self-funding is not counted as a loss. {total.start ? <>Across these filters {pct(total.lost, total.start)} of accounts changed carrier in a year.</> : null}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <Link href={qs({ state: null })} className={chip(!state)}>New England</Link>
        {NE_STATES.map((s) => <Link key={s} href={qs({ state: s })} className={chip(state === s)}>{s}</Link>)}
        <span className="mx-1 text-stone-300">|</span>
        <Link href={qs({ year: null })} className={chip(!year)}>All years</Link>
        {years.map((y) => <Link key={y} href={qs({ year: String(y) })} className={chip(year === y)}>{y}</Link>)}
        <span className="mx-1 text-stone-300">|</span>
        {(Object.keys(SIZES) as SizeKey[]).map((k) => <Link key={k} href={qs({ size: k === "all" ? null : k })} className={chip(size === k)}>{SIZES[k]}</Link>)}
      </div>

      {!carriers.length ? <div className="card p-6 text-sm text-stone-500">No account changes in the filings for these filters.</div> : <>
        {focusRow && (
          <section className="space-y-3">
            <h2 className="text-lg font-semibold tracking-tight">{focusRow.carrier}{focusRow.carrier === usName ? " (you)" : ""} · {span}</h2>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="card p-4"><p className="text-xs text-stone-500">Accounts lost</p><p className="mt-1 text-2xl font-semibold tabular-nums">{n(focusRow.lost)}</p><p className="text-xs text-stone-500">{pct(focusRow.lost, focusRow.start)} of {n(focusRow.start)} account-years</p></div>
              <div className="card p-4"><p className="text-xs text-stone-500">Accounts won</p><p className="mt-1 text-2xl font-semibold tabular-nums">{n(focusRow.won)}</p><p className="text-xs text-stone-500">from other carriers</p></div>
              <div className="card p-4"><p className="text-xs text-stone-500">Net accounts</p><p className={`mt-1 text-2xl font-semibold tabular-nums ${focusRow.won - focusRow.lost < 0 ? "text-red-700" : "text-emerald-700"}`}>{focusRow.won - focusRow.lost > 0 ? "+" : ""}{n(focusRow.won - focusRow.lost)}</p><p className="text-xs text-stone-500">won minus lost</p></div>
              <div className="card p-4"><p className="text-xs text-stone-500">Net participants</p><p className={`mt-1 text-2xl font-semibold tabular-nums ${focusRow.livesWon - focusRow.livesLost < 0 ? "text-red-700" : "text-emerald-700"}`}>{focusRow.livesWon - focusRow.livesLost > 0 ? "+" : ""}{n(focusRow.livesWon - focusRow.livesLost)}</p><p className="text-xs text-stone-500">+{n(focusRow.livesWon)} won, −{n(focusRow.livesLost)} lost</p></div>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {([["Lost to", p.lostTo, focusRow.lost], ["Won from", p.wonFrom, focusRow.won]] as const).map(([title, rows, tot]) => (
                <div key={title} className="card p-4">
                  <p className="text-sm font-semibold">{title}</p>
                  {rows.length ? (
                    <ul className="mt-2 space-y-1.5 text-sm">
                      {rows.slice(0, 8).map((r) => (
                        <li key={r.name} className="grid grid-cols-[1fr_auto] items-center gap-3">
                          <div><div className="flex justify-between gap-2"><span className="truncate">{r.name}</span><span className="tabular-nums text-stone-500">{r.n} · {n(r.lives)} participants</span></div><div className="mt-0.5 h-1 rounded-full bg-stone-100"><div className={`h-1 rounded-full ${title === "Lost to" ? "bg-red-500" : "bg-emerald-600"}`} style={{ width: `${Math.max(3, (100 * r.n) / (tot || 1))}%` }} /></div></div>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="mt-2 text-sm text-stone-500">None in these filings.</p>}
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="space-y-2">
          <h2 className="text-lg font-semibold tracking-tight">Every carrier</h2>
          <p className="text-xs text-stone-500">Click a carrier to see who it loses to and wins from. &ldquo;Lost per year&rdquo; is the share of its accounts that had a different carrier the next year.</p>
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-stone-200 text-left text-xs text-stone-500"><tr><th className="px-4 py-2 font-medium">Carrier</th><th className="px-3 py-2 text-right font-medium">Account-years</th><th className="px-3 py-2 text-right font-medium">Lost</th><th className="px-3 py-2 text-right font-medium">Lost per year</th><th className="px-3 py-2 text-right font-medium">Won</th><th className="px-3 py-2 text-right font-medium">Net accounts</th><th className="px-4 py-2 text-right font-medium">Net participants</th></tr></thead>
              <tbody className="divide-y divide-stone-100">
                {carriers.map((c) => (
                  <tr key={c.carrier} className={c.carrier === focus ? "bg-stone-50" : ""}>
                    <td className="px-4 py-2"><Link href={qs({ c: c.carrier })} className="font-medium hover:underline">{c.carrier}</Link>{c.carrier === usName && <span className="ml-2 rounded bg-stone-900 px-1.5 py-0.5 text-[10px] font-medium text-white">Us</span>}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-stone-500">{n(c.start)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{n(c.lost)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{pct(c.lost, c.start)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{n(c.won)}</td>
                    <td className={`px-3 py-2 text-right tabular-nums ${c.won - c.lost < 0 ? "text-red-700" : c.won - c.lost > 0 ? "text-emerald-700" : ""}`}>{c.won - c.lost > 0 ? "+" : ""}{n(c.won - c.lost)}</td>
                    <td className={`px-4 py-2 text-right tabular-nums ${c.livesWon - c.livesLost < 0 ? "text-red-700" : c.livesWon - c.livesLost > 0 ? "text-emerald-700" : ""}`}>{c.livesWon - c.livesLost > 0 ? "+" : ""}{n(c.livesWon - c.livesLost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {top.length > 2 && (
          <section className="space-y-2">
            <h2 className="text-lg font-semibold tracking-tight">Who takes from whom</h2>
            <p className="text-xs text-stone-500">Accounts that moved from the carrier on the left to the carrier across the top, for the eight carriers with the most accounts. Darker means more.</p>
            <div className="card overflow-x-auto p-3">
              <table className="text-xs" data-static>
                <thead><tr><th className="px-2 py-1 text-left font-medium text-stone-500">From ↓ · To →</th>{top.map((t) => <th key={t} className="w-20 px-1 py-1 text-center align-bottom font-medium text-stone-600">{t.replace(/ \(.*\)| Health Plan| of Massachusetts| Health Care/g, "").slice(0, 18)}</th>)}</tr></thead>
                <tbody>
                  {top.map((a) => (
                    <tr key={a}><td className="whitespace-nowrap px-2 py-1 font-medium">{a.replace(/ \(.*\)/g, "").slice(0, 34)}</td>
                      {top.map((b) => { const v = a === b ? null : cell(a, b); return <td key={b} className="px-1 py-1 text-center tabular-nums" style={v ? { background: `rgba(242,163,58,${0.12 + 0.78 * (v / maxCell)})` } : undefined}>{v == null ? <span className="text-stone-300">·</span> : v || <span className="text-stone-300">0</span>}</td>; })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        <section className="space-y-2">
          <h2 className="text-lg font-semibold tracking-tight">Accounts that moved{focus ? ` · ${focus}` : ""}</h2>
          <p className="text-xs text-stone-500">Largest first, up to 200. The year is the plan year in which the new carrier first appears.</p>
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-stone-200 text-left text-xs text-stone-500"><tr><th className="px-4 py-2 font-medium">Employer</th><th className="px-3 py-2 font-medium">Year</th><th className="px-3 py-2 font-medium">From</th><th className="px-3 py-2 font-medium">To</th><th className="px-4 py-2 text-right font-medium">Participants</th></tr></thead>
              <tbody className="divide-y divide-stone-100">
                {shown.slice(0, 200).map((m, i) => (
                  <tr key={i}>
                    <td className="px-4 py-2"><Link href={`/employers?q=${encodeURIComponent(m.sponsor)}`} className="font-medium hover:underline">{m.sponsor}</Link><div className="text-xs text-stone-500">{m.city ? `${m.city}, ` : ""}{m.state}</div></td>
                    <td className="px-3 py-2 tabular-nums">{m.year}</td>
                    <td className={`px-3 py-2 ${m.from === focus ? "font-medium text-red-700" : ""}`}>{m.from}</td>
                    <td className={`px-3 py-2 ${m.to === focus ? "font-medium text-emerald-700" : ""}`}>{m.to}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{n(m.lives)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </>}
    </div>
  );
}
