import type { LogoTagline } from "../lib/shareCardData";
import type { ShareFormat } from "../types";
import { RENDER_NO_STORE_HEADER } from "./renderCache";
import { renderWallShareCard, renderWallShareCardV2, type WallShareCardV2Note } from "./shareCardRenderer";

/**
 * A wall's image with the real cards, or — if that render fails — with plain
 * excerpts. The V2 render is buffered here so a failure is caught
 * (`ImageResponse` otherwise renders while streaming, after the caller has
 * returned). The fallback is marked never to be cached, so the next request
 * tries the real cards again. Throws only when both fail.
 */
export async function renderWallImage(input: { displayName: string; notes: WallShareCardV2Note[]; format: ShareFormat; slogan: string; logoTagline: LogoTagline | null }): Promise<Response> {
  try {
    const rendered = await renderWallShareCardV2(input);
    return new Response(await rendered.arrayBuffer(), { headers: rendered.headers });
  } catch (error) {
    console.error("renderWallShareCardV2 failed, falling back to the plain wall card", { formatId: input.format.id, error: error instanceof Error ? error.message : String(error) });
    const fallback = await renderWallShareCard({ ...input, notes: input.notes.map((note) => ({ content: note.content, templateId: note.templateId })) });
    fallback.headers.set(RENDER_NO_STORE_HEADER, "1");
    return fallback;
  }
}
