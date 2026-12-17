import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";
import { NextRequest } from "next/server";
import type { MemoryProject } from "./types";

// The JPG download is the PDF download's twin: one route, one gate. Mocked
// dependencies only. Run with module mocks: npm run test:memories

let session: { user: { id: string; role: "user" | "admin" } } | null;
let project: MemoryProject;
let unlockOwner: string | null;
let redeemed: boolean;
const rendered: string[] = [];
let GET: typeof import("@/app/api/memories/[projectId]/download/route").GET;

before(async () => {
  mock.module("@/features/auth/auth", { namedExports: { auth: async () => session, signIn: async () => {}, signOut: async () => {} } });
  mock.module("@/features/auth/requireAdmin", { namedExports: { requireAdmin: async () => (session?.user.role === "admin" ? session.user : null) } });
  mock.module("@/features/memories/repository", {
    namedExports: {
      memoryRepository: { getById: async (id: string) => (id === project.id ? project : null) },
      memoryPdfUnlockRepository: { getByProjectId: async () => (unlockOwner ? { userId: unlockOwner } : null) },
      digitalAccessCodeRepository: { hasRedeemedCodeForProject: async () => redeemed },
      physicalOrderRepository: {},
    },
  });
  mock.module("@/features/memories/services/pdf", { namedExports: { generateMemoryPdf: async () => (rendered.push("pdf"), Buffer.from("pdf")) } });
  mock.module("@/features/memories/services/memoryImage", {
    namedExports: { generateMemoryImage: async () => (rendered.push("jpg"), new ArrayBuffer(3)) },
  });
  ({ GET } = await import("@/app/api/memories/[projectId]/download/route"));
});

beforeEach(() => {
  session = { user: { id: "owner", role: "user" } };
  project = { id: "project-1", createdBy: "owner", outputType: "personal_pdf", frameTemplateId: null, messageId: "m", captureMode: "note_only" } as MemoryProject;
  unlockOwner = "owner";
  redeemed = false;
  rendered.length = 0;
});

const get = (query: string, headers?: Record<string, string>) =>
  GET(new NextRequest(`https://mind-ot.com/api/memories/project-1/download${query}`, { headers }), { params: Promise.resolve({ projectId: "project-1" }) });

describe("memory image download", () => {
  it("serves the unlocked owner a private JPG attachment", async () => {
    const response = await get("?format=jpg");
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "image/jpeg");
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.match(response.headers.get("content-disposition")!, /^attachment; filename="mindot-memory-project-\.jpg"$/);
    assert.deepEqual(rendered, ["jpg"]);
  });

  it("gives the JPG exactly the PDF's refusals, rendering nothing", async () => {
    const cases: [string, () => void, number][] = [
      ["signed out", () => (session = null), 401],
      ["someone else's memory", () => (session = { user: { id: "intruder", role: "user" } }), 403],
      ["not unlocked", () => (unlockOwner = null), 403],
      ["another account's unlock", () => (unlockOwner = "intruder"), 403],
      ["digital frame without a redeemed code", () => (project = { ...project, outputType: "digital_frame" }), 403],
      ["physical gift", () => (project = { ...project, outputType: "physical_gift" }), 403],
    ];
    for (const [name, arrange, status] of cases) {
      for (const query of ["", "?format=jpg"]) {
        session = { user: { id: "owner", role: "user" } };
        project = { ...project, outputType: "personal_pdf" };
        unlockOwner = "owner";
        arrange();
        assert.equal((await get(query)).status, status, `${name} ${query}`);
      }
    }
    assert.deepEqual(rendered, []);
  });

  it("lets the admin fetch it for fulfilment", async () => {
    session = { user: { id: "admin", role: "admin" } };
    unlockOwner = null;
    assert.equal((await get("?format=jpg")).status, 200);
  });

  it("refuses an unknown format and never renders for a router prefetch", async () => {
    assert.equal((await get("?format=gif")).status, 400);
    assert.equal((await get("?format=png")).status, 400);
    assert.equal((await get("?format=jpg", { rsc: "1" })).status, 204);
    assert.deepEqual(rendered, []);
  });
});
