import { auth } from "@/features/auth/auth";
import { getPrivateArchive, getSavedCards } from "@/features/profile/repository";
import { parseTimeRangeParams } from "@/features/profile/lib/timeRange";
import { parseCardStateParam } from "@/features/profile/lib/cardState";
import { MyCardsContent } from "./_components/MyCardsContent";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 60;

function parsePage(raw: string | undefined): number {
  const parsed = Number.parseInt(raw ?? "1", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

/** `?q=` normalized the same way the repository would want it: trimmed, and an empty/whitespace-only value treated as "no search" rather than an always-true `ilike '%%'`. */
function parseKeyword(raw: string | undefined): string | undefined {
  const trimmed = raw?.trim();
  return trimmed ? trimmed : undefined;
}

export default async function MyCardsPage({ searchParams }: PageProps<"/me/cards">) {
  const session = await auth();
  if (!session?.user?.id) {
    return <MyCardsContent isSignedIn={false} messages={[]} savedCards={[]} page={1} totalPages={1} />;
  }
  const userId = session.user.id;

  const sp = await searchParams;
  const range = parseTimeRangeParams(sp);
  const requestedPage = parsePage(typeof sp.page === "string" ? sp.page : undefined);
  const keyword = parseKeyword(typeof sp.q === "string" ? sp.q : undefined);
  const state = parseCardStateParam(sp.status);

  const load = (page: number) =>
    getPrivateArchive(userId, range, { limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }, keyword, state);
  const firstAttempt = await load(requestedPage);
  const totalPages = Math.max(1, Math.ceil(firstAttempt.total / PAGE_SIZE));
  const page = Math.min(requestedPage, totalPages);

  // Same "clamp a deep-linked/stale page number, re-fetch rather than show
  // a confusing empty page" convention /notifications already established.
  const cards = page === requestedPage ? firstAttempt : await load(page);

  // Other people's cards the user saved: only on the plain first page, under their own.
  const unfiltered = !state && !keyword && !range && page === 1;
  const savedCards = unfiltered ? await getSavedCards(userId) : [];

  return <MyCardsContent isSignedIn messages={cards.items} savedCards={savedCards} page={page} totalPages={totalPages} />;
}
