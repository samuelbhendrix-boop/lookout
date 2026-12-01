import { redirect } from "next/navigation";
import { getSession, hasRole } from "@/lib/auth";
import { db } from "@/lib/db";
import { NAV_PAGES } from "@/lib/nav";

export const dynamic = "force-dynamic";
export const metadata = { title: "Usage" };

/** Which pages people open, for the workspace owner. Counts page opens, nothing about what was read or typed. */
export default async function UsagePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const session = (await getSession())!;
  if (!hasRole(session.role, "OWNER")) redirect("/settings");
  const days = [7, 30, 90].includes(Number((await searchParams).days)) ? Number((await searchParams).days) : 30;
  const since = new Date(Date.now() - days * 864e5);
  const where = { workspaceId: session.workspaceId, at: { gte: since } };
  const [byPath, byUser, total, first] = await Promise.all([
    db.pageView.groupBy({ by: ["path"], where, _count: { _all: true }, orderBy: { _count: { path: "desc" } }, take: 30 }),
    db.pageView.groupBy({ by: ["userId"], where, _count: { _all: true }, _max: { at: true }, orderBy: { _count: { userId: "desc" } } }),
    db.pageView.count({ where }),
    db.pageView.findFirst({ where: { workspaceId: session.workspaceId }, orderBy: { at: "asc" }, select: { at: true } }),
  ]);
  const users = await db.user.findMany({ where: { id: { in: byUser.map((u) => u.userId) } }, select: { id: true, name: true, email: true } });
  const roles = new Map((await db.membership.findMany({ where: { workspaceId: session.workspaceId }, select: { userId: true, role: true } })).map((m) => [m.userId, m.role]));
  const label = (p: string) => NAV_PAGES.find((n) => n.href === p)?.label ?? (p === "/home" ? "Home" : p);
  const max = byPath[0]?._count._all ?? 1;
  const opened = new Set(byPath.map((p) => p.path));
  const unused = NAV_PAGES.filter((n) => !opened.has(n.href) && n.group !== "Settings");
  const chip = (on: boolean) => `rounded-full px-2.5 py-1 ${on ? "bg-stone-900 text-white" : "bg-stone-100 hover:bg-stone-200"}`;
  const day = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="h1">Usage</h1>
        <p className="max-w-3xl text-sm text-stone-500">Which pages people open. Only you, as the workspace owner, can see this. It counts page opens; it does not record what anyone read, searched for or asked. {first ? `Counting began ${day(first.at)}.` : "Nothing has been counted yet."}</p>
      </div>
      <div className="flex gap-1.5 text-xs">{[7, 30, 90].map((d) => <a key={d} href={`/settings/usage?days=${d}`} className={chip(days === d)}>Last {d} days</a>)}</div>
      {!total ? <div className="card p-6 text-sm text-stone-500">No page opens in this period.</div> : <>
        <section className="space-y-2">
          <h2 className="text-lg font-semibold tracking-tight">Pages <span className="text-sm font-normal text-stone-400">{total.toLocaleString()} opens</span></h2>
          <div className="card divide-y divide-stone-100 text-sm">
            {byPath.map((p) => (
              <div key={p.path} className="grid grid-cols-[minmax(0,280px)_1fr_auto] items-center gap-4 px-4 py-1.5">
                <span className="truncate" title={p.path}>{label(p.path)}</span>
                <span className="h-1.5 rounded-full bg-stone-100"><span className="block h-1.5 rounded-full bg-accent" style={{ width: `${Math.max(2, (100 * p._count._all) / max)}%` }} /></span>
                <span className="tabular-nums text-stone-600">{p._count._all.toLocaleString()}</span>
              </div>
            ))}
          </div>
        </section>
        <section className="space-y-2">
          <h2 className="text-lg font-semibold tracking-tight">People</h2>
          <div className="card overflow-x-auto">
            <table className="w-full text-sm" data-static>
              <thead className="border-b border-stone-200 text-left text-xs text-stone-500"><tr><th className="px-4 py-2 font-medium">Person</th><th className="px-3 py-2 font-medium">Role</th><th className="px-3 py-2 text-right font-medium">Page opens</th><th className="px-4 py-2 text-right font-medium">Last seen</th></tr></thead>
              <tbody className="divide-y divide-stone-100">{byUser.map((u) => { const x = users.find((y) => y.id === u.userId); return <tr key={u.userId}><td className="px-4 py-2">{x?.name || x?.email || "Removed user"}</td><td className="px-3 py-2 text-stone-500">{roles.get(u.userId) === "BRIEFING" ? "briefing reader" : (roles.get(u.userId) ?? "—").toLowerCase()}</td><td className="px-3 py-2 text-right tabular-nums">{u._count._all.toLocaleString()}</td><td className="px-4 py-2 text-right text-stone-500">{u._max.at ? day(u._max.at) : "—"}</td></tr>; })}</tbody>
            </table>
          </div>
        </section>
        {unused.length > 0 && (
          <section className="space-y-2">
            <h2 className="text-lg font-semibold tracking-tight">Not opened in this period</h2>
            <p className="card p-4 text-sm text-stone-600">{unused.map((n) => n.label).join(" · ")}</p>
          </section>
        )}
      </>}
    </div>
  );
}
