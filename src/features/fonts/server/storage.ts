/**
 * Where uploaded font files live: the CARD_FONTS R2 bucket (production and
 * staging each have their own, wrangler.jsonc). Outside a Worker (next dev,
 * next start, scripts) a folder stands in for it; inside one the binding is
 * required — never a silent fallback.
 */
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { getCloudflareContext } from "@opennextjs/cloudflare";

interface FontBucket {
  get(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
  put(key: string, value: Uint8Array, options?: { httpMetadata?: { contentType: string } }): Promise<unknown>;
  delete(key: string): Promise<void>;
}

export interface FontStorage {
  get(key: string): Promise<ArrayBuffer | null>;
  put(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
  delete(key: string): Promise<void>;
}

const LOCAL_DIR = ".data/card-fonts";

function bucket(): FontBucket | null {
  let env: { CARD_FONTS?: FontBucket };
  try {
    env = getCloudflareContext().env as { CARD_FONTS?: FontBucket };
  } catch {
    return null;
  }
  if (!env.CARD_FONTS) throw new Error("The CARD_FONTS R2 binding is missing.");
  return env.CARD_FONTS;
}

const localPath = (key: string) => path.join(/* turbopackIgnore: true */ process.cwd(), LOCAL_DIR, key);

export const fontStorage: FontStorage = {
  async get(key) {
    const r2 = bucket();
    if (r2) return (await r2.get(key))?.arrayBuffer() ?? null;
    try {
      return Uint8Array.from(await readFile(localPath(key))).buffer;
    } catch {
      return null;
    }
  },
  async put(key, bytes, contentType) {
    const r2 = bucket();
    if (r2) {
      await r2.put(key, bytes, { httpMetadata: { contentType } });
      return;
    }
    await mkdir(path.dirname(localPath(key)), { recursive: true });
    await writeFile(localPath(key), bytes);
  },
  async delete(key) {
    const r2 = bucket();
    if (r2) await r2.delete(key);
    else await unlink(localPath(key)).catch(() => undefined);
  },
};
