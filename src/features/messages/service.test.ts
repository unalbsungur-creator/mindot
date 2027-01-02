import { isSelectableFont } from "@/features/fonts/catalog";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Invitation } from "@/features/invitations/types";
import type { ModerationResult } from "@/features/moderation/types";
import { getActiveNoteTemplates, getNoteTemplate, isTemplateAvailable } from "@/features/notes/config/templates";
import { cardLineAligns, cardLines, encodeLineByLine } from "@/features/notes/lib/lineText";
import type { User } from "@/features/users/types";
import { CONTENT_CONSENT_VERSION } from "./consent";
import {
  setMessageLike,
  submitMessageForAuthor,
  submitMessageRevisionForAuthor,
  type LikeMessageDeps,
  type SubmitMessageDeps,
  type SubmitMessageParams,
  type SubmitRevisionDeps,
} from "./service";
import type { Message, NewMessageInput } from "./types";

// A real registry entry.
const CARD_150 = "standard-classic";

const AI_RESULT: ModerationResult = {
  decision: "review",
  categories: ["contains-link"],
  reason: "heuristic only",
  provider: "test-provider",
  providerVersion: null,
  confidence: 0.4,
  moderatedAt: "2026-10-07T12:00:00.000Z",
};

function invitation(overrides: Partial<Invitation> = {}): Invitation {
  return {
    id: "inv-1",
    token: "tok",
    status: "active",
    recipientEmail: null,
    emailStatus: "not_requested",
    maxUses: 1,
    usedCount: 0,
    createdBy: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    expiresAt: null,
    usedAt: null,
    revokedAt: null,
    ...overrides,
  };
}

interface FakeOptions {
  author?: Pick<User, "id" | "status"> | null;
  recentCount?: number;
  invitation?: Invitation | null;
  aiResult?: ModerationResult;
  moderationThrows?: boolean;
}

function fake(options: FakeOptions = {}) {
  const calls: string[] = [];
  const created: NewMessageInput[] = [];
  const deps: SubmitMessageDeps = {
    users: {
      async getById(id) {
        calls.push("getById");
        const author = options.author === undefined ? { id, status: "active" as const } : options.author;
        return author as User | null;
      },
    },
    messages: {
      async countRecentByAuthor() {
        calls.push("countRecentByAuthor");
        return options.recentCount ?? 0;
      },
      async create(input) {
        calls.push("create");
        created.push(input);
        // The repository stores every new message as "pending" itself.
        return { ...input, id: "msg-1", status: "pending" } as unknown as Message;
      },
    },
    invitations: {
      async getByToken() {
        calls.push("getByToken");
        return options.invitation === undefined ? null : options.invitation;
      },
      async recordUse() {
        calls.push("recordUse");
        return null;
      },
    },
    moderation: () => ({
      async analyzeMessage() {
        calls.push("analyze");
        if (options.moderationThrows) throw new Error("provider down");
        return options.aiResult ?? AI_RESULT;
      },
    }),
  };
  return { deps, calls, created };
}

function params(overrides: Partial<SubmitMessageParams> = {}): SubmitMessageParams {
  return {
    authorId: "user-1",
    fallbackAuthorName: "Session Name",
    content: "A thought worth keeping.",
    templateId: CARD_150,
    fontFamily: "classic",
    authorName: "Typed Name",
    isAnonymous: false,
    language: "tr",
    consentAccepted: true,
    consentVersion: CONTENT_CONSENT_VERSION,
    ...overrides,
  };
}

function assertNoAiOrCreate(calls: string[]) {
  assert.ok(!calls.includes("analyze"), "AI pre-screen must not run");
  assert.ok(!calls.includes("create"), "no message may be created");
}

describe("submitMessageForAuthor — fixtures", () => {
  it("uses real, currently available card", () => {
    assert.ok(isTemplateAvailable(getNoteTemplate(CARD_150)));
  });
});

