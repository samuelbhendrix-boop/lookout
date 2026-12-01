import { z } from "zod";
import { db } from "@/lib/db";
import { parseBody, route } from "@/lib/api";

/** POST /api/v1/usage { path } — note that the signed-in person opened a page. Ids in paths are folded so pages group together. */
export const POST = route("BRIEFING", async ({ req, session }) => {
  const { path } = await parseBody(req, z.object({ path: z.string().max(200).regex(/^\/[A-Za-z0-9/_-]*$/) }));
  const folded = path.replace(/\/(c[a-z0-9]{20,}|[0-9a-f-]{20,})(?=\/|$)/g, "/[id]");
  await db.pageView.create({ data: { workspaceId: session.workspaceId, userId: session.userId, path: folded } });
  if (Math.random() < 0.01) await db.pageView.deleteMany({ where: { at: { lt: new Date(Date.now() - 180 * 864e5) } } });
  return { ok: true };
});
