import { z } from "zod";
import { db } from "./db";
import { claudeJson, claudeResearch, type ResearchSource } from "./ai";
import { storedStrategies } from "./strategy";
import { storedInvestor } from "./investor";

/**
 * The monthly AI briefing for a commercial health-insurance team. An agent researches four topics on the web
 * (regulation, what payers are doing, models, vendors and capability), reads the month's screened AI
 * news, and writes one issue in a fixed shape: bottom line, signals placed on the insurer value chain, regulation,
 * a model guide, ideas to try, and how the outlook moved. It publishes on its own, so the guard is mechanical: any
 * signal or rule whose link did not come from a real search or the news feed is dropped.
 */
const MODEL = () => process.env.MARKETING_MODEL ?? "claude-sonnet-5-5";
const WINDOW_DAYS = 35;

export const STAGES = [
  { key: "product_pricing", label: "Product and pricing", primary: true },
  { key: "sales_underwriting", label: "Sales and underwriting", primary: true },
  { key: "member_services", label: "Member services", primary: true },
  { key: "utilization_management", label: "Utilization management", primary: true },
  { key: "claims_appeals", label: "Claims and appeals", primary: true },
  { key: "provider_network", label: "Provider network", primary: false },
  { key: "enterprise_tools", label: "Enterprise tools", primary: false },
  { key: "fraud_waste_abuse", label: "Fraud, waste and abuse", primary: false },
] as const;
const STAGE_KEYS = STAGES.map((s) => s.key) as [string, ...string[]];
export const STREAMS = ["competitor", "regulation", "capability", "vendor"] as const;
export const JURISDICTIONS = ["MA", "NH", "RI", "ME", "Federal"] as const;

const Signal = z.object({
  stream: z.enum(STREAMS), stage: z.enum(STAGE_KEYS).catch("enterprise_tools"), short: z.string(), signal: z.string(), soWhat: z.string(),
  horizon: z.enum(["now", "12 months", "3+ years"]).catch("12 months"), action: z.enum(["act", "pilot", "watch"]).catch("watch"), actionNote: z.string().nullish(),
  sourceUrl: z.string(), sourceName: z.string().nullish(), date: z.string().nullish(),
});
const Urls = z.array(z.string()).catch([]).default([]);
/** A statement with the pages it rests on. Older issues stored these as bare strings. */
const Cited = z.preprocess((v) => (typeof v === "string" ? { text: v } : v), z.object({ text: z.string(), sourceUrls: Urls }));
const Issue = z.object({
  bottomLine: z.array(z.object({ title: z.string(), text: z.string(), sourceUrls: Urls })).catch([]),
  builders: z.array(z.object({ point: z.string(), speaker: z.string().nullish(), show: z.string().nullish(), episode: z.string().nullish(), kind: z.string().nullish(), link: z.string() })).catch([]).default([]),
  signals: z.array(Signal).catch([]),
  leftOut: z.string().nullish(),
  regulation: z.array(z.object({ jurisdiction: z.enum(JURISDICTIONS), item: z.string(), status: z.string(), effective: z.string().nullish(), touches: z.string().nullish(), sourceUrl: z.string(), sourceName: z.string().nullish() })).catch([]),
  modelGuide: z.array(z.object({ job: z.string(), pick: z.string(), why: z.string(), sourceUrls: Urls })).catch([]),
  modelNote: z.string().nullish(),
  modelNoteSources: Urls,
  ideas: z.array(z.object({ title: z.string(), role: z.string(), what: z.string(), prompt: z.string(), effort: z.enum(["low", "medium", "high"]).catch("low"), caution: z.string().nullish(), sourceUrls: Urls })).catch([]),
  soWhat: z.object({ for: z.string().nullish(), lead: z.string(), points: z.array(z.object({ who: z.string(), text: z.string() })) }).nullish().catch(null),
  outlook: z.object({ upgraded: Cited.nullish(), unchanged: Cited.nullish(), downgraded: Cited.nullish(), watchNext: z.array(Cited).catch([]) }).catch({ watchNext: [] }),
});
export type ModelReview = {
  reviewer: string | null; editor: string | null; at: string;
  /** False when the research notes had expired, so the reviewer could only check the text against the news list and itself. */
  hadResearch: boolean;
  sections: Array<{ section: string; verdict: "agree" | "disagree"; note: string }>;
  issues: Array<{ section: string; quote: string; problem: string; severity: "high" | "medium" | "low"; suggestion?: string | null; decision?: "accept" | "modify" | "reject" | null; reason?: string | null; applied?: boolean; after?: string | null }>;
  summary?: string | null;
};
export type HumanReview = { by: string; at: string; sections: Record<string, { at: string }> };
export type AiIssue = z.infer<typeof Issue> & { modelReview?: ModelReview | null; humanReview?: HumanReview | null;  reviewed: number; cleared: number; dropped: number; sources: number; coverage: string[]; partial?: boolean; refs?: Record<string, string>; podcasts?: number; footnotes?: Array<{ n: number; url: string; name: string }> };

const s = { type: "string" } as const;
const cited = (description: string) => ({ type: "object", required: ["text"], properties: { text: { ...s, description } } });
const SCHEMA = {
  type: "object",
  required: ["bottomLine", "signals", "leftOut", "regulation", "modelGuide", "ideas", "outlook"],
  properties: {
    bottomLine: { type: "array", description: "Exactly three takeaways for the commercial team, most important first. Each must rest on signals below.", items: { type: "object", required: ["title", "text"], properties: { title: { ...s, description: "8 words or fewer, a claim not a topic" }, text: { ...s, description: "Two sentences: what changed and what the commercial team should do about it. Footnote the facts." } } } },
    builders: { type: "array", description: "What the people building AI are saying: 3 to 5 points from the PODCAST list about where AI is heading that a commercial insurance team should know. Use only rows marked \"Stated in episode\". Attribute each to its speaker, say when it is a prediction or opinion rather than a fact, and note if the row is marked Self-interested or Disputed. Empty if no PODCAST list is given.", items: { type: "object", required: ["point", "link"], properties: { point: { ...s, description: "One or two sentences: who said what, and why it matters to an insurer's commercial team." }, speaker: s, show: s, episode: s, kind: { ...s, description: "Claim, Prediction, Data point, Argument or Opinion, as the row says" }, link: { ...s, description: "The row's link, copied exactly" } } } },
    signals: {
      type: "array", description: "6 to 12 signals that cleared the filter. Each is one concrete, dated development with a source link copied exactly from the research notes or the news list.",
      items: { type: "object", required: ["stream", "stage", "short", "signal", "soWhat", "horizon", "action", "sourceUrl"], properties: {
        stream: { type: "string", enum: STREAMS }, stage: { type: "string", enum: STAGE_KEYS, description: "The one value-chain stage it bears on most." },
        short: { ...s, description: "Label for the value-chain map, 6 words or fewer." }, signal: { ...s, description: "What happened, one sentence, with who and when." },
        soWhat: { ...s, description: "So what for a regional commercial carrier, one or two sentences. Must be an implication, not a restatement of the news." },
        horizon: { type: "string", enum: ["now", "12 months", "3+ years"] }, action: { type: "string", enum: ["act", "pilot", "watch"] }, actionNote: { ...s, description: "The concrete next step, 12 words or fewer." },
        sourceUrl: s, sourceName: s, date: { ...s, description: "YYYY-MM-DD of the development, if known" },
      } },
    },
    leftOut: { ...s, description: "One sentence on what kinds of items were reviewed and left out this month." },
    regulation: { type: "array", description: "Rules, bills, bulletins and enforcement on AI that touch commercial health insurance. Cover MA, NH, RI and ME first, then at most four Federal or national items. If research found nothing for a state, include no row for it.", items: { type: "object", required: ["jurisdiction", "item", "status", "sourceUrl"], properties: { jurisdiction: { type: "string", enum: JURISDICTIONS }, item: s, status: { ...s, description: "e.g. In effect, Passed, In committee, Proposed, Guidance issued" }, effective: { ...s, description: "Effective or next key date, if stated" }, touches: { ...s, description: "Which commercial functions it touches" }, sourceUrl: s, sourceName: s } } },
    modelGuide: { type: "array", description: "5 to 7 rows: for everyday jobs a non-technical insurance professional does in Microsoft 365 Copilot, which available model family (Claude or GPT) to pick and why. Only name models the research notes confirm are available in Copilot; otherwise say 'Claude' or 'GPT' generically.", items: { type: "object", required: ["job", "pick", "why"], properties: { job: s, pick: s, why: s } } },
    modelNote: { ...s, description: "One or two sentences on what changed in models this month, in plain language." },
    ideas: { type: "array", description: "3 to 5 things a commercial-team member (product, sales, underwriting, account management, actuarial, strategy) could try this month in Microsoft 365 Copilot using only public information or their own non-member documents.", items: { type: "object", required: ["title", "role", "what", "prompt", "effort"], properties: { title: s, role: { ...s, description: "Who it is for" }, what: { ...s, description: "What it does and why it is worth trying now, two sentences." }, prompt: { ...s, description: "A starter prompt they can paste, with [BRACKETED] placeholders." }, effort: { type: "string", enum: ["low", "medium", "high"] }, caution: { ...s, description: "One data or accuracy caution, if any." } } } },
    outlook: { type: "object", required: ["watchNext"], properties: { upgraded: cited("One belief about AI in commercial insurance this month's evidence strengthens or brings closer, and why."), unchanged: cited("One belief that holds."), downgraded: cited("One belief the evidence weakens."), watchNext: { type: "array", items: cited("One dated thing to watch next month."), description: "Up to 4." } } },
  },
};