describe("submitMessageForAuthor — refusals (in order)", () => {
  it("refuses a suspended account before anything else", async () => {
    const { deps, calls } = fake({ author: { id: "user-1", status: "suspended" }, recentCount: 99 });
    assert.deepEqual(await submitMessageForAuthor(params({ consentAccepted: false }), deps), {
      ok: false,
      error: "account-suspended",
    });
    assert.deepEqual(calls, ["getById"]);
  });

  it("continues when the author row is missing (unchanged behavior)", async () => {
    const { deps } = fake({ author: null });
    const result = await submitMessageForAuthor(params(), deps);
    assert.equal(result.ok, true);
  });

  it("checks the rate limit before consent", async () => {
    const { deps, calls } = fake({ recentCount: 5 });
    assert.deepEqual(await submitMessageForAuthor(params({ consentAccepted: false }), deps), { ok: false, error: "rate-limited" });
    assertNoAiOrCreate(calls);
  });

  it("allows the fourth and fifth message in the window", async () => {
    const { deps } = fake({ recentCount: 4 });
    assert.equal((await submitMessageForAuthor(params(), deps)).ok, true);
  });

  it("requires consent, and the current consent version", async () => {
    for (const p of [params({ consentAccepted: false }), params({ consentVersion: "0.9" })]) {
      const { deps, calls } = fake();
      assert.deepEqual(await submitMessageForAuthor(p, deps), { ok: false, error: "consent-required" });
      assertNoAiOrCreate(calls);
    }
  });

  it("refuses empty (whitespace-only) content", async () => {
    const { deps, calls } = fake();
    assert.deepEqual(await submitMessageForAuthor(params({ content: "   \n " }), deps), { ok: false, error: "empty-content" });
    assertNoAiOrCreate(calls);
  });

  it("applies the global 150 code-point limit before validating the template", async () => {
    const { deps, calls } = fake();
    const result = await submitMessageForAuthor(params({ content: "a".repeat(151), templateId: "no-such-card" }), deps);
    assert.deepEqual(result, { ok: false, error: "too-long" });
    assertNoAiOrCreate(calls);
  });

  it("counts code points, not UTF-16 units", async () => {
    const { deps } = fake();
    // 150 emoji = 300 UTF-16 units but exactly 150 code points: allowed.
    const result = await submitMessageForAuthor(params({ content: "😀".repeat(150) }), deps);
    assert.equal(result.ok, true);
  });

  it("refuses an unknown template", async () => {
    const { deps, calls } = fake();
    assert.deepEqual(await submitMessageForAuthor(params({ templateId: "no-such-card" }), deps), {
      ok: false,
      error: "invalid-template",
    });
    assertNoAiOrCreate(calls);
  });

  it("takes 150 characters on every card, free text and line by line", async () => {
    for (const template of getActiveNoteTemplates()) {
      const fits = fake();
      assert.equal((await submitMessageForAuthor(params({ content: "a".repeat(150), templateId: template.id }), fits.deps)).ok, true, template.id);
      const lines = fake();
      assert.equal((await submitMessageForAuthor(params({ content: Array(6).fill("a".repeat(25)).join("\n"), lineByLine: true, templateId: template.id }), lines.deps)).ok, true, template.id);
      const over = fake();
      assert.deepEqual(await submitMessageForAuthor(params({ content: "a".repeat(151), templateId: template.id }), over.deps), { ok: false, error: "too-long" }, template.id);
    }
  });

  it("refuses an unknown invitation token", async () => {
    const { deps, calls } = fake({ invitation: null });
    assert.deepEqual(await submitMessageForAuthor(params({ invitationToken: "tok" }), deps), {
      ok: false,
      error: "invitation-invalid",
    });
    assert.ok(!calls.includes("recordUse"));
    assertNoAiOrCreate(calls);
  });

  it("refuses a revoked, used or expired invitation", async () => {
    for (const inv of [
      invitation({ status: "revoked" }),
      invitation({ usedCount: 1, maxUses: 1 }),
      invitation({ expiresAt: "2000-01-01T00:00:00.000Z" }),
    ]) {
      const { deps, calls } = fake({ invitation: inv });
      assert.deepEqual(await submitMessageForAuthor(params({ invitationToken: "tok" }), deps), {
        ok: false,
        error: "invitation-inactive",
      });
      assert.ok(!calls.includes("recordUse"));
      assertNoAiOrCreate(calls);
    }
  });
});

