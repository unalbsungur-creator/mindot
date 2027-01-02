/**
 * Which of the site's five languages a card's text is written in. A small rule
 * set (distinctive letters, frequent words, a few Turkish endings) instead of a
 * trigram library: cards are at most 150 characters, where those guess badly.
 * Pure, so the write form, the server and the scan script agree.
 *
 * Only the card's own text is read — never a quote's author.
 */
import { isLocale, matchBrowserLocale, type Locale } from "@/i18n/config";
import { plainCardText } from "@/features/notes/lib/lineText";

export interface DetectedLanguage {
  language: Locale;
  /** 0–1; 0 when the text did not decide and `language` is the fallback. */
  confidence: number;
  decided: boolean;
}

const words = (list: string) => new Set(list.split(" "));

const WORDS: Record<Locale, Set<string>> = {
  tr: words(
    "bir ve bu şu için ile çok daha ama gibi ben sen biz siz onlar değil ne en her hiç kadar sonra önce var yok mi mı mu mü de da ki o olan olur olmak olsun iyi güzel yeni gün dünya hayat merhaba sevgi seni beni bana sana senin benim bazen şey zaman yol iki insan kendi artık belki çünkü neden nasıl evet hayır teşekkür teşekkürler selam günaydın herkes hep bile diye göre sadece mutlu anne baba aşk umut yarın dün bugün"
  ),
  en: words(
    "the and is are am was were be i you he she it we they my your our me to of in on for with not no do don't does that this but or if so all one every never always love life world hello day today just can will what when how who there here from by at as have has a an some still more than their its it's i'm thank thanks good morning"
  ),
  de: words(
    "der die das und ist sind ich du er sie es wir ihr ein eine einen einem einer nicht kein keine mit von zu auf für den dem des im am auch aber oder wenn wie was wer mein meine dein deine uns mich dich mir dir noch nur schon immer nie alles jeder jede leben welt liebe hallo danke guten aus bei nach so man sich kann wird war bin bist tag heute gut manchmal zwischen freiheit besteht"
  ),
  fr: words(
    "le la les un une des du de et est sont je tu il elle nous vous ils ne pas que qui dans sur pour avec sans mais ou si ce cette mon ma mes ton ta ses son au aux plus jamais toujours tout tous chaque vie monde amour bonjour merci parfois entre deux mots très bien être suis se en y a on"
  ),
  es: words(
    "el la los las un una unos y es son yo tú él ella nosotros que qué de del en por para con sin pero o si no mi mis tu tus su sus me te se lo le más muy nunca siempre todo todos cada vida mundo amor hola gracias como cómo cuando está están estoy ser hay entre dos palabras veces a al día hoy bueno buenos días pensamiento camino"
  ),
};

/** Words that settle the language even of a one- or two-word card. */
const UNMISTAKABLE: Partial<Record<Locale, Set<string>>> = {
  tr: words("merhaba teşekkür teşekkürler selam günaydın seviyorum"),
  en: words("hello thanks"),
  de: words("hallo danke"),
  fr: words("bonjour merci"),
  es: words("hola gracias"),
};

/** `strong`: the letter alone is enough for a short card. */
const LETTERS: { pattern: RegExp; scores: Partial<Record<Locale, number>>; strong?: Locale }[] = [
  { pattern: /[ğşıİ]/u, scores: { tr: 3 }, strong: "tr" },
  { pattern: /ß/u, scores: { de: 3 }, strong: "de" },
  { pattern: /[ñ¿¡]/u, scores: { es: 3 }, strong: "es" },
  { pattern: /[œèêëïàùô]/u, scores: { fr: 2 }, strong: "fr" },
  { pattern: /ä/u, scores: { de: 1.5 } },
  { pattern: /[íóáú]/u, scores: { es: 1.5 } },
  { pattern: /é/u, scores: { fr: 1, es: 0.5 } },
  { pattern: /ç/u, scores: { tr: 1, fr: 1 } },
  { pattern: /[öü]/u, scores: { tr: 1, de: 1 } },
];

const TURKISH_ENDING = /(?:[ıiuü]yor(?:um|sun|uz|sunuz|lar|du|dum)?|m[ıiuü]ş(?:t[ıiuü]r)?|ecek|acak|eceğ\p{L}*|acağ\p{L}*|lar[ıi]n\p{L}*|ler[ıi]n\p{L}*|m[ae]k)$/u;
const FRENCH_ELISION = /^(?:l|d|j|c|n|s|m|t|qu)['’](?=\p{L})/u;

/** `fallback` is used when the text is too short or says too little (normally the writer's site language). */
export function detectLanguage(content: string, fallback: string): DetectedLanguage {
  const fallbackLocale = isLocale(fallback) ? fallback : matchBrowserLocale(fallback);
  const text = plainCardText(content)
    .normalize("NFC")
    .replace(/(?:https?:\/\/|www\.)\S+/giu, " ");
  const scores: Record<Locale, number> = { en: 0, tr: 0, de: 0, fr: 0, es: 0 };
  const strong = new Set<Locale>();
  if (/[¿¡]/u.test(text)) {
    scores.es += 3;
    strong.add("es");
  }

  const tokens = text.match(/\p{L}+(?:['’]\p{L}+)*/gu) ?? [];
  for (const token of tokens) {
    // "İ" lowercases to "i" plus a combining dot; keep it one letter.
    let word = token.replace(/İ/g, "i").toLowerCase().replace(/’/g, "'");
    for (const { pattern, scores: letterScores, strong: settles } of LETTERS) {
      // Lowercasing loses "İ", so the token as typed is tested too.
      if (!pattern.test(word) && !pattern.test(token)) continue;
      for (const [locale, value] of Object.entries(letterScores) as [Locale, number][]) scores[locale] += value;
      if (settles) strong.add(settles);
    }
    if (FRENCH_ELISION.test(word)) {
      scores.fr += 2;
      strong.add("fr");
      word = word.replace(FRENCH_ELISION, "");
    }
    const listed = (Object.keys(WORDS) as Locale[]).filter((locale) => WORDS[locale].has(word));
    for (const locale of listed) scores[locale] += 2 / listed.length;
    for (const [locale, set] of Object.entries(UNMISTAKABLE) as [Locale, Set<string>][]) {
      if (set.has(word)) {
        scores[locale] += 2;
        strong.add(locale);
      }
    }
    if (word.length >= 5 && TURKISH_ENDING.test(word)) scores.tr += 1.5;
  }

  const [[best, top], [, second]] = (Object.entries(scores) as [Locale, number][]).sort((a, b) => b[1] - a[1]);
  const margin = top - second;
  const decided = tokens.length < 3 ? strong.has(best) && margin > 0 : top >= 2 && margin >= 1;
  if (!decided) return { language: fallbackLocale, confidence: 0, decided: false };
  const confidence = Math.round((margin / top) * Math.min(1, top / 6) * 100) / 100;
  return { language: best, confidence, decided: true };
}
