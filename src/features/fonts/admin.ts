/**
 * What the admin panel does with card fonts: upload, switch on/off, move to
 * another category, reorder, delete. Callers have already checked the admin
 * (admin-actions.ts, app/api/admin/fonts). Server only.
 */
import { analyzeFont, fontMetrics, fontNamePath } from "./lib/analyze";
import { sfntToWoff2 } from "./lib/woff2";
import { DEFAULT_CARD_FONT, fontCatalog, movedFonts, type CatalogFont } from "./catalog";
import type { CardFontRepository } from "./server/repository";
import type { FontStorage } from "./server/storage";
import { CARD_FONT_CATEGORIES, isUploadedFontId, type CardFontCategory } from "./types";

export const MAX_FONT_BYTES = 2 * 1024 * 1024;
export const MAX_FONT_NAME_LENGTH = 40;
export const MAX_SOURCE_NOTE_LENGTH = 500;

export type FontUploadError =
  | "name-required"
  | "invalid-category"
  | "file-required"
  | "too-large"
  | "not-a-font"
  | "broken"
  | "variable"
  | "woff2-needs-outline"
  | "woff2-mismatch"
  | "cannot-draw";

export type FontUploadResult = { ok: true; id: string; missing: string[] } | { ok: false; error: FontUploadError };

export interface FontUpload {
  name: string;
  category: string;
  sourceNote: string;
  /** The TTF or OTF — what Satori (share images, PDF, JPG) draws with. */
  file: Uint8Array | null;
  /** Optional ready-made WOFF2 of the same font; otherwise one is made from `file`. */
  webFile?: Uint8Array | null;
}

export interface FontAdminDeps {
  repository: CardFontRepository;
  storage: FontStorage;
  /** Draws a sentence with the file in the share-image engine; throws if it can't. */
  trialRender: (bytes: Uint8Array) => Promise<void>;
  newId: () => string;
}

const isCategory = (value: string): value is CardFontCategory => (CARD_FONT_CATEGORIES as readonly string[]).includes(value);

/**
 * A file that is a usable font is stored — switched off if it lacks a Turkish
 * letter (the list then says which, and it can't be switched on).
 */
export async function uploadCardFont(input: FontUpload, deps: FontAdminDeps): Promise<FontUploadResult> {
  const name = input.name.trim().slice(0, MAX_FONT_NAME_LENGTH);
  if (!name) return { ok: false, error: "name-required" };
  if (!isCategory(input.category)) return { ok: false, error: "invalid-category" };
  const { file, webFile } = input;
  if (!file?.length) return { ok: false, error: "file-required" };
  if (file.length > MAX_FONT_BYTES || (webFile?.length ?? 0) > MAX_FONT_BYTES) return { ok: false, error: "too-large" };

  const analysis = analyzeFont(file);
  if (!analysis.ok) return { ok: false, error: analysis.error };
  // A WOFF2 can't be turned back into the TTF/OTF the image engine needs.
  if (analysis.kind === "woff2") return { ok: false, error: "woff2-needs-outline" };

  let web: Uint8Array;
  let metrics: ReturnType<typeof fontMetrics>;
  let namePath: ReturnType<typeof fontNamePath>;
  try {
    if (webFile?.length) {
      const supplied = analyzeFont(webFile);
      if (!supplied.ok) return { ok: false, error: supplied.error };
      if (supplied.kind !== "woff2" || supplied.font.postscriptName !== analysis.font.postscriptName || supplied.missing.join() !== analysis.missing.join()) {
        return { ok: false, error: "woff2-mismatch" };
      }
      web = webFile;
    } else {
      web = sfntToWoff2(file);
    }
    metrics = fontMetrics(analysis.font);
    namePath = fontNamePath(analysis.font, name);
  } catch {
    return { ok: false, error: "broken" };
  }
  try {
    await deps.trialRender(file);
  } catch {
    return { ok: false, error: "cannot-draw" };
  }

  // The file names are ours: nothing of what the browser sent reaches a key.
  const id = deps.newId();
  const engineKey = `fonts/${id}.${analysis.kind}`;
  const webKey = `fonts/${id}.woff2`;
  await deps.storage.put(engineKey, file, `font/${analysis.kind}`);
  await deps.storage.put(webKey, web, "font/woff2");
  const count = (await deps.repository.list()).length;
  await deps.repository.insertUploaded({
    id,
    category: input.category,
    enabled: analysis.missing.length === 0,
    position: 1000 + count * 10,
    name,
    sourceNote: input.sourceNote.trim().slice(0, MAX_SOURCE_NOTE_LENGTH) || null,
    advances: metrics.advances,
    sizeFactor: metrics.sizeFactor,
    lineHeight: metrics.lineHeight,
    namePath: namePath.d,
    nameViewBox: namePath.viewBox,
    engineKey,
    webKey,
  });
  return { ok: true, id, missing: analysis.missing };
}