describe("submitMessageForAuthor — accepted submissions", () => {
  it("records a valid invitation's use before creating the message, and links it", async () => {
    const { deps, calls, created } = fake({ invitation: invitation() });
    const result = await submitMessageForAuthor(params({ invitationToken: "tok" }), deps);
    assert.equal(result.ok, true);
    assert.ok(calls.indexOf("recordUse") < calls.indexOf("analyze"));
    assert.ok(calls.indexOf("recordUse") < calls.indexOf("create"));
    assert.equal(created[0].invitationId, "inv-1");
  });

  it("gives a card without a choice the default font and keeps an offered one", async () => {
    for (const [fontFamily, stored] of [[undefined, "modern"], ["typewriter", "typewriter"], ["lora", "lora"]] as const) {
      const { deps, created } = fake();
      await submitMessageForAuthor(params({ fontFamily }), deps);
      assert.equal(created[0].fontFamily, stored);
    }
  });

  it("refuses a font that doesn't exist or is switched off, and writes nothing", async () => {
    const rows = [{ id: "lora", category: "elegant", enabled: false, position: 0, name: null, namePath: null, nameViewBox: null, sourceNote: null }];
    for (const fontFamily of ["comic-sans", "u-nosuchfont", "lora"]) {
      const { deps, calls } = fake();
      deps.isFontSelectable = async (id) => isSelectableFont(id, rows);
      const result = await submitMessageForAuthor(params({ fontFamily }), deps);
      assert.deepEqual(result, { ok: false, error: "invalid-font" });
      assert.ok(!calls.includes("create"));
    }
  });

  it("discards the typed name for an anonymous note", async () => {
    const { deps, created } = fake();
    await submitMessageForAuthor(params({ isAnonymous: true, authorName: "Real Name" }), deps);
    assert.equal(created[0].authorName, "anonymous");
    assert.equal(created[0].isAnonymous, true);
  });

  it("uses the trimmed typed name, then the fallback name, then anonymous", async () => {
    const typed = fake();
    await submitMessageForAuthor(params({ authorName: "  Typed  " }), typed.deps);
    assert.equal(typed.created[0].authorName, "Typed");

    const fallback = fake();
    await submitMessageForAuthor(params({ authorName: "   " }), fallback.deps);
    assert.equal(fallback.created[0].authorName, "Session Name");

    const none = fake();
    await submitMessageForAuthor(params({ authorName: "", fallbackAuthorName: null }), none.deps);
    assert.equal(none.created[0].authorName, "anonymous");
  });

  it("copies the AI pre-screen result onto the message", async () => {
    const { deps, created } = fake();
    await submitMessageForAuthor(params(), deps);
    assert.equal(created[0].aiModerationStatus, AI_RESULT.decision);
    assert.equal(created[0].aiModerationProvider, AI_RESULT.provider);
    assert.deepEqual(created[0].aiModerationCategories, AI_RESULT.categories);
    assert.equal(created[0].aiModerationReason, AI_RESULT.reason);
    assert.equal(created[0].aiModerationConfidence, AI_RESULT.confidence);
    assert.equal(created[0].aiModeratedAt, AI_RESULT.moderatedAt);
  });

  it("still creates a pending message when the AI says blocked — humans decide", async () => {
    const { deps, created } = fake({ aiResult: { ...AI_RESULT, decision: "blocked" } });
    const result = await submitMessageForAuthor(params(), deps);
    assert.equal(result.ok, true);
    assert.equal(result.ok && result.message.status, "pending");
    assert.equal(created[0].aiModerationStatus, "blocked");
  });

  it("creates nothing if the AI pre-screen itself fails", async () => {
    const { deps, calls } = fake({ moderationThrows: true });
    await assert.rejects(submitMessageForAuthor(params(), deps), /provider down/);
    assert.ok(!calls.includes("create"));
  });

  it("creates a pending message from the trimmed content for the given author", async () => {
    const { deps, calls, created } = fake();
    const result = await submitMessageForAuthor(params({ content: "  Hello there  " }), deps);
    assert.equal(result.ok, true);
    assert.equal(result.ok && result.message.status, "pending");
    assert.deepEqual(calls, ["getById", "countRecentByAuthor", "analyze", "create"]);
    const input = created[0];
    assert.equal(input.content, "Hello there");
    assert.equal(input.authorId, "user-1");
    assert.equal(input.templateId, CARD_150);
    assert.equal(input.language, "en", "the text is English, whatever the site language was");
    assert.equal(input.invitationId, null);
    assert.equal(input.consentAccepted, true);
    assert.equal(input.consentVersion, CONTENT_CONSENT_VERSION);
    assert.ok(!("status" in input), "status is set by the repository, never by the caller");
  });

  it("stores the language of the text, falling back to the site language", async () => {
    const { deps, created } = fake();
    const cases: [Parameters<typeof params>[0], string][] = [
      [{ content: "Freiheit besteht aus Not.", language: "tr" }, "de"],
      [{ content: "Merhaba Dünya", language: "en" }, "tr"],
      [{ content: "Anne", language: "de" }, "de"],
      // Only the quote's own text is read, never whose it is.
      [{ content: "To be or not to be", language: "tr", isQuote: true, quoteAuthor: "Nâzım Hikmet Ran" }, "en"],
      // A language the writer chose themself stands.
      [{ content: "Merhaba Dünya", language: "fr", languagePicked: true }, "fr"],
    ];
    for (const [overrides] of cases) assert.equal((await submitMessageForAuthor(params(overrides), deps)).ok, true);
    assert.deepEqual(created.map((input) => input.language), cases.map(([, language]) => language));
  });

  it("resolves the moderation provider per submission", async () => {
    let resolutions = 0;
    const { deps } = fake();
    const counting: SubmitMessageDeps = {
      ...deps,
      moderation: () => {
        resolutions++;
        return deps.moderation();
      },
    };
    await submitMessageForAuthor(params(), counting);
    await submitMessageForAuthor(params(), counting);
    assert.equal(resolutions, 2);
  });
});

describe("submitMessageForAuthor — deferred AI pre-screen (security pack 2b)", () => {
  it("stores the card without an AI result and never calls the model in the writer's path", async () => {
    const { deps, calls, created } = fake();
    deps.moderation = () => ({
      mode: "deferred",
      async analyzeMessage() {
        calls.push("analyze");
        throw new Error("must not be called here");
      },
    });
    const result = await submitMessageForAuthor(params(), deps);
    assert.equal(result.ok, true);
    assert.equal(result.ok && result.prescreenDeferred, true);
    assert.ok(!calls.includes("analyze"));
    assert.equal(created[0].aiModerationStatus, null);
    assert.equal(created[0].aiModerationProvider, null);
    assert.deepEqual(created[0].aiModerationCategories, []);
    assert.equal(created[0].aiModeratedAt, null);
  });

  it("keeps an inline provider inline (no prescreenDeferred flag)", async () => {
    const { deps } = fake();
    const result = await submitMessageForAuthor(params(), deps);
    assert.equal(result.ok, true);
    assert.equal(result.ok && "prescreenDeferred" in result, false);
  });
});

