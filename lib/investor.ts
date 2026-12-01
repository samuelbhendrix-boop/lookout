import { z } from "zod";
import { db } from "./db";
import { claudeJson, claudeResearch } from "./ai";

/**
 * Investor read: what each competitor tells its investors about AI and about its commercial business.
 *
 * For a listed company the agent reads the latest quarterly earnings call and release, the latest investor
 * presentation, and the latest Form 10-K (plus a newer 10-Q if there is one). For a carrier that isn't listed there
 * are no earnings calls or 10-K, so it reads the annual report and the carrier's own announcements instead, and
 * says so. Every claim is kept only if it carries a link the search actually returned.
 *
 * Refreshed about monthly for listed companies, which catches each quarter's call and, early in the year, the new
 * 10-K; quarterly for the others. The result feeds the competitor's strategy read, its battlecard and the AI briefing.
 */
const MODEL = () => process.env.MARKETING_MODEL ?? "claude-sonnet-5-5";
const LISTED: Array<{ re: RegExp; parent: string; ticker: string }> = [
  { re: /united ?health/i, parent: "UnitedHealth Group", ticker: "UNH" },
  { re: /elevance|anthem/i, parent: "Elevance Health", ticker: "ELV" },
  { re: /aetna|cvs/i, parent: "CVS Health (Aetna's parent)", ticker: "CVS" },
  { re: /cigna/i, parent: "The Cigna Group", ticker: "CI" },
  { re: /centene|ambetter/i, parent: "Centene", ticker: "CNC" },
  { re: /humana/i, parent: "Humana", ticker: "HUM" },
  { re: /molina/i, parent: "Molina Healthcare", ticker: "MOH" },
  { re: /oscar/i, parent: "Oscar Health", ticker: "OSCR" },
];
export const listedParent = (name: string) => LISTED.find((x) => x.re.test(name)) ?? null;

const Claim = z.object({ text: z.string(), type: z.enum(["result", "plan", "spend", "risk"]).catch("plan"), where: z.string().catch(""), sourceUrl: z.string() });
const Read = z.object({
  summary: z.string(),
  documents: z.array(z.string()).catch([]),
  ai: z.array(Claim).catch([]),
  performance: z.array(z.object({ text: z.string(), sourceUrl: z.string() })).catch([]),
  notFound: z.string().nullish(),
});
/** Bumped when the way reads are made changes enough that old ones should be redone. 2: documents are opened in full, not read from search snippets. */
const READ_VERSION = 3;
export type InvestorRead = z.infer<typeof Read> & { v?: number; listed: boolean; parent: string; ticker: string | null; generatedAt: string; model: string; searches: number; dropped: number };

const SCHEMA = {
  type: "object", required: ["summary", "documents", "ai", "performance"],
  properties: {
    summary: { type: "string", description: "Two or three sentences: how far along this company says it is with AI, what it is aiming for, and how much of that is measured results versus intention." },
    documents: { type: "array", items: { type: "string" }, description: "The documents actually read, each with its date, e.g. \"Q3 2026 earnings call, Oct 30 2026\", \"Form 10-K for fiscal 2025, filed Feb 2026\", \"Investor day presentation, Sep 2026\"." },
    ai: { type: "array", maxItems: 12, description: "What the company says about AI and automation, most concrete first.", items: { type: "object", required: ["text", "type", "where", "sourceUrl"], properties: {
      text: { type: "string", description: "One sentence, 35 words or fewer, with any number and its period exactly as stated. Say who said it when it matters (e.g. the chief executive on the call)." },
      type: { type: "string", enum: ["result", "plan", "spend", "risk"], description: "result: something it says has already happened or been measured. plan: a target, intention or launch date. spend: money or people committed. risk: a risk, legal matter or regulatory exposure about AI that it discloses (10-K risk factors, litigation)." },
      where: { type: "string", description: "The document and date, e.g. \"Q3 2026 earnings call\" or \"10-K for 2025, risk factors\"." },
      sourceUrl: { type: "string", description: "The link the notes give for this, copied exactly." } } } },
    performance: { type: "array", maxItems: 6, description: "How the commercial (employer and individual) business is doing, from the same documents: membership, medical cost trend or loss ratio, pricing stance, guidance.", items: { type: "object", required: ["text", "sourceUrl"], properties: { text: { type: "string", description: "One sentence, 35 words or fewer, with the number and period as stated." }, sourceUrl: { type: "string" } } } },
    notFound: { type: "string", description: "What could not be found or read (for example no transcript of the latest call), in one sentence. Omit if nothing was missing." },
  },
} as const;
const RESEARCH_SYSTEM = `You are an equity-research-style analyst working for a regional US health insurer's commercial strategy team. You read what a competitor tells its investors and report it accurately. Use web search for everything; never rely on memory, because these documents change every quarter. Prefer primary documents: the company's investor-relations pages and its filings on sec.gov. Search snippets are not enough: once you have found them, OPEN the key documents with web fetch and read them. You can open only a few pages, so spend them in this order: the latest earnings release or prepared remarks (it has the segment and membership figures), the latest earnings call transcript, then the 10-K. Say for each document whether you opened it in full or saw only excerpts. A transcript on a third-party site is acceptable for an earnings call. Report what the company says; do not judge whether it is true. Keep exact numbers, periods and who said them. For every note give the full link of the page it came from. If you cannot find or open a document, say so plainly instead of guessing.`;

