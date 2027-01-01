import { getCloudflareContext } from "@opennextjs/cloudflare";
import { requireAdmin } from "@/features/auth/requireAdmin";
import { uploadCardFont } from "@/features/fonts/admin";
import { fontAdminDeps } from "@/features/fonts/server/adminDeps";
import { handleFontUpload, type UploadKv } from "@/features/fonts/server/upload";

function uploadKv(): UploadKv | null {
  try {
    return (getCloudflareContext().env as { MODERATION_ALERTS_KV?: UploadKv }).MODERATION_ALERTS_KV ?? null;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  return handleFontUpload(request, { requireAdmin, kv: uploadKv, upload: (input) => uploadCardFont(input, fontAdminDeps) });
}
