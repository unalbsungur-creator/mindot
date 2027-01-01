import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { create, type Font } from "fontkit";
import { layoutCardText } from "@/features/notes/lib/cardText";
import { estimateNoteFootprint } from "@/features/notes/lib/footprint";
import { deleteCardFont, MAX_FONT_BYTES, setFontEnabled, uploadCardFont, type FontAdminDeps } from "./admin";
import { BUILTIN_CARD_FONTS } from "./builtin.generated";
import { DEFAULT_CARD_FONT, fontCatalog, isSelectableFont, movedFonts } from "./catalog";
import { LORA, withCharacterMap, withTableTag } from "./fixtures.testutil";
import { analyzeFont, fontMetrics, TURKISH_LETTERS } from "./lib/analyze";
import { sfntToWoff2 } from "./lib/woff2";
import { getCardFont, registerCardFont } from "./registry";
import type { CardFontRow } from "./server/repository";
import { handleFontUpload, type UploadRequestDeps } from "./server/upload";

const lora = create(Buffer.from(LORA)) as Font;
const glyph = (cp: number) => lora.glyphForCodePoint(cp).id;
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz .,";
const WITHOUT_G_BREVE = withCharacterMap(LORA, LETTERS + TURKISH_LETTERS.replace("ğ", "").replace("Ğ", ""), glyph);

describe("Turkish letters", () => {
  it("every shipped font has all of them itself, in both of its files, with a licence", () => {
    assert.equal(BUILTIN_CARD_FONTS.length, 12);
    for (const { id } of BUILTIN_CARD_FONTS) {
      for (const extension of ["ttf", "woff2"]) {
        const font = create(readFileSync(`public/fonts/cards/${id}.${extension}`)) as Font;
        for (const letter of TURKISH_LETTERS) {
          const cp = letter.codePointAt(0)!;
          assert.ok(font.hasGlyphForCodePoint(cp) && font.glyphForCodePoint(cp).path.commands.length > 0, `${id}.${extension} ${letter}`);
        }
      }
      assert.ok(existsSync(`public/fonts/cards/${id}.OFL.txt`), `${id} licence`);
    }
  });

  it("names the letters a file lacks", () => {
    const analysis = analyzeFont(WITHOUT_G_BREVE);
    assert.ok(analysis.ok);
    assert.deepEqual(analysis.missing, ["ğ", "Ğ"]);
  });
});

describe("reading a font file", () => {
  it("refuses what isn't a font, a damaged one and a variable one", () => {
    const error = (bytes: Uint8Array) => {
      const analysis = analyzeFont(bytes);
      return analysis.ok ? null : analysis.error;
    };
    assert.equal(error(new TextEncoder().encode("<svg>not a font</svg>")), "not-a-font");
    assert.equal(error(new Uint8Array([0x77, 0x4f, 0x46, 0x46, 0, 0, 0, 0])), "not-a-font");
    assert.equal(error(LORA.subarray(0, 4000)), "broken");
    assert.equal(error(new Uint8Array([0, 1, 0, 0, 255, 255, 0, 0, 0, 0, 0, 0])), "broken");
    assert.equal(error(withTableTag(LORA, "prep", "fvar")), "variable");
  });

  it("makes a WOFF2 that reads back as the same font", () => {
    const woff2 = sfntToWoff2(LORA);
    assert.ok(woff2.length < LORA.length);
    const read = create(Buffer.from(woff2)) as Font;
    assert.equal(read.postscriptName, lora.postscriptName);
    assert.equal(read.numGlyphs, lora.numGlyphs);
    for (const letter of TURKISH_LETTERS) {
      const cp = letter.codePointAt(0)!;
      assert.equal(read.glyphForCodePoint(cp).path.toSVG(), lora.glyphForCodePoint(cp).path.toSVG(), letter);
    }
  });

  it("never sets a face smaller than Noto Sans", () => {
    const metrics = fontMetrics(lora);
    assert.ok(metrics.sizeFactor >= 1 && metrics.sizeFactor <= 1.3);
  });
});

