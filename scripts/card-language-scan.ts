/**
 * READ ONLY. Lists the cards whose stored language differs from their text's.
 *
 *   powershell -ExecutionPolicy Bypass -File scripts\card-language.ps1 scan
 *
 * The connection comes from CARD_LANGUAGE_DB_URL only (the .ps1 asks for it
 * with hidden input) and is never printed. Every query runs in a READ ONLY
 * transaction, so the database refuses any write.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import postgres from "postgres";
import { findMismatches, toCsv, type ScannedCard } from "../src/features/messages/lib/languageScan";
import { DELETED_CARD_CONTENT } from "../src/features/messages/lib/deletedCard";

async function main() {
  const url = process.env.CARD_LANGUAGE_DB_URL;
  const out = process.argv[2];
  if (!url || !out) throw new Error("usage: CARD_LANGUAGE_DB_URL=… card-language-scan.ts <out.csv>");
  // Neon's copied address carries `channel_binding`, which this driver would send on as a server setting.
  const address = new URL(url);
  address.searchParams.delete("channel_binding");
  const sql = postgres(address.toString(), { max: 1, prepare: false, onnotice: () => {} });
  try {
    const cards = await sql.begin("isolation level repeatable read read only", (tx) =>
      tx<ScannedCard[]>`select id, content, language, status::text as status from messages where content <> ${DELETED_CARD_CONTENT} order by created_at`
    );
    const mismatches = findMismatches([...cards]);
    mkdirSync(path.dirname(out), { recursive: true });
    writeFileSync(out, toCsv(mismatches), "utf8");
    console.log(`Taranan kart: ${cards.length}`);
    console.log(`Dili uyuşmayan: ${mismatches.length}`);
    console.log(`CSV: ${path.resolve(out)}`);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((error: unknown) => {
  // A driver message can name the host: only its code is shown.
  console.error(`Başarısız: ${(error as { code?: string }).code ?? (error as Error).name}`);
  process.exit(1);
});
