import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { encodeLineByLine } from "@/features/notes/lib/lineText";
import { detectLanguage } from "./detectLanguage";

const SAMPLES = {
  tr: [
    "Bazen en uzak yol, söylenmemiş iki kelimenin arasıdır.",
    "Seni seviyorum anne",
    "Merhaba Dünya",
    "Her düşüncenin duvarda bir yeri var.",
    "Bugün hava cok guzel ve ben mutluyum",
    "Özgürlük ve bağımsızlık benim karakterimdir.",
    "Yarin yine gelecek olan gunleri bekliyoruz",
  ],
  en: [
    "Sometimes the longest road lies between two unsaid words.",
    "I love you so much",
    "Hello world",
    "Every thought deserves a place on the wall.",
    "Small steps every day still become a long journey.",
    "I love you Ayşe, never forget it",
  ],
  de: [
    "Manchmal liegt der weiteste Weg zwischen zwei ungesagten Worten.",
    "Freiheit besteht aus Not.",
    "Jeder Gedanke verdient einen Platz an der Wand.",
    "Ich vermisse dich",
    "Hallo Welt",
    "Die Liebe ist schön und das Leben ist kurz",
  ],
  fr: [
    "Parfois, le plus long chemin se trouve entre deux mots jamais dits.",
    "Chaque pensée mérite une place sur le mur.",
    "La liberté n'est pas un cadeau",
    "Je t'aime très fort",
    "Merci beaucoup",
  ],
  es: [
    "A veces el camino más largo está entre dos palabras no dichas.",
    "Todo pensamiento merece un lugar en el muro.",
    "Te quiero mucho, mamá",
    "¿Dónde estás?",
    "La vida es muy corta para no decirlo",
  ],
} as const;

describe("card language detection", () => {
  for (const [language, texts] of Object.entries(SAMPLES)) {
    it(`reads ${language} whatever the site language is`, () => {
      // A fallback other than the expected language, so a pass is the text's doing.
      const fallback = language === "en" ? "tr" : "en";
      for (const text of texts) assert.equal(detectLanguage(text, fallback).language, language, text);
    });
  }

  it("falls back to the site language on a short or ambiguous text", () => {
    for (const text of ["Anne", "Love", "Ok tamam", "Berlin 2026", "🙂🙂", "", "Mindot forever", "kkkk zzzz qqqq"]) {
      for (const fallback of ["tr", "de"]) {
        const result = detectLanguage(text, fallback);
        assert.deepEqual([result.language, result.decided, result.confidence], [fallback, false, 0], text);
      }
    }
  });

  it("reads a line-by-line card and ignores an address", () => {
    assert.equal(detectLanguage(encodeLineByLine(["Bir gün", "her şey", "güzel olacak"]), "en").language, "tr");
    assert.equal(detectLanguage("https://example.com/the-and-of-you", "tr").decided, false);
  });

  it("takes an unknown fallback as a browser tag", () => {
    assert.equal(detectLanguage("ok", "de-AT").language, "de");
  });
});
