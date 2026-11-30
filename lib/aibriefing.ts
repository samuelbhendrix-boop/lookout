import { z } from "zod";
import { db } from "./db";
import { claudeJson, claudeResearch, type ResearchSource } from "./ai";

/**
 * The monthly AI briefing for a commercial health-insurance team. An agent researches four topics on the web
 * (regulation, what payers are doing, models and benchmarks, vendors and capability), reads the month's screened AI
 * news, and writes one issue in a fixed shape: bottom line, signals placed on the insurer value chain, regulation,
 * a model guide, ideas to try, and how the outlook moved. It publishes on its own, so the guard is mechanical: any
 * signal, rule or benchmark whose link did not come from a real search or the news feed is dropped.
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
const Issue = z.object({
  bottomLine: z.array(z.object({ title: z.string(), text: z.string() })).catch([]),
  signals: z.array(Signal).catch([]),
  leftOut: z.string().nullish(),
  regulation: z.array(z.object({ jurisdiction: z.enum(JURISDICTIONS), item: z.string(), status: z.string(), effective: z.string().nullish(), touches: z.string().nullish(), sourceUrl: z.string(), sourceName: z.string().nullish() })).catch([]),
  modelGuide: z.array(z.object({ job: z.string(), pick: z.string(), why: z.string() })).catch([]),
  modelNote: z.string().nullish(),
  benchmarks: z.array(z.object({ capability: z.string(), benchmark: z.string(), scores: z.array(z.object({ model: z.string(), score: z.string() })), asOf: z.string().nullish(), sourceUrl: z.string(), sourceName: z.string().nullish() })).catch([]),
  ideas: z.array(z.object({ title: z.string(), role: z.string(), what: z.string(), prompt: z.string(), effort: z.enum(["low", "medium", "high"]).catch("low"), caution: z.string().nullish() })).catch([]),
  outlook: z.object({ upgraded: z.string().nullish(), unchanged: z.string().nullish(), downgraded: z.string().nullish(), watchNext: z.array(z.string()).catch([]) }).catch({ watchNext: [] }),
});
export type AiIssue = z.infer<typeof Issue> & { reviewed: number; cleared: number; dropped: number; sources: number; coverage: string[]; partial?: boolean };

const s = { type: "string" } as const;
const SCHEMA = {
  type: "object",
  required: ["bottomLine", "signals", "leftOut", "regulation", "modelGuide", "benchmarks", "ideas", "outlook"],
  properties: {
    bottomLine: { type: "array", description: "Exactly three takeaways for the commercial team, most important first. Each must rest on signals below.", items: { type: "object", required: ["title", "text"], properties: { title: { ...s, description: "8 words or fewer, a claim not a topic" }, text: { ...s, description: "Two sentences: what changed and what the commercial team should do about it." } } } },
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
    benchmarks: { type: "array", description: "Up to 6 rows of published benchmark results relevant to knowledge work: knowledge work, business workflows, long-document reading, chart or visual reading, computer use. No coding benchmarks. Only scores that appear in the research notes with a source link. If the notes contain none, return an empty list.", items: { type: "object", required: ["capability", "benchmark", "scores", "sourceUrl"], properties: { capability: s, benchmark: s, scores: { type: "array", items: { type: "object", required: ["model", "score"], properties: { model: s, score: s } } }, asOf: s, sourceUrl: s, sourceName: s } } },
    ideas: { type: "array", description: "3 to 5 things a commercial-team member (product, sales, underwriting, account management, actuarial, strategy) could try this month in Microsoft 365 Copilot using only public information or their own non-member documents.", items: { type: "object", required: ["title", "role", "what", "prompt", "effort"], properties: { title: s, role: { ...s, description: "Who it is for" }, what: { ...s, description: "What it does and why it is worth trying now, two sentences." }, prompt: { ...s, description: "A starter prompt they can paste, with [BRACKETED] placeholders." }, effort: { type: "string", enum: ["low", "medium", "high"] }, caution: { ...s, description: "One data or accuracy caution, if any." } } } },
    outlook: { type: "object", required: ["watchNext"], properties: { upgraded: { ...s, description: "One belief about AI in commercial insurance this month's evidence strengthens or brings closer, and why." }, unchanged: { ...s, description: "One belief that holds." }, downgraded: { ...s, description: "One belief the evidence weakens." }, watchNext: { type: "array", items: s, description: "Up to 4 dated things to watch next month." } } },
  },
};

const RESEARCH_SYSTEM = `You are a research assistant preparing notes for a monthly AI briefing read by the commercial (employer group and individual) team at a regional New England health insurer. Search the web and report only what the pages you find actually say.
Rules: give every item its date and the exact URL of the page it came from. Prefer primary sources (regulators, legislatures, company newsrooms, official leaderboards) over aggregators. If you cannot confirm something, say "not confirmed" rather than guessing. Do not pad: a short accurate list beats a long one. Write plain notes, one item per bullet.`;

type Topic = { key: string; label: string; ask: (ctx: { month: string; competitors: string[] }) => string; maxUses: number };
const TOPICS: Topic[] = [
  { key: "regulation", label: "Regulation", maxUses: 8, ask: ({ month }) => `As of ${month}, find current rules, bills, regulator bulletins, attorney-general actions and lawsuits about the use of AI or algorithms by health insurers that apply in Massachusetts, New Hampshire, Rhode Island and Maine. Look at each state's insurance regulator and legislature (for example adoption of the NAIC model bulletin on insurers' use of AI, and bills limiting AI in prior authorization, utilization review or medical-necessity denials). Then, briefly, the most important federal or national items for commercial insurers (CMS interoperability and prior authorization API deadlines, federal action on state AI laws, NAIC activity, major court cases on AI claim denials). For each: jurisdiction, what it is, status, effective or next date, which insurer functions it touches, URL.` },
  { key: "payers", label: "Payers", maxUses: 7, ask: ({ month, competitors }) => `Find what health insurers have announced or reported about their own use of AI in roughly the two months before ${month}: deployments, pilots, measured results, earnings-call claims, partnerships, and problems (lawsuits, retractions, regulator findings). Check these carriers first: ${competitors.join(", ")}. Then the largest national carriers. For each item: carrier, what, which function (product and pricing, sales and underwriting, member services, utilization management, claims and appeals, provider network, fraud), any number reported, date, URL.` },
  { key: "models", label: "Models", maxUses: 7, ask: ({ month }) => `As of ${month}: (1) Which frontier AI models did Anthropic and OpenAI release or update in the last three months, and what is each best at, in plain terms? (2) Which Claude and GPT models can a business user currently choose inside Microsoft 365 Copilot (Copilot chat, Researcher, Copilot Studio), per Microsoft's own pages? (3) Find the latest published scores for the current top Claude and GPT models on benchmarks relevant to office knowledge work: knowledge-work tasks, business workflow or agent tasks, long-document reading, chart or visual understanding, and computer use. Use the official leaderboard or the vendor's own report. For each score give benchmark name, model, score exactly as shown, the date of the result and the URL. Skip coding benchmarks. If a score is not on a page you opened, do not report it.` },
  { key: "vendors", label: "Vendors and capability", maxUses: 6, ask: ({ month }) => `Find notable developments in roughly the two months before ${month} from (a) vendors that sell AI to health insurers (prior authorization, claims, call centre and member service, underwriting and broker quoting, provider data, payment integrity): launches, payer customers named, funding or acquisitions involving a payer customer; (b) Microsoft 365 Copilot features that a non-technical business user can now use (agents, Researcher, Excel and PowerPoint features); (c) provider-side AI that changes payer costs (AI coding and documentation, AI-drafted appeals). For each: who, what, date, URL.` },
];

const WRITE_SYSTEM = `You write the monthly AI briefing for the commercial team (product, sales, underwriting, account management, actuarial, strategy; no IT staff) at OUR CARRIER, a regional New England health insurer. Readers use Microsoft 365 Copilot with Claude and GPT models. They want to know what changed in AI outside the company that should change what they do.

Rules:
- Use only the RESEARCH NOTES and NEWS given. Never add facts from memory. Every signal, regulation row and benchmark row must carry a sourceUrl copied character for character from the notes or the news list; rows with any other link are deleted before publishing.
- A signal is one concrete development. Its "soWhat" must be an implication for a regional commercial carrier, never a restatement. If you cannot say what a reader would do differently, leave the item out.
- Be selective: most items reviewed should not clear the filter. Skip consumer AI launches, funding rounds without a payer customer, and general benchmark news (benchmarks go in their own table).
- Place each signal on the one value-chain stage it bears on most. It is fine for stages to have no signals.
- Regulation: Massachusetts, New Hampshire, Rhode Island and Maine first, then a short federal and national list.
- Report benchmark scores exactly as the notes give them. Never estimate, convert or fill in a missing score.
- You know nothing about our internal plans, pilots, policies or current practices. Never state or imply what our company does today (for example, do not say our denials get human review); say what the team should check or prepare instead. Write the outlook as beliefs a regional commercial carrier would reasonably hold, and say what evidence moved them.
- Plain, specific English. No hype, no filler.`;

/** An issue whose second half (regulation, model guide, ideas) never got written. */
const isPartial = (d: unknown) => { const x = (d ?? {}) as { partial?: boolean; ideas?: unknown[]; regulation?: unknown[]; modelGuide?: unknown[] }; return !!x.partial || (!x.ideas?.length && !x.regulation?.length && !x.modelGuide?.length); };
const norm = (u: string) => u.trim().replace(/#.*$/, "").replace(/\/+$/, "").replace(/^http:/, "https:").toLowerCase();
export const monthKey = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit" }).format(d).slice(0, 7);
export const monthLabel = (key: string) => new Date(`${key}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

/** Research, write and store one issue. Returns null when there is no AI key or the write-up failed. */
export async function buildAiBriefing(month = monthKey(), log: (m: string) => void = () => {}, opts: { fresh?: boolean; finish?: boolean } = {}): Promise<AiIssue | null> {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  const since = new Date(Date.now() - WINDOW_DAYS * 864e5);
  const [news, ws] = await Promise.all([
    db.aiNews.findMany({ where: { relevant: true, OR: [{ publishedAt: { gte: since } }, { publishedAt: null, createdAt: { gte: since } }] }, orderBy: [{ impact: "desc" }, { publishedAt: "desc" }], take: 400, select: { title: true, outlet: true, category: true, impact: true, why: true, url: true, story: true, publishedAt: true } }),
    db.workspace.findFirst({ where: { ownCompetitorId: { not: null } }, select: { id: true, ownCompetitorId: true } }),
  ]);
  const comps = ws ? await db.competitor.findMany({ where: { workspaceId: ws.id }, orderBy: [{ tier: "asc" }, { name: "asc" }], select: { id: true, name: true } }) : [];
  const us = comps.find((c) => c.id === ws?.ownCompetitorId)?.name ?? "a regional New England carrier";
  const competitors = comps.filter((c) => c.id !== ws?.ownCompetitorId).map((c) => c.name).slice(0, 16);
  // One story per event: the judge labels each headline with its underlying story.
  const seen = new Set<string>();
  const stories = news.filter((n) => { const k = (n.story ?? n.title).toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 90);

  const label = monthLabel(month);
  // Research is the expensive part (dozens of searches, a lot of reading), so it is kept for a week: a rewrite, or
  // finishing an issue whose second half failed, reuses it instead of searching again.
  type Kept = { at: string; notes: string; allowed: string[]; sources: number; searches: number; coverage: string[] };
  const keepId = `cache:ai-briefing-research:${month}`;
  const keptRow = opts.fresh ? null : await db.rateFile.findUnique({ where: { id: keepId }, select: { stats: true } });
  let kept = (keptRow?.stats ?? null) as Kept | null;
  if (kept && Date.now() - new Date(kept.at).getTime() > 7 * 864e5) kept = null;
  if (!kept) {
    log(`[ai briefing] researching ${label}: ${TOPICS.length} topics, ${stories.length} news stories`);
    // One topic at a time: each pulls a lot of search text, and four at once can trip the per-minute token limit.
    const research: Array<Awaited<ReturnType<typeof claudeResearch>>> = [];
    for (const t of TOPICS) research.push(await claudeResearch({ label: `ai briefing research: ${t.key}`, system: RESEARCH_SYSTEM, user: t.ask({ month: label, competitors }), maxUses: t.maxUses, model: MODEL() }));
    const got = TOPICS.map((t, i) => ({ t, r: research[i] })).filter((x) => x.r);
    if (got.length < 2) { log("[ai briefing] too little research came back; not publishing"); return null; }
    const found: ResearchSource[] = got.flatMap((x) => x.r!.sources);
    kept = {
      at: new Date().toISOString(), sources: found.length, searches: got.reduce((a, x) => a + x.r!.searches, 0), coverage: got.map((x) => x.t.label), allowed: found.map((x) => norm(x.url)),
      notes: got.map((x) => `### RESEARCH NOTES: ${x.t.label}\n${x.r!.text.slice(0, 14_000)}\n\nPages these notes came from:\n${x.r!.sources.slice(0, 40).map((p) => `- ${p.url}${p.title ? ` (${p.title.slice(0, 90)})` : ""}`).join("\n")}`).join("\n\n"),
    };
    const row = { carrier: "_cache", carrierName: "_cache", network: "ai-briefing-research", url: "", status: "cache", stats: JSON.parse(JSON.stringify(kept)), processedAt: new Date() };
    await db.rateFile.upsert({ where: { id: keepId }, create: { id: keepId, ...row }, update: row });
  } else log(`[ai briefing] reusing ${label} research from ${kept.at.slice(0, 10)}`);
  const allowed = new Set([...kept.allowed, ...stories.map((n) => norm(n.url))]);
  const notes = kept.notes;
  const newsText = stories.map((n) => `- ${n.publishedAt?.toISOString().slice(0, 10) ?? "undated"} | ${n.category ?? ""} | impact ${n.impact ?? 1} | ${n.title}${n.outlet ? ` (${n.outlet})` : ""}${n.why ? ` | ${n.why}` : ""} | ${n.url}`).join("\n");

  // Written in two halves. This model can't be forced to answer with the tool, so it may think first, and a single
  // reply holding the whole issue ran out of room before the signals were written.
  const P = SCHEMA.properties as Record<string, unknown>;
  const part = (keys: string[]) => ({ type: "object", required: keys.filter((k) => k !== "modelNote"), properties: Object.fromEntries(keys.map((k) => [k, P[k]])) });
  const input = `ISSUE: ${label}\nOUR CARRIER: ${us}\nCARRIERS WE TRACK: ${competitors.join(", ")}\n\n${notes}\n\n### NEWS (screened AI stories from the last ${WINDOW_DAYS} days; one line each, link last)\n${newsText}`;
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
  const prior = opts.finish ? await db.aiBriefing.findUnique({ where: { month } }) : null;
  const priorData = prior?.data as (Record<string, unknown> & { partial?: boolean }) | undefined;
  const core = priorData && isPartial(priorData) && Array.isArray(priorData.signals) && priorData.signals.length ? { data: { bottomLine: priorData.bottomLine, signals: priorData.signals, leftOut: priorData.leftOut, outlook: priorData.outlook }, model: prior!.model } : await ask("signals", ["bottomLine", "signals", "leftOut", "outlook"], "signals");
  if (!core) { log("[ai briefing] the signals didn't come back; not publishing"); return null; }
  const rest = await ask("reference", ["regulation", "modelGuide", "modelNote", "benchmarks", "ideas"], "ideas");
  if (!rest) log("[ai briefing] regulation, models and ideas didn't come back; publishing without them");
  const parsed = Issue.safeParse({ ...core.data, ...(rest?.data ?? {}) });
  if (!parsed.success) { log("[ai briefing] the write-up wasn't in the right shape; not publishing"); return null; }
  const r = { model: core.model };
  const d = parsed.data;
  // The guard: a row keeps its place only if its link came from a real search result or the news feed.
  const bare = new Set([...allowed].map((u) => u.split("?")[0]));
  const ok = (u: string) => allowed.has(norm(u)) || bare.has(norm(u).split("?")[0]); // tolerate a dropped tracking parameter, nothing more
  const before = d.signals.length + d.regulation.length + d.benchmarks.length;
  const signals = d.signals.filter((x) => ok(x.sourceUrl)), regulation = d.regulation.filter((x) => ok(x.sourceUrl)), benchmarks = d.benchmarks.filter((x) => ok(x.sourceUrl) && x.scores.length > 0);
  const dropped = before - signals.length - regulation.length - benchmarks.length;
  if (signals.length < 3) { log(`[ai briefing] only ${signals.length} of ${d.signals.length} signals had a link from the research or the news; not publishing. Rejected links: ${d.signals.filter((x) => !ok(x.sourceUrl)).slice(0, 5).map((x) => x.sourceUrl).join(" , ")}`); return null; }
  const issue: AiIssue = { ...d, signals, regulation, benchmarks, reviewed: stories.length + kept.sources, cleared: signals.length, dropped, sources: kept.sources, coverage: kept.coverage, partial: !rest };
  const searches = kept.searches;
  const data = { data: JSON.parse(JSON.stringify(issue)), model: r.model, searches, generatedAt: new Date() };
  await db.aiBriefing.upsert({ where: { month }, create: { month, ...data }, update: data });
  log(`[ai briefing] published ${label}: ${signals.length} signals, ${regulation.length} rules, ${benchmarks.length} benchmark rows, ${searches} searches${dropped ? `, ${dropped} unsourced rows dropped` : ""}`);
  return issue;
}

