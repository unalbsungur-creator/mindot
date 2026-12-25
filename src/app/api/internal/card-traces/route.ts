import { purgeExpiredCardTraces } from "@/features/messages/traces";
import { recordTracePurge } from "@/features/messages/lib/tracePurge";
import { CRON_SECRET_HEADER, isAuthorizedCronRequest } from "@/features/moderation/alerts/cronAuth";
import { getAlertFlagKv } from "@/features/moderation/alerts/dueFlag";

export const dynamic = "force-dynamic";

/**
 * The daily purge of the deleted-card trail, run by the Worker's cron only
 * when its KV flag says one is due (worker.ts → lib/tracePurge). Same secret
 * and same 404 for anyone else as the moderation-alert route.
 */
export async function POST(request: Request): Promise<Response> {
  if (!isAuthorizedCronRequest(request.headers.get(CRON_SECRET_HEADER), process.env.MODERATION_ALERT_CRON_SECRET)) {
    return new Response("Not found", { status: 404 });
  }
  const now = new Date();
  const { purged, oldestRemaining } = await purgeExpiredCardTraces(now);
  await recordTracePurge(getAlertFlagKv(), oldestRemaining, now);
  return Response.json({ purged }, { headers: { "Cache-Control": "no-store" } });
}
