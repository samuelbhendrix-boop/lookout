import Link from "next/link";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { ourCompany } from "@/lib/us";
import { canonicalCarrier } from "@/lib/marketdata/events";
import { HOSPITALS, systemOf } from "@/lib/marketdata/networks";

export const dynamic = "force-dynamic";
export const metadata = { title: "Hospitals" };

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** One hospital at a time: what each carrier pays it relative to the others, from the hospital's own published price file. */
export default async function HospitalsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const session = (await getSession())!;
  const sp = await searchParams;
  const files = await db.hospitalFile.findMany({ where: { status: "ok", rows: { gt: 0 } }, select: { hospital: true, state: true, lastUpdated: true, url: true }, orderBy: { hospital: "asc" } });
  const names = [...new Map(files.map((f) => [f.hospital, f])).values()];
  const h = names.find((f) => f.hospital === sp.h) ?? null;

  if (!h) {
    const byState = new Map<string, typeof names>();
    for (const f of names) (byState.get(f.state ?? "Other") ?? byState.set(f.state ?? "Other", []).get(f.state ?? "Other")!).push(f);
    return (
      <div className="max-w-5xl space-y-6">
        <div><h1 className="h1">Hospitals</h1><p className="max-w-3xl text-sm text-stone-500">Pick a hospital to see what each carrier pays it compared with the others. {names.length} hospitals have a price file on the site.</p></div>
        {[...byState.entries()].sort((a, b) => b[1].length - a[1].length).map(([st, list]) => (
          <section key={st} className="space-y-2">
            <h2 className="text-lg font-semibold tracking-tight">{st} <span className="text-sm font-normal text-stone-400">{list.length}</span></h2>
            <div className="card grid gap-x-6 gap-y-1 p-4 text-sm sm:grid-cols-2 lg:grid-cols-3">{list.map((f) => <Link key={f.hospital} href={`/hospitals?h=${encodeURIComponent(f.hospital)}`} className="truncate hover:underline">{f.hospital}</Link>)}</div>
          </section>
        ))}
      </div>
    );
  }

  const [rows, us, events, codes] = await Promise.all([
    db.$queryRaw<Array<{ carrier: string; codes: number; idx: number; lo: number; hi: number }>>`
      WITH r AS (SELECT carrier, "codeType", code, percentile_cont(0.5) WITHIN GROUP (ORDER BY dollar) AS d FROM "HospitalRate" WHERE hospital = ${h.hospital} AND carrier IS NOT NULL AND dollar > 0 GROUP BY 1, 2, 3),
           m AS (SELECT "codeType", code, percentile_cont(0.5) WITHIN GROUP (ORDER BY d) AS md FROM r GROUP BY 1, 2 HAVING count(*) >= 3)
      SELECT r.carrier, count(*)::int AS codes, (percentile_cont(0.5) WITHIN GROUP (ORDER BY r.d / m.md))::float AS idx, (percentile_cont(0.25) WITHIN GROUP (ORDER BY r.d / m.md))::float AS lo, (percentile_cont(0.75) WITHIN GROUP (ORDER BY r.d / m.md))::float AS hi
      FROM r JOIN m USING ("codeType", code) WHERE m.md > 0 GROUP BY 1 HAVING count(*) >= 5 ORDER BY idx`,
    ourCompany(session.workspaceId),
    db.marketEvent.findMany({ where: { title: { contains: h.hospital.split(/[,(]/)[0].trim().slice(0, 40), mode: "insensitive" } }, select: { title: true, occurredAt: true, url: true }, orderBy: { occurredAt: "desc" }, take: 8 }),
    db.hospitalRate.groupBy({ by: ["codeType"], where: { hospital: h.hospital, dollar: { gt: 0 } }, _count: { _all: true } }),
  ]);
  const usName = us ? canonicalCarrier(us.name) ?? us.name : null;
  const dir = HOSPITALS.find((x) => norm(x.name) === norm(h.hospital)) ?? HOSPITALS.find((x) => x.state === h.state && (norm(x.name).includes(norm(h.hospital)) || norm(h.hospital).includes(norm(x.name)))) ?? null;
  const system = systemOf(h.hospital);
  const max = Math.min(3, Math.max(1.3, ...rows.map((r) => r.hi))) * 1.05;
  const at = (v: number) => `${Math.min(100, (100 * v) / max)}%`;
  const mine = usName ? rows.find((r) => r.carrier === usName) : null;
  const rank = mine ? rows.findIndex((r) => r.carrier === mine.carrier) + 1 : 0;

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <p className="text-xs"><Link href="/hospitals" className="text-stone-500 underline">All hospitals</Link></p>
        <h1 className="h1">{h.hospital}</h1>
        <p className="text-sm text-stone-500">{[dir ? `${dir.city}, ${dir.state}` : h.state, dir?.type, system ? `part of ${system}` : null, dir?.stars ? `${dir.stars}-star CMS rating` : null, dir ? (dir.er ? "emergency department" : "no emergency department") : null].filter(Boolean).join(" · ")}</p>
      </div>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold tracking-tight">What each carrier pays here</h2>
        <p className="max-w-3xl text-xs text-stone-500">From the hospital&apos;s own price file{h.lastUpdated ? `, last updated ${h.lastUpdated}` : ""}. For each common service, each carrier&apos;s price is divided by the middle price across carriers at this hospital; the figure is the carrier&apos;s typical result. 1.00 is the middle, lower is cheaper. The line shows the middle half of its services.</p>
        {mine && <p className="text-sm">{us!.name} pays <b>{mine.idx.toFixed(2)}×</b> the middle price here, {rank === 1 ? "the lowest" : rank === rows.length ? "the highest" : `${rank} of ${rows.length} from the lowest`}.</p>}
        {rows.length ? (
          <div className="card divide-y divide-stone-100 text-sm">
            {rows.map((r) => (
              <div key={r.carrier} className={`grid grid-cols-[minmax(0,260px)_1fr_auto] items-center gap-4 px-4 py-2 ${r.carrier === usName ? "bg-stone-50" : ""}`}>
                <span className="truncate font-medium">{r.carrier}{r.carrier === usName && <span className="ml-2 rounded bg-stone-900 px-1.5 py-0.5 text-[10px] font-medium text-white">Us</span>}</span>
                <span className="relative h-4 overflow-hidden"><span className="absolute inset-y-0 w-px bg-stone-300" style={{ left: at(1) }} /><span className="absolute top-1/2 h-0.5 -translate-y-1/2 bg-stone-300" style={{ left: at(r.lo), width: `${Math.max(0.5, Math.min(100, (100 * Math.min(r.hi, max)) / max) - Math.min(100, (100 * r.lo) / max))}%` }} /><span className={`absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full ${r.carrier === usName ? "bg-ink" : "bg-accent"}`} style={{ left: at(r.idx) }} /></span>
                <span className="whitespace-nowrap tabular-nums">{r.idx.toFixed(2)}× <span className="text-xs text-stone-500">· {r.codes} services</span></span>
              </div>
            ))}
          </div>
        ) : <div className="card p-6 text-sm text-stone-500">This hospital&apos;s file doesn&apos;t name enough recognised carriers on the same services to compare them.</div>}
        <p className="text-xs text-stone-500">{codes.map((c) => `${c._count._all.toLocaleString()} ${c.codeType} prices`).join(", ")} read from the file. <a href={h.url} target="_blank" rel="noreferrer" className="underline">The hospital&apos;s file</a> · <Link href="/rates" className="underline">Compare hospitals</Link></p>
      </section>

      {events.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold tracking-tight">Recent changes that name it</h2>
          <ul className="card divide-y divide-stone-100 text-sm">{events.map((e, i) => <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-4 px-4 py-2"><span>{e.url ? <Link href={e.url} className="hover:underline">{e.title}</Link> : e.title}</span><span className="text-xs text-stone-500">{e.occurredAt.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</span></li>)}</ul>
        </section>
      )}
    </div>
  );
}
