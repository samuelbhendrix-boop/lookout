"use client";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/client";

type Answer = { q: string; answer: string; found: boolean; pages: Array<{ href: string; label: string }> };
const EXAMPLES = ["Who gained the most large-group share in Massachusetts?", "Which competitor loses the most employer accounts each year?", "How do our hospital prices compare with Blue Cross?", "Who filed the biggest rate increase in New Hampshire?"];

/** A question box. Answers come only from the site's summary figures; each one names the pages to check. */
export function AskBox() {
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [log, setLog] = useState<Answer[]>([]);
  const send = async (text: string) => {
    const t = text.trim(); if (t.length < 5 || busy) return;
    setBusy(true); setErr("");
    try { const r = await api<Omit<Answer, "q">>("POST", "/ask", { q: t }); setLog((l) => [{ q: t, ...r }, ...l]); setQ(""); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-4">
      <form onSubmit={(e) => { e.preventDefault(); void send(q); }} className="flex gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} maxLength={400} placeholder="Ask about competitors, share, prices, rate filings or accounts" className="input w-full" autoFocus />
        <button className="btn text-sm" disabled={busy || q.trim().length < 5}>{busy ? "Reading…" : "Ask"}</button>
      </form>
      {err && <p className="text-sm text-red-700">{err}</p>}
      {!log.length && !busy && <div className="flex flex-wrap gap-1.5 text-xs">{EXAMPLES.map((x) => <button key={x} type="button" onClick={() => void send(x)} className="rounded-full bg-stone-100 px-2.5 py-1 hover:bg-stone-200">{x}</button>)}</div>}
      {log.map((a, i) => (
        <div key={log.length - i} className="card space-y-2 p-4">
          <p className="text-sm font-semibold">{a.q}</p>
          {!a.found && <p className="text-xs font-medium text-amber-800">The site&apos;s summary figures don&apos;t hold this.</p>}
          {a.answer.split(/\n+/).map((p, j) => <p key={j} className="text-sm leading-relaxed">{p}</p>)}
          {a.pages.length > 0 && <p className="text-xs text-stone-500">Check it on: {a.pages.map((p, j) => <span key={p.href}>{j > 0 && " · "}<Link href={p.href} className="underline">{p.label}</Link></span>)}</p>}
        </div>
      ))}
    </div>
  );
}
