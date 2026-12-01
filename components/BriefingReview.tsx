"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";

/** The owner's sign-off on one section of the draft. Pressing it again withdraws the sign-off. */
export function ReviewButton({ month, section, done }: { month: string; section: string; done: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(false);
  return (
    <button disabled={busy} aria-pressed={done} onClick={async () => { setBusy(true); setErr(false); try { await api("POST", "/ai-briefing", { action: "mark", month, section, reviewed: !done }); router.refresh(); } catch { setErr(true); } finally { setBusy(false); } }}
      className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold ${done ? "bg-ink text-white" : "border border-ink bg-white text-ink hover:bg-accent"}`}>
      {err ? "Didn't save. Try again" : done ? "✓ Reviewed (undo)" : "I have reviewed this section"}
    </button>
  );
}

/** Publish (only once every section is signed off) or discard the draft. */
export function PublishDraft({ month, ready, left }: { month: string; ready: boolean; left: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"" | "publish" | "discard">("");
  const [msg, setMsg] = useState("");
  const [sure, setSure] = useState(false);
  const run = async (action: "publish" | "discard") => {
    setBusy(action); setMsg("");
    try { await api("POST", "/ai-briefing", { action, month }); router.replace("/ai-watch"); router.refresh(); } catch (e) { setMsg((e as Error).message); } finally { setBusy(""); }
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      {msg && <span className="text-xs text-red-700">{msg}</span>}
      {sure ? <button className="btn-ghost text-xs" disabled={!!busy} onClick={() => run("discard")}>Yes, discard it</button> : <button className="btn-ghost text-xs" onClick={() => setSure(true)}>Discard draft</button>}
      <button className="btn text-sm" disabled={!ready || !!busy} title={ready ? undefined : `${left} ${left === 1 ? "section" : "sections"} still to review`} onClick={() => run("publish")}>{busy === "publish" ? "Publishing…" : "Publish"}</button>
    </div>
  );
}