describe("submitMessageForAuthor — line breaks", () => {
  it("stores and pre-screens the normalized text, keeping the writer's line breaks", async () => {
    const { deps, created } = fake();
    let screened: string | undefined;
    deps.moderation = () => ({
      async analyzeMessage(content) {
        screened = content;
        return AI_RESULT;
      },
    });
    const result = await submitMessageForAuthor(params({ content: "\r\n  Bir\r\n\r\n\r\n\r\nİki  \r\nÜç\n\n" }), deps);
    assert.equal(result.ok, true);
    assert.equal(created[0].content, "Bir\n\nİki\nÜç");
    assert.equal(screened, "Bir\n\nİki\nÜç");
  });

  it("refuses text that is only line breaks and blank lines", async () => {
    const { deps, calls } = fake();
    assert.deepEqual(await submitMessageForAuthor(params({ content: "\r\n \n\t\n\n" }), deps), {
      ok: false,
      error: "empty-content",
    });
    assertNoAiOrCreate(calls);
  });

  it("counts the limit after normalization, line breaks included", async () => {
    // 148 letters + "\n\n" = 150 code points once the extra blank lines collapse.
    const fits = `${"a".repeat(74)}\n\n\n\n\n${"b".repeat(74)}`;
    const { deps, created } = fake();
    assert.equal((await submitMessageForAuthor(params({ content: fits }), deps)).ok, true);
    assert.equal([...created[0].content].length, 150);

    const second = fake();
    assert.deepEqual(await submitMessageForAuthor(params({ content: `${"a".repeat(75)}\n\n${"b".repeat(75)}` }), second.deps), { ok: false, error: "too-long" });
    assertNoAiOrCreate(second.calls);
  });
});

describe("submitMessageForAuthor — text alignment", () => {
  it("stores each allowed alignment as chosen", async () => {
    for (const textAlign of ["auto", "left", "center", "right"]) {
      const { deps, created } = fake();
      assert.equal((await submitMessageForAuthor(params({ textAlign }), deps)).ok, true);
      assert.equal(created[0].textAlign, textAlign);
    }
  });

  it("stores 'auto' when an older client sends nothing", async () => {
    const { deps, created } = fake();
    await submitMessageForAuthor(params(), deps);
    assert.equal(created[0].textAlign, "auto");
  });

  it("stores 'auto' for anything outside the allowed values", async () => {
    for (const textAlign of ["justify", "LEFT", "", "start"]) {
      const { deps, created } = fake();
      assert.equal((await submitMessageForAuthor(params({ textAlign }), deps)).ok, true);
      assert.equal(created[0].textAlign, "auto", textAlign);
    }
  });
});