const RESEARCH_SYSTEM = `You are a research assistant preparing notes for a monthly AI briefing read by the commercial (employer group and individual) team at a regional New England health insurer. Search the web and report only what the pages you find actually say.
Rules: give every item its date and the exact URL of the page it came from. Prefer primary sources (regulators, legislatures, company newsrooms, official leaderboards) over aggregators. If you cannot confirm something, say "not confirmed" rather than guessing. Do not pad: a short accurate list beats a long one. Write plain notes, one item per bullet.`;

type Topic = { key: string; label: string; ask: (ctx: { month: string; competitors: string[] }) => string; maxUses: number };
const TOPICS: Topic[] = [
  { key: "regulation", label: "Regulation", maxUses: 8, ask: ({ month }) => `As of ${month}, find current rules, bills, regulator bulletins, attorney-general actions and lawsuits about the use of AI or algorithms by health insurers that apply in Massachusetts, New Hampshire, Rhode Island and Maine. Look at each state's insurance regulator and legislature (for example adoption of the NAIC model bulletin on insurers' use of AI, and bills limiting AI in prior authorization, utilization review or medical-necessity denials). Then, briefly, the most important federal or national items for commercial insurers (CMS interoperability and prior authorization API deadlines, federal action on state AI laws, NAIC activity, major court cases on AI claim denials). For each: jurisdiction, what it is, status, effective or next date, which insurer functions it touches, URL.` },
  { key: "payers", label: "Payers", maxUses: 7, ask: ({ month, competitors }) => `Find what health insurers have announced or reported about their own use of AI in roughly the two months before ${month}: deployments, pilots, measured results, earnings-call claims, partnerships, and problems (lawsuits, retractions, regulator findings). Check these carriers first: ${competitors.join(", ")}. Then the largest national carriers. For each item: carrier, what, which function (product and pricing, sales and underwriting, member services, utilization management, claims and appeals, provider network, fraud), any number reported, date, URL.` },
  { key: "models", label: "Models", maxUses: 5, ask: ({ month }) => `As of ${month}: (1) Which frontier AI models did Anthropic and OpenAI release or update in the last three months, and what is each best at, in plain terms? (2) Which Claude and GPT models can a business user currently choose inside Microsoft 365 Copilot (Copilot chat, Researcher, Copilot Studio), per Microsoft's own pages?` },
  { key: "vendors", label: "Vendors and capability", maxUses: 6, ask: ({ month }) => `Find notable developments in roughly the two months before ${month} from (a) vendors that sell AI to health insurers (prior authorization, claims, call centre and member service, underwriting and broker quoting, provider data, payment integrity): launches, payer customers named, funding or acquisitions involving a payer customer; (b) Microsoft 365 Copilot features that a non-technical business user can now use (agents, Researcher, Excel and PowerPoint features); (c) provider-side AI that changes payer costs (AI coding and documentation, AI-drafted appeals). For each: who, what, date, URL.` },
];

const WRITE_SYSTEM = `You write the monthly AI briefing for the commercial team (product, sales, underwriting, account management, actuarial, strategy; no IT staff) at OUR CARRIER, a regional New England health insurer. Readers use Microsoft 365 Copilot with Claude and GPT models. They want to know what changed in AI outside the company that should change what they do.

Rules:
- Use only the RESEARCH NOTES, NEWS and PODCAST list given. Never add facts from memory. Footnote as you go: every link in the material has an id in square brackets next to it, like [S14]. End every sentence that states a fact, figure, date or someone's claim with the id of the source it rests on, exactly as shown, for example "…rose 12% in 2026. [S14]" or "[S3][S27]" for two sources. This applies to every text field, including the three bottom-line points. A sentence that is your own implication or advice needs no footnote. Never invent an id; unknown ids are deleted before publishing.
- PODCAST rows are what people said, not established facts. They belong in "builders" and may inform the outlook, but a podcast claim alone is never a signal. Every signal and regulation row must carry a sourceUrl copied character for character from the notes or the news list; rows with any other link are deleted before publishing.
- A signal is one concrete development. Its "soWhat" must be an implication for a regional commercial carrier, never a restatement. If you cannot say what a reader would do differently, leave the item out.
- Be selective: most items reviewed should not clear the filter. Skip consumer AI launches, funding rounds without a payer customer, and benchmark news.
- Place each signal on the one value-chain stage it bears on most. It is fine for stages to have no signals.
- The readers do not run utilization management, prior authorization or claims. Include a signal on those stages only when it has a consequence for the commercial team (a rule that applies to the insured products they sell, a question employers or brokers will ask, a competitor's exposure a seller can use, a cost that reaches pricing), and make the "soWhat" state that consequence. Otherwise leave it out. Give first place to signals about product and plan design, sales and quoting, underwriting and pricing, account management and member service.
- Regulation: Massachusetts, New Hampshire, Rhode Island and Maine first, then a short federal and national list.
- You know nothing about our internal plans, pilots, policies or current practices. Never state or imply what our company does today (for example, do not say our denials get human review); say what the team should check or prepare instead. Write the outlook as beliefs a regional commercial carrier would reasonably hold, and say what evidence moved them.
- Plain, specific English. No hype, no filler.`;

/**
 * Sections on hold: still in the code and in issues already written, but not written for new issues, not shown,
 * not checked by the second model and not signed off. Empty this list to bring them back.
 */
