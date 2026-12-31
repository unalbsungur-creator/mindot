import assert from "node:assert/strict";
import { before, beforeEach, describe, it, mock } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

// The PDF window's preview: the card's data goes to its owner only, spends no
// Token, and the large view carries the "Preview" mark only while locked.
// Mocked dependencies only. Run with module mocks: npm run test:memories

let session: { user: { id: string } } | null;
let project: Record<string, unknown> | null;
const spent: unknown[] = [];

const message = {
  id: "public",
  content: "Bir düşünce",
  templateId: "classic-yellow",
  fontFamily: "modern",
  textAlign: "auto",
  language: "tr",
  author: null,
  isQuote: false,
  quoteAuthor: null,
  showDate: false,
  createdAt: "2026-12-31T10:00:00.000Z",
};

let actions: typeof import("./preview-actions");

before(async () => {
  mock.module("@/features/auth/auth", { namedExports: { auth: async () => session, signIn: async () => {}, signOut: async () => {} } });
  mock.module("@/features/board/repository", {
    namedExports: { getPublicMessageById: async (id: string) => (id === "public" ? message : null), getTile: async () => ({ messages: [] }) },
  });
  mock.module("@/features/memories/repository", { namedExports: { memoryRepository: { getById: async () => project } } });
  mock.module("@/features/tokens/repository", {
    namedExports: { tokenRepository: { consumeForMemoryPdfUnlock: async (input: unknown) => spent.push(input) } },
  });
  mock.module("@/i18n/LocaleProvider", {
    namedExports: { useLocale: () => ({ dictionary: { memory: { closeButton: "Close", pdfPreviewWatermark: "Preview-mark", pdfPreviewPrevious: "Prev", pdfPreviewNext: "Next" } } }) },
  });
  actions = await import("./preview-actions");
});

beforeEach(() => {
  session = { user: { id: "user-1" } };
  project = { id: "project-1", createdBy: "user-1", messageId: "public", outputType: "personal_pdf", captureMode: "note_only", frameTemplateId: null };
  spent.length = 0;
});

describe("getPdfPreviewData", () => {
  it("gives the owner the card without an unlock, spending nothing", async () => {
    const data = await actions.getPdfPreviewData("project-1");
    assert.equal(data?.primary.content, "Bir düşünce");
    assert.equal(data?.primary.authorName, null);
    assert.equal(data?.primary.createdAt, null, "a hidden date stays hidden");
    assert.equal(data?.language, "tr");
    assert.deepEqual(spent, []);
  });

  it("gives nothing to a signed-out visitor, a stranger, a framed or a withdrawn card", async () => {
    session = null;
    assert.equal(await actions.getPdfPreviewData("project-1"), null);
    session = { user: { id: "someone-else" } };
    assert.equal(await actions.getPdfPreviewData("project-1"), null);
    session = { user: { id: "user-1" } };
    project = { ...project!, frameTemplateId: "classic-navy", outputType: "digital_frame" };
    assert.equal(await actions.getPdfPreviewData("project-1"), null);
    project = { ...project!, frameTemplateId: null, messageId: "gone" };
    assert.equal(await actions.getPdfPreviewData("project-1"), null);
  });
});

describe("the large preview", () => {
  async function render(locked: boolean) {
    const { PdfPreviewViewer } = await import("./components/PdfPreviewViewer");
    const data = (await actions.getPdfPreviewData("project-1"))!;
    return renderToStaticMarkup(
      <PdfPreviewViewer
        preview={{ ...data, backing: null, measureSlogan: (text, size) => text.length * size * 0.6 }}
        backgroundId="ivory-gold"
        locked={locked}
        actions={<button>download-here</button>}
        onChange={() => {}}
        onClose={() => {}}
      />
    );
  }

  it("names the design and its place, and marks a locked page", async () => {
    const html = await render(true);
    assert.match(html, /Ivory Gold/);
    assert.match(html, /3<!-- -->\/<!-- -->12|3\/12/);
    assert.match(html, /Preview-mark/);
    assert.match(html, /download-here/);
    assert.match(html, /images\/pdf\/preview\/ivory-gold\.webp/);
    assert.doesNotMatch(html, /images\/pdf\/web\//, "never the print-size background");
  });

  it("drops the mark once unlocked", async () => {
    assert.doesNotMatch(await render(false), /Preview-mark/);
  });
});