export type FontChangeError = "not-found" | "default-font" | "missing-letters" | "in-use" | "shipped";
export type FontChangeResult = { ok: true } | { ok: false; error: FontChangeError };

const settings = ({ id, category, enabled, position }: CatalogFont) => ({ id, category, enabled, position });

async function findFont(id: string, deps: Pick<FontAdminDeps, "repository">) {
  const catalog = fontCatalog(await deps.repository.list());
  return { catalog, font: catalog.find((item) => item.id === id) };
}

/** The Turkish letters an uploaded font's stored numbers don't cover. */
export async function uploadedMissingLetters(id: string, deps: Pick<FontAdminDeps, "repository" | "storage">): Promise<string[] | null> {
  const row = await deps.repository.get(id);
  const bytes = row?.engineKey ? await deps.storage.get(row.engineKey) : null;
  if (!bytes) return null;
  const analysis = analyzeFont(new Uint8Array(bytes));
  return analysis.ok ? analysis.missing : null;
}

export async function setFontEnabled(id: string, enabled: boolean, deps: Pick<FontAdminDeps, "repository" | "storage">): Promise<FontChangeResult> {
  const { font } = await findFont(id, deps);
  if (!font) return { ok: false, error: "not-found" };
  if (!enabled && id === DEFAULT_CARD_FONT) return { ok: false, error: "default-font" };
  if (enabled && isUploadedFontId(id)) {
    // Checked from the stored file itself, not from anything the page sends.
    const missing = await uploadedMissingLetters(id, deps);
    if (!missing || missing.length) return { ok: false, error: "missing-letters" };
  }
  await deps.repository.saveSettings([{ ...settings(font), enabled }]);
  return { ok: true };
}

export async function setFontCategory(id: string, category: string, deps: Pick<FontAdminDeps, "repository">): Promise<FontChangeResult> {
  const { catalog, font } = await findFont(id, deps);
  if (!font || !isCategory(category)) return { ok: false, error: "not-found" };
  // To the end of its new category.
  const last = Math.max(0, ...catalog.filter((item) => item.category === category).map((item) => item.position));
  await deps.repository.saveSettings([{ ...settings(font), category, position: last + 10 }]);
  return { ok: true };
}

export async function moveFont(id: string, direction: -1 | 1, deps: Pick<FontAdminDeps, "repository">): Promise<FontChangeResult> {
  const { catalog } = await findFont(id, deps);
  await deps.repository.saveSettings(movedFonts(catalog, id, direction).map(settings));
  return { ok: true };
}

/** Only an uploaded font no card is written in; a used one can only be switched off. */
export async function deleteCardFont(id: string, deps: Pick<FontAdminDeps, "repository" | "storage">): Promise<FontChangeResult> {
  if (!isUploadedFontId(id)) return { ok: false, error: "shipped" };
  const row = await deps.repository.deleteIfUnused(id);
  if (!row) return { ok: false, error: (await deps.repository.get(id)) ? "in-use" : "not-found" };
  for (const key of [row.engineKey, row.webKey]) {
    if (key) await deps.storage.delete(key);
  }
  return { ok: true };
}
