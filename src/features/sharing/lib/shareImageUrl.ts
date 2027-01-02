import { SHARE_DESIGN_VERSION } from "./shareDesign";

/**
 * The PNG endpoint behind `/share/[messageId]`'s image share. That page
 * only offers the note on its own, so the mode is always `note_only`. The
 * route itself still accepts `?mode=note_with_surrounding`, so image links
 * generated before the wall option was removed keep working.
 */
export function noteShareImageUrl(messageId: string, formatId: string, language?: string): string {
  // The route ignores `lang`: a changed card language gives a new address, so no cached copy is reused.
  const lang = language ? `&lang=${encodeURIComponent(language)}` : "";
  return `/api/share/note/${encodeURIComponent(messageId)}/${encodeURIComponent(formatId)}?mode=note_only&v=${SHARE_DESIGN_VERSION}${lang}`;
}

/** A personal wall's share image. The version keeps a browser from showing the previous design's copy. */
export function wallShareImageUrl(publicId: string, formatId: string): string {
  return `/api/share/wall/${encodeURIComponent(publicId)}/${encodeURIComponent(formatId)}?v=${SHARE_DESIGN_VERSION}`;
}

/** One of the owner's Memory Projects as a share image. */
export function memoryShareImageUrl(projectId: string, formatId: string): string {
  return `/api/share/memory/${encodeURIComponent(projectId)}/${encodeURIComponent(formatId)}?v=${SHARE_DESIGN_VERSION}`;
}
