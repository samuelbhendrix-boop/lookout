"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";

/**
 * Start a new draft of an issue, then refresh while the models work. "rewrite" writes the issue again; "review" sends
 * the published text through the second- and third-model check as it stands. Either way the result is a draft that
 * waits for the owner's section-by-section review.
 */
export function RebuildBriefing({ has, writing, month, mode = "rewrite" }: { has: boolean; writing: boolean; month?: string; mode?: "rewrite" | "review" }) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "writing" | "error">(writing ? "writing" : "idle");
  useEffect(() => {
    if (state !== "writing") return;
    let n = 0;
    const t = setInterval(() => { n++; router.refresh(); if (n >= 50) { clearInterval(t); setState("idle"); } }, 30_000);
    return () => clearInterval(t);
  }, [state, router]);
  if (state === "writing") return <span className="text-xs text-stone-500">The models are working; a draft will appear here for your review in several minutes…</span>;
  const label = state === "error" ? "Couldn't start. Try again" : mode === "review" ? "Check this issue and send it for my review" : has ? "Rewrite this issue" : "Write the first issue now";
  return <button className="btn-ghost text-xs" onClick={async () => { try { await api("POST", "/ai-briefing", { action: mode, month }); setState("writing"); } catch { setState("error"); } }}>{label}</button>;
}
