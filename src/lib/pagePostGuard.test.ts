import assert from "node:assert/strict";
import { describe, it } from "node:test";
import nextConfig from "../../next.config";
import { ACTION_BODY_LIMIT_BYTES, rejectInvalidPagePost } from "./pagePostGuard";

const SITE = "https://mind-ot.com";
const ACTION = "0123456789abcdef0123456789abcdef0123456789";

function post(path: string, headers: Record<string, string> = {}, body?: BodyInit): Request {
  return new Request(SITE + path, { method: "POST", headers, body });
}

function form(value = "1"): FormData {
  const data = new FormData();
  data.append("field", value);
  return data;
}

async function status(request: Request): Promise<number | null> {
  return (await rejectInvalidPagePost(request))?.status ?? null;
}

const broken = { "content-type": "multipart/form-data; boundary=x" };

describe("invalid page POSTs", () => {
  it("lets the app's own requests through, body still unread", async () => {
    const mpa = post("/", { origin: SITE }, form("hello"));
    assert.equal(await status(mpa), null);
    assert.equal((await mpa.formData()).get("field"), "hello");

    const action = post("/write", { origin: SITE, "next-action": ACTION, "content-type": "text/plain;charset=UTF-8" }, "[]");
    assert.equal(await status(action), null);
    assert.equal(await action.text(), "[]");

    assert.equal(await status(post("/", { origin: SITE, "next-action": ACTION }, form())), null);
    // No Origin at all, and a proxy's forwarded host: Next accepts both.
    assert.equal(await status(post("/", {}, form())), null);
    assert.equal(await status(post("/", { origin: "https://proxy.example", "x-forwarded-host": "proxy.example" }, form())), null);
  });

  it("never touches reads, API routes or non-action posts", async () => {
    assert.equal(await status(new Request(`${SITE}/`)), null);
    const foreign = { origin: "https://appleid.apple.com" };
    assert.equal(
      await status(post("/api/auth/callback/apple", { ...foreign, "content-type": "application/x-www-form-urlencoded" }, "a=1")),
      null
    );
    assert.equal(await status(post("/api/csp-report", broken, "garbage")), null);
    assert.equal(await status(post("/", { ...foreign, "content-type": "application/x-www-form-urlencoded" }, "a=1")), null);
    assert.equal(await status(post("/", { ...foreign, "content-type": "application/json" }, "{}")), null);
    // A fetch action with a broken body already gets a 4xx from Next.
    assert.equal(await status(post("/", { ...broken, "next-action": "x" }, "garbage")), null);
  });

  it("answers 403 to a foreign or unreadable Origin", async () => {
    for (const origin of ["https://other-origin.invalid", "garbage", "null", ""]) {
      assert.equal(await status(post("/", { origin }, form())), 403, `multipart ${origin}`);
      assert.equal(
        await status(post("/", { origin, "next-action": ACTION, "content-type": "text/plain" }, "[]")),
        403,
        `action ${origin}`
      );
    }
  });

  it("answers 400 to a malformed multipart body", async () => {
    assert.equal(await status(post("/", broken, "garbage")), 400);
    assert.equal(await status(post("/", { "content-type": "multipart/form-data" }, "garbage")), 400);
    assert.equal(await status(post("/board", broken, '--x\r\ncontent-disposition: form-data; name="a"\r\n\r\n1')), 400);
    assert.equal(await status(post("/", broken)), 400);
  });

  it("answers 413 above the Server Action body limit, declared or not", async () => {
    const big = "x".repeat(ACTION_BODY_LIMIT_BYTES + 1);
    assert.equal(await status(post("/", {}, form(big))), 413);
    assert.equal(await status(post("/", { ...broken, "content-length": String(big.length) }, "x")), 413);
  });

  it("matches the Next defaults it mirrors", () => {
    // allowedOrigins / bodySizeLimit would change what Next accepts — update the guard with them.
    assert.equal(nextConfig.experimental?.serverActions, undefined);
  });
});
