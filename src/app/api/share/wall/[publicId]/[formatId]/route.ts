import { NextResponse, type NextRequest } from "next/server";
import { getPublicWallShareNotes } from "@/features/profile/repository";
import { getPublicShareFormat } from "@/features/sharing/config/shareFormats";
import { MAX_WALL_CARDS, type WallFormat } from "@/features/sharing/lib/wallLayout";
import { logoTaglineForLanguage, sloganForLanguage } from "@/features/sharing/lib/shareCardData";
import { cachedImageRender } from "@/features/sharing/services/renderCache";
import { renderWallImage } from "@/features/sharing/services/wallImage";

export const runtime = "nodejs";

/**
 * Generates a branded share-card PNG for a personal wall. Public, no
 * sign-in required — a personal wall is only ever read through the same
 * gate as /u/[publicId] (`getPublicWallShareNotes` shares `getPublicWall`'s:
 * unknown, not public or not consented → 404) and the same `status =
 * "approved" AND is_anonymous = false AND show_on_personal_wall = true`
 * filter, so this can never render an anonymous note or anyone's private
 * archive regardless of who requests it (mirrors /api/share/note's
 * "public content, shareable by anyone" policy, not the Memory share
 * route's owner-only one). A disabled wall never even reaches a message
 * query.
 *
 * The cards are the wall's newest (6 on a square, 8 on a story) drawn as
 * the real cards, with a plain-excerpt fallback (services/wallImage.ts).
 */
export async function GET(request: NextRequest, context: { params: Promise<{ publicId: string; formatId: string }> }) {
  const { publicId, formatId } = await context.params;
  // Internal-only formats (the paid Memory PDF's print master) are never
  // generated here — checked before any lookup, not just hidden in the UI.
  const format = getPublicShareFormat(formatId);
  if (!format) {
    return NextResponse.json({ error: "format-not-available" }, { status: 404 });
  }

  const wall = await getPublicWallShareNotes(publicId, MAX_WALL_CARDS[format.id as WallFormat] ?? MAX_WALL_CARDS.square);
  if (wall.status !== "ok" || wall.notes.length === 0) {
    return NextResponse.json({ error: "not-found" }, { status: 404 });
  }
  // A wall has no language of its own: the slogan and the logo's line speak its newest card's.
  const slogan = sloganForLanguage(wall.notes[0].language);
  const logoTagline = logoTaglineForLanguage(wall.notes[0].language);

  const render = async (): Promise<Response> => {
    try {
      return await renderWallImage({ displayName: wall.profile.displayName, notes: wall.notes, format, slogan, logoTagline });
    } catch (error) {
      console.error("renderWallShareCard failed", { formatId, error: error instanceof Error ? error.message : String(error) });
      return NextResponse.json({ error: "render-failed" }, { status: 500 });
    }
  };

  // A wall's newest cards change whenever its owner gets a note approved;
  // they are part of the cache key's input, so a new card means a new image.
  return cachedImageRender(
    request,
    "share-wall",
    { displayName: wall.profile.displayName, notes: wall.notes, format, slogan, logoTagline },
    render
  );
}
