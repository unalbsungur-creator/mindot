import type { Metadata } from "next";
import { auth } from "@/features/auth/auth";
import { getPublicMessageById, isMessageAuthorBlockedBy } from "@/features/board/repository";
import { BlockedNoteNotice } from "@/features/blocks/components/BlockedNoteNotice";
import { getDilekkutumUrl } from "@/features/memories/config/dilekkutum";
import { getShoppierProductUrl } from "@/features/memories/config/shoppier";
import { quoteBylineLines } from "@/features/notes/lib/quoteByline";
import { matchBrowserLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/translations";
import {
  digitalAccessCodeRepository,
  memoryPdfUnlockRepository,
  memoryRepository,
  physicalOrderRepository,
} from "@/features/memories/repository";
import { tokenRepository } from "@/features/tokens/repository";
import { MemoryPageContent, type ExistingProjectView } from "./_components/MemoryPageContent";

// Depends on runtime DB state and per-user session — never prerendered.
export const dynamic = "force-dynamic";

const EXCERPT_MAX_CHARS = 120;

/**
 * Privacy-safe by construction: reads through the same
 * `getPublicMessageById` the page itself uses, so the description can
 * never include anything beyond what's already public — an anonymous
 * note's author never appears here either, same as everywhere else in the
 * public contract.
 */
export async function generateMetadata({ params }: PageProps<"/memory/[messageId]">): Promise<Metadata> {
  const { messageId } = await params;
  const message = await getPublicMessageById(messageId);
  if (!message) return { title: "MINDOT" };
  // A blocked author's text and name stay out of the viewer's page head too.
  const session = await auth();
  if (session?.user?.id && (await isMessageAuthorBlockedBy(messageId, session.user.id))) return { title: "MINDOT" };

  const excerpt = message.content.length > EXCERPT_MAX_CHARS ? `${message.content.slice(0, EXCERPT_MAX_CHARS)}…` : message.content;
  // A quote is signed by whose words they are — who shared it is shown nowhere.
  const description = message.isQuote
    ? `${excerpt} ${quoteBylineLines(message.quoteAuthor, getDictionary(matchBrowserLocale(message.language)).quote).authorLine ?? ""}`.trim()
    : message.author
      ? `${excerpt} — ${message.author.displayName}`
      : excerpt;

  return { title: "MINDOT", description };
}

export default async function MemoryPage({ params }: PageProps<"/memory/[messageId]">) {
  const { messageId } = await params;
  const [session, message] = await Promise.all([auth(), getPublicMessageById(messageId)]);
  // User blocking: a direct link to a note by someone the viewer blocked
  // shows a notice instead — the note (and any keepsake flow for it) is
  // never rendered. Existing projects stay reachable from /me/memories.
  if (session?.user?.id && message && (await isMessageAuthorBlockedBy(messageId, session.user.id))) {
    return <BlockedNoteNotice />;
  }

  let existingProjects: ExistingProjectView[] = [];
  let tokenBalance = 0;
  if (session?.user?.id) {
    tokenBalance = await tokenRepository.getBalance(session.user.id);
    const mine = (await memoryRepository.listByCreator(session.user.id)).filter((p) => p.messageId === messageId);

    // Access/order state is re-derived from the database on every visit —
    // never trusted from client memory — so a user who redeemed a code
    // yesterday and comes back today sees "access granted" immediately,
    // with no code re-entry.
    existingProjects = await Promise.all(
      mine.map(async (project) => {
        if (project.outputType === "digital_frame") {
          const redeemed = await digitalAccessCodeRepository.getRedeemedForProject(project.id);
          return { project, accessGranted: redeemed !== null, physicalOrder: null, pdfUnlocked: false };
        }
        if (project.outputType === "physical_gift") {
          const order = await physicalOrderRepository.getByMemoryProjectId(project.id);
          return { project, accessGranted: false, physicalOrder: order, pdfUnlocked: false };
        }
        // personal_pdf: any unlock source (token, legacy_grandfathered, …) opens the download.
        const unlock = await memoryPdfUnlockRepository.getByProjectId(project.id);
        // Same condition the download route enforces.
        return { project, accessGranted: true, physicalOrder: null, pdfUnlocked: unlock?.userId === project.createdBy };
      })
    );
  }

  return (
    <MemoryPageContent
      messageId={messageId}
      message={message}
      isSignedIn={!!session?.user?.id}
      existingProjects={existingProjects}
      tokenBalance={tokenBalance}
      // Only the two public storefront links, read on the server per request.
      purchaseLinks={{ shoppierProductUrl: getShoppierProductUrl(), dilekkutumUrl: getDilekkutumUrl() }}
    />
  );
}
