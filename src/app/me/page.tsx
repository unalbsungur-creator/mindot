import { auth } from "@/features/auth/auth";
import { blockRepository } from "@/features/blocks/repository";
import { getDilekkutumUrl } from "@/features/memories/config/dilekkutum";
import { physicalOrderRepository } from "@/features/memories/repository";
import { messageRepository } from "@/features/messages/repository";
import { wallVisibilityState } from "@/features/profile/lib/wallConsent";
import { getPersonalWallByUserId } from "@/features/profile/repository";
import { userRepository } from "@/features/users/repository";
import { MePageContent } from "./_components/MePageContent";

// Per-session, DB-dependent — never prerendered.
export const dynamic = "force-dynamic";

export default async function MePage() {
  const session = await auth();
  if (!session?.user?.id) {
    return <MePageContent isSignedIn={false} data={null} />;
  }

  const userId = session.user.id;
  // The physical-order count only exists while that flow is on sale.
  const physicalAvailable = getDilekkutumUrl() !== null;
  const [publicId, wallNotes, physicalOrders] = await Promise.all([
    userRepository.ensurePublicId(userId),
    getPersonalWallByUserId(userId),
    physicalAvailable ? physicalOrderRepository.listByCreator(userId) : Promise.resolve([]),
  ]);

  // Sequential, not folded into the Promise.all above: two more
  // independent single-user reads (a row lookup, an aggregate count) —
  // negligible latency difference, and keeping new additions sequential
  // avoids introducing more connection-pool parallelism than the existing
  // stable pattern here already uses (see getPrivateArchive/getMemoryLibrary
  // in features/profile/repository.ts for the same reasoning).
  const user = await userRepository.getById(userId);
  const counts = await messageRepository.countByAuthor(userId);
  const blockedUsers = await blockRepository.listBlockedUsers(userId);

  return (
    <MePageContent
      isSignedIn
      data={{
        displayName: session.user.name ?? "MINDOT",
        image: session.user.image ?? null,
        publicId,
        wallNotes,
        thoughtsCount: wallNotes.length,
        physicalCount: physicalAvailable ? physicalOrders.length : null,
        wallState: user ? wallVisibilityState(user) : "off",
        publicWallDescription: user?.publicWallDescription ?? null,
        // The user's own address, for the account-deletion confirmation
        // step. Admins never get the self-service deletion (refused server-side too).
        accountEmail: user && session.user.role !== "admin" ? user.email : null,
        blockedUsers,
        totalWrittenCount: counts.total,
        publishedCount: counts.approved,
        pendingCount: counts.pending,
      }}
    />
  );
}
