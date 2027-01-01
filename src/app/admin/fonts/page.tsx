import { requireAdmin } from "@/features/auth/requireAdmin";
import { fontCatalog } from "@/features/fonts/catalog";
import { uploadedMissingLetters } from "@/features/fonts/admin";
import { cardFontRepository } from "@/features/fonts/server/repository";
import { fontStorage } from "@/features/fonts/server/storage";
import { FontsPageContent, type AdminFont } from "./_components/FontsPageContent";

async function listAdminFonts(): Promise<AdminFont[]> {
  const [rows, usage] = await Promise.all([cardFontRepository.list(), cardFontRepository.usage()]);
  const fonts: AdminFont[] = [];
  for (const font of fontCatalog(rows)) {
    // Only an upload that is off can be missing letters (it can't be switched on then); one file at a time.
    const missing =
      font.source === "uploaded" && !font.enabled
        ? await uploadedMissingLetters(font.id, { repository: cardFontRepository, storage: fontStorage })
        : [];
    fonts.push({ ...font, usage: usage.get(font.id) ?? 0, missing: missing ?? [] });
  }
  return fonts;
}

export default async function AdminFontsPage() {
  const authorized = (await requireAdmin()) !== null;
  return <FontsPageContent authorized={authorized} fonts={authorized ? await listAdminFonts() : []} />;
}