describe("submitMessageRevisionForAuthor", () => {
  function revisionFake(stored: Partial<Message> | null = { id: "msg-1", authorId: "user-1", templateId: CARD_150 }) {
    const calls: string[] = [];
    const revisions: string[] = [];
    let accept = true;
    const deps: SubmitRevisionDeps = {
      messages: {
        async getById() {
          calls.push("getById");
          return stored as Message | null;
        },
        async setTextAlign() {
          return null;
        },
        async setLineAligns() {
          return null;
        },
        async setShowDate() {
          calls.push("setShowDate");
          return stored as Message | null;
        },
        async submitRevision(_id, _authorId, content) {
          calls.push("submitRevision");
          revisions.push(content);
          return accept ? (stored as Message) : null;
        },
      },
    };
    return { deps, calls, revisions, reject: () => (accept = false) };
  }
  const revision = (content: string) => ({ messageId: "msg-1", authorId: "user-1", content });

  it("stores the same normalized text a new message would", async () => {
    const { deps, revisions } = revisionFake();
    assert.deepEqual(await submitMessageRevisionForAuthor(revision("  Bir\r\n\r\n\r\nİki \n\n\n"), deps), { ok: true });
    assert.deepEqual(revisions, ["Bir\n\nİki"]);
  });

  it("refuses text that is only line breaks before reading the message", async () => {
    const { deps, calls } = revisionFake();
    assert.deepEqual(await submitMessageRevisionForAuthor(revision("\n \r\n\t"), deps), { ok: false, error: "empty-content" });
    assert.deepEqual(calls, []);
  });

  it("applies the global limit before reading the message", async () => {
    const { deps, calls } = revisionFake();
    assert.deepEqual(await submitMessageRevisionForAuthor(revision("a".repeat(151)), deps), { ok: false, error: "too-long" });
    assert.deepEqual(calls, []);
  });

  it("applies the same limit to a revision, after normalization", async () => {
    const card = { id: "msg-1", authorId: "user-1", templateId: "standard-quote" };
    const fits = revisionFake(card);
    assert.deepEqual(await submitMessageRevisionForAuthor(revision(`${"a".repeat(74)}\n\n\n\n${"b".repeat(74)}`), fits.deps), { ok: true });
    assert.equal([...fits.revisions[0]].length, 150);
    assert.deepEqual(await submitMessageRevisionForAuthor(revision("a".repeat(151)), revisionFake(card).deps), { ok: false, error: "too-long" });
  });

  it("answers forbidden for someone else's or a missing message, and nothing about the card", async () => {
    for (const stored of [{ id: "msg-1", authorId: "someone-else", templateId: CARD_150 }, null]) {
      const { deps, calls } = revisionFake(stored);
      assert.deepEqual(await submitMessageRevisionForAuthor(revision("a".repeat(120)), deps), { ok: false, error: "forbidden" });
      assert.deepEqual(calls, ["getById"]);
    }
  });

  it("hands the repository the text only — a revision can never change the stored alignment", async () => {
    const calls: unknown[][] = [];
    const deps: SubmitRevisionDeps = {
      messages: {
        async getById() {
          return { id: "msg-1", authorId: "user-1", templateId: CARD_150, textAlign: "right" } as Message;
        },
        async setTextAlign() {
          return null;
        },
        async setLineAligns() {
          return null;
        },
        async setShowDate() {
          return null;
        },
        async submitRevision(...args) {
          calls.push(args);
          return {} as Message;
        },
      },
    };
    assert.deepEqual(await submitMessageRevisionForAuthor(revision("Yeni metin"), deps), { ok: true });
    // MB-01: no attribution sent → the stored one (own words here) is proposed unchanged.
    assert.deepEqual(calls, [["msg-1", "user-1", "Yeni metin", { isQuote: false, quoteAuthor: null }]]);
  });

  it("answers forbidden when the repository refuses the revision", async () => {
    const { deps, reject } = revisionFake();
    reject();
    assert.deepEqual(await submitMessageRevisionForAuthor(revision("Yeni metin"), deps), { ok: false, error: "forbidden" });
  });
});

describe("setMessageLike (likes need an account)", () => {
  type Call = { op: "like" | "unlike"; messageId: string; identity: { userId: string } };

  function fakeRepo(ok = true, error?: Error) {
    const calls: Call[] = [];
    const deps: LikeMessageDeps = {
      messages: {
        async like(messageId, identity) {
          calls.push({ op: "like", messageId, identity });
          if (error) throw error;
          return { ok, likeCount: 8, alreadyLiked: false };
        },
        async unlike(messageId, identity) {
          calls.push({ op: "unlike", messageId, identity });
          if (error) throw error;
          return { ok, likeCount: 6, wasLiked: true };
        },
      },
    };
    return { deps, calls };
  }

  it("refuses a visitor without a session before any read or write", async () => {
    const { deps, calls } = fakeRepo();
    for (const liked of [true, false]) {
      assert.deepEqual(await setMessageLike({ messageId: "m1", userId: null, liked }, deps), {
        ok: false,
        error: "sign-in-required",
      });
    }
    assert.equal(calls.length, 0);
  });

  it("likes as the session's account, and only that identity", async () => {
    const { deps, calls } = fakeRepo();
    assert.deepEqual(await setMessageLike({ messageId: " m1 ", userId: "user-1", liked: true }, deps), {
      ok: true,
      liked: true,
      likeCount: 8,
    });
    assert.deepEqual(calls, [{ op: "like", messageId: "m1", identity: { userId: "user-1" } }]);
  });

  it("takes a like back", async () => {
    const { deps, calls } = fakeRepo();
    assert.deepEqual(await setMessageLike({ messageId: "m1", userId: "user-1", liked: false }, deps), {
      ok: true,
      liked: false,
      likeCount: 6,
    });
    assert.equal(calls[0].op, "unlike");
  });

  it("reports an unavailable message (not approved / gone) and a malformed id", async () => {
    const { deps } = fakeRepo(false);
    assert.deepEqual(await setMessageLike({ messageId: "m1", userId: "user-1", liked: true }, deps), {
      ok: false,
      error: "unavailable",
    });
    const fresh = fakeRepo();
    for (const messageId of ["", "   ", "x".repeat(101), 42 as unknown as string]) {
      assert.deepEqual(await setMessageLike({ messageId, userId: "user-1", liked: true }, fresh.deps), {
        ok: false,
        error: "unavailable",
      });
    }
    assert.equal(fresh.calls.length, 0);
  });

  it("lets a repository error through", async () => {
    const { deps } = fakeRepo(true, new Error("db down"));
    await assert.rejects(setMessageLike({ messageId: "m1", userId: "user-1", liked: true }, deps), /db down/);
  });
});

