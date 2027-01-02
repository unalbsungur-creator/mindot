/**
 * Sets the language of the cards listed in a reviewed scan CSV. A DRY RUN
 * unless `--apply` is given.
 *
 *   powershell -ExecutionPolicy Bypass -File scripts\card-language.ps1 dry-run
 *   powershell -ExecutionPolicy Bypass -File scripts\card-language.ps1 apply
 *
 * `--apply` also needs CARD_LANGUAGE_BACKUP_BRANCH (the Neon backup branch made
 * for this run) and CARD_LANGUAGE_CONFIRM = "DILLERI-DUZELT <row count>".
 * Only `messages.language` changes, only where it still is what the CSV says,
 * all in one transaction. The CSV keeps the old values.
 */
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { parseChanges } from "../src/features/messages/lib/languageScan";

async function main() {
  const url = process.env.CARD_LANGUAGE_DB_URL;
  const file = process.argv[2];
  const apply = process.argv.includes("--apply");
  if (!url || !file) throw new Error("usage: CARD_LANGUAGE_DB_URL=… card-language-fix.ts <reviewed.csv> [--apply]");

  const changes = parseChanges(readFileSync(file, "utf8"));
  const phrase = `DILLERI-DUZELT ${changes.length}`;
  if (apply && (!process.env.CARD_LANGUAGE_BACKUP_BRANCH?.trim() || process.env.CARD_LANGUAGE_CONFIRM !== phrase)) {
    console.error(`Yazılmadı: yedek branch adı ve "${phrase}" onayı gerekir.`);
    process.exit(2);
  }

  // Neon's copied address carries `channel_binding`, which this driver would send on as a server setting.
  const address = new URL(url);
  address.searchParams.delete("channel_binding");
  const sql = postgres(address.toString(), { max: 1, prepare: false, onnotice: () => {} });
  try {
    const done = await sql.begin(apply ? "read write" : "read only", async (tx) => {
      let count = 0;
      for (const { id, stored, detected } of changes) {
        const rows = apply
          ? await tx`update messages set language = ${detected} where id = ${id} and language = ${stored} returning id`
          : await tx`select id from messages where id = ${id} and language = ${stored}`;
        count += rows.length;
      }
      return count;
    });
    console.log(`CSV satırı: ${changes.length}`);
    console.log(apply ? `Güncellenen kart: ${done}` : `Güncellenecek kart: ${done} (hiçbir şey yazılmadı)`);
    if (done !== changes.length) console.log(`Atlanan (dili taramadan sonra değişmiş ya da kart silinmiş): ${changes.length - done}`);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((error: unknown) => {
  console.error(`Başarısız: ${(error as { code?: string }).code ?? (error as Error).name}`);
  process.exit(1);
});
