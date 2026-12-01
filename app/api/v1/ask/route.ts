import { z } from "zod";
import { HttpError, parseBody, route } from "@/lib/api";
import { rateLimit } from "@/lib/rate-limit";
import { ask } from "@/lib/ask";

/** POST /api/v1/ask { q } — answer a plain-English question from the site's own summary figures. */
export const POST = route("VIEWER", async ({ req, session }) => {
  rateLimit(req, `ask:${session.userId}`, 20, 3600);
  const { q } = await parseBody(req, z.object({ q: z.string().trim().min(5).max(400) }));
  const r = await ask(session.workspaceId, q);
  if (!r) throw new HttpError(503, "The question couldn't be answered just now. Try again in a minute.");
  return r;
});