describe("Show the date", () => {
  it("is stored only when the writer ticks it", async () => {
    for (const [showDate, expected] of [[true, true], [false, false], [undefined, false]] as const) {
      const { deps, created } = fake();
      assert.equal((await submitMessageForAuthor(params({ showDate }), deps)).ok, true);
      assert.equal(created[0].showDate, expected);
    }
  });

  function dateFake() {
    const calls: string[] = [];
    const stored = { id: "msg-1", authorId: "user-1", templateId: CARD_150, content: "Merhaba", isQuote: false, quoteAuthor: null, showDate: false } as Message;
    const deps: SubmitRevisionDeps = {
      messages: {
        async getById() {
          return stored;
        },
        async submitRevision() {
          calls.push("submitRevision");
          return stored;
        },
        async setTextAlign() {
          return null;
        },
        async setLineAligns() {
          return null;
        },
        async setShowDate(_id, _authorId, value) {
          calls.push(`setShowDate:${value}`);
          return stored;
        },
      },
    };
    return { deps, calls };
  }
  const edit = { messageId: "msg-1", authorId: "user-1", content: "Merhaba" };

  it("changed alone: saved at once, nothing queued for review", async () => {
    const { deps, calls } = dateFake();
    assert.deepEqual(await submitMessageRevisionForAuthor({ ...edit, showDate: true }, deps), { ok: true, queued: false });
    assert.deepEqual(calls, ["setShowDate:true"]);
  });

  it("changed with the text: the text is reviewed, the date saved at once", async () => {
    const { deps, calls } = dateFake();
    assert.deepEqual(await submitMessageRevisionForAuthor({ ...edit, content: "Yeni", showDate: true }, deps), { ok: true });
    assert.deepEqual(calls, ["submitRevision", "setShowDate:true"]);
  });

  it("unchanged: the date is not written", async () => {
    const { deps, calls } = dateFake();
    await submitMessageRevisionForAuthor({ ...edit, content: "Yeni", showDate: false }, deps);
    assert.deepEqual(calls, ["submitRevision"]);
  });
});

describe("MB-01 quote attribution — submitMessageForAuthor", () => {
  it("stores a quote with its normalized author", async () => {
    const { deps, created } = fake();
    const result = await submitMessageForAuthor(params({ isQuote: true, quoteAuthor: "  Orhan   Veli " }), deps);
    assert.equal(result.ok, true);
    assert.deepEqual([created[0].isQuote, created[0].quoteAuthor], [true, "Orhan Veli"]);
  });

  it("stores an unknown author as null, and own words with no author whatever was typed", async () => {
    const unknown = fake();
    await submitMessageForAuthor(params({ isQuote: true, quoteAuthor: "ignored", quoteAuthorUnknown: true }), unknown.deps);
    assert.deepEqual([unknown.created[0].isQuote, unknown.created[0].quoteAuthor], [true, null]);
    const own = fake();
    await submitMessageForAuthor(params({ isQuote: false, quoteAuthor: "Birisi" }), own.deps);
    assert.deepEqual([own.created[0].isQuote, own.created[0].quoteAuthor], [false, null]);
  });

  it("treats a client that sends no attribution (an older build) as own words", async () => {
    const { deps, created } = fake();
    await submitMessageForAuthor(params(), deps);
    assert.deepEqual([created[0].isQuote, created[0].quoteAuthor], [false, null]);
  });

  it("refuses a quote with an empty or an 81-character author — before the invitation is used or anything is stored", async () => {
    for (const [quoteAuthor, error] of [["   ", "quote-author-required"], [undefined, "quote-author-required"], ["x".repeat(81), "quote-author-too-long"]] as const) {
      const { deps, calls } = fake({ invitation: invitation() });
      assert.deepEqual(await submitMessageForAuthor(params({ isQuote: true, quoteAuthor, invitationToken: "tok" }), deps), { ok: false, error });
      assertNoAiOrCreate(calls);
      assert.ok(!calls.includes("recordUse"), "the invitation must not be spent");
    }
  });

  it("accepts an author of exactly 80 characters", async () => {
    const { deps, created } = fake();
    assert.equal((await submitMessageForAuthor(params({ isQuote: true, quoteAuthor: "ğ".repeat(80) }), deps)).ok, true);
    assert.equal(created[0].quoteAuthor, "ğ".repeat(80));
  });
});

