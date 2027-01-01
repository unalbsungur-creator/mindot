import { requireAdmin } from "@/features/auth/requireAdmin";
import { CreditsPageContent } from "./_components/CreditsPageContent";

export default async function AdminCreditsPage() {
  return <CreditsPageContent authorized={(await requireAdmin()) !== null} />;
}
