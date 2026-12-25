import assert from "node:assert/strict";
import { before, describe, it, mock } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { defaultLocale } from "@/i18n/config";
import { LocaleProvider } from "@/i18n/LocaleProvider";
import { getDictionary } from "@/i18n/translations";
import type { ArchiveMessage, SavedCard } from "./types";

// "My Cards": the create button only on published cards, keepsakes only when
// there are some, and other people's saved cards in their own section.
// Mocked dependencies only. Run with module mocks: npm run test:memories

const dictionary = getDictionary(defaultLocale);
let MyCardsContent: typeof import("@/app/me/cards/_components/MyCardsContent").MyCardsContent;

before(async () => {
  mock.module("next/navigation", {
    namedExports: { useSearchParams: () => new URLSearchParams(), usePathname: () => "/me/cards", useRouter: () => ({ push() {}, replace() {}, refresh() {} }) },
  });
  mock.module("@/features/auth/auth", { namedExports: { auth: async () => null, signIn: async () => {}, signOut: async () => {} } });
  mock.module("@/features/memories/actions", { namedExports: { openCardPdf: async () => ({ ok: false }), unlockMemoryPdf: async () => ({ ok: false }) } });
  mock.module("@/features/profile/actions", { namedExports: { setMessageWallVisibility: async () => ({}), deleteMyCard: async () => ({ ok: false }), submitMessageRevision: async () => ({}) } });
  ({ MyCardsContent } = await import("@/app/me/cards/_components/MyCardsContent"));
});

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");

const card = (over: Partial<ArchiveMessage>): ArchiveMessage => ({
  id: "message-1",
  content: "a thought",
  templateId: "classic-yellow",
  fontFamily: "modern",
  textAlign: "auto",
  isQuote: false,
  showDate: false,
  quoteAuthor: null,
  language: "tr",
  isAnonymous: true,
  createdAt: "2026-10-14T12:00:00.000Z",
  state: "published",
  keepsakes: [],
  showOnPersonalWall: true,
  tile: null,
  boardPoint: null,
  pendingContent: null,
  revisionRejectionReason: null,
  ...over,
});

const render = (messages: ArchiveMessage[], savedCards: SavedCard[] = []) =>
  renderToStaticMarkup(
    <LocaleProvider>
      <MyCardsContent isSignedIn messages={messages} savedCards={savedCards} page={1} totalPages={1} />
    </LocaleProvider>
  );

const createButton = () => `>${escapeHtml(dictionary.memory.createPdfImageButton)}</button>`;

describe("My Cards", () => {
  it("gives a published card exactly one create button, and shows its date and state", () => {
    const html = render([card({})]);
    assert.equal(html.split(createButton()).length - 1, 1);
    assert.ok(html.includes(dictionary.archive.statePublished));
    assert.ok(html.includes("2026"), "date shown even with the card's own date turned off");
  });

  it("has no create button for cards that aren't published", () => {
    for (const state of ["pending", "hidden", "not_published"] as const) {
      assert.ok(!render([card({ state })]).includes(createButton()), state);
    }
    assert.ok(render([card({ state: "hidden" })]).includes(escapeHtml(dictionary.archive.stateHidden)));
  });

  it("offers every state as a filter, all first and current", () => {
    const html = render([card({})]);
    assert.ok(html.includes(`aria-current="page"`));
    for (const state of ["published", "pending", "hidden", "not_published"]) assert.ok(html.includes(`href="/me/cards?status=${state}"`), state);
  });

  it("shows a paid digital frame's downloads with its card", () => {
    const html = render([card({ keepsakes: [{ projectId: "p", outputType: "digital_frame", granted: true, physicalOrder: null }] })]);
    assert.ok(html.includes(escapeHtml(dictionary.adminOrders.downloadPdfButton)));
  });

  it("offers delete on each of the user's own cards, in every state, and not on saved ones", () => {
    const menu = `aria-label="${escapeHtml(dictionary.archive.cardMenuLabel)}"`;
    const own = (["published", "pending", "hidden", "not_published"] as const).map((state) => card({ id: state, state }));
    const html = render(own, [{ messageId: "other", note: null, keepsakes: [] }]);
    assert.equal(html.split(menu).length - 1, 4);
  });

  it("lists other people's saved cards separately, without a button once unpublished", () => {
    const html = render([], [{ messageId: "other", note: null, keepsakes: [] }]);
    assert.ok(html.includes(escapeHtml(dictionary.archive.savedHeading)));
    assert.ok(!html.includes(createButton()));
  });
});
