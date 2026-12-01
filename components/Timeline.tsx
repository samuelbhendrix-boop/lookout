"use client";
import Link from "next/link";
import { useMemo, useState } from "react";

export type TimelineItem = { at: string; type: "renewal" | "rates" | "data" | "briefing"; title: string; sub?: string; href?: string; weight: number };
const LANES: Array<{ type: TimelineItem["type"]; label: string; unit: string; dot: string; text: string }> = [
  { type: "renewal", label: "Renewals at competitors", unit: "covered", dot: "bg-accent border-accent", text: "text-ink" },
  { type: "rates", label: "Filed rates take effect", unit: "plans", dot: "bg-ink border-ink", text: "text-white" },
  { type: "data", label: "Data refreshes", unit: "", dot: "bg-stone-300 border-stone-300", text: "text-stone-700" },
  { type: "briefing", label: "AI briefing", unit: "", dot: "bg-white border-ink", text: "text-ink" },
];
const DAY = 864e5;
const fmt = (d: Date, o: Intl.DateTimeFormatOptions) => d.toLocaleDateString("en-US", { timeZone: "UTC", ...o });

/**
 * The calendar as a timeline: one row per kind of event, one bubble per date (bigger = more people or plans), months
 * across the top. Click a bubble for that date's events, or a month for everything in it.
 */
