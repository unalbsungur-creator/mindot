"use server";

import { auth } from "@/features/auth/auth";
import type { ShareCardNote } from "@/features/sharing/services/shareCardRenderer";
import { memoryRepository } from "./repository";
import { loadMemorySource, MemoryPdfSourceUnavailableError } from "./services/memorySource";

export interface PdfPreviewData {
  primary: ShareCardNote;
  surrounding: ShareCardNote[];
  language: string;
}

/**
 * What the browser needs to draw its own preview of a project's PDF page: the
 * same source the download is drawn from (`loadMemorySource`), as data — no
 * image is made on the server. A read for the project's owner only; it needs
 * no unlock and can never spend a Token. `null` = draw no preview (not yours,
 * no longer public, or a framed project, whose page is not one of the designs).
 */
export async function getPdfPreviewData(memoryProjectId: string): Promise<PdfPreviewData | null> {
  const session = await auth();
  if (!session?.user?.id || typeof memoryProjectId !== "string") return null;
  const project = await memoryRepository.getById(memoryProjectId);
  if (!project || project.createdBy !== session.user.id) return null;
  try {
    const { primary, surrounding, frame, language } = await loadMemorySource(project);
    return frame ? null : { primary, surrounding, language };
  } catch (error) {
    if (error instanceof MemoryPdfSourceUnavailableError) return null;
    throw error;
  }
}
