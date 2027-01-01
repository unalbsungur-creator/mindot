/**
 * The upload request itself (app/api/admin/fonts): admin only, same origin,
 * rate limited, size checked before the body is read. A route rather than a
 * Server Function — those cap a body at 1 MB.
 */
import { MAX_FONT_BYTES, type FontUpload, type FontUploadResult } from "../admin";

export const FONT_UPLOADS_PER_WINDOW = 20;
export const FONT_UPLOAD_WINDOW_SECONDS = 60 * 60;
/** Two files and the form fields. */
const MAX_BODY_BYTES = MAX_FONT_BYTES * 2 + 64 * 1024;

export interface UploadKv {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
}

export interface UploadRequestDeps {
  requireAdmin: () => Promise<{ id: string } | null>;
  /** Workers KV; without it (next dev, tests) this process's memory counts. */
  kv: () => UploadKv | null;
  upload: (input: FontUpload) => Promise<FontUploadResult>;
  now?: () => number;
}

const memory = new Map<string, string>();
const memoryKv: UploadKv = { get: async (key) => memory.get(key) ?? null, put: async (key, value) => void memory.set(key, value) };

async function overLimit(kv: UploadKv, adminId: string, now: number): Promise<boolean> {
  const key = `font-upload:${adminId}`;
  const times = (JSON.parse((await kv.get(key)) ?? "[]") as number[]).filter((time) => time > now - FONT_UPLOAD_WINDOW_SECONDS * 1000);
  if (times.length >= FONT_UPLOADS_PER_WINDOW) return true;
  await kv.put(key, JSON.stringify([...times, now]), { expirationTtl: FONT_UPLOAD_WINDOW_SECONDS });
  return false;
}

/** The request came from a page of this site: the browser's Origin names the host it was sent to. */
function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host === (request.headers.get("host") ?? new URL(request.url).host);
  } catch {
    return false;
  }
}

const fail = (error: string, status: number) => Response.json({ ok: false, error }, { status });

const bytesOf = async (value: FormDataEntryValue | null): Promise<Uint8Array | null> =>
  value && typeof value !== "string" && value.size ? new Uint8Array(await value.arrayBuffer()) : null;

export async function handleFontUpload(request: Request, deps: UploadRequestDeps): Promise<Response> {
  const admin = await deps.requireAdmin();
  if (!admin) return fail("unauthorized", 401);
  if (!sameOrigin(request)) return fail("unauthorized", 403);
  const length = Number(request.headers.get("content-length"));
  if (!Number.isFinite(length) || length <= 0 || length > MAX_BODY_BYTES) return fail("too-large", 413);
  if (await overLimit(deps.kv() ?? memoryKv, admin.id, deps.now?.() ?? Date.now())) return fail("rate-limited", 429);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail("file-required", 400);
  }
  const text = (key: string) => {
    const value = form.get(key);
    return typeof value === "string" ? value : "";
  };
  const result = await deps.upload({
    name: text("name"),
    category: text("category"),
    sourceNote: text("sourceNote"),
    file: await bytesOf(form.get("file")),
    webFile: await bytesOf(form.get("webFile")),
  });
  return Response.json(result, { status: result.ok ? 200 : 400 });
}