export const PAUSED_SECTIONS: string[] = ["bottom-line", "models", "ideas"];
const paused = (id: string) => PAUSED_SECTIONS.includes(id);
/** An issue whose second half (regulation, model guide, ideas) never got written. */
const isPartial = (d: unknown) => { const x = (d ?? {}) as { partial?: boolean; ideas?: unknown[]; regulation?: unknown[]; modelGuide?: unknown[] }; return !!x.partial || (!x.ideas?.length && !x.regulation?.length && !x.modelGuide?.length); };
type Pod = { claim: string; show: string | null; episode: string | null; date: string | null; link: string | null; speaker: string | null; role: string | null; type: string | null; topics: string[]; view: string | null; verification: string | null; payer: boolean };
const POD_DB = () => process.env.NOTION_PODCAST_DB ?? "f30f21d38bca41a68e6d4607a9972c28";
/**
 * The month's rows from the "AI Podcast Insights" Notion database (one row per claim from tracked AI podcasts), read
 * with a read-only integration key. Without NOTION_TOKEN this returns nothing and the briefing simply has no podcast section.
 */
export async function podcastInsights(since: Date, log: (m: string) => void = () => {}): Promise<Pod[]> {
  const key = process.env.NOTION_TOKEN;
  if (!key) return [];
  type Prop = { title?: Array<{ plain_text: string }>; rich_text?: Array<{ plain_text: string }>; select?: { name: string } | null; multi_select?: Array<{ name: string }>; date?: { start: string } | null; url?: string | null; checkbox?: boolean };
  const txt = (p?: Prop) => ((p?.title ?? p?.rich_text ?? []).map((t) => t.plain_text).join("").trim() || null);
  const out: Pod[] = [];
  try {
    let cursor: string | undefined;
    for (let page = 0; page < 5; page++) {
      const res = await fetch(`https://api.notion.com/v1/databases/${POD_DB()}/query`, {
        method: "POST", signal: AbortSignal.timeout(30_000), headers: { Authorization: `Bearer ${key}`, "Notion-Version": "2022-06-28", "content-type": "application/json" },
        body: JSON.stringify({ page_size: 100, start_cursor: cursor, filter: { timestamp: "created_time", created_time: { on_or_after: since.toISOString() } }, sorts: [{ timestamp: "created_time", direction: "descending" }] }),
      });
      if (!res.ok) { log(`[ai briefing] Notion refused the podcast read: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`); return out; }
      const body = (await res.json()) as { results: Array<{ properties: Record<string, Prop> }>; has_more?: boolean; next_cursor?: string | null };
      for (const r of body.results) {
        const p = r.properties, claim = txt(p.Claim);
        if (claim) out.push({ claim, show: p.Show?.select?.name ?? null, episode: txt(p.Episode), date: p["Episode date"]?.date?.start?.slice(0, 10) ?? null, link: p.Link?.url ?? null, speaker: txt(p.Speaker), role: p["Speaker role"]?.select?.name ?? null, type: p.Type?.select?.name ?? null, topics: (p.Topics?.multi_select ?? []).map((t) => t.name), view: p["Source of view"]?.select?.name ?? null, verification: p.Verification?.select?.name ?? null, payer: !!p["Payer relevant"]?.checkbox });
      }
      if (!body.has_more || !body.next_cursor) break;
      cursor = body.next_cursor;
    }
  } catch (e) { log(`[ai briefing] podcast read failed: ${(e as Error).message}`); }
  return out;
}
const POD_TOPICS = ["AI labs & models", "Enterprise AI adoption", "AI economics & markets", "Healthcare", "Policy & regulation", "AI & jobs", "Compute & infrastructure"];

