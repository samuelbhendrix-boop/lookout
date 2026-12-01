import { z } from "zod";
import { db } from "@/lib/db";
import { HttpError, parseBody, route } from "@/lib/api";
import { markReviewed, monthKey, publishDraft, startAiBriefing } from "@/lib/aibriefing";

const Month = z.string().regex(/^\d{4}-\d{2}$/);
const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("rewrite"), month: Month.optional() }), // research again if needed, write, model-check: a new draft
  z.object({ action: z.literal("review"), month: Month }), // send the published issue through the model check as it stands
  z.object({ action: z.literal("mark"), month: Month, section: z.string().max(40), reviewed: z.boolean() }),
  z.object({ action: z.literal("publish"), month: Month }),
  z.object({ action: z.literal("discard"), month: Month }),
]);

/**
 * Owner only. The AI briefing is never published by a model: writing or re-checking an issue produces a draft, the owner
 * marks each section reviewed, and only then can the draft be published.
 */
export const POST = route("OWNER", async ({ req, session }) => {
  const b = await parseBody(req, Body);
  if (b.action === "rewrite" || b.action === "review") {
    if (!process.env.ANTHROPIC_API_KEY) throw new HttpError(400, "No AI key is set, so the briefing can't be written");
    return { ok: true, started: startAiBriefing(b.month ?? monthKey(), b.action) };
  }
  if (b.action === "mark") {
    const approvals = await markReviewed(b.month, b.section, b.reviewed);
    if (!approvals) throw new HttpError(404, "No such section in the draft");
    return { approvals };
  }
  if (b.action === "publish") {
    const r = await publishDraft(b.month, session.name?.trim() || "the workspace owner");
    if (!r.ok) throw new HttpError(409, `Not published. Still to review: ${r.missing.join(", ")}`);
    return { ok: true };
  }
  await db.aiBriefingDraft.deleteMany({ where: { month: b.month } });
  return { ok: true };
});
