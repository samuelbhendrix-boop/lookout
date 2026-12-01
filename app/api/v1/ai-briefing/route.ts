import { HttpError, route } from "@/lib/api";
import { startAiBriefing } from "@/lib/aibriefing";

/** Owner only. Start rewriting this month's AI briefing. It runs in the background and takes several minutes. */
export const POST = route("OWNER", async () => {
  if (!process.env.ANTHROPIC_API_KEY) throw new HttpError(400, "No AI key is set, so the briefing can't be written");
  return { ok: true, started: startAiBriefing() };
});