function memoryDeps(usedBy: string[] = []) {
  const rows = new Map<string, CardFontRow>();
  const files = new Map<string, Uint8Array>();
  const deps: FontAdminDeps = {
    repository: {
      list: async () => [...rows.values()],
      get: async (id) => rows.get(id) ?? null,
      saveSettings: async (changes) => {
        for (const change of changes) rows.set(change.id, { ...(rows.get(change.id) ?? ({ name: null, engineKey: null, webKey: null, namePath: null, nameViewBox: null, sourceNote: null } as CardFontRow)), ...change });
      },
      insertUploaded: async (row) => void rows.set(row.id, { createdAt: new Date(), ...row } as CardFontRow),
      deleteIfUnused: async (id) => {
        const row = usedBy.includes(id) ? undefined : rows.get(id);
        if (row) rows.delete(id);
        return row ?? null;
      },
      usage: async () => new Map(),
    },
    storage: {
      get: async (key) => (files.has(key) ? Uint8Array.from(files.get(key)!).buffer : null),
      put: async (key, bytes) => void files.set(key, bytes),
      delete: async (key) => void files.delete(key),
    },
    trialRender: async () => {},
    newId: () => "u-abc123",
  };
  return { deps, rows, files };
}

const upload = (file: Uint8Array | null, webFile: Uint8Array | null = null) => ({ name: "../../Deneme Yazısı", category: "hand", sourceNote: "test", file, webFile });

describe("uploading", () => {
  it("stores the file and a WOFF2 under names the server made", async () => {
    const { deps, rows, files } = memoryDeps();
    assert.deepEqual(await uploadCardFont(upload(LORA), deps), { ok: true, id: "u-abc123", missing: [] });
    assert.deepEqual([...files.keys()].sort(), ["fonts/u-abc123.ttf", "fonts/u-abc123.woff2"]);
    assert.equal(rows.get("u-abc123")!.enabled, true);
    assert.ok(isSelectableFont("u-abc123", [...rows.values()]));
  });

  it("keeps a font with missing letters switched off, and refuses to switch it on", async () => {
    const { deps, rows } = memoryDeps();
    assert.deepEqual(await uploadCardFont(upload(WITHOUT_G_BREVE), deps), { ok: true, id: "u-abc123", missing: ["ğ", "Ğ"] });
    assert.equal(rows.get("u-abc123")!.enabled, false);
    assert.deepEqual(await setFontEnabled("u-abc123", true, deps), { ok: false, error: "missing-letters" });
    assert.equal(isSelectableFont("u-abc123", [...rows.values()]), false);
  });

  it("refuses a bad file, a file over 2 MB, a lone WOFF2 and one the engine can't draw", async () => {
    const { deps, files } = memoryDeps();
    const error = async (input: ReturnType<typeof upload>, custom = deps) => {
      const result = await uploadCardFont(input, custom);
      return result.ok ? null : result.error;
    };
    assert.equal(await error(upload(null)), "file-required");
    assert.equal(await error(upload(new TextEncoder().encode("hello"))), "not-a-font");
    assert.equal(await error(upload(LORA.subarray(0, 4000))), "broken");
    const big = new Uint8Array(MAX_FONT_BYTES + 1);
    big.set(LORA);
    assert.equal(await error(upload(big)), "too-large");
    assert.equal(await error(upload(LORA, big)), "too-large");
    assert.equal(await error(upload(sfntToWoff2(LORA))), "woff2-needs-outline");
    assert.equal(await error(upload(LORA, sfntToWoff2(readFileSync("public/fonts/cards/nunito.ttf")))), "woff2-mismatch");
    assert.equal(await error(upload(LORA), { ...deps, trialRender: async () => Promise.reject(new Error("no")) }), "cannot-draw");
    assert.equal(files.size, 0);
  });

  it("deletes only an unused upload", async () => {
    const used = memoryDeps(["u-abc123"]);
    await uploadCardFont(upload(LORA), used.deps);
    assert.deepEqual(await deleteCardFont("u-abc123", used.deps), { ok: false, error: "in-use" });
    assert.equal(used.files.size, 2);
    assert.deepEqual(await deleteCardFont("lora", used.deps), { ok: false, error: "shipped" });

    const free = memoryDeps();
    await uploadCardFont(upload(LORA), free.deps);
    assert.deepEqual(await deleteCardFont("u-abc123", free.deps), { ok: true });
    assert.equal(free.files.size + free.rows.size, 0);
  });
});

