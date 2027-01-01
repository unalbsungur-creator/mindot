import type { NoteTemplate } from "@/features/notes/types";
import { isImageBacked } from "./noteCardSatori";
import { readPublicAsset } from "./publicAsset";

/**
 * Loads an image-backed template's real artwork as a `data:` URI — the
 * same technique `shareMasterImages.ts` already uses for the share master
 * backgrounds (Satori/`next/og` can't fetch a relative `/public` path at
 * request time, and this app's `readPublicAsset` already handles both the
 * Cloudflare ASSETS-binding and local-filesystem cases). Returns `null`
 * for a non-image-backed template so callers can treat "no artwork to
 * load" as a plain, typed case rather than an error. `Read fresh per
 * call — no premature caching, same convention as `loadShareMasterImage`.
 */
export async function loadTemplateArtwork(template: NoteTemplate): Promise<string | null> {
  if (!isImageBacked(template)) return null;
  const arrayBuffer = await readPublicAsset(template.image!);
  const buffer = Buffer.from(arrayBuffer);
  const type = template.image!.endsWith(".jpg") ? "image/jpeg" : "image/png";
  return `data:${type};base64,${buffer.toString("base64")}`;
}