describe("MB-01 quote attribution — submitMessageRevisionForAuthor", () => {
  function attributionFake(stored: Partial<Message>) {
    const calls: unknown[][] = [];
    const deps: SubmitRevisionDeps = {
      messages: {
        async getById() {
          return { id: "msg-1", authorId: "user-1", templateId: CARD_150, ...stored } as Message;
        },
        async setTextAlign() {
          return null;
        },
        async setLineAligns() {
          return null;
        },
        async setShowDate() {
          return null;
        },
        async submitRevision(...args) {
          calls.push(args);
          return {} as Message;
        },
      },
    };
    return { deps, calls };
  }
  const base = { messageId: "msg-1", authorId: "user-1", content: "Aynı metin" };

  it("sends a changed author to review as part of the revision", async () => {
    const { deps, calls } = attributionFake({ isQuote: true, quoteAuthor: "Nazim Hikmet" });
    assert.deepEqual(await submitMessageRevisionForAuthor({ ...base, isQuote: true, quoteAuthor: "Nâzım Hikmet" }, deps), { ok: true });
    assert.deepEqual(calls, [["msg-1", "user-1", "Aynı metin", { isQuote: true, quoteAuthor: "Nâzım Hikmet" }]]);
  });

  it("can propose turning own words into a quote, or a quote into own words", async () => {
    const toQuote = attributionFake({ isQuote: false, quoteAuthor: null });
    await submitMessageRevisionForAuthor({ ...base, isQuote: true, quoteAuthorUnknown: true }, toQuote.deps);
    assert.deepEqual(toQuote.calls[0][3], { isQuote: true, quoteAuthor: null });
    const toOwn = attributionFake({ isQuote: true, quoteAuthor: "Sezen Aksu" });
    await submitMessageRevisionForAuthor({ ...base, isQuote: false }, toOwn.deps);
    assert.deepEqual(toOwn.calls[0][3], { isQuote: false, quoteAuthor: null });
  });

  it("keeps the stored quote when the client sends no attribution", async () => {
    const { deps, calls } = attributionFake({ isQuote: true, quoteAuthor: "Can Yücel" });
    await submitMessageRevisionForAuthor(base, deps);
    assert.deepEqual(calls[0][3], { isQuote: true, quoteAuthor: "Can Yücel" });
  });

  it("refuses an empty or too-long author and proposes nothing", async () => {
    for (const [quoteAuthor, error] of [["", "quote-author-required"], ["y".repeat(81), "quote-author-too-long"]] as const) {
      const { deps, calls } = attributionFake({ isQuote: true, quoteAuthor: "Eski" });
      assert.deepEqual(await submitMessageRevisionForAuthor({ ...base, isQuote: true, quoteAuthor }, deps), { ok: false, error });
      assert.equal(calls.length, 0);
    }
  });

  it("answers forbidden for someone else's message before looking at the attribution", async () => {
    const { deps, calls } = attributionFake({ authorId: "someone-else", isQuote: true, quoteAuthor: "X" });
    assert.deepEqual(await submitMessageRevisionForAuthor({ ...base, isQuote: true, quoteAuthor: "" }, deps), { ok: false, error: "forbidden" });
    assert.equal(calls.length, 0);
  });
});

describe("write line by line", () => {
  const lines = (count: number, length: number) => Array.from({ length: count }, () => "a".repeat(length)).join("\n");

  it("stores the lines marked, blank ones skipped, and counts only their characters", async () => {
    const { deps, created } = fake();
    const result = await submitMessageForAuthor(params({ content: `${lines(1, 75)}\n\n\n  ${lines(1, 75)}  `, lineByLine: true }), deps);
    assert.equal(result.ok, true);
    assert.equal(created[0].content, `${"a".repeat(75)}\u2028${"a".repeat(75)}`);
  });

  it("stores each line's own alignment and ignores anything else", async () => {
    const { deps, created } = fake();
    await submitMessageForAuthor(params({ content: "Bir\n\nİki\nÜç", lineByLine: true, lineAligns: ["right", "left", "center", "yukarı"] }), deps);
    assert.deepEqual(cardLineAligns(created[0].content), ["right", "center", undefined]);
    assert.deepEqual(cardLines(created[0].content), ["Bir", "İki", "Üç"]);
    const free = fake();
    await submitMessageForAuthor(params({ content: "Bir\nİki", lineAligns: ["right"] }), free.deps);
    assert.equal(free.created[0].content, "Bir\nİki");
  });
  it("refuses lines that together pass the card's limit", async () => {
    assert.deepEqual(await submitMessageForAuthor(params({ content: lines(6, 26), lineByLine: true }), fake().deps), { ok: false, error: "too-long" });
    assert.deepEqual(await submitMessageForAuthor(params({ content: " \n \n", lineByLine: true }), fake().deps), { ok: false, error: "empty-content" });
  });

  it("keeps at most six lines, and never marks a free text", async () => {
    const marked = fake();
    await submitMessageForAuthor(params({ content: "1\n2\n3\n4\n5\n6\n7", lineByLine: true }), marked.deps);
    assert.equal(marked.created[0].content, ["1", "2", "3", "4", "5", "6 7"].join("\u2028"));
    const free = fake();
    await submitMessageForAuthor(params({ content: "Bir\u2028İki" }), free.deps);
    assert.equal(free.created[0].content, "Bir\nİki");
  });

  it("shows the moderation pre-screen plain line breaks", async () => {
    const seen: string[] = [];
    const { deps } = fake();
    deps.moderation = () => ({
      async analyzeMessage(content) {
        seen.push(content);
        return AI_RESULT;
      },
    });
    await submitMessageForAuthor(params({ content: "Bir\nİki", lineByLine: true }), deps);
    assert.deepEqual(seen, ["Bir\nİki"]);
  });

  it("a revision keeps the choice, and turning it off or on is a change", async () => {
    const stored = { id: "msg-1", authorId: "user-1", templateId: CARD_150, content: "Bir\u2028İki", showDate: false };
    const queued: string[] = [];
    const deps: SubmitRevisionDeps = {
      messages: {
        async getById() {
          return stored as Message;
        },
        async setTextAlign() {
          return null;
        },
        async setLineAligns() {
          return null;
        },
        async setShowDate() {
          return stored as Message;
        },
        async submitRevision(_id, _authorId, content) {
          queued.push(content);
          return stored as Message;
        },
      },
    };
    const base = { messageId: "msg-1", authorId: "user-1", content: "Bir\nİki" };
    assert.deepEqual(await submitMessageRevisionForAuthor({ ...base, lineByLine: true, showDate: true }, deps), { ok: true, queued: false });
    await submitMessageRevisionForAuthor({ ...base, showDate: true }, deps);
    assert.deepEqual(queued, ["Bir\nİki"]);
  });
});

