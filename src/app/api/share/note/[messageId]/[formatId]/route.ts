import { NextResponse, type NextRequest } from "next/server";
import { getPublicMessageById } from "@/features/board/repository";
import { resolveCaptureRegion } from "@/features/memories/lib/captureRegion";
import type { MemoryCaptureMode } from "@/features/memories/types";
import { getPublicShareFormat } from "@/features/sharing/config/shareFormats";
import { logoTaglineForLanguage, sloganForLanguage, toShareCardNote } from "@/features/sharing/lib/shareCardData";
import { cachedImageRender } from "@/features/sharing/services/renderCache";
import { renderShareCard } from "@/features/sharing/services/shareCardRenderer";

export const runtime = "nodejs";

/**
 * Generates a branded share-card PNG for any single approved board note.
 * Public content, so no sign-in is required — the only gate is
 * `getPublicMessageById`, the same approved-only, anonymous-safe read the
 * board itself uses, so a pending/rejected message can never produce a
 * card and an anonymous author's identity never enters the image.
 * `?mode=note_with_surrounding` reuses the exact wall-region capture the
 * Memory flow uses (features/memories/lib/captureRegion.ts) — never a
 * second capture implementation.
 */
export async function GET(request: NextRequest, context: { params: Promise<{ messageId: string; formatId: string }> }) {
  const { messageId, formatId } = await context.params;
  // Internal-only formats (the paid Memory PDF's print master) are never
  // generated here — checked before any lookup, not just hidden in the UI.
  const format = getPublicShareFormat(formatId);
  if (!format) {
    return NextResponse.json({ error: "format-not-available" }, { status: 404 });
  }

  const requestedMode = new URL(request.url).searchParams.get("mode");
  const captureMode: MemoryCaptureMode = requestedMode === "note_with_surrounding" ? "note_with_surrounding" : "note_only";

  const message = await getPublicMessageById(messageId);
  if (!message) {
    return NextResponse.json({ error: "not-found" }, { status: 404 });
  }

  const region = await resolveCaptureRegion(message, captureMode);

  const input = {
    primary: toShareCardNote(region.primary),
    surrounding: region.surrounding.map(toShareCardNote),
    format,
    slogan: sloganForLanguage(message.language),
    logoTagline: logoTaglineForLanguage(message.language),
  };

  // Rendered once per distinct input + deploy and reused from the edge
  // cache (services/renderCache.ts); the cheap approved-only read above
  // still runs every time. An approved revision or any other change to the
  // card changes `input`, hence the cache key — never a stale image.
  try {
    return await cachedImageRender(request, `share-note-${captureMode}`, input, () => renderShareCard(input));
  } catch (error) {
    console.error("renderShareCard failed", { formatId, captureMode, error: error instanceof Error ? error.message : String(error) });
    return NextResponse.json({ error: "render-failed" }, { status: 500 });
  }
}
