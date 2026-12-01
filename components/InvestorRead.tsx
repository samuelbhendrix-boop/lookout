"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";

/** Start (or redo) the read of one competitor's investor materials, then refresh while it runs. */
export function ReadInvestor({ id, has, reading }: { id: string; has: boolean; reading: boolean }) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "reading" | "error">(reading ? "reading" : "idle");
  useEffect(() => {
    if (state !== "reading") return;
    let n = 0;
    const t = setInterval(() => { n++; router.refresh(); if (n >= 24) { clearInterval(t); setState("idle"); } }, 20_000);
    return () => clearInterval(t);
  }, [state, router]);
  if (state === "reading") return <span className="text-xs text-stone-500">Reading, a few minutes…</span>;
  return <button className="btn-ghost text-xs" onClick={async () => { try { await api("POST", `/competitors/${id}/investor`); setState("reading"); } catch { setState("error"); } }}>{state === "error" ? "Couldn't start. Try again" : has ? "Read again" : "Read now"}</button>;
}