export function Timeline({ items, from, to }: { items: TimelineItem[]; from: string; to: string }) {
  const t0 = new Date(from).getTime(), t1 = new Date(to).getTime(), span = t1 - t0;
  const x = (t: number) => `${Math.max(0, Math.min(100, (100 * (t - t0)) / span))}%`;
  const lanes = LANES.filter((l) => items.some((i) => i.type === l.type));
  // One bubble per lane and date.
  const groups = useMemo(() => {
    const m = new Map<string, { key: string; type: TimelineItem["type"]; t: number; items: TimelineItem[]; weight: number }>();
    for (const i of items) { const day = i.at.slice(0, 10), key = `${i.type}|${day}`; const g = m.get(key) ?? m.set(key, { key, type: i.type, t: new Date(`${day}T00:00:00Z`).getTime(), items: [], weight: 0 }).get(key)!; g.items.push(i); g.weight += i.weight; }
    for (const g of m.values()) g.items.sort((a, b) => b.weight - a.weight);
    return [...m.values()].sort((a, b) => a.t - b.t);
  }, [items]);
  const maxW = (type: string) => Math.max(1, ...groups.filter((g) => g.type === type).map((g) => g.weight));
  const size = (g: (typeof groups)[number]) => (g.type === "data" || g.type === "briefing" ? 16 : Math.round(16 + 34 * Math.sqrt(g.weight / maxW(g.type))));
  const months = useMemo(() => { const out: Array<{ t: number; label: string; key: string }> = []; const d = new Date(t0); d.setUTCDate(1); d.setUTCHours(0, 0, 0, 0); for (; d.getTime() <= t1; d.setUTCMonth(d.getUTCMonth() + 1)) out.push({ t: Math.max(d.getTime(), t0), label: fmt(d, { month: "short", year: d.getUTCMonth() === 0 || out.length === 0 ? "numeric" : undefined }), key: d.toISOString().slice(0, 7) }); return out; }, [t0, t1]);
  const firstBig = groups.filter((g) => g.type === "renewal").sort((a, b) => b.weight - a.weight)[0] ?? groups[0];
  const [sel, setSel] = useState<{ kind: "group"; key: string } | { kind: "month"; key: string } | null>(firstBig ? { kind: "group", key: firstBig.key } : null);
  const picked = sel?.kind === "group" ? groups.filter((g) => g.key === sel.key) : sel?.kind === "month" ? groups.filter((g) => new Date(g.t).toISOString().slice(0, 7) === sel.key) : [];
  const heading = sel?.kind === "month" ? fmt(new Date(`${sel.key}-01T00:00:00Z`), { month: "long", year: "numeric" }) : picked[0] ? fmt(new Date(picked[0].t), { weekday: "short", month: "long", day: "numeric", year: "numeric" }) : "";
  const count = picked.reduce((n, g) => n + g.items.length, 0);

  return (
    <div className="space-y-4">
      <div className="card overflow-x-auto p-4">
        <div className="min-w-[720px]">
          {/* months */}
          <div className="relative ml-44 h-7 border-b border-stone-200">
            {months.map((m, i) => (
              <button key={m.key} type="button" onClick={() => setSel({ kind: "month", key: m.key })} style={{ left: x(m.t), width: `calc(${x(months[i + 1]?.t ?? t1)} - ${x(m.t)})` }}
                className={`absolute top-0 h-7 border-l border-stone-200 pl-1.5 text-left text-xs font-medium hover:bg-stone-50 ${sel?.kind === "month" && sel.key === m.key ? "bg-accent-soft text-ink" : "text-stone-500"}`}>{m.label}</button>
            ))}
          </div>
          {lanes.map((l) => (
            <div key={l.type} className="flex items-center border-b border-stone-100 last:border-b-0">
              <div className="w-44 shrink-0 pr-3 text-xs font-medium text-stone-600">{l.label}</div>
              <div className="relative h-16 flex-1">
                {months.map((m) => <span key={m.key} className="absolute inset-y-0 w-px bg-stone-100" style={{ left: x(m.t) }} />)}
                <span className="absolute inset-x-0 top-1/2 h-px bg-stone-200" />
                {groups.filter((g) => g.type === l.type).map((g) => {
                  const s = size(g), on = sel?.kind === "group" && sel.key === g.key;
                  const tip = `${fmt(new Date(g.t), { month: "short", day: "numeric" })}: ${g.items.length === 1 ? g.items[0].title : `${g.items.length} events`}${l.unit && g.weight ? ` · ${g.weight.toLocaleString()} ${l.unit}` : ""}`;
                  return (
                    <button key={g.key} type="button" title={tip} aria-label={tip} aria-pressed={on} onClick={() => setSel({ kind: "group", key: g.key })} style={{ left: x(g.t), width: s, height: s }}
                      className={`absolute top-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 text-[10px] font-semibold tabular-nums transition-transform hover:z-10 hover:scale-110 ${l.dot} ${l.text} ${on ? "z-10 ring-2 ring-ink ring-offset-2" : "opacity-90"}`}>
                      {g.items.length > 1 && s >= 22 ? g.items.length : ""}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          <p className="ml-44 mt-2 text-[11px] text-stone-500">Each bubble is one date. Bigger means more people covered (renewals) or more plans (rates); the number is how many events fall on that date. Click a bubble or a month.</p>
        </div>
      </div>

      {sel && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold tracking-tight">{heading} <span className="text-sm font-normal text-stone-400">{count} {count === 1 ? "event" : "events"}</span></h2>
          {!count ? <div className="card p-5 text-sm text-stone-500">Nothing dated in this month.</div> : (
            <ul className="card divide-y divide-stone-100 text-sm">
              {picked.flatMap((g) => g.items.map((i, k) => {
                const lane = LANES.find((l) => l.type === i.type)!;
                return (
                  <li key={`${g.key}-${k}`} className="grid grid-cols-[64px_150px_1fr] items-baseline gap-3 px-4 py-2">
                    <span className="tabular-nums text-stone-500">{fmt(new Date(g.t), { month: "short", day: "numeric" })}</span>
                    <span><span className={`rounded border px-1.5 py-0.5 text-[11px] font-medium ${lane.dot} ${lane.text}`}>{lane.label.replace(" at competitors", "")}</span></span>
                    <span>{i.href ? <Link href={i.href} className="font-medium hover:underline">{i.title}</Link> : <span className="font-medium">{i.title}</span>}{i.sub && <span className="block text-xs text-stone-500">{i.sub}</span>}</span>
                  </li>
                );
              }))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
