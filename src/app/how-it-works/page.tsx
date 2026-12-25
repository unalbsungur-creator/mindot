import type { Metadata } from "next";
import { TOKEN_PACKAGES } from "@/features/tokens/config/tokenPackages";
import { GuideContent } from "./_components/GuideContent";

export const metadata: Metadata = { title: "How it works", alternates: { canonical: "/how-it-works" } };

export default function HowItWorksPage() {
  // Amounts and prices have one home (tokenPackages.ts, server only); the guide just shows them.
  return <GuideContent packages={TOKEN_PACKAGES.map(({ id, tokens, priceTry }) => ({ id, tokens, priceTry }))} />;
}
