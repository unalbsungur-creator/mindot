import { getPublicMessageById } from "@/features/board/repository";
import { toShareCardNote } from "@/features/sharing/lib/shareCardData";
import { getFrameTemplate } from "../config/frameTemplates";
import { resolveCaptureRegion } from "../lib/captureRegion";
import type { MemoryProject } from "../types";

export class MemoryPdfSourceUnavailableError extends Error {}

/**
 * What a memory project's downloads are drawn from — the PDF (pdf.tsx) and
 * the image (memoryImage.tsx) both start here, so they can never disagree on
 * the card, its date, its frame or who is named.
 */
export async function loadMemorySource(project: MemoryProject) {
  // A deleted account's retained project has no card link (migration 0031): there is nothing to draw.
  const message = project.messageId ? await getPublicMessageById(project.messageId) : null;
  if (!message) {
    throw new MemoryPdfSourceUnavailableError("Source message is no longer public.");
  }
  const region = await resolveCaptureRegion(message, project.captureMode);
  return {
    primary: toShareCardNote(region.primary),
    surrounding: region.surrounding.map(toShareCardNote),
    // Same "no frame chosen" behavior as the Share memory route.
    frame: project.frameTemplateId ? getFrameTemplate(project.frameTemplateId) : null,
    language: message.language,
  };
}
