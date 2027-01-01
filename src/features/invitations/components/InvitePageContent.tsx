"use client";

import { MindotLogo } from "@/components/brand/MindotLogo";
import { PageContainer } from "@/components/layout/PageContainer";
import type { FontChoice } from "@/features/fonts/server/choices";
import { WriteThoughtForm } from "@/features/messages/components/WriteThoughtForm";
import { useLocale } from "@/i18n/LocaleProvider";
import type { Dictionary } from "@/i18n/translations";
import type { InvitationStatus } from "../types";

interface InvitePageContentProps {
  token: string;
  /** null means no invitation was found for this token at all. */
  status: InvitationStatus | null;
  sessionUser: { name: string | null; email: string | null; image: string | null } | null;
  isSuspended?: boolean;
  fonts: readonly FontChoice[];
}

/**
 * Always renders `WriteThoughtForm` once the invitation itself is valid,
 * whether or not `sessionUser` is set — a signed-out invitee can compose
 * their thought first and only reaches Google sign-in (gated by the
 * mandatory consent checkbox) once they try to continue. This used to be
 * two separate branches (a bare sign-in screen vs. the form), which is
 * exactly the "login before writing" order "Mandatory content-
 * responsibility consent" in CLAUDE.md deliberately reversed.
 */
export function InvitePageContent({ token, status, sessionUser, isSuspended = false, fonts }: InvitePageContentProps) {
  const { dictionary } = useLocale();

  if (status === null) {
    return <StateScreen title={dictionary.invite.invalidTitle} body={dictionary.invite.invalidBody} />;
  }

  if (status !== "active") {
    const copy = inactiveStateCopy(dictionary)[status];
    return <StateScreen title={copy.title} body={copy.body} />;
  }

  return (
    <PageContainer className="py-16">
      <div className="mx-auto flex max-w-3xl flex-col items-center gap-3 pb-8 text-center">
        <MindotLogo layout="symbol" className="h-10 w-10" />
        {!sessionUser && (
          <span className="text-xs font-medium uppercase tracking-wide text-orange-ink">
            {dictionary.invite.eyebrow}
          </span>
        )}
        <h1 className="font-display text-2xl font-medium text-navy sm:text-3xl">{dictionary.invite.heading}</h1>
        {!sessionUser && <p className="text-ink-soft">{dictionary.invite.body}</p>}
      </div>
      <div className="mx-auto max-w-3xl lg:max-w-5xl">
        <WriteThoughtForm invitationToken={token} sessionUser={sessionUser} isSuspended={isSuspended} fonts={fonts} />
      </div>
      {!sessionUser && (
        <p className="mx-auto max-w-sm pt-6 text-center text-xs text-ink-soft">{dictionary.invite.disclaimer}</p>
      )}
    </PageContainer>
  );
}

function inactiveStateCopy(
  dictionary: Dictionary
): Record<Exclude<InvitationStatus, "active">, { title: string; body: string }> {
  return {
    expired: { title: dictionary.invite.expiredTitle, body: dictionary.invite.expiredBody },
    used: { title: dictionary.invite.usedTitle, body: dictionary.invite.usedBody },
    revoked: { title: dictionary.invite.revokedTitle, body: dictionary.invite.revokedBody },
  };
}

function StateScreen({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex min-h-page-panel items-center justify-center py-16">
      <PageContainer className="mx-auto flex max-w-md flex-col items-center gap-3 text-center">
        <h1 className="font-display text-2xl font-medium text-navy">{title}</h1>
        <p className="text-ink-soft">{body}</p>
      </PageContainer>
    </div>
  );
}
