import { db } from "@/lib/db";
import { HttpError, route } from "@/lib/api";
import { startInvestorRead } from "@/lib/investor";

/** Start reading one competitor's investor materials (earnings call, investor presentation, 10-K). Runs in the background for a few minutes. */
export const POST = route<{ id: string }>("ANALYST", async ({ session, params }) => {
  const c = await db.competitor.findFirst({ where: { id: params.id, workspaceId: session.workspaceId }, select: { id: true } });
  if (!c) throw new HttpError(404, "Competitor not found");
  if (!process.env.ANTHROPIC_API_KEY) throw new HttpError(400, "No AI key is set, so the materials can't be read");
  startInvestorRead(c.id);
  return { ok: true, started: true };
});