const norm = (u: string) => { try { const x = new URL(u); x.hash = ""; return `${x.protocol}//${x.host.toLowerCase()}${x.pathname.replace(/\/+$/, "")}${x.search}`; } catch { return u.trim(); } };
const idFor = (competitorId: string) => `cache:investor:${competitorId}`;
type Cached = { r?: InvestorRead; failedAt?: string };

export async function storedInvestor(competitorIds: string[]): Promise<Map<string, InvestorRead>> {
  const rows = await db.rateFile.findMany({ where: { id: { in: competitorIds.map(idFor) } }, select: { id: true, stats: true } });
  const out = new Map<string, InvestorRead>();
  for (const r of rows) { const x = (r.stats as Cached | null)?.r; if (x && Read.safeParse(x).success) out.set(r.id.slice("cache:investor:".length), x); }
  return out;
}

/** Research and write one competitor's investor read. Returns null when there is no AI key or the read failed. */
export async function investorRead(competitorId: string, log: (m: string) => void): Promise<InvestorRead | null> {
  const comp = await db.competitor.findUnique({ where: { id: competitorId }, select: { name: true, website: true } });
  if (!comp || !process.env.ANTHROPIC_API_KEY) return null;
  const L = listedParent(comp.name);
  const today = new Date().toISOString().slice(0, 10);
  const user = L
    ? `Company: ${L.parent} (ticker ${L.ticker}), which we track as "${comp.name}". Today is ${today}.

Find and read, in this order:
1. The most recent quarterly earnings call (transcript or prepared remarks) and its earnings release.
2. The most recent investor day or investor conference presentation, if there is one from the last 12 months.
3. The most recent Form 10-K: the business description, the risk factors and management's discussion. If a Form 10-Q has been filed since, check it for anything new.

From them, write notes in this order. Write section A before anything else, straight from the earnings release, so it is never lost:
A. How its commercial business (employer and individual) is doing: membership and how it changed, medical cost trend or medical loss ratio, pricing stance, and guidance. Give the figures for the latest quarter with the period. Five to eight notes.
B. AI and automation: results the company says it has already achieved (with numbers), plans and targets (with dates), money or people committed, named tools, vendors and partners, and where in the business it is used (claims, prior authorization, service, sales, coding, clinical). At most twelve notes.
C. AI risks and legal or regulatory matters it discloses, especially in the 10-K risk factors and legal proceedings. At most five notes.

Keep each note to one or two sentences and do not comment between searches: your space is limited and unfinished notes are lost.

Start by listing the documents you actually read, each with its date. Then the notes, each ending with the link to the page it came from.`
    : `Company: ${comp.name}${comp.website ? ` (${comp.website})` : ""}, a US health insurer that is not publicly traded, so it holds no earnings calls and files no Form 10-K. Today is ${today}.

Find and read what it publishes instead: its most recent annual report or community report, its financial results announcement if it makes one, and its own announcements and executive interviews from the last 12 months.

From them, write notes in this order:
A. How its commercial business is doing: membership, financial results, pricing stance. Write this section first.
B. AI and automation: results it says it has achieved, plans, partners and vendors, and where in the business it is used.
C. Any AI-related legal or regulatory matter involving it.

Keep each note to one or two sentences and do not comment between searches.

Start by listing the documents you actually read, each with its date. Then the notes, each ending with the link to the page it came from. If it has said little or nothing about AI, say exactly that.`;
  const r = await claudeResearch({ label: `investor research ${comp.name}`, system: RESEARCH_SYSTEM, user, maxUses: L ? 6 : 4, fetch: L ? 4 : 2, fetchTokens: 30_000, maxTokens: 14000, model: MODEL(), timeoutMs: 420_000 });
  const save = (stats: Cached) => { const data = { carrier: "_cache", carrierName: "_cache", network: "investor", url: "", status: "cache", stats: JSON.parse(JSON.stringify(stats)), processedAt: new Date() }; return db.rateFile.upsert({ where: { id: idFor(competitorId) }, create: { id: idFor(competitorId), ...data }, update: data }); };
  const prev = (await storedInvestor([competitorId])).get(competitorId) ?? null;
  if (!r || r.text.length < 200) { await save({ r: prev ?? undefined, failedAt: new Date().toISOString() }); log(`[investor] ${comp.name}: research didn't come back`); return prev; }
  const allowed = new Set(r.sources.map((s) => norm(s.url)));
  const w = await claudeJson({ label: `investor read ${comp.name}`, tool: "record_investor_read", schema: SCHEMA, model: MODEL(), maxTokens: 6000, timeoutMs: 180_000,
    system: `You turn an analyst's research notes about one health insurer into a structured record for a commercial strategy team. Use only the NOTES. Keep numbers, periods and attributions exactly. Every item must carry a link that appears in the NOTES or in the SOURCES list, copied exactly; leave out anything without one. Never state what our own company does.`,
    user: `COMPANY: ${L ? `${L.parent} (${L.ticker})` : comp.name}\n\nNOTES\n${r.text}\n\nSOURCES\n${r.sources.map((s) => `- ${s.title ? `${s.title} — ` : ""}${s.url}`).join("\n")}` }).catch(() => null);
  const p = w ? Read.safeParse(w.data) : null;
  if (!w || !p?.success) { await save({ r: prev ?? undefined, failedAt: new Date().toISOString() }); log(`[investor] ${comp.name}: write-up didn't come back`); return prev; }
  // Only claims whose link the search actually returned are kept.
  const ok = (u: string) => allowed.has(norm(u));
  const ai = p.data.ai.filter((x) => ok(x.sourceUrl)), performance = p.data.performance.filter((x) => ok(x.sourceUrl));
  const dropped = p.data.ai.length + p.data.performance.length - ai.length - performance.length;
  const read: InvestorRead = { ...p.data, v: READ_VERSION, ai, performance, listed: !!L, parent: L?.parent ?? comp.name, ticker: L?.ticker ?? null, generatedAt: new Date().toISOString(), model: w.model, searches: r.searches, dropped };
  await save({ r: read });
  log(`[investor] ${comp.name}: ${ai.length} AI points, ${performance.length} on the business, ${r.searches} searches${dropped ? `, ${dropped} dropped for an unverified link` : ""}`);
  return read;
}

