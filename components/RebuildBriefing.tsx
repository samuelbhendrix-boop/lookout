"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";

/** Start (re)writing this month's AI briefing, then refresh while the agent works (several minutes). */
export function RebuildBriefing({ has, writing }: { has: boolean; writing: boolean }) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "writing" | "error">(writing ? "writing" : "idle");
  useEffect(() => {
    if (state !== "writing") return;
    let n = 0;
    const t = setInterval(() => { n++; router.refresh(); if (n >= 30) { clearInterval(t); setState("idle"); } }, 30_000);
    return () => clearInterval(t);
  }, [state, router]);
  if (state === "writing") return <span className="text-xs text-stone-500">Researching and writing, several minutes…</span>;
  return <button className="btn-ghost text-xs" onClick={async () => { try { await api("POST", "/ai-briefing"); setState("writing"); } catch { setState("error"); } }}>{state === "error" ? "Couldn't start. Try again" : has ? "Rewrite this issue" : "Write the first issue now"}</button>;
}