describe("the upload request", () => {
  const request = (headers: Record<string, string> = {}) => {
    const form = new FormData();
    form.set("name", "Deneme");
    form.set("category", "hand");
    form.set("file", new Blob([Uint8Array.from(LORA)]), "x.ttf");
    const built = new Request("https://mind-ot.test/api/admin/fonts", { method: "POST", body: form });
    const merged = new Headers(built.headers);
    for (const [key, value] of Object.entries({ origin: "https://mind-ot.test", "content-length": String(LORA.length + 1000), ...headers })) merged.set(key, value);
    return new Request(built, { headers: merged });
  };
  const deps = (admin: boolean) => {
    const store = new Map<string, string>();
    const seen: number[] = [];
    const value: UploadRequestDeps = {
      requireAdmin: async () => (admin ? { id: "admin-1" } : null),
      kv: () => ({ get: async (key) => store.get(key) ?? null, put: async (key, v) => void store.set(key, v) }),
      upload: async (input) => {
        seen.push(input.file!.length);
        return { ok: true, id: "u-1", missing: [] };
      },
    };
    return { value, seen };
  };

  it("is the admin's alone, and only from this site", async () => {
    const visitor = deps(false);
    assert.equal((await handleFontUpload(request(), visitor.value)).status, 401);
    const admin = deps(true);
    assert.equal((await handleFontUpload(request({ origin: "https://elsewhere.test" }), admin.value)).status, 403);
    assert.equal(visitor.seen.length + admin.seen.length, 0);
    assert.equal((await handleFontUpload(request(), admin.value)).status, 200);
    assert.deepEqual(admin.seen, [LORA.length]);
  });

  it("refuses an oversized body before reading it, and limits how often", async () => {
    const admin = deps(true);
    assert.equal((await handleFontUpload(request({ "content-length": String(MAX_FONT_BYTES * 3) }), admin.value)).status, 413);
    for (let i = 0; i < 20; i++) assert.equal((await handleFontUpload(request(), admin.value)).status, 200);
    assert.equal((await handleFontUpload(request(), admin.value)).status, 429);
  });
});

describe("the font list", () => {
  const off = (id: string) => ({ id, category: "elegant", enabled: false, position: 0, name: null, namePath: null, nameViewBox: null, sourceNote: null });

  it("offers the original eight and the shipped twelve until the admin says otherwise", () => {
    const catalog = fontCatalog([]);
    assert.equal(catalog.length, 20);
    assert.ok(catalog.every((font) => font.enabled));
    assert.equal(isSelectableFont("comic-sans", []), false);
  });

  it("can switch any off but the default", () => {
    assert.equal(isSelectableFont("lora", [off("lora")]), false);
    assert.equal(isSelectableFont("classic", [off("classic")]), false);
    assert.equal(isSelectableFont(DEFAULT_CARD_FONT, [off(DEFAULT_CARD_FONT)]), true);
  });

  it("moves a font one step within its category", () => {
    const moved = movedFonts(fontCatalog([]), "patrick-hand", -1).map((font) => font.id);
    assert.equal(moved.indexOf("patrick-hand"), moved.indexOf("kalam") - 1);
    assert.deepEqual(movedFonts(fontCatalog([]), "handwritten", -1), []);
  });
});

describe("cards in an added font", () => {
  const text = "Söyleyemediğin bir söz, ığdır şövalyesi çöpçü. ".repeat(3).trim().slice(0, 150);

  it("are laid out with that font's own widths, cut nowhere", () => {
    for (const { id } of BUILTIN_CARD_FONTS) {
      for (const templateId of ["mindot-cream", "mindot-cream-portrait", "standard-quote", "classic-yellow"]) {
        const layout = layoutCardText({ templateId, content: text, fontFamily: id, rows: { main: true } });
        assert.ok(!JSON.stringify(layout).includes("…"), `${id} ${templateId}`);
        assert.ok(estimateNoteFootprint(templateId, text, id).height > 0);
      }
    }
  });

  it("keeps every word whole on the fixed-box cards", () => {
    const phrase = "Söyleyemediğin bir söz, ığdır şövalyesi çöpçü.";
    for (const { id } of BUILTIN_CARD_FONTS) {
      for (const templateId of ["mindot-cream", "mindot-cream-portrait", "standard-classic", "standard-quote"]) {
        const { lines } = layoutCardText({ templateId, content: phrase, fontFamily: id, rows: { main: true } });
        assert.equal(lines.join(" "), phrase, `${id} ${templateId}`);
      }
    }
  });

  it("keeps a switched-off font drawing its old cards", () => {
    assert.ok(getCardFont("lora"));
    registerCardFont({ ...BUILTIN_CARD_FONTS[0], id: "u-old" });
    assert.equal(isSelectableFont("u-old", []), false);
    assert.notDeepEqual(
      layoutCardText({ templateId: "mindot-cream", content: text, fontFamily: "u-old", rows: { main: true } }),
      layoutCardText({ templateId: "mindot-cream", content: text, fontFamily: "modern", rows: { main: true } })
    );
  });
});