describe("submitMessageForAuthor — retired and unknown designs", () => {
  it("refuses a retired design, an unknown color or format, and accepts every MINDOT card", async () => {
    for (const templateId of ["classic-yellow", "polaroid", "pink-square", "mindot-gold", "mindot-yellow-tall", "mindot-yellow-square", "mindot", ""]) {
      const { deps, created } = fake();
      assert.deepEqual(await submitMessageForAuthor(params({ templateId }), deps), { ok: false, error: "invalid-template" }, templateId);
      assert.equal(created.length, 0);
    }
    for (const templateId of ["mindot-yellow", "mindot-night-portrait", "standard-classic"]) {
      const { deps, created } = fake();
      assert.equal((await submitMessageForAuthor(params({ templateId }), deps)).ok, true, templateId);
      assert.equal(created[0].templateId, templateId);
    }
  });
});

describe("submitMessageRevisionForAuthor — presentation changes and design changes", () => {
  const LINES = encodeLineByLine(["Ne olursan ol", "yine gel."], [undefined, "right"]);

  function setup(stored: Partial<Message> = {}) {
    const calls: unknown[][] = [];
    const record = (name: string) => async (...args: unknown[]) => {
      calls.push([name, ...args.slice(2)]);
      return {} as Message;
    };
    const card = { id: "msg-1", authorId: "user-1", templateId: "polaroid", content: LINES, textAlign: "auto", showDate: false, isQuote: false, quoteAuthor: null, ...stored };
    const deps: SubmitRevisionDeps = {
      messages: {
        async getById() {
          return card as Message;
        },
        setShowDate: record("setShowDate"),
        setTextAlign: record("setTextAlign"),
        setLineAligns: record("setLineAligns"),
        submitRevision: record("submitRevision"),
      },
    };
    const submit = (change: Record<string, unknown>) =>
      submitMessageRevisionForAuthor(
        { messageId: "msg-1", authorId: "user-1", content: "Ne olursan ol\nyine gel.", lineByLine: true, lineAligns: [undefined, "right"], ...change },
        deps
      );
    return { submit, calls };
  }

  it("applies a change of the card's alignment at once", async () => {
    const { submit, calls } = setup();
    assert.deepEqual(await submit({ textAlign: "left" }), { ok: true, queued: false });
    assert.deepEqual(calls, [["setTextAlign", "left"]]);
  });

  it("applies a change of only the lines' alignment at once", async () => {
    const { submit, calls } = setup();
    assert.deepEqual(await submit({ lineAligns: ["center", undefined] }), { ok: true, queued: false });
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], "setLineAligns");
    assert.deepEqual(cardLineAligns(calls[0][2] as string), ["center", undefined]);
  });

  it("sends a change of text, lines or design to review", async () => {
    for (const change of [{ content: "Başka\nbir söz." }, { lineByLine: false }, { templateId: "mindot-night-portrait" }]) {
      const { submit, calls } = setup();
      assert.deepEqual(await submit(change), { ok: true }, JSON.stringify(change));
      assert.equal(calls[0][0], "submitRevision");
    }
    const { submit, calls } = setup();
    await submit({ templateId: "mindot-mint" });
    assert.equal(calls[0].at(-1), "mindot-mint");
  });

  it("keeps a retired design while editing, but refuses changing to another or to an unknown one", async () => {
    const kept = setup();
    assert.deepEqual(await kept.submit({ templateId: "polaroid", content: "Yeni\nsöz." }), { ok: true });
    assert.equal(kept.calls[0].length, 3, "no design is proposed");
    for (const templateId of ["classic-yellow", "kraft-tag", "mindot-gold", "nope"]) {
      const { submit, calls } = setup();
      assert.deepEqual(await submit({ templateId }), { ok: false, error: "invalid-template" }, templateId);
      assert.deepEqual(calls, []);
    }
  });
});
