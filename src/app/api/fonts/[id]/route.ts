import { NextResponse } from "next/server";
import { cardFontRepository } from "@/features/fonts/server/repository";
import { uploadedFontDef } from "@/features/fonts/server/prepare";
import { isUploadedFontId } from "@/features/fonts/types";

/**
 * An uploaded font's layout numbers, for a browser drawing a card written in
 * it. Public like the cards themselves, and served for a switched-off font too
 * (old cards keep it). A font's numbers never change under one id.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const row = isUploadedFontId(id) ? await cardFontRepository.get(id) : null;
  if (!row) return NextResponse.json({ error: "not-found" }, { status: 404 });
  return NextResponse.json(uploadedFontDef(row), { headers: { "Cache-Control": "public, max-age=3600" } });
}
