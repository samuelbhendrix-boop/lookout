import Link from "next/link";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { NAV_PAGES } from "@/lib/nav";

export const dynamic = "force-dynamic";
export const metadata = { title: "Search" };

type Hit = { title: string; sub?: string; href: string };
function Group({ title, hits, more }: { title: string; hits: Hit[]; more?: string }) {
  if (!hits.length) return null;
  return (
    <section className="space-y-1.5">
      <h2 className="text-sm font-semibold tracking-tight">{title} <span className="font-normal text-stone-400">{hits.length}{more ? "+" : ""}</span></h2>
      <ul className="card divide-y divide-stone-100 text-sm">
        {hits.map((h, i) => <li key={i}><Link href={h.href} className="flex flex-wrap items-baseline justify-between gap-x-4 px-4 py-2 hover:bg-stone-50"><span className="font-medium">{h.title}</span>{h.sub && <span className="text-xs text-stone-500">{h.sub}</span>}</Link></li>)}
      </ul>
    </section>
  );
}

/** One box for everything on the site: competitors, employers, hospitals, news, market changes, state filings and pages. */
export default async function SearchPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const session = (await getSession())!;
  const q = ((await searchParams).q ?? "").trim().slice(0, 80);
  const like = { contains: q, mode: "insensitive" as const };
  const ok = q.length >= 2;
  const [comps, employers, hospitals, news, events, filings] = ok ? await Promise.all([
    db.competitor.findMany({ where: { workspaceId: session.workspaceId, OR: [{ name: like }, { aliases: { has: q.toLowerCase() } }] }, select: { id: true, name: true, tier: true }, take: 8 }),
    db.employerPlan.findMany({ where: { sponsor: like }, select: { sponsor: true, city: true, state: true, participants: true, planYearBegin: true }, orderBy: { planYearBegin: "desc" }, distinct: ["ein"], take: 10 }),
    db.hospitalFile.findMany({ where: { hospital: like, status: "ok" }, select: { hospital: true, state: true }, distinct: ["hospital"], take: 8 }),
    db.signal.findMany({ where: { workspaceId: session.workspaceId, duplicateOfId: null, status: { not: "ARCHIVED" }, title: like }, select: { id: true, title: true, publishedAt: true, createdAt: true, competitor: { select: { name: true } } }, orderBy: { createdAt: "desc" }, take: 10 }),
    db.marketEvent.findMany({ where: { title: like }, select: { title: true, url: true, occurredAt: true, kind: true }, orderBy: { occurredAt: "desc" }, take: 10 }),
    db.serffFiling.findMany({ where: { OR: [{ productName: like }, { company: like }, { tracking: like }] }, select: { tracking: true, company: true, productName: true, state: true, planYear: true }, orderBy: { submitted: "desc" }, take: 8 }),
  ]) : [[], [], [], [], [], []];
  const pages = ok ? NAV_PAGES.filter((p) => p.label.toLowerCase().includes(q.toLowerCase())).slice(0, 6) : [];
  const day = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  const total = comps.length + employers.length + hospitals.length + news.length + events.length + filings.length + pages.length;

  return (
    <div className="max-w-4xl space-y-5">
      <div>
        <h1 className="h1">Search</h1>
        <form action="/search" className="mt-2 flex gap-2"><input name="q" defaultValue={q} autoFocus placeholder="A competitor, employer, hospital, filing or headline" className="input w-full max-w-xl" /><button className="btn text-sm">Search</button></form>
      </div>
      {!ok ? <p className="text-sm text-stone-500">Type at least two characters. Search looks at names and titles, not the full text of documents.</p>
        : !total ? <p className="text-sm text-stone-500">Nothing found for &ldquo;{q}&rdquo;. Search matches names and titles as typed, so try a shorter word.</p>
        : <>
          <Group title="Pages" hits={pages.map((p) => ({ title: p.label, sub: p.group, href: p.href }))} />
          <Group title="Competitors" hits={comps.map((c) => ({ title: c.name, sub: `Tier ${c.tier}`, href: `/competitors/${c.id}` }))} />
          <Group title="Employers" hits={employers.map((e) => ({ title: e.sponsor, sub: `${e.city ? `${e.city}, ` : ""}${e.state}${e.participants ? ` · ${e.participants.toLocaleString()} participants` : ""}`, href: `/employers?q=${encodeURIComponent(e.sponsor)}` }))} more={employers.length === 10 ? "+" : undefined} />
          <Group title="Hospitals" hits={hospitals.map((h) => ({ title: h.hospital, sub: h.state ?? undefined, href: `/hospitals?h=${encodeURIComponent(h.hospital)}` }))} />
          <Group title="News" hits={news.map((s) => ({ title: s.title, sub: `${s.competitor?.name ?? "Market"} · ${day(s.publishedAt ?? s.createdAt)}`, href: `/signals/${s.id}` }))} more={news.length === 10 ? "+" : undefined} />
          <Group title="Market changes" hits={events.map((e) => ({ title: e.title, sub: day(e.occurredAt), href: e.url ?? "/updates" }))} more={events.length === 10 ? "+" : undefined} />
          <Group title="State filings" hits={filings.map((f) => ({ title: f.productName || f.tracking, sub: [f.company, f.state, f.planYear].filter(Boolean).join(" · "), href: `/reports/filings?q=${encodeURIComponent(f.tracking)}` }))} />
        </>}
    </div>
  );
}
