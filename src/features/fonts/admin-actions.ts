"use server";

import { requireAdmin } from "@/features/auth/requireAdmin";
import { deleteCardFont, moveFont, setFontCategory, setFontEnabled, type FontChangeResult } from "./admin";
import { fontAdminDeps } from "./server/adminDeps";

type Result = FontChangeResult | { ok: false; error: "unauthorized" };

/** Every action re-checks the admin itself: a Server Function is callable without the page. */
async function asAdmin(run: () => Promise<FontChangeResult>): Promise<Result> {
  return (await requireAdmin()) ? run() : { ok: false, error: "unauthorized" };
}

export async function setCardFontEnabled(id: string, enabled: boolean): Promise<Result> {
  return asAdmin(() => setFontEnabled(id, enabled === true, fontAdminDeps));
}

export async function setCardFontCategory(id: string, category: string): Promise<Result> {
  return asAdmin(() => setFontCategory(id, category, fontAdminDeps));
}

export async function moveCardFont(id: string, direction: "up" | "down"): Promise<Result> {
  return asAdmin(() => moveFont(id, direction === "up" ? -1 : 1, fontAdminDeps));
}

export async function deleteUploadedCardFont(id: string): Promise<Result> {
  return asAdmin(() => deleteCardFont(id, fontAdminDeps));
}
