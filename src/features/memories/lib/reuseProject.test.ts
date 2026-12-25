import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { MemoryProject } from "../types";
import { pickReusableProject } from "./reuseProject";

const project = (id: string, over: Partial<MemoryProject> = {}): MemoryProject => ({
  id,
  messageId: "m",
  createdBy: "u",
  captureMode: "note_only",
  outputType: "personal_pdf",
  frameTemplateId: null,
  status: "draft",
  createdAt: "2026-10-01T00:00:00.000Z",
  updatedAt: "2026-10-01T00:00:00.000Z",
  ...over,
});

describe("which project a card's button reuses", () => {
  it("creates one when there is none", () => {
    assert.equal(pickReusableProject([], new Set()), null);
  });

  it("never picks a digital frame or a physical gift", () => {
    const others = [project("a", { outputType: "digital_frame" }), project("b", { outputType: "physical_gift" })];
    assert.equal(pickReusableProject(others, new Set()), null);
  });

  it("prefers the already unlocked one, however old, so nothing is paid twice", () => {
    const projects = [project("new", { createdAt: "2026-12-01T00:00:00.000Z" }), project("paid", { captureMode: "note_with_surrounding" })];
    assert.equal(pickReusableProject(projects, new Set(["paid"]))?.id, "paid");
  });

  it("keeps an unlocked framed project rather than starting an unpaid one", () => {
    const projects = [project("plain"), project("framed", { frameTemplateId: "minimal-navy" })];
    assert.equal(pickReusableProject(projects, new Set(["framed"]))?.id, "framed");
  });

  it("ignores a framed project nobody unlocked", () => {
    assert.equal(pickReusableProject([project("framed", { frameTemplateId: "minimal-navy" })], new Set()), null);
  });

  it("otherwise takes the newest note_only one", () => {
    const projects = [
      project("old"),
      project("newest", { createdAt: "2026-11-01T00:00:00.000Z" }),
      project("wall", { captureMode: "note_with_surrounding", createdAt: "2026-12-01T00:00:00.000Z" }),
    ];
    assert.equal(pickReusableProject(projects, new Set())?.id, "newest");
  });
});
