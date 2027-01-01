import { NextResponse } from "next/server";
import { cardFontRepository } from "@/features/fonts/server/repository";
import { fontStorage } from "@/features/fonts/server/storage";
import { isUploadedFontId } from "@/features/fonts/types";

const TYPES: Record<string, string> = { woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf" };

/** An uploaded font's file: `web` (WOFF2, for the page) or `engine` (the TTF/OTF Satori reads). The browser may keep it forever — a new upload is a new id. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string; file: string }> }) {
  const { id, file } = await params;
  const row = isUploadedFontId(id) && (file === "web" || file === "engine") ? await cardFontRepository.get(id) : null;
  const key = row ? (file === "web" ? row.webKey : row.engineKey) : null;
  const bytes = key ? await fontStorage.get(key) : null;
  if (!key || !bytes) return NextResponse.json({ error: "not-found" }, { status: 404 });
  return new NextResponse(bytes, {
    headers: {
      "Content-Type": TYPES[key.slice(key.lastIndexOf(".") + 1)] ?? "application/octet-stream",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
