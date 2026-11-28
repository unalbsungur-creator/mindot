/**
 * Answers a 4xx to page POSTs that Next.js would otherwise answer with a 500:
 * a malformed or oversized multipart body, or a Server Action request from a
 * foreign or unreadable Origin. All of them come from handcrafted requests
 * (scanners), never from the app's own forms.
 *
 * The rule: only refuse what Next refuses anyway, so nothing it accepts is
 * affected. The checks mirror next/dist/server/app-render/action-handler.js
 * (Next 16) with its defaults — no `serverActions.allowedOrigins` and the
 * 1 MB body limit. Changing either in next.config.ts means changing this too.
 *
 * Run by worker.ts in front of OpenNext. /api routes (the Apple sign-in
 * callback is a cross-site form POST) are never touched.
 */

export const ACTION_BODY_LIMIT_BYTES = 1024 * 1024;

function reject(status: 400 | 403 | 413, message: string): Response {
  return new Response(message, {
    status,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/** Next's CSRF rule: no Origin is let through; otherwise its host must be the request's host. */
function hasForeignOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (origin === null) return false;
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    // Includes the literal "null".
    return true;
  }
  const forwarded = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwarded || request.headers.get("host") || new URL(request.url).host;
  return originHost !== host;
}

/** The body, `null` once it passes the limit. Reads a clone: the original stays unread. */
async function readWithinLimit(request: Request): Promise<Uint8Array<ArrayBuffer> | null> {
  const reader = request.clone().body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > ACTION_BODY_LIMIT_BYTES) {
      void reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

/** A 4xx response for an invalid page POST, or `null` to let the request through. */
export async function rejectInvalidPagePost(request: Request): Promise<Response | null> {
  if (request.method !== "POST") return null;
  const { pathname } = new URL(request.url);
  if (pathname.startsWith("/api/") || pathname.startsWith("/_next/")) return null;

  const contentType = request.headers.get("content-type") ?? "";
  const isMultipart = contentType.startsWith("multipart/form-data");
  const isFetchAction = request.headers.get("next-action") !== null;
  // Anything else is not a Server Action to Next (URL-encoded posts included): it never fails on them.
  if (contentType === "application/x-www-form-urlencoded" || (!isMultipart && !isFetchAction)) return null;

  if (hasForeignOrigin(request)) return reject(403, "Invalid request origin.");

  // A fetch action with a bad body is already answered with a 4xx by Next.
  if (!isMultipart || isFetchAction) return null;

  if (Number(request.headers.get("content-length") ?? "0") > ACTION_BODY_LIMIT_BYTES) {
    return reject(413, "Request body too large.");
  }
  let body: Uint8Array<ArrayBuffer> | null;
  try {
    body = await readWithinLimit(request);
  } catch {
    // The body couldn't be read here (e.g. the client went away): not ours to judge.
    return null;
  }
  if (body === null) return reject(413, "Request body too large.");
  try {
    await new Response(body, { headers: { "Content-Type": contentType } }).formData();
  } catch {
    return reject(400, "Malformed form data.");
  }
  return null;
}
