import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { OPERATING_MODEL_HTML } from "@/lib/operating-model-html";

export const dynamic = "force-dynamic";

/**
 * Payer operating model explorer: function map, six cross-functional process flows, and sourced
 * AI-potential ratings per step. Served as a whole page rather than inside the app shell: the explorer
 * carries its own layout and script, and X-Frame-Options DENY rules out an iframe.
 */
export async function GET(req: Request) {
  const session = await getSession();
  if (!session) {
    const url = new URL("/login", req.url);
    url.searchParams.set("next", "/reports/operating-model");
    return NextResponse.redirect(url);
  }
  return new Response(OPERATING_MODEL_HTML, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store" },
  });
}
