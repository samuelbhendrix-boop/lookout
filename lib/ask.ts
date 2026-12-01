import { claudeJson } from "./ai";
import { competitorsOf, filedRateChanges, networkPosition } from "./homecharts";
import { footprint, SEGMENTS } from "./marketdata/footprint";
import { accountFlows, pairs } from "./marketdata/flows";
import { accountsInPlay } from "./marketdata/inplay";
import { canonicalCarrier } from "./marketdata/events";
import { NE_STATES } from "./marketdata/products";
import { storedStrategies } from "./strategy";
import { aiBriefing, monthLabel, plain } from "./aibriefing";
import { ourCompany } from "./us";

/**
 * Ask a question in plain English. The answer is written only from a fact sheet built from the site's own summary
 * figures (the same ones its pages show), so it can be wrong only where the sheet is thin, and it says so when the
 * sheet doesn't hold the answer. No SQL is written by the model and nothing outside this workspace is read.
 */
const PAGES: Record<string, string> = {
  "/competitors": "Competitors overview: members and share by state", "/competitors/strategy": "Competitor strategy reads", "/competitors/battlecards": "Battlecards", "/competitors/products": "Competitor products",
  "/market": "Market: share, enrollment and rate filings by state", "/leverage": "Leverage: hospital prices by carrier", "/rates": "Prices: compare hospitals", "/networks": "Networks",
  "/accounts": "Accounts in play", "/accounts/flows": "Wins and losses", "/accounts/brokers": "Broker league table", "/accounts/score": "How the in-play score works", "/employers": "Employers",
  "/ai-watch": "AI briefing", "/updates": "Updates", "/calendar": "Calendar", "/explore": "Data explorer", "/reports/filings": "State filings", "/reports/launches": "Product launches",
};
const k = (v: number) => Math.round(v).toLocaleString("en-US");
const pc = (v: number | null | undefined) => (v == null ? "n/a" : `${(v * 100).toFixed(1)}%`);

let cache: { ws: string; at: number; text: Promise<string> } | null = null;
async function build(workspaceId: string): Promise<string> {
  const { comps, match } = await competitorsOf(workspaceId);
  const [us, fp, net, flows, play, brief] = await Promise.all([ourCompany(workspaceId), footprint(workspaceId), networkPosition(match), accountFlows({}), accountsInPlay(workspaceId, { days: 120, scope: "competitors" }), aiBriefing()]);
  const filed = await Promise.all(NE_STATES.map((st) => filedRateChanges(match, st).then((f) => ({ st, f }))));
  const reads = await storedStrategies(comps.map((c) => c.id));
  const out: string[] = [];
  out.push(`OUR COMPANY: ${us?.name ?? "not set"}. Region: New England (${NE_STATES.join(", ")}). All figures are public filings.`);
  out.push(`\n## MEMBERS AND SHARE (fully insured, CMS loss-ratio filings, ${fp.year}). Per carrier: New England total; then state/segment: members, share of that state-segment, loss ratio.`);
  for (const r of fp.rows.filter((x) => x.lives + x.selfLives > 0)) {
    const cells = NE_STATES.flatMap((st) => SEGMENTS.filter((s) => r.cells[st]?.[s]).map((s) => `${st} ${s.toLowerCase().replace("_", " ")}: ${k(r.cells[st]![s]!.lives)}, ${pc(r.cells[st]![s]!.share)}${r.cells[st]![s]!.lossRatio != null ? `, LR ${pc(r.cells[st]![s]!.lossRatio)}` : ""}`));
    out.push(`- ${r.name}${r.id === us?.id ? " (OUR COMPANY)" : ""}: ${k(r.lives)} insured members, ${pc(r.share)} share${r.growth != null ? `, ${r.growth > 0 ? "+" : ""}${Math.round(r.growth * 100)}% vs prior year` : ""}${r.lossRatio != null ? `, loss ratio ${pc(r.lossRatio)}` : ""}${r.selfLives ? `, plus ${k(r.selfLives)} self-funded` : ""}. ${cells.join("; ")}`);
  }
  out.push(`\n## FILED RATE CHANGES (ACA individual and small group, enrollment-weighted average requested change, by plan year)`);
  for (const { st, f } of filed) if (f.rows.length) out.push(`- ${st} (${f.years.join(", ")}): ${f.rows.map((r) => `${r.name} ${r.values.map((v) => (v == null ? "n/a" : `${v > 0 ? "+" : ""}${(v * 100).toFixed(1)}%`)).join(" / ")}`).join("; ")}`);
  if (net.position.length) out.push(`\n## HOSPITAL PRICES (median negotiated price as a multiple of Medicare across hospitals each carrier prices; lower = stronger negotiating position; price files ${net.month ?? ""})\n${net.position.map((p) => `- ${p.name}: ${p.median.toFixed(2)}x Medicare across ${p.hospitals} hospitals`).join("\n")}`);
  const span = flows.years.length ? `${flows.years[0] - 1}-${flows.years.at(-1)}` : "";
  out.push(`\n## EMPLOYER ACCOUNT WINS AND LOSSES (Form 5500, insured plans of about 100+ participants, ${span}; about ${pc(flows.total.lost / (flows.total.start || 1))} of accounts change carrier in a year)`);
  for (const c of flows.carriers.slice(0, 14)) out.push(`- ${c.carrier}: ${c.start} account-years, lost ${c.lost} (${pc(c.lost / (c.start || 1))} a year), won ${c.won}, net participants ${c.livesWon - c.livesLost > 0 ? "+" : ""}${k(c.livesWon - c.livesLost)}`);
  const usName = us ? canonicalCarrier(us.name) ?? us.name : null;
  if (usName) { const p = pairs(flows.moves, usName); out.push(`- ${usName} lost accounts to: ${p.lostTo.slice(0, 6).map((x) => `${x.name} ${x.n}`).join(", ")}. Won accounts from: ${p.wonFrom.slice(0, 6).map((x) => `${x.name} ${x.n}`).join(", ")}.`); }
  out.push(`\n## ACCOUNTS IN PLAY (competitor-held employer groups renewing in the next 120 days: ${play.rows.length}; ${play.rows.filter((r) => r.score >= 3).length} with score 3+). Largest with score 2+:`);
  for (const r of play.rows.filter((x) => x.score >= 2).sort((a, b) => (b.persons ?? 0) - (a.persons ?? 0)).slice(0, 12)) out.push(`- ${r.sponsor} (${r.city ?? ""} ${r.state}), ${k(r.persons ?? r.participants ?? 0)} covered, with ${r.carrier}, renews ${r.renewal.toISOString().slice(0, 10)}, score ${r.score}: ${r.reasons.filter((x) => x.weight > 0).map((x) => x.label).join("; ")}`);
  out.push(`\n## COMPETITOR STRATEGY READS (AI summaries of public evidence)`);
  for (const c of comps) { const r = reads.get(c.id); if (r && r !== "thin") out.push(`- ${c.name}: ${r.headline} ${r.summary}${r.pricing ? ` Pricing: ${r.pricing}` : ""}`.slice(0, 900)); }
  if (brief) out.push(`\n## AI BRIEFING, ${monthLabel(brief.month)}\n${brief.issue.soWhat ? `So what: ${plain(brief.issue.soWhat.lead)}\n` : ""}${brief.issue.bottomLine.map((b) => `- ${b.title}: ${plain(b.text)}`).join("\n")}`);
  return out.join("\n");
}
export function factSheet(workspaceId: string): Promise<string> {
  if (!cache || cache.ws !== workspaceId || Date.now() - cache.at > 15 * 60_000) { cache = { ws: workspaceId, at: Date.now(), text: build(workspaceId) }; cache.text.catch(() => { cache = null; }); }
  return cache.text;
}

