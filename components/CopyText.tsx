"use client";
import { useState } from "react";

/** A small "Copy" button for a block of text. */
export function CopyText({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return <button className="font-normal text-stone-500 underline decoration-stone-300 hover:text-stone-900" onClick={() => { void navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); }}>{done ? "Copied" : "Copy"}</button>;
}
