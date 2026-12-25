import type { MemoryProject } from "../types";

/**
 * The project a card's "Create PDF / Image" button reuses, or null to create
 * one. A card must never charge twice: a project the owner already unlocked
 * always wins (unframed before framed). Otherwise only an unframed personal
 * PDF is reused — the newest one, note_only before an older surrounding-wall
 * project.
 */
export function pickReusableProject(projects: MemoryProject[], unlockedProjectIds: ReadonlySet<string>): MemoryProject | null {
  const candidates = projects.filter((project) => project.outputType === "personal_pdf");
  const rank = (project: MemoryProject) => [
    unlockedProjectIds.has(project.id) ? 0 : 1,
    project.frameTemplateId ? 1 : 0,
    project.captureMode === "note_only" ? 0 : 1,
  ];
  const sorted = [...candidates].sort((a, b) => {
    const [left, right] = [rank(a), rank(b)];
    for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) return left[i] - right[i];
    return b.createdAt.localeCompare(a.createdAt);
  });
  const best = sorted[0];
  if (!best) return null;
  return unlockedProjectIds.has(best.id) || !best.frameTemplateId ? best : null;
}