const SCHEMA = {
  type: "object", required: ["answer", "found", "pages"],
  properties: {
    answer: { type: "string", description: "The answer in plain English, 120 words or fewer. Lead with the answer itself. Give the numbers that support it and say which filing or file they come from. Short paragraphs; no headings or bullet symbols." },
    found: { type: "boolean", description: "False if the fact sheet does not hold what is needed to answer." },
    pages: { type: "array", maxItems: 3, description: "Pages on the site where the reader can see the detail.", items: { type: "string", enum: Object.keys(PAGES) } },
  },
} as const;
const SYSTEM = `You answer questions for the commercial team at a regional health insurer, using a competitive-intelligence site called Payersight. Readers are not technical.

Answer ONLY from the FACT SHEET in the message. It is a summary of what the site holds: public filings, carrier price files and AI reads of public evidence. Rules:
- If the fact sheet does not hold the answer, say so plainly in one or two sentences, say what it does hold that is closest, and set found to false. Never fill a gap from memory.
- Use the figures exactly as given, and name the source in passing ("CMS loss-ratio filings", "Form 5500 filings", "carrier price files", "the strategy read").
- Say "our company" facts only from the fact sheet. Never state what the company does internally.
- Strategy reads and the AI briefing are AI summaries: say so when you rely on them.
- No advice beyond what the figures support. No hedging filler.`;

export type AskResult = { answer: string; found: boolean; pages: Array<{ href: string; label: string }> };
export async function ask(workspaceId: string, question: string): Promise<AskResult | null> {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  const sheet = await factSheet(workspaceId);
  const r = await claudeJson({ label: "ask", tool: "record_answer", schema: SCHEMA, model: process.env.MARKETING_MODEL ?? "claude-sonnet-5-5", maxTokens: 4000, timeoutMs: 90_000, system: SYSTEM, user: `FACT SHEET\n${sheet}\n\nQUESTION\n${question}` }).catch(() => null);
  const d = r?.data as { answer?: string; found?: boolean; pages?: string[] } | undefined;
  if (!d?.answer) return null;
  return { answer: d.answer, found: d.found !== false, pages: (d.pages ?? []).filter((p) => PAGES[p]).map((p) => ({ href: p, label: PAGES[p] })) };
}