const norm = (u: string) => u.trim().replace(/#.*$/, "").replace(/\/+$/, "").replace(/^http:/, "https:").toLowerCase();
/** How a link is shown: its stored name (page title, outlet, episode) or its site. */
export const linkName = (refs: Record<string, string> | undefined, u: string) => { const n = refs?.[norm(u)]; if (n) return n; try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return "source"; } };
/** Footnote markers out of a text (for plain exports and short labels). */
export const plain = (t: string | null | undefined) => (t ?? "").replace(/\[\[\d+\]\]/g, "");
export const monthKey = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit" }).format(d).slice(0, 7);
export const monthLabel = (key: string) => new Date(`${key}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

/**
 * Research and write one issue, have a second model check it and a third make the final edit, and store the result as a
 * draft for the owner to review section by section (nothing is published here). With `review`, nothing is researched or
 * rewritten: the issue already published for that month goes through the two model passes as it stands.
 * Returns null when there is no AI key or the write-up failed.
 */
export async function buildAiBriefing(month = monthKey(), log: (m: string) => void = () => {}, opts: { fresh?: boolean; finish?: boolean; review?: boolean } = {}): Promise<AiIssue | null> {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  const since = new Date(Date.now() - WINDOW_DAYS * 864e5);
  const [news, ws, podAll] = await Promise.all([
    db.aiNews.findMany({ where: { relevant: true, OR: [{ publishedAt: { gte: since } }, { publishedAt: null, createdAt: { gte: since } }] }, orderBy: [{ impact: "desc" }, { publishedAt: "desc" }], take: 400, select: { title: true, outlet: true, category: true, impact: true, why: true, url: true, story: true, publishedAt: true } }),
    db.workspace.findFirst({ where: { ownCompetitorId: { not: null } }, select: { id: true, ownCompetitorId: true } }),
    podcastInsights(since, log),
  ]);
  // Podcasts: what was actually said (not the analyst's inferences), with a link, on topics this audience cares about.
  const score = (p: Pod) => (p.payer ? 3 : 0) + p.topics.filter((t) => POD_TOPICS.includes(t)).length + (p.type === "Data point" || p.type === "Prediction" ? 1 : 0);
  const pods = podAll.filter((p) => p.link && p.view !== "Analysis (inference)" && p.topics.some((t) => POD_TOPICS.includes(t))).sort((a, b) => score(b) - score(a)).slice(0, 70);
  const comps = ws ? await db.competitor.findMany({ where: { workspaceId: ws.id }, orderBy: [{ tier: "asc" }, { name: "asc" }], select: { id: true, name: true } }) : [];
  const us = comps.find((c) => c.id === ws?.ownCompetitorId)?.name ?? "a regional New England carrier";
  const competitors = comps.filter((c) => c.id !== ws?.ownCompetitorId).map((c) => c.name).slice(0, 16);
  // One story per event: the judge labels each headline with its underlying story.
  const seen = new Set<string>();
  const stories = news.filter((n) => { const k = (n.story ?? n.title).toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 90);

  const label = monthLabel(month);
  // Research is the expensive part (dozens of searches, a lot of reading), so it is kept for a week: a rewrite, or
  // finishing an issue whose second half failed, reuses it instead of searching again.
  type Kept = { at: string; notes: string; allowed: string[]; sources: number; searches: number; coverage: string[]; titles?: Record<string, string>; urls?: string[] };
  const keepId = `cache:ai-briefing-research:${month}`;
  const keptRow = opts.fresh ? null : await db.rateFile.findUnique({ where: { id: keepId }, select: { stats: true } });
  let kept = (keptRow?.stats ?? null) as Kept | null;
  if (kept && Date.now() - new Date(kept.at).getTime() > 7 * 864e5) kept = null;
  const hadResearch = !!kept || !opts.review;
  if (!kept && opts.review) kept = { at: new Date().toISOString(), notes: "(The research notes for this issue are no longer kept, so only the news and podcast lists below are available.)", allowed: [], sources: 0, searches: 0, coverage: [] };
  if (!kept) {
    log(`[ai briefing] researching ${label}: ${TOPICS.length} topics, ${stories.length} news stories, ${pods.length} podcast claims`);
    // One topic at a time: each pulls a lot of search text, and four at once can trip the per-minute token limit.
    const research: Array<Awaited<ReturnType<typeof claudeResearch>>> = [];
    for (const t of TOPICS) research.push(await claudeResearch({ label: `ai briefing research: ${t.key}`, system: RESEARCH_SYSTEM, user: t.ask({ month: label, competitors }), maxUses: t.maxUses, model: MODEL() }));
    const got = TOPICS.map((t, i) => ({ t, r: research[i] })).filter((x) => x.r);
    if (got.length < 2) { log("[ai briefing] too little research came back; not publishing"); return null; }
    const found: ResearchSource[] = got.flatMap((x) => x.r!.sources);
    kept = {
      at: new Date().toISOString(), sources: found.length, searches: got.reduce((a, x) => a + x.r!.searches, 0), coverage: got.map((x) => x.t.label), allowed: found.map((x) => norm(x.url)), urls: found.map((x) => x.url), titles: Object.fromEntries(found.filter((x) => x.title).map((x) => [norm(x.url), x.title.slice(0, 80)])),
      notes: got.map((x) => `### RESEARCH NOTES: ${x.t.label}\n${x.r!.text.slice(0, 14_000)}\n\nPages these notes came from:\n${x.r!.sources.slice(0, 40).map((p) => `- ${p.url}${p.title ? ` (${p.title.slice(0, 90)})` : ""}`).join("\n")}`).join("\n\n"),
    };
    const row = { carrier: "_cache", carrierName: "_cache", network: "ai-briefing-research", url: "", status: "cache", stats: JSON.parse(JSON.stringify(kept)), processedAt: new Date() };
    await db.rateFile.upsert({ where: { id: keepId }, create: { id: keepId, ...row }, update: row });
  } else log(`[ai briefing] reusing ${label} research from ${kept.at.slice(0, 10)}`);
  // What tracked competitors told investors about AI (earnings calls, investor presentations, 10-Ks), already read and linked.
  const tracked = await db.competitor.findMany({ select: { id: true, name: true } });
  const invReads = await storedInvestor(tracked.map((c) => c.id));
  const inv = tracked.flatMap((c) => { const r = invReads.get(c.id); return r && Date.now() - new Date(r.generatedAt).getTime() < 120 * 864e5 ? r.ai.map((x) => ({ name: r.parent, ...x })) : []; });
  // Every link gets a short id; the writer footnotes sentences with those ids instead of copying long links.
  const ids = new Map<string, { id: string; url: string }>();
  for (const u of [...(kept.urls ?? []), ...stories.map((n) => n.url), ...pods.map((p) => p.link!), ...inv.map((x) => x.sourceUrl)]) if (!ids.has(norm(u))) ids.set(norm(u), { id: `S${ids.size + 1}`, url: u });
  const tag = (u: string) => { const x = ids.get(norm(u)); return x ? `${u} [${x.id}]` : u; };
  const allowed = new Set([...kept.allowed, ...stories.map((n) => norm(n.url)), ...pods.map((p) => norm(p.link!)), ...inv.map((x) => norm(x.sourceUrl))]);
  const invText = inv.map((x) => `- ${x.name} | ${x.type} | ${x.where} | ${x.text} | ${tag(x.sourceUrl)}`).join("\n");
  const podText = pods.map((p) => `- ${p.date ?? "undated"} | ${p.show ?? "podcast"}: ${p.episode ?? ""} | ${p.speaker ?? "speaker unclear"}${p.role ? ` (${p.role})` : ""} | ${p.type ?? "Claim"} | ${p.view ?? ""}${p.verification && p.verification !== "Unverified" ? ` | ${p.verification}` : ""} | ${p.claim.slice(0, 420)} | ${tag(p.link!)}`).join("\n");
  const notes = kept.notes.replace(/https?:\/\/[^\s)>\]]+/g, (u) => tag(u));
  const newsText = stories.map((n) => `- ${n.publishedAt?.toISOString().slice(0, 10) ?? "undated"} | ${n.category ?? ""} | impact ${n.impact ?? 1} | ${n.title}${n.outlet ? ` (${n.outlet})` : ""}${n.why ? ` | ${n.why}` : ""} | ${tag(n.url)}`).join("\n");

  // Written in two halves. This model can't be forced to answer with the tool, so it may think first, and a single
  // reply holding the whole issue ran out of room before the signals were written.
  const P = SCHEMA.properties as Record<string, unknown>;
  const part = (keys: string[]) => ({ type: "object", required: keys.filter((k) => k !== "modelNote"), properties: Object.fromEntries(keys.map((k) => [k, P[k]])) });
  const input = `ISSUE: ${label}\nOUR CARRIER: ${us}\nCARRIERS WE TRACK: ${competitors.join(", ")}\n\n${notes}\n\n### NEWS (screened AI stories from the last ${WINDOW_DAYS} days; one line each, link and its id last)\n${newsText}${pods.length ? `\n\n### PODCAST (claims logged from AI podcasts in the last ${WINDOW_DAYS} days; date | show: episode | speaker | type | basis | claim | link [id])\n${podText}` : ""}${invText ? `\n\n### INVESTOR MATERIALS (what tracked competitors told investors about AI in their latest earnings call, investor presentation and 10-K, already read; type is result, plan, spend or risk; a plan or target is not a result; link and its id last)\n${invText}` : ""}`;
  // The last steps are the same for a fresh write-up and for a published issue sent back for review.
  const finish = async (written: AiIssue, model: string, searches: number, generatedAt: Date): Promise<AiIssue> => {
    // The so-what box is the only summary readers see, so it is written before the check and goes through it.
    const soWhat = written.soWhat ?? (isPartial(written) ? null : await writeSoWhat(written, written.footnotes ?? [], log));
    const { issue: edited, review } = await modelReview({ ...written, soWhat }, input, hadResearch, log);
    const final: AiIssue = { ...edited, modelReview: review, humanReview: null };
    const data = { data: JSON.parse(JSON.stringify(final)), model, searches, generatedAt, approvals: {} };
    await db.aiBriefingDraft.upsert({ where: { month }, create: { month, ...data }, update: data });
    log(`[ai briefing] draft of ${label} is ready for review: ${final.signals.length} signals, ${final.regulation.length} rules, ${review.issues.length} points raised by the second model`);
    return final;
  };
  if (opts.review) {
    const pub = await aiBriefing(month);
    if (!pub) { log(`[ai briefing] no published ${label} issue to review`); return null; }
    return finish(pub.issue, pub.model, kept.searches, pub.generatedAt);
  }
  const ask = async (name: string, keys: string[], need: string): Promise<{ data: Record<string, unknown>; model: string } | null> => {
    for (let attempt = 0; attempt < 2; attempt++) {
      const r = await claudeJson({ label: `ai briefing write-up (${name})`, tool: "record_briefing", schema: part(keys), model: MODEL(), maxTokens: 20_000, timeoutMs: 480_000, system: `${WRITE_SYSTEM}\n\nIn this reply write only these parts of the issue: ${keys.join(", ")}.`, user: input }).catch(() => null);
      const data = (r?.data ?? null) as Record<string, unknown> | null;
      if (r && data && Array.isArray(data[need]) && (data[need] as unknown[]).length) return { data, model: r.model };
      log(`[ai briefing] ${name}: no usable reply (attempt ${attempt + 1})`);
      await new Promise((res) => setTimeout(res, 8000));
    }
    return null;
  };
  // Finishing a half-written issue keeps the signals it already published and only writes the missing half.
  const prior = opts.finish ? await db.aiBriefingDraft.findUnique({ where: { month } }) : null;
  const priorData = prior?.data as (Record<string, unknown> & { partial?: boolean }) | undefined;
  const hasCites = Array.isArray(priorData?.footnotes) && (priorData!.footnotes as unknown[]).length > 0; // an issue written before footnotes is rewritten whole
  const core = priorData && isPartial(priorData) && hasCites && Array.isArray(priorData.signals) && priorData.signals.length ? { data: { bottomLine: priorData.bottomLine, builders: priorData.builders, signals: priorData.signals, leftOut: priorData.leftOut, outlook: priorData.outlook }, model: prior!.model } : await ask("signals", [...(paused("bottom-line") ? [] : ["bottomLine"]), "signals", "leftOut", "builders", "outlook"], "signals");
  if (!core) { log("[ai briefing] the signals didn't come back; not publishing"); return null; }
  const refKeys = ["regulation", ...(paused("models") ? [] : ["modelGuide", "modelNote"]), ...(paused("ideas") ? [] : ["ideas"])];
  const rest = await ask("reference", refKeys, refKeys[refKeys.length - 1]);
  if (!rest) log("[ai briefing] regulation, models and ideas didn't come back; publishing without them");
  const parsed = Issue.safeParse({ ...core.data, ...(rest?.data ?? {}) });
  if (!parsed.success) { log("[ai briefing] the write-up wasn't in the right shape; not publishing"); return null; }
  const r = { model: core.model };
  const d = parsed.data;
  // The guard: a row keeps its place only if its link came from a real search result or the news feed.
  const bare = new Set([...allowed].map((u) => u.split("?")[0]));
  const ok = (u: string) => allowed.has(norm(u)) || bare.has(norm(u).split("?")[0]); // tolerate a dropped tracking parameter, nothing more
  const before = d.signals.length + d.regulation.length;
  const podLinks = new Set(pods.map((p) => norm(p.link!))); // a podcast claim alone is never a signal
  const signals = d.signals.filter((x) => ok(x.sourceUrl) && !podLinks.has(norm(x.sourceUrl))), regulation = d.regulation.filter((x) => ok(x.sourceUrl));
  const dropped = before - signals.length - regulation.length;
  // Citations on statements get the same treatment: an unknown link is removed, the statement stays.
  const keep = (xs: string[] | undefined) => [...new Set((xs ?? []).filter(ok))].slice(0, 3);
  const c = <T extends { sourceUrls?: string[] }>(x: T): T => ({ ...x, sourceUrls: keep(x.sourceUrls) });
  const cn = <T extends { sourceUrls?: string[] }>(x: T | null | undefined) => (x ? c(x) : x);
  const builders = d.builders.filter((b) => ok(b.link)).slice(0, 5);
  const outlook = { upgraded: cn(d.outlook.upgraded), unchanged: cn(d.outlook.unchanged), downgraded: cn(d.outlook.downgraded), watchNext: d.outlook.watchNext.map(c) };
  // A readable name for every link shown: the page title, the news outlet, or the podcast episode.
  const refs: Record<string, string> = {};
  const name = (u: string, n?: string | null) => { if (n && !refs[norm(u)]) refs[norm(u)] = n.slice(0, 80); };
  for (const n of stories) name(n.url, n.outlet);
  for (const p of pods) name(p.link!, [p.show, p.episode].filter(Boolean).join(": "));
  for (const [u, t] of Object.entries(kept.titles ?? {})) name(u, t);
  if (signals.length < 3) { log(`[ai briefing] only ${signals.length} of ${d.signals.length} signals had a link from the research or the news; not publishing. Rejected links: ${d.signals.filter((x) => !ok(x.sourceUrl)).slice(0, 5).map((x) => x.sourceUrl).join(" , ")}`); return null; }
  // Footnotes: turn the writer's [S14] ids into numbered footnotes in reading order; unknown ids disappear.
  const byId = new Map([...ids.values()].map((x) => [x.id, x.url]));
  const footnotes: NonNullable<AiIssue["footnotes"]> = [], numOf = new Map<string, number>();
  const mark = (t: string) => t.replace(/\s*\[(S\d+(?:\s*[,;]\s*S\d+)*)\]/g, (_m, group: string) => group.split(/\s*[,;]\s*/).map((id) => {
    const url = byId.get(id); if (!url) return "";
    if (!numOf.has(id)) { numOf.set(id, footnotes.length + 1); footnotes.push({ n: footnotes.length + 1, url, name: refs[norm(url)] ?? "" }); }
    return `[[${numOf.get(id)}]]`;
  }).join(""));
  const walk = <T,>(v: T): T => (typeof v === "string" ? (/^https?:\/\//.test(v) ? v : mark(v)) : Array.isArray(v) ? v.map(walk) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)])) : v) as T;
  // Reading order decides the numbers: bottom line first, then down the page.
  const body = { bottomLine: walk(d.bottomLine.map(c)), signals: walk(signals), leftOut: walk(d.leftOut), regulation: walk(regulation), modelNote: walk(d.modelNote), modelGuide: walk(d.modelGuide.map(c)), ideas: walk(d.ideas.map(c)), builders: walk(builders), outlook: walk(outlook) };
  const issue: AiIssue = { ...d, ...body, soWhat: null, footnotes, modelNoteSources: keep(d.modelNoteSources), refs, podcasts: pods.length, reviewed: stories.length + kept.sources, cleared: signals.length, dropped, sources: kept.sources, coverage: kept.coverage, partial: !rest };
  return finish(issue, r.model, kept.searches, new Date());
}

/** A stored issue, parsed. */
export async function aiBriefing(month?: string): Promise<{ month: string; issue: AiIssue; model: string; generatedAt: Date } | null> {
  const row = month ? await db.aiBriefing.findUnique({ where: { month } }) : await db.aiBriefing.findFirst({ orderBy: { month: "desc" } });
  return row ? fromRow(row) : null;
}
/** The draft waiting for the owner's review, if there is one (the newest, or a given month's). */
export async function aiDraft(month?: string): Promise<(NonNullable<Awaited<ReturnType<typeof aiBriefing>>> & { approvals: Record<string, { at: string }> }) | null> {
  const row = month ? await db.aiBriefingDraft.findUnique({ where: { month } }) : await db.aiBriefingDraft.findFirst({ orderBy: { month: "desc" } });
  const x = row ? fromRow(row) : null;
  return x && row ? { ...x, approvals: (row.approvals ?? {}) as Record<string, { at: string }> } : null;
}
function fromRow(row: { month: string; data: unknown; model: string; generatedAt: Date }): { month: string; issue: AiIssue; model: string; generatedAt: Date } | null {
  const p = Issue.safeParse(row.data);
  if (!p.success) return null;
  const extra = row.data as Partial<AiIssue>;
  return { month: row.month, model: row.model, generatedAt: row.generatedAt, issue: { ...p.data, reviewed: extra.reviewed ?? 0, cleared: extra.cleared ?? p.data.signals.length, dropped: extra.dropped ?? 0, sources: extra.sources ?? 0, coverage: extra.coverage ?? [], partial: isPartial(row.data), refs: extra.refs ?? {}, podcasts: extra.podcasts ?? 0, footnotes: extra.footnotes ?? [], modelReview: extra.modelReview ?? null, humanReview: extra.humanReview ?? null } };
}

/** The sections the owner signs off one by one, in page order; only the ones this issue actually has. */
export function reviewSections(d: AiIssue): Array<{ id: string; label: string }> {
  return [
    d.soWhat?.points.length ? { id: "so-what", label: "So what" } : null,
    d.bottomLine.length && !paused("bottom-line") ? { id: "bottom-line", label: "Bottom line" } : null,
    { id: "signal-log", label: "Signals" },
    d.regulation.length ? { id: "regulation", label: "Regulation" } : null,
    d.modelGuide.length && !paused("models") ? { id: "models", label: "Models in Copilot" } : null,
    d.ideas.length && !paused("ideas") ? { id: "ideas", label: "Ideas to try" } : null,
    d.builders.length ? { id: "builders", label: "What builders say" } : null,
    { id: "outlook", label: "Outlook" },
  ].filter((x): x is { id: string; label: string } => !!x);
}

// ── Model review: a second model checks the writer's draft, a third decides what to change ──
const REVIEW_MODEL = () => process.env.BRIEFING_REVIEW_MODEL ?? "claude-opus-5-5";
const EDITOR_MODEL = () => process.env.BRIEFING_EDITOR_MODEL ?? "claude-fable-5-2";
const PARTS: Record<string, Array<keyof AiIssue>> = { "so-what": ["soWhat"], "bottom-line": ["bottomLine"], "signal-log": ["signals", "leftOut"], regulation: ["regulation"], models: ["modelGuide", "modelNote"], ideas: ["ideas"], builders: ["builders"], outlook: ["outlook"] };
const SECTION_IDS = Object.keys(PARTS).filter((id) => !paused(id));
const draftText = (d: AiIssue) => SECTION_IDS.filter((id) => id !== "so-what" || d.soWhat).map((id) => `## SECTION ${id}\n${JSON.stringify(Object.fromEntries(PARTS[id].map((k) => [k, d[k]])), null, 1)}`).join("\n\n");
const footText = (d: AiIssue) => (d.footnotes ?? []).map((f) => `[[${f.n}]] ${f.name ? `${f.name} — ` : ""}${f.url}`).join("\n");

const REVIEW_SCHEMA = {
  type: "object", required: ["sections", "issues"],
  properties: {
    sections: { type: "array", description: `One entry per section: ${SECTION_IDS.join(", ")}.`, items: { type: "object", required: ["section", "verdict", "note"], properties: { section: { type: "string", enum: SECTION_IDS }, verdict: { type: "string", enum: ["agree", "disagree"], description: "agree: the section is accurate and fair as written, or needs only minor fixes listed below. disagree: it contains an unsupported or misleading claim that must be fixed before publishing." }, note: { type: "string", description: "One sentence, 30 words or fewer, giving the reason." } } } },
    issues: { type: "array", maxItems: 20, description: "Specific problems, most serious first. Empty if there are none.", items: { type: "object", required: ["section", "quote", "problem", "severity"], properties: { section: { type: "string", enum: SECTION_IDS }, quote: { type: "string", description: "The exact words from the draft that are the problem, copied character for character, 6 to 40 words." }, problem: { type: "string", description: "What is wrong, 30 words or fewer." }, severity: { type: "string", enum: ["high", "medium", "low"] }, suggestion: { type: "string", description: "The fix you would make, 30 words or fewer." } } } },
  },
} as const;
const REVIEW_SYSTEM = `You are the second reader of a monthly AI briefing written by another AI model for the commercial team (product, sales, underwriting, account management, actuarial, strategy; no IT staff) at a regional New England health insurer. Your job is to catch what the writer got wrong before a person reviews it. Be sceptical and specific. Do not rewrite for style.

You are given the DRAFT (by section), its FOOTNOTES (each [[n]] marker and the page it points to) and the MATERIAL the writer worked from (research notes with the pages they came from, a news list and a podcast list).

Check each section:
1. Support: is every footnoted sentence backed by what the MATERIAL says about that source? Flag claims that go beyond it, or that cite the wrong source.
2. Exactness: numbers, dates, names, bill numbers and statuses must match the MATERIAL.
3. Qualifiers: where the MATERIAL says something is unconfirmed, contested, a target, a headline only or from a secondary source, the draft must still say so.
4. Internal claims: the draft must never state or imply what the insurer itself does today. Flag any that does.
5. Reasoning: does each "so what" and each recommended action follow from the facts, or is it a leap?
6. Podcast claims are opinions: flag any presented as fact, or used alone to support a signal.
7. Consistency: the same fact must not appear with different numbers or statuses in two sections.
8. The "so-what" section, when present, is the summary readers see first, written for the insurer by name. Everything in it must follow from the other sections or from the PUBLIC FACTS ABOUT THE INSURER given after the material; flag anything that goes beyond them, overstates a signal, or names a team for an action the facts do not support.

If the MATERIAL does not contain enough to check a claim, say so in the problem ("cannot be checked against the material") with severity low; do not guess. Never use your own memory of events as evidence. Agreeing is a valid result: do not invent problems.`;

const EDIT_SCHEMA = {
  type: "object", required: ["decisions"],
  properties: {
    decisions: { type: "array", description: "One entry per reviewer issue, in the same order, then any fixes of your own.", items: { type: "object", required: ["issue", "decision", "reason"], properties: { issue: { type: "integer", description: "The reviewer issue's number as listed, or -1 for a fix of your own." }, section: { type: "string", enum: SECTION_IDS }, decision: { type: "string", enum: ["accept", "modify", "reject"], description: "accept: the reviewer is right and you make the change. modify: partly right, you make a different change. reject: the draft stands." }, reason: { type: "string", description: "Why, 30 words or fewer." }, find: { type: "string", description: "For accept or modify: the exact text in the draft to replace, copied character for character from ONE text field, long enough to be unique. Omit for reject." }, replace: { type: "string", description: "The text that takes its place. Empty string deletes it." } } } },
    summary: { type: "string", description: "Two sentences for the human reviewer: what the check found and what you changed." },
  },
} as const;
const EDIT_SYSTEM = `You are the final editor of a monthly AI briefing for the commercial team at a regional New England health insurer. One AI model wrote the DRAFT. A second AI model reviewed it and listed ISSUES. You decide each issue and produce the final text, which a person will then review section by section.

For every issue, check the reviewer's point against the MATERIAL yourself, then accept it, modify it or reject it, with a reason. The reviewer can be wrong: reject points the MATERIAL does not bear out. The writer can be wrong: fix what is unsupported.

Rules for changes:
- Change as little as possible. Give the exact text to find and the text to put in its place.
- Never add a fact that is not in the MATERIAL. Never use your own memory of events.
- Keep footnote markers such as [[7]] on the sentences they support. You may move or delete a marker, or reuse one that already appears in the FOOTNOTES list for a source that supports the sentence. Never invent a marker.
- If a claim cannot be supported, soften it to what the MATERIAL does support, or delete it.
- Never state or imply what the insurer itself does today.
- Plain, short sentences; the actor is the subject.
You may add fixes of your own (issue -1) only for clear errors the reviewer missed.

The "so-what" section summarises the others. When you correct a fact in another section that the so-what repeats, add a decision of your own (issue -1, section "so-what") making the same correction there.`;

/** Apply one find-and-replace inside a section's text. It lands only if the text is found in exactly one place. */
function applyEdit(d: AiIssue, section: string | undefined, find: string, replace: string, known: Set<number>): { issue: AiIssue; applied: boolean } {
  const keys = (section && PARTS[section]) || SECTION_IDS.flatMap((s) => PARTS[s]);
  let hits = 0;
  const count = (v: unknown): void => { if (typeof v === "string") { if (!/^https?:\/\//.test(v)) hits += v.split(find).length - 1; } else if (Array.isArray(v)) v.forEach(count); else if (v && typeof v === "object") Object.values(v).forEach(count); };
  for (const k of keys) count(d[k]);
  if (hits !== 1) return { issue: d, applied: false };
  const clean = (t: string) => t.replace(/\[\[(\d+)\]\]/g, (m, n: string) => (known.has(Number(n)) ? m : "")).replace(/\s*\[S\d+\]/g, "");
  const swap = <T,>(v: T): T => (typeof v === "string" ? (/^https?:\/\//.test(v) || !v.includes(find) ? v : v.replace(find, clean(replace)).replace(/ {2,}/g, " ").trim()) : Array.isArray(v) ? v.map(swap) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swap(x)])) : v) as T;
  const next = { ...d } as Record<string, unknown>;
  for (const k of keys) next[k as string] = swap(d[k]);
  return { issue: next as AiIssue, applied: true };
}

/**
 * The two model passes between the writer and the person. A second model checks the draft against the material and
 * agrees or disagrees section by section; a third weighs each point and makes the changes. Everything is recorded so
 * the reviewer on the page can see what was questioned and what was changed.
 */
async function modelReview(d: AiIssue, material: string, hadResearch: boolean, log: (m: string) => void): Promise<{ issue: AiIssue; review: ModelReview }> {
  const base: ModelReview = { reviewer: null, editor: null, at: new Date().toISOString(), hadResearch, sections: [], issues: [] };
  const us = d.soWhat ? await ownCarrier().catch(() => null) : null;
  const user = `# DRAFT\n${draftText(d)}\n\n# FOOTNOTES\n${footText(d)}\n\n# MATERIAL\n${material}${us ? `\n\n# PUBLIC FACTS ABOUT THE INSURER (${us.name}; from public filings and its own website; the so-what section may rely on these)\n- ${us.facts || "A regional New England health insurer."}` : ""}`;
  const r1 = await claudeJson({ label: "ai briefing review (second model)", tool: "record_review", schema: REVIEW_SCHEMA, model: REVIEW_MODEL(), maxTokens: 16_000, timeoutMs: 480_000, system: REVIEW_SYSTEM, user }).catch(() => null);
  const p1 = z.object({ sections: z.array(z.object({ section: z.string(), verdict: z.enum(["agree", "disagree"]).catch("agree"), note: z.string().catch("") })).catch([]), issues: z.array(z.object({ section: z.string(), quote: z.string(), problem: z.string(), severity: z.enum(["high", "medium", "low"]).catch("medium"), suggestion: z.string().nullish() })).catch([]) }).safeParse(r1?.data);
  if (!r1 || !p1.success) { log("[ai briefing] the second-model check didn't come back; the draft goes to review without it"); return { issue: d, review: base }; }
  const review: ModelReview = { ...base, reviewer: r1.model, sections: p1.data.sections.filter((x) => SECTION_IDS.includes(x.section)), issues: p1.data.issues.filter((x) => SECTION_IDS.includes(x.section)).slice(0, 20) };
  log(`[ai briefing] second model (${r1.model}): ${review.sections.filter((x) => x.verdict === "disagree").length} of ${review.sections.length} sections disputed, ${review.issues.length} points raised`);
  if (!review.issues.length) return { issue: d, review: { ...review, summary: "The second model raised no points, so nothing was changed." } };
  const list = review.issues.map((x, i) => `${i}. [${x.section}; ${x.severity}] "${x.quote}"\n   Problem: ${x.problem}${x.suggestion ? `\n   Suggested fix: ${x.suggestion}` : ""}`).join("\n");
  const r2 = await claudeJson({ label: "ai briefing final edit (third model)", tool: "record_edit", schema: EDIT_SCHEMA, model: EDITOR_MODEL(), maxTokens: 16_000, timeoutMs: 480_000, system: EDIT_SYSTEM, user: `${user}\n\n# ISSUES RAISED BY THE REVIEWER\n${list}` }).catch(() => null);
  const p2 = z.object({ decisions: z.array(z.object({ issue: z.number().int().catch(-1), section: z.string().nullish(), decision: z.enum(["accept", "modify", "reject"]).catch("reject"), reason: z.string().catch(""), find: z.string().nullish(), replace: z.string().nullish() })).catch([]), summary: z.string().nullish() }).safeParse(r2?.data);
  if (!r2 || !p2.success) { log("[ai briefing] the third-model edit didn't come back; the reviewer's points are shown unresolved"); return { issue: d, review: { ...review, summary: "The final edit did not run, so the second model's points below are unresolved." } }; }
  const known = new Set((d.footnotes ?? []).map((f) => f.n));
  let out = d, changed = 0;
  for (const x of p2.data.decisions) {
    const target = x.issue >= 0 ? review.issues[x.issue] : null;
    const section = target?.section ?? (x.section && SECTION_IDS.includes(x.section) ? x.section : undefined);
    let applied = false;
    if (x.decision !== "reject" && x.find && x.find.length >= 8 && x.replace != null) { const a = applyEdit(out, section, x.find, x.replace, known); out = a.issue; applied = a.applied; if (applied) changed++; }
    const rec = { decision: x.decision, reason: x.reason, applied, after: applied ? (x.replace ?? "") : null };
    if (target) Object.assign(target, rec);
    else if (x.decision !== "reject" && section) review.issues.push({ section, quote: x.find ?? "", problem: "Added by the final editor.", severity: "medium", ...rec });
  }
  log(`[ai briefing] third model (${r2.model}): ${p2.data.decisions.filter((x) => x.decision !== "reject").length} points acted on, ${changed} changes made to the text`);
  return { issue: out, review: { ...review, editor: r2.model, summary: p2.data.summary ?? null } };
}

type SoWhat = NonNullable<AiIssue["soWhat"]>;
const SO_WHAT_SCHEMA = {
  type: "object", required: ["lead", "points"],
  properties: {
    lead: { type: "string", description: "One sentence, 30 words or fewer: the single most important implication of this month for OUR CARRIER's commercial business, and who must act on it." },
    points: { type: "array", minItems: 3, maxItems: 4, description: "Three or four implications, most important first, one team each.", items: { type: "object", required: ["who", "text"], properties: { who: { type: "string", description: "The team that must act, 1-4 words, for example \"Sales and account management\"." }, text: { type: "string", description: "Two sentences, 40 words or fewer in total: what changes for this team at OUR CARRIER, then what the team should do. The team is the subject of the second sentence." } } } },
  },
} as const;
const SO_WHAT_SYSTEM = `You write the "So what" box that opens a monthly AI briefing for the commercial team (product, sales, underwriting, account management, actuarial, strategy; no IT staff) at OUR CARRIER. Readers are busy and not obliged to read on. Answer one question: what does this month mean for OUR CARRIER, and who should do what about it?

Write it as the top of a good memo:
- The key point comes first. The lead sentence must make sense alone.
- The actor is the subject: say who must do what, never only what should happen. No passive voice that hides the actor.
- Familiar information opens a sentence; the new, important thing ends it.
- Short, plain words. No jargon, no hype, no background, no restating the question. Cut any word whose loss changes nothing.
- One point per item, each for a different team. If an item would not change what that team does, leave it out.

Rules of evidence:
- Use only the ISSUE text and the PUBLIC FACTS given. Never add facts from memory.
- Make it specific to OUR CARRIER: its states, its named rivals, its size. Say why the item matters here more or less than at a national carrier, where the material supports it.
- You know nothing about OUR CARRIER's internal plans, tools, policies or current practices. Never state or imply what it does today. Say what each team should check, prepare or decide.
- Sentences that state a fact from the issue end with the same footnote marker the issue uses, exactly as shown, for example [[4]]. Never invent a marker. Advice needs none.
- If the issue says something is unconfirmed or contested, keep that qualifier.
- Use the carrier's name, not "our carrier", at least once in the lead.`;

/** Public facts about the workspace's own carrier, from its strategy read (itself built from public filings and its website). */
async function ownCarrier(): Promise<{ name: string; facts: string } | null> {
  const ws = await db.workspace.findFirst({ where: { ownCompetitorId: { not: null } }, select: { ownCompetitorId: true } });
  if (!ws?.ownCompetitorId) return null;
  const c = await db.competitor.findUnique({ where: { id: ws.ownCompetitorId }, select: { id: true, name: true } });
  if (!c) return null;
  const read = (await storedStrategies([c.id])).get(c.id);
  const facts = read && read !== "thin" ? [read.headline, ...(read.whereTheyPlay ?? [])].filter(Boolean).join("\n- ") : "";
  return { name: c.name, facts };
}

/** The issue as plain text, footnote markers kept, for the so-what writer. */
function digest(d: Pick<AiIssue, "bottomLine" | "signals" | "regulation" | "outlook">): string {
  const o = d.outlook;
  return [
    ...(d.bottomLine.length && !paused("bottom-line") ? ["BOTTOM LINE", ...d.bottomLine.map((b) => `- ${b.title}: ${b.text}`)] : []),
    "SIGNALS", ...d.signals.map((x) => `- [${x.stream}; ${x.stage.replace(/_/g, " ")}; ${x.horizon}] ${x.signal} So what: ${x.soWhat}${x.actionNote ? ` Action: ${x.actionNote}` : ""}`),
    "REGULATION", ...d.regulation.map((x) => `- ${x.jurisdiction}: ${x.item} Status: ${x.status}`),
    "OUTLOOK", ...[o.upgraded, o.unchanged, o.downgraded, ...o.watchNext].filter(Boolean).map((x) => `- ${x!.text}`),
  ].join("\n");
}

/** "So what for us": the box that opens the issue. One small call over the finished issue, so its footnotes are the issue's own. */
async function writeSoWhat(d: Pick<AiIssue, "bottomLine" | "signals" | "regulation" | "outlook">, footnotes: NonNullable<AiIssue["footnotes"]>, log: (m: string) => void): Promise<SoWhat | null> {
  const us = await ownCarrier();
  if (!us || !d.signals.length) return null;
  const r = await claudeJson({ label: "ai briefing so-what", tool: "record_so_what", schema: SO_WHAT_SCHEMA, model: MODEL(), maxTokens: 6000, timeoutMs: 180_000, system: SO_WHAT_SYSTEM, user: `OUR CARRIER: ${us.name}\nPUBLIC FACTS ABOUT ${us.name} (from public filings and its own website):\n- ${us.facts || "A regional New England health insurer."}\n\nISSUE\n${digest(d)}` });
  const p = z.object({ lead: z.string().min(20), points: z.array(z.object({ who: z.string().min(2), text: z.string().min(20) })).min(2) }).safeParse(r?.data);
  if (!p.success) { log("[ai briefing] the so-what box didn't come back; publishing without it"); return null; }
  const known = new Set(footnotes.map((f) => f.n));
  const clean = (t: string) => t.replace(/\s*\[\[(\d+)\]\]/g, (m, n: string) => (known.has(Number(n)) ? `[[${n}]]` : "")).replace(/\s*\[S\d+\]/g, "").trim();
  return { for: us.name, lead: clean(p.data.lead), points: p.data.points.slice(0, 4).map((x) => ({ who: x.who.trim(), text: clean(x.text) })) };
}

/** Give the latest issue its so-what box if it was written before the box existed (or the box failed that day). */
export async function maybeAddSoWhat(log: (m: string) => void): Promise<void> {
  const row = await db.aiBriefing.findFirst({ orderBy: { month: "desc" } });
  const p = row ? Issue.safeParse(row.data) : null;
  if (!row || !p?.success || p.data.soWhat || isPartial(row.data)) return;
  const soWhat = await writeSoWhat(p.data, ((row.data as Partial<AiIssue>).footnotes ?? []), log);
  if (!soWhat) return;
  const fresh = await db.aiBriefing.findUnique({ where: { month: row.month } }); // a rewrite may have landed meanwhile
  if (!fresh || fresh.generatedAt.getTime() !== row.generatedAt.getTime()) return;
  await db.aiBriefing.update({ where: { month: row.month }, data: { data: { ...(fresh.data as Record<string, unknown>), soWhat } } });
  log(`[ai briefing] added the so-what box to ${monthLabel(row.month)}: ${soWhat.points.length} points`);
}

let building = 0, lastCheck = 0, podChecked = false;
export const isBuildingBriefing = () => Date.now() - building < 25 * 60_000;
/** Start (re)writing this month's issue in the background; it takes several minutes. */
export function startAiBriefing(month = monthKey(), mode: "rewrite" | "review" = "rewrite"): boolean {
  if (isBuildingBriefing()) return false;
  building = Date.now();
  void buildAiBriefing(month, (m) => console.log(m), { review: mode === "review" }).catch((e) => console.error(`[ai briefing] failed: ${(e as Error).message}`)).finally(() => { building = 0; });
  return true;
}
/** Record (or withdraw) the owner's sign-off on one section of the draft. */
export async function markReviewed(month: string, section: string, reviewed: boolean): Promise<Record<string, { at: string }> | null> {
  const row = await aiDraft(month);
  if (!row || !reviewSections(row.issue).some((x) => x.id === section)) return null;
  const approvals = { ...row.approvals };
  if (reviewed) approvals[section] = { at: new Date().toISOString() }; else delete approvals[section];
  await db.aiBriefingDraft.update({ where: { month }, data: { approvals } });
  return approvals;
}
/** Publish the draft. Refused (returns the sections still open) until every section has been marked reviewed. */
export async function publishDraft(month: string, by: string): Promise<{ ok: true } | { ok: false; missing: string[] }> {
  const row = await db.aiBriefingDraft.findUnique({ where: { month } });
  const d = row ? await aiDraft(month) : null;
  if (!row || !d) return { ok: false, missing: ["no draft"] };
  const missing = reviewSections(d.issue).filter((x) => !d.approvals[x.id]).map((x) => x.label);
  if (missing.length) return { ok: false, missing };
  const humanReview: HumanReview = { by, at: new Date().toISOString(), sections: d.approvals };
  const data = { data: { ...(row.data as Record<string, unknown>), humanReview }, model: row.model, searches: row.searches, generatedAt: row.generatedAt };
  await db.$transaction([db.aiBriefing.upsert({ where: { month }, create: { month, ...data }, update: data }), db.aiBriefingDraft.delete({ where: { month } })]);
  return { ok: true };
}
/**
 * Background: publish the month's issue on its own. Checked hourly. An issue is written when the current month has
 * none and the last one is at least 20 days old (so a first issue written late in a month isn't followed by another
 * the next day); after that it settles on the 1st.
 */
export async function maybeBuildAiBriefing(log: (m: string) => void): Promise<void> {
  // Once per start-up: say in the log whether the podcast log in Notion can be read, so a bad key shows up before the 1st.
  if (!podChecked) { podChecked = true; if (process.env.NOTION_TOKEN) { const rows = await podcastInsights(new Date(Date.now() - WINDOW_DAYS * 864e5), log); log(`[ai briefing] podcast log check: ${rows.length} claims readable from the last ${WINDOW_DAYS} days`); } else log("[ai briefing] podcast log check: no NOTION_TOKEN set"); }
  if (!process.env.ANTHROPIC_API_KEY || isBuildingBriefing() || Date.now() - lastCheck < 3600e3) return;
  lastCheck = Date.now();
  try { await maybeAddSoWhat(log); } catch (e) { log(`[ai briefing] so-what box failed: ${e instanceof Error ? e.message : e}`); }
  const month = monthKey();
  const [have, draft, last, stories] = await Promise.all([db.aiBriefing.findUnique({ where: { month }, select: { month: true } }), db.aiBriefingDraft.findUnique({ where: { month }, select: { data: true, generatedAt: true } }), db.aiBriefing.findFirst({ orderBy: { generatedAt: "desc" }, select: { generatedAt: true } }), db.aiNews.count({ where: { relevant: true } })]);
  // A draft written without its second half (regulation, models, ideas) is finished later from the kept research.
  if (draft && isPartial(draft.data) && Date.now() - draft.generatedAt.getTime() > 3 * 3600e3) {
    building = Date.now();
    try { await buildAiBriefing(month, log, { finish: true }); } finally { building = 0; }
    return;
  }
  // A new month's issue is written as a draft; it waits for the owner's review and is never published from here.
  if (have || draft || stories < 10 || (last && Date.now() - last.generatedAt.getTime() < 20 * 864e5)) return;
  building = Date.now();
  try { await buildAiBriefing(month, log); } finally { building = 0; }
}