/** A stored issue, parsed. */
export async function aiBriefing(month?: string): Promise<{ month: string; issue: AiIssue; model: string; generatedAt: Date } | null> {
  const row = month ? await db.aiBriefing.findUnique({ where: { month } }) : await db.aiBriefing.findFirst({ orderBy: { month: "desc" } });
  if (!row) return null;
  const p = Issue.safeParse(row.data);
  if (!p.success) return null;
  const extra = row.data as Partial<AiIssue>;
  return { month: row.month, model: row.model, generatedAt: row.generatedAt, issue: { ...p.data, reviewed: extra.reviewed ?? 0, cleared: extra.cleared ?? p.data.signals.length, dropped: extra.dropped ?? 0, sources: extra.sources ?? 0, coverage: extra.coverage ?? [], partial: isPartial(row.data) } };
}

let building = 0, lastCheck = 0;
export const isBuildingBriefing = () => Date.now() - building < 15 * 60_000;
/** Start (re)writing this month's issue in the background; it takes several minutes. */
export function startAiBriefing(fresh = false): boolean {
  if (isBuildingBriefing()) return false;
  building = Date.now();
  void buildAiBriefing(monthKey(), (m) => console.log(m), { fresh }).catch((e) => console.error(`[ai briefing] failed: ${(e as Error).message}`)).finally(() => { building = 0; });
  return true;
}
/**
 * Background: publish the month's issue on its own. Checked hourly. An issue is written when the current month has
 * none and the last one is at least 20 days old (so a first issue written late in a month isn't followed by another
 * the next day); after that it settles on the 1st.
 */
export async function maybeBuildAiBriefing(log: (m: string) => void): Promise<void> {
  if (!process.env.ANTHROPIC_API_KEY || isBuildingBriefing() || Date.now() - lastCheck < 3600e3) return;
  lastCheck = Date.now();
  const month = monthKey();
  const [have, last, stories] = await Promise.all([db.aiBriefing.findUnique({ where: { month }, select: { month: true, data: true, generatedAt: true } }), db.aiBriefing.findFirst({ orderBy: { generatedAt: "desc" }, select: { generatedAt: true } }), db.aiNews.count({ where: { relevant: true } })]);
  // An issue published without its second half (regulation, models, ideas) is finished later from the kept research.
  if (have && isPartial(have.data) && Date.now() - have.generatedAt.getTime() > 3 * 3600e3) {
    building = Date.now();
    try { await buildAiBriefing(month, log, { finish: true }); } finally { building = 0; }
    return;
  }
  if (have || stories < 10 || (last && Date.now() - last.generatedAt.getTime() < 20 * 864e5)) return;
  building = Date.now();
  try { await buildAiBriefing(month, log); } finally { building = 0; }
}