/** The read as evidence lines for the strategy writer. */
export function investorEvidence(r: InvestorRead): string[] {
  return [
    `Read on ${r.generatedAt.slice(0, 10)} from: ${r.documents.join("; ") || "documents not listed"}.${r.listed ? "" : " Not a listed company: no earnings calls or 10-K."}`,
    `Overall: ${r.summary}`,
    ...r.ai.map((x) => `- AI ${x.type} (${x.where}): ${x.text}`),
    ...r.performance.map((x) => `- Business: ${x.text}`),
  ];
}

let busy = false, lastRun = 0;
/**
 * Background: write missing investor reads and refresh old ones (listed companies after 30 days, others after 90).
 * Checked every three hours, at most three carriers a time, so a first run spreads over a day.
 */
export async function maybeRefreshInvestor(log: (m: string) => void): Promise<void> {
  if (busy || !process.env.ANTHROPIC_API_KEY || Date.now() - lastRun < 3 * 3600e3) return;
  busy = true; lastRun = Date.now();
  try {
    const comps = await db.competitor.findMany({ select: { id: true, name: true, tier: true, workspace: { select: { ownCompetitorId: true } } }, orderBy: [{ tier: "asc" }, { name: "asc" }] });
    const rows = await db.rateFile.findMany({ where: { id: { in: comps.map((c) => idFor(c.id)) } }, select: { id: true, stats: true } });
    const state = new Map(rows.map((r) => [r.id.slice("cache:investor:".length), r.stats as Cached | null]));
    let done = 0;
    // Listed companies first: they are the ones with earnings calls.
    for (const c of [...comps].sort((a, b) => Number(!!listedParent(b.name)) - Number(!!listedParent(a.name)))) {
      if (done >= 3) break;
      if (c.id === c.workspace.ownCompetitorId) continue; // not our own company
      const s = state.get(c.id), age = s?.r && (s.r.v ?? 1) >= READ_VERSION ? Date.now() - new Date(s.r.generatedAt).getTime() : Infinity;
      if (age < (listedParent(c.name) ? 30 : 90) * 864e5) continue;
      if (s?.failedAt && Date.now() - new Date(s.failedAt).getTime() < 24 * 3600e3) continue;
      await investorRead(c.id, log).catch((e) => log(`[investor] ${c.name} failed: ${(e as Error).message}`));
      done++;
    }
  } finally { busy = false; }
}

const reading = new Map<string, number>();
/** Start one read in the background (it takes a few minutes). */
export function startInvestorRead(competitorId: string): void {
  if (Date.now() - (reading.get(competitorId) ?? 0) < 8 * 60_000) return;
  reading.set(competitorId, Date.now());
  void investorRead(competitorId, (m) => console.log(m)).catch((e) => console.error(`[investor] failed: ${(e as Error).message}`)).finally(() => reading.delete(competitorId));
}
export const isReadingInvestor = (competitorId: string) => Date.now() - (reading.get(competitorId) ?? 0) < 8 * 60_000;
