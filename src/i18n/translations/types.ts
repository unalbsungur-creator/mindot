/**
 * Shape of every interface dictionary. Every locale file must satisfy this
 * exactly — TypeScript will flag a locale file that's missing a key or has
 * an extra one, so translations can never silently drift out of sync.
 */
export interface Dictionary {
  nav: {
    wall: string;
    about: string;
    writeThought: string;
    myMindot: string;
    admin: string;
    login: string;
    /** Secondary CTA to /tokens — header and homepage hero. */
    buyTokens: string;
    howItWorks: string;
  };
  hero: {
    /** MB-01: the fixed slogan — "AKLINDA KALMASIN." and its own translation per locale, never rephrased. */
    heading: string;
    description: string;
    primaryCta: string;
    /** Small eyebrow caption directly under the hero's 4 note cards (HeroBrandComposition) — these are real top-liked messages (see listTopLikedApproved), and this label names that. */
    topLikedLabel: string;
    /** MB-01: the same caption when fewer than 4 cards have likes and the newest fill the rest (app/_home/heroSelection.ts). */
    latestLabel: string;
    /** MB-01: the wordmark's tagline, drawn by the share images in the note's language (the artwork carries none); `highlight` is drawn in orange. */
    brandTagline: { lead: string; highlight: string; tail: string };
  };
  /**
   * MB-01: the site's default `<title>`/`og:title` and description /
   * `og:description` / `twitter:description`. The root layout renders the
   * default locale's (`tr`) into the server HTML; `LocalizedSiteMeta`
   * swaps in the viewer's locale on the client.
   */
  siteMeta: {
    title: string;
    description: string;
  };
  /** MB-01 "Bu söz kimin?" — quote attribution, on the write form, the cards, the share image/PDF and moderation. */
  quote: {
    attributionLegend: string;
    ownWordsLabel: string;
    ownWordsHint: string;
    quoteLabel: string;
    quoteHint: string;
    authorLabel: string;
    authorPlaceholder: string;
    /** The "Unknown" checkbox beside the author field. */
    unknownAuthorOption: string;
    /** What a card shows as the author of a quote whose author is unknown. */
    unknownAuthor: string;
    anonymousSharer: string;
    errorChoiceRequired: string;
    errorAuthorRequired: string;
    /** "{max}" is QUOTE_AUTHOR_MAX_LENGTH. */
    errorAuthorTooLong: string;
    moderationQuoteBadge: string;
    moderationAuthorLabel: string;
    /** A pending revision's proposed attribution: "{value}" is the author, `unknownAuthor`, or `moderationOwnWords`. */
    moderationProposed: string;
    moderationOwnWords: string;
    moderationEditAction: string;
    moderationSaveAction: string;
    moderationCancelAction: string;
    moderationSaved: string;
    moderationError: string;
  };
  homeInfoBand: {
    col1Line1: string;
    col1Highlight: string;
    col2Line1: string;
    col2Highlight: string;
    col3Line1: string;
    col3Highlight: string;
    col4Line1: string;
    col4Highlight: string;
  };
  /**
   * The homepage's 1,000,000-dot milestone strip (see app/_home/PointsMilestone.tsx)
   * — reuses the same live approved-message count as hero.activeCountLabel,
   * just framed against a fixed long-term goal instead of a plain running
   * total. `{target}`/`{count}` are replaced with locale-formatted numbers
   * (never hardcoded), same `{token}` convention as notifications.paginationLabel.
   * The CTA reuses hero.primaryCta rather than a duplicate near-identical string.
   */
  pointsMilestone: {
    /** MB-01: the visible caption AND the progress bar's accessible label — "{count}" is the live, formatted approved count. */
    progress: string;
    /** Under the bar: "{target}" is the next stop (app/_home/milestones.ts), formatted. */
    nextStop: string;
    /** Under the bar once the final goal is reached. */
    goalReached: string;
  };
  /** Reused by /about — see AboutPageContent — not duplicated under a second key. */
  story: {
    badge: string;
    heading: string;
    paragraphs: [string, string, string, string];
  };
  /**
   * EPIC 036: the real physical Pano photos on /about — a distinct section
   * from `story` above. `story` is MINDOT's existing abstract origin
   * narrative (the Kayseri market board, 1984-1994); `panoStory` presents
   * the actual archival photographs as supporting evidence, so the two
   * stay separate keys rather than merging into one. `closing` intentionally
   * has no final tagline field — the section reuses `boardPage.slogan`
   * ("Aklında kalmasın.") rather than duplicating that string a third time.
   */
  panoStory: {
    heading: string;
    lead: string;
    paragraphs: [string, string, string];
    origin: string;
    closing: string;
    photoAlt: [string, string, string];
  };
  footer: {
    tagline: string;
    privacy: string;
    terms: string;
    guidelines: string;
    /** i18n audit: accessible name for the footer's legal-links `<nav>` landmark (SiteFooter.tsx) — previously a hardcoded "Legal". */
    legalNavLabel: string;
  };
  common: {
    language: string;
    signedInAs: string;
    signOut: string;
    adminSectionsLabel: string;
    /** EPIC 022: accessible trailing word after a numeric AdminNav badge count (e.g. "5 pending") — the visible digit is aria-hidden, this is what a screen reader actually announces alongside it. Reused for both the Moderation (pending messages) and Reports (open reports) badges rather than two separate words. */
    adminNavPendingCountLabel: string;
    /** i18n audit: accessible name for the header's primary `<nav>` landmark (SiteHeader.tsx) — previously a hardcoded "Primary". */
    primaryNavLabel: string;
  };
  write: {
    title: string;
    subtitle: string;
    /** MB-01: the invitation line shown above the write form. */
    invitation: string;
    contentLabel: string;
    contentPlaceholder: string;
    characterCount: string;
    /** The "write line by line" choice above the text field. */
    lineByLineLabel: string;
    /** Accessible name and placeholder of one line box; "{n}" is its number. */
    lineLabel: string;
    /** The pinned phone preview's tap target. */
    previewResizeLabel: string;
    templateLabel: string;
    mindotCardName: string;
    cardColorLabel: string;
    cardFormatLabel: string;
    cardFormatSquare: string;
    cardFormatPortrait: string;
    cardColorNames: Record<"yellow" | "cream" | "kraft" | "sky" | "mint" | "pink" | "lavender" | "peach" | "white" | "orange" | "night" | "anthracite", string>;
    templateStandardLabel: string;
    templateCategoryAtaturkLabel: string;
    ataturkRespectNote: string;
    ataturkGroupPortraits: string;
    ataturkGroupReforms: string;
    ataturkGroupPrinciples: string;
    templateOccasionLabel: string;
    /** EPIC 039: category chip labels for the "Bir not seç" category + horizontal-rail picker. "Standard"/"Special occasions" reuse the two keys above — these are the two new categories. */
    templateCategoryAllLabel: string;
    templateCategorySportsLabel: string;
    /** EPIC 039: accessible names for each category rail's scroll buttons. */
    templateRailPrevLabel: string;
    templateRailNextLabel: string;
    /**
     * EPIC 039: builds a sports card's `aria-label` — the only place a
     * sports template's identity is ever described to anyone, since no
     * team name/logo ever appears in the UI. Contains the literal tokens
     * `{primary}`/`{secondary}` (and, for the one three-color entry,
     * `{accent}`; safe to leave unreplaced/unused for a two-color card),
     * replaced with the matching `sportsColorNames` word below — e.g.
     * "Sports card — yellow and red".
     */
    sportsCardAriaLabel: string;
    /** EPIC 039: the closed `SportsColorKey` vocabulary (see features/notes/types.ts), translated — used only to build `sportsCardAriaLabel` above, never shown as standalone UI text. */
    sportsColorNames: Record<
      "yellow" | "red" | "navy" | "black" | "white" | "green" | "maroon" | "blue" | "orange" | "purple",
      string
    >;
    /**
     * i18n audit: a sports/football template's own display name — shown
     * outside the picker itself (moderation queue, private archive), where
     * `sportsCardAriaLabel`'s full sentence would be too long. Composed by
     * `features/notes/lib/templateDisplayName.ts` as
     * "{sportsCardNamePrefix} — {color} & {color}" from `sportsColorNames`,
     * the same color vocabulary `sportsCardAriaLabel` already uses — never a
     * second, separately-translated set of "Football — X & Y" strings.
     */
    sportsCardNamePrefix: string;
    /**
     * i18n audit: display names for every non-sports note template
     * (standard + seasonal, `features/notes/config/templates.ts`), keyed by
     * template id — read via `templateDisplayName()`, never
     * `template.name` directly. A template id missing here falls back to
     * its registry `name` (English) rather than breaking, so registering a
     * new template never requires a synchronized 5-locale dictionary update
     * before it can ship.
     */
    templateNames: Record<string, string>;
    /** EPIC — Kart Yazı Tipi Seçenekleri: "Yazı tipi" heading + the four pill button labels (each button also renders in its own font — see WriteThoughtForm.tsx). */
    fontFamilyLabel: string;
    fontModernLabel: string;
    fontClassicLabel: string;
    fontHandwrittenLabel: string;
    fontTypewriterLabel: string;
    fontSerifLabel: string;
    fontMonoLabel: string;
    fontElegantLabel: string;
    fontBoldLabel: string;
    errorInvalidFont: string;
    fontCategoryHand: string;
    fontCategoryElegant: string;
    fontCategoryModern: string;
    fontCategoryDecorative: string;
    textAlignLabel: string;
    textAlignLeftLabel: string;
    textAlignCenterLabel: string;
    textAlignRightLabel: string;
    /** Shown under the disabled alignment choice when a football card is selected. */
    textAlignFootballHint: string;
    /** The "Show the date" checkbox (write and edit) and where the date then appears. */
    showDateLabel: string;
    showDateHint: string;
    nameLabel: string;
    namePlaceholder: string;
    anonymousLabel: string;
    languageLabel: string;
    previewLabel: string;
    previewAuthorFallback: string;
    submit: string;
    submitting: string;
    successTitle: string;
    successBody: string;
    errorEmpty: string;
    errorTooLong: string;
    errorGeneric: string;
    signInRequired: string;
    identityHeading: string;
    identityNamedLabel: string;
    identityAnonymousHint: string;
    identityNamedHint: string;
    writeAnotherButton: string;
    /** Primary action on the post-submit success card — routes to /me/archive so the author can find this thought again without searching the board. */
    viewMyThoughtsAction: string;
    trustNote: string;
    /** Mandatory content-responsibility consent, shown before either the Google sign-in button or the submit button becomes clickable — see "Mandatory content-responsibility consent" in CLAUDE.md. */
    consentHeading: string;
    consentText: string;
    errorConsentRequired: string;
    /** EPIC 013: shown both proactively (a suspended writer sees this before trying to submit) and reactively (submitMessage's own server-side re-check). Never mentions a reason — see CLAUDE.md's "User UX" section. */
    errorAccountSuspended: string;
    /** EPIC 018: submitMessage's server-side rate-limit rejection — a real writer composing several notes in one sitting should never see this; it's tuned for a clear velocity outlier. */
    errorRateLimited: string;
    /** EPIC 026: shown next to the disabled Continue-with-Google/Submit action so it's clear *why* it's disabled — never changes the actual requirement (content + consent), only explains it. */
    continueRequirementsContent: string;
    continueRequirementsConsent: string;
    continueRequirementsBoth: string;
  };
  invite: {
    eyebrow: string;
    heading: string;
    body: string;
    signInWithGoogle: string;
    disclaimer: string;
    invalidTitle: string;
    invalidBody: string;
    expiredTitle: string;
    expiredBody: string;
    usedTitle: string;
    usedBody: string;
    revokedTitle: string;
    revokedBody: string;
  };
  /** EPIC 030: /admin/login — the admin-only, Google-independent sign-in form. Never shown to or used by normal users; `invalidCredentials` is one deliberately generic message covering every rejection reason (wrong password, unknown username, non-admin, suspended, locked out) so the form never hints which one applied. */
  /** EPIC 036: login identity is email, not username — see AdminLoginPageContent. */
  adminLogin: {
    title: string;
    subtitle: string;
    emailLabel: string;
    emailPlaceholder: string;
    passwordLabel: string;
    passwordPlaceholder: string;
    signInButton: string;
    signingIn: string;
    invalidCredentials: string;
    errorGeneric: string;
    securityCheckUnavailable: string;
    securityCheckError: string;
  };
  moderation: {
    deletedByUserHeading: string;
    deletedByUserNote: string;
    deletedReportedLabel: string;
    deletedModeratedLabel: string;
    title: string;
    subtitle: string;
    pendingHeading: string;
    approvedHeading: string;
    archivedHeading: string;
    rejectedHeading: string;
    emptyPending: string;
    emptyApproved: string;
    emptyArchived: string;
    emptyRejected: string;
    approve: string;
    reject: string;
    approving: string;
    rejecting: string;
    archiveAction: string;
    archiving: string;
    restoreAction: string;
    restoring: string;
    reconsiderAction: string;
    reconsidering: string;
    archiveConfirmTitle: string;
    archiveConfirmBody: string;
    archiveConfirmCancel: string;
    archiveConfirmConfirm: string;
    /** EPIC 014: reject previously had no confirm step at all — this adds one, mirroring archiveConfirm* naming exactly. */
    rejectConfirmTitle: string;
    rejectConfirmBody: string;
    rejectConfirmCancel: string;
    rejectConfirmConfirm: string;
    /** EPIC 014: shared between the reject/archive dialogs' textarea and the card's own reason display. */
    moderationReasonLabel: string;
    moderationReasonPlaceholder: string;
    moderatorLabel: string;
    moderatedAtLabel: string;
    noModerationReason: string;
    statusPending: string;
    statusApproved: string;
    statusRejected: string;
    statusArchived: string;
    submittedLabel: string;
    invitationLabel: string;
    noInvitation: string;
    templateLabel: string;
    unauthorizedTitle: string;
    unauthorizedBody: string;
    errorGeneric: string;
    anonymousBadge: string;
    namedBadge: string;
    aiSectionLabel: string;
    aiDecisionSafe: string;
    aiDecisionReview: string;
    aiDecisionBlocked: string;
    /** Security pack 2b: a pending card the AI pre-screen flagged as a possible crisis. */
    priorityBadge: string;
    priorityHint: string;
    /** Security pack 2b: the AI pre-screen timed out or failed for this card. */
    aiPrescreenUnavailable: string;
    aiProviderLabel: string;
    aiCategoriesLabel: string;
    aiReasonLabel: string;
    aiNoCategories: string;
    /** EPIC: Yönetim Paneli Yayındaki Kartların Kompakt Görünümü — the approved-card accordion toggle's two label states. */
    showDetailsAction: string;
    hideDetailsAction: string;
    /** EPIC: Published Note Edit + Re-approval — a distinct badge/heading vocabulary for a pending *revision* on an already-published message, reusing `approve`/`reject`/`approving`/`rejecting` above for the actual buttons (same words, different action bound underneath). */
    pendingRevisionsHeading: string;
    emptyPendingRevisions: string;
    revisionBadge: string;
    ataturkBadge: string;
    /** The card's language, which a moderator can change. */
    languageLabel: string;
    ataturkOnlyFilter: string;
    revisionCurrentLabel: string;
    revisionProposedLabel: string;
    revisionRejectConfirmTitle: string;
    revisionRejectConfirmBody: string;
  };
  /** EPIC 012: User Content Reporting — the public report dialog reachable from an approved message on the board. Reason labels are also reused by `reportsAdmin` below so the same 8-value vocabulary is never translated twice. */
  report: {
    actionLabel: string;
    dialogTitle: string;
    dialogSubtitle: string;
    reasonLegend: string;
    reasonSpam: string;
    reasonHarassment: string;
    reasonHate: string;
    reasonSexualContent: string;
    reasonViolence: string;
    reasonIllegal: string;
    reasonCopyright: string;
    reasonOther: string;
    detailsLabel: string;
    detailsPlaceholder: string;
    cancel: string;
    submit: string;
    submitting: string;
    close: string;
    successTitle: string;
    successBody: string;
    errorAlreadyReported: string;
    errorNotFound: string;
    errorGeneric: string;
    /** EPIC 018: reportMessage's server-side rate-limit rejection. */
    errorRateLimited: string;
    /** Security pack 2b: a signed-out report whose Turnstile check failed. */
    errorVerification: string;
    /** Security pack 2b: a signed-out report over its per-connection hourly limit. */
    errorAnonymousRateLimited: string;
  };
  /** EPIC 012: the admin report queue at /admin/reports. */
  reportsAdmin: {
    closedByDeletionHeading: string;
    cardDeletedByUser: string;
    title: string;
    subtitle: string;
    emptyQueue: string;
    reportedAtLabel: string;
    reasonLabel: string;
    detailsLabel: string;
    noDetails: string;
    reporterLabel: string;
    reporterAnonymous: string;
    messageStatusLabel: string;
    messageMissing: string;
    /** EPIC 019: report → suspend bridge — the reported message's real author, distinct from reporterLabel above (who filed the report, almost always a different person). Suspend/unsuspend button text and dialog reuse usersAdmin.* directly, not duplicated here. */
    reportedUserLabel: string;
    viewUserAction: string;
    resolveAction: string;
    resolving: string;
    dismissAction: string;
    dismissing: string;
    archiveMessageAction: string;
    archiving: string;
    errorGeneric: string;
    unauthorizedTitle: string;
    unauthorizedBody: string;
  };
  /** EPIC 013: the admin user management surface at /admin/users. Reuses `moderation.status*` for message-count labels rather than translating pending/approved/rejected/archived a second time. */
  usersAdmin: {
    deletedCardsLabel: string;
    title: string;
    subtitle: string;
    roleUser: string;
    roleAdmin: string;
    statusActive: string;
    statusSuspended: string;
    contentLabel: string;
    suspendAction: string;
    suspending: string;
    unsuspendAction: string;
    unsuspending: string;
    suspendDialogTitle: string;
    suspendDialogBody: string;
    suspendReasonLabel: string;
    suspendReasonPlaceholder: string;
    suspendConfirm: string;
    suspendCancel: string;
    suspendedLabel: string;
    reasonLabel: string;
    noReason: string;
    youLabel: string;
    errorGeneric: string;
    unauthorizedTitle: string;
    unauthorizedBody: string;
    /** Admin Token grants — amounts are always server-validated; {name}/{amount}/{balance}/{max} are placeholders. */
    tokenBalanceLabel: string;
    grantTokensAction: string;
    grantDialogTitle: string;
    grantDialogBody: string;
    grantAmountLabel: string;
    grantQuickAmountsLabel: string;
    grantNoteLabel: string;
    grantNotePlaceholder: string;
    grantConfirm: string;
    grantCancel: string;
    grantDone: string;
    granting: string;
    grantSuccess: string;
    grantAlreadyRecorded: string;
    grantErrorInvalidAmount: string;
    grantErrorTargetNotFound: string;
    grantErrorConflict: string;
    grantErrorUnauthorized: string;
    /** Finding a user in /admin/users by email or name — a filter over the list the page already loaded. */
    searchLabel: string;
    searchPlaceholder: string;
    searchNoResults: string;
    /**
     * Recording a Shopier Token purchase (Token Al V1, manual model) — separate from the grant above.
     * The amount always comes from the chosen package, server-side. Placeholders: {name}, {email},
     * {tokens}, {price} (formatted by the UI), {balance}, {date}, {user}. Each result/error of
     * `recordShopierPurchase` has its own message.
     */
    recordPurchaseAction: string;
    recordPurchaseTitle: string;
    recordPurchaseBody: string;
    recordPurchaseAccountEmail: string;
    recordPurchasePackageLabel: string;
    recordPurchasePackageOption: string;
    recordPurchaseOrderLabel: string;
    recordPurchaseOrderHint: string;
    recordPurchaseBuyerEmailLabel: string;
    recordPurchaseBuyerEmailHint: string;
    recordPurchaseManualReviewLabel: string;
    recordPurchaseManualReviewHint: string;
    recordPurchaseReasonLabel: string;
    recordPurchaseReasonPlaceholder: string;
    recordPurchaseNoteLabel: string;
    recordPurchaseNotePlaceholder: string;
    recordPurchaseConfirm: string;
    recordPurchaseCancel: string;
    recordPurchaseDone: string;
    recordPurchaseSubmitting: string;
    /** `credited`, emails matched. */
    recordPurchaseSuccess: string;
    /** `credited` after a manual review. */
    recordPurchaseSuccessManual: string;
    /** `already_recorded`: the same order for the same account and package — nothing added twice. */
    recordPurchaseAlreadyRecorded: string;
    /** `order-already-used`: the order went to another account or package. {user} may be tokenHistoryAdmin.deletedAccount. */
    recordPurchaseErrorOrderUsed: string;
    recordPurchaseErrorEmailMismatch: string;
    recordPurchaseErrorReasonRequired: string;
    recordPurchaseErrorInvalidPackage: string;
    recordPurchaseErrorInvalidOrder: string;
    recordPurchaseErrorInvalidEmail: string;
    recordPurchaseErrorTargetNotFound: string;
    recordPurchaseErrorConflict: string;
    recordPurchaseErrorUnauthorized: string;
    recordPurchaseErrorFailed: string;
  };
  /** Admin Token history (/admin/tokens) — read-only view of the ledger. */
  tokenHistoryAdmin: {
    title: string;
    subtitle: string;
    orderingNote: string;
    emptyTitle: string;
    emptyBody: string;
    endTitle: string;
    unauthorizedTitle: string;
    unauthorizedBody: string;
    paginationLabel: string;
    olderPage: string;
    newestPage: string;
    userLabel: string;
    createdByLabel: string;
    balanceAfterLabel: string;
    noteLabel: string;
    externalLabel: string;
    deletedAccount: string;
    creditLabel: string;
    debitLabel: string;
    typeGrant: string;
    typePurchase: string;
    typeSubscription: string;
    typeConsume: string;
    typeRefund: string;
    typeAdjustment: string;
  };
  invitationsAdmin: {
    title: string;
    subtitle: string;
    createHeading: string;
    emailLabel: string;
    emailPlaceholder: string;
    maxUsesLabel: string;
    expiryLabel: string;
    expiryNone: string;
    expiry7Days: string;
    expiry30Days: string;
    createButton: string;
    creating: string;
    createError: string;
    listHeading: string;
    linkLabel: string;
    copyButton: string;
    copied: string;
    usageLabel: string;
    statusActive: string;
    statusExpired: string;
    statusUsed: string;
    statusRevoked: string;
    revokeButton: string;
    revoking: string;
    noInvitationsYet: string;
    createdLabel: string;
    expiresLabel: string;
    neverExpires: string;
    recipientLabel: string;
    noRecipient: string;
    emailStatusLabel: string;
    emailStatusSent: string;
    emailStatusFailed: string;
    emailStatusNotConfigured: string;
    emailStatusNotRequested: string;
    emailNotConfiguredNotice: string;
    languageLabel: string;
    recentlyInvitedError: string;
  };
  /**
   * MN-01: the invitation email. `subjectNamed` carries "{name}" (the
   * inviter's display name, escaped and capped at 40 characters); without a
   * name, `subjectAnonymous`. Also the email's headline.
   */
  inviteEmail: {
    subjectNamed: string;
    subjectAnonymous: string;
    ctaButton: string;
    linkHint: string;
    footerReason: string;
  };
  memory: {
    pageTitle: string;
    notEligibleTitle: string;
    notEligibleBody: string;
    step1Heading: string;
    step2Heading: string;
    captureNoteOnly: string;
    captureNoteOnlyHint: string;
    captureSurrounding: string;
    step3Heading: string;
    outputPersonalPdf: string;
    outputPersonalPdfHint: string;
    outputDigitalFrame: string;
    outputDigitalFrameHint: string;
    outputPhysicalGift: string;
    outputPhysicalGiftHint: string;
    frameLabel: string;
    continueButton: string;
    creating: string;
    createError: string;
    downloadReadyTitle: string;
    downloadReadyBody: string;
    downloadButton: string;
    digitalHeading: string;
    digitalInstructions: string;
    shoppierButton: string;
    shoppierUnavailable: string;
    codeLabel: string;
    codePlaceholder: string;
    redeemButton: string;
    redeeming: string;
    redeemError: string;
    redeemSuccess: string;
    physicalHeading: string;
    /** EPIC 053: shown instead of the order-number panel while the physical-gift flow isn't live yet (DILEKKUTUM_URL unset) — same fail-safe shape as `shoppierUnavailable`. */
    physicalUnavailable: string;
    physicalInstructions: string;
    physicalSteps: [string, string, string, string, string];
    orderNumberLabel: string;
    copyButton: string;
    copied: string;
    dilekkutumButton: string;
    codeErrorNotFound: string;
    codeErrorAlreadyUsed: string;
    codeErrorRevoked: string;
    codeErrorExpired: string;
    accessStatusHeading: string;
    accessNotPurchased: string;
    accessCodeAvailable: string;
    accessGranted: string;
    /** Personal PDF Token unlock (1 PDF = 1 Token). `pdfTokenBalance` takes {count}. */
    pdfPriceNote: string;
    pdfTokenBalance: string;
    pdfReady: string;
    /** PdfDownloadButton: in-place PDF download; the save hint is shown on iPhone/iPad, where saving goes through the share sheet. */
    pdfPreparing: string;
    pdfSaveButton: string;
    pdfSaveHint: string;
    pdfDownloadError: string;
    downloadImageButton: string;
    imagePreparing: string;
    imageSaveButton: string;
    imageSaveHint: string;
    imageDownloadError: string;
    pdfUnlockButton: string;
    pdfUnlockRequired: string;
    /** Link to /tokens under pdfUnlockRequired — only while locked, with the source available and a zero balance. */
    pdfBuyTokensAction: string;
    pdfUnlockConfirmTitle: string;
    pdfUnlockConfirmBody: string;
    pdfUnlockConfirmButton: string;
    pdfUnlockCancel: string;
    pdfUnlocking: string;
    pdfInsufficientTokens: string;
    pdfUnlockError: string;
    /** PdfBackgroundPicker: choosing the personal PDF's background design — free, never spends a Token. */
    pdfBackgroundHeading: string;
    pdfBackgroundHint: string;
    /** The mark over the large preview while the PDF is locked. */
    pdfPreviewWatermark: string;
    pdfPreviewPrevious: string;
    pdfPreviewNext: string;
    /**
     * i18n audit: display names for each frame template
     * (`features/memories/config/frameTemplates.ts`), keyed by frame id —
     * shown at the frame-selection step and the admin order detail page.
     * Same fallback-safe `Record<string, string>` pattern as
     * `write.templateNames`.
     */
    frameNames: Record<string, string>;
    createPdfImageButton: string;
    closeButton: string;
  };
  adminAccessCodes: {
    title: string;
    subtitle: string;
    createHeading: string;
    referenceLabel: string;
    referencePlaceholder: string;
    createButton: string;
    creating: string;
    createError: string;
    createdCodeLabel: string;
    copyButton: string;
    copied: string;
    listHeading: string;
    noCodesYet: string;
    codeLabel: string;
    statusLabel: string;
    statusActive: string;
    statusRedeemed: string;
    statusExpired: string;
    statusRevoked: string;
    projectLabel: string;
    noProject: string;
    createdLabel: string;
    redeemedLabel: string;
    notRedeemed: string;
    revokeButton: string;
    revoking: string;
  };
  adminCredits: {
    title: string;
    intro: string;
    drawingLabel: string;
    cardLabel: string;
    sourceLabel: string;
    licenseLabel: string;
    authorLabel: string;
    yearLabel: string;
    unknown: string;
  };
  adminFonts: {
    title: string;
    subtitle: string;
    uploadHeading: string;
    nameLabel: string;
    categoryLabel: string;
    sourceLabel: string;
    fileLabel: string;
    webFileLabel: string;
    fileHelp: string;
    uploadButton: string;
    uploading: string;
    uploadedOk: string;
    uploadedMissing: string;
    listHeading: string;
    enabledLabel: string;
    disabledLabel: string;
    enable: string;
    disable: string;
    moveUp: string;
    moveDown: string;
    delete: string;
    confirmDelete: string;
    usage: string;
    shippedLabel: string;
    uploadedLabel: string;
    defaultLabel: string;
    missingLetters: string;
    previewHeading: string;
    showPreview: string;
    hidePreview: string;
    previewSentence: string;
    errorNameRequired: string;
    errorInvalidCategory: string;
    errorFileRequired: string;
    errorTooLarge: string;
    errorNotAFont: string;
    errorBroken: string;
    errorVariable: string;
    errorWoff2NeedsOutline: string;
    errorWoff2Mismatch: string;
    errorCannotDraw: string;
    errorRateLimited: string;
    errorMissingLetters: string;
    errorInUse: string;
    errorGeneric: string;
  };
  adminRefunds: {
    title: string;
    unauthorized: string;
    intro: string;
    orderUser: string;
    status: string;
    recordedAmount: string;
    tokensReversed: string;
    refundReference: string;
    createdAt: string;
    confirmedAt: string;
    noRefunds: string;
    refundFooter: string;
    purchasesTitle: string;
    purchasesIntro: string;
    package: string;
    tokens: string;
    allocatedTokens: string;
    remainingRecordedTokens: string;
    allocationInconsistent: string;
    paidAmount: string;
    paymentApprovedAt: string;
    purchaseCreatedAt: string;
    noPurchases: string;
    purchaseFooter: string;
    pending: string;
    confirmed: string;
    cancelled: string;
    unknown: string;
    createRefund: string;
    refundAmountInput: string;
    tokensToReverseInput: string;
    externalReferenceInput: string;
    confirmRefund: string;
    cancelRefund: string;
    actionSuccess: string;
    actionError: string;
  };
  adminOrders: {
    title: string;
    subtitle: string;
    noOrdersYet: string;
    updateStatusLabel: string;
    statusPending: string;
    statusAwaitingDilekkutum: string;
    statusMatched: string;
    statusInProduction: string;
    statusPackaged: string;
    statusShipped: string;
    statusCompleted: string;
    statusCancelled: string;
    createdLabel: string;
    outputTypeLabel: string;
    detailTitle: string;
    backToList: string;
    memoryHeading: string;
    /** Shown instead of the note preview when a deleted account's retained project no longer links to its card (migration 0031). */
    cardLinkRemoved: string;
    customerHeading: string;
    productionHeading: string;
    customerNameLabel: string;
    customerEmailLabel: string;
    captureModeLabel: string;
    viewPdfButton: string;
    downloadPdfButton: string;
    viewDetailButton: string;
  };
  boardPage: {
    title: string;
    loading: string;
    emptyRegion: string;
    loadError: string;
    slogan: string;
    ariaLabel: string;
    /** EPIC 026: a brief, one-time, mobile-only hint (dismissed on first drag, and never shown again after that — see InfiniteBoard's own localStorage flag) since this canvas intentionally never scrolls like a normal page. */
    mobileGestureHint: string;
  };
  boardControls: {
    panUp: string;
    panDown: string;
    panLeft: string;
    panRight: string;
    zoomIn: string;
    zoomOut: string;
    returnToCenter: string;
  };
  /** EPIC 021: /board's keyword/date discovery panel — a filter over the existing {from,to} + new keyword search, never a second board-rendering system. */
  boardDiscovery: {
    searchLabel: string;
    searchPlaceholder: string;
    fromLabel: string;
    toLabel: string;
    applyAction: string;
    clearAction: string;
    activeHint: string;
    noResults: string;
    loading: string;
    error: string;
    dateFilterLabel: string;
    dateToday: string;
    dateThisWeek: string;
    dateThisMonth: string;
    dateThisYear: string;
    dateSpecificDay: string;
    dateSpecificDayInputLabel: string;
    filtersToggleLabel: string;
    filtersPanelLabel: string;
    languageFilterLabel: string;
    languageAllLabel: string;
  };
  like: {
    action: string;
    liked: string;
    /** The like button's label while the viewer's like is on (pressing it takes the like back). */
    unlike: string;
    /** Shown on the board when a signed-out visitor presses like. */
    signInRequired: string;
    signInAction: string;
  };
  share: {
    shareAction: string;
    pageTitle: string;
    pageSubtitle: string;
    scopeLabel: string;
    shareButton: string;
    sharing: string;
    error: string;
    shareText: string;
    memoryShareHeading: string;
    socialHeading: string;
    socialFacebook: string;
    socialInstagram: string;
    socialTiktok: string;
    socialInstagramHint: string;
    socialTiktokHint: string;
    /** A share sheet that ended without a share (dismissed, or failed inside the browser): neutral, offers the download below. */
    shareNotCompleted: string;
    /** The download offered with `shareNotCompleted` — the same image, never counted as a share. */
    downloadImage: string;
    /** EPIC 016: shown persistently under the Facebook/Instagram/TikTok row whenever this device supports native file sharing — sets expectation that pressing any of the three opens the phone's own share menu, not that platform's homepage. */
    socialNativeShareHint: string;
    /** /share/[messageId]'s main button while the first-share reward is on offer — {count} is the Token amount. */
    shareAndEarnButton: string;
    /** Under that button: the share menu opens, and the reward needs a completed share. Never promises publishing. */
    firstShareRewardHint: string;
    /** First-share reward notice, shown only when the server credited it — {count} is the Token amount. Never claims anything was published. */
    firstShareReward: string;
    premiumHeading: string;
    premiumBody: string;
    premiumDownloadButton: string;
    premiumDownloadHint: string;
    /**
     * i18n audit: display names for each share format
     * (`features/sharing/config/shareFormats.ts`), keyed by format id —
     * shown as the Square/Story picker pills. Same fallback-safe
     * `Record<string, string>` pattern as `write.templateNames`.
     */
    formatNames: Record<string, string>;
  };
  /** Self-service account deletion on /me — {email} is the signed-in user's own address. */
  accountDeletion: {
    sectionTitle: string;
    sectionBody: string;
    openButton: string;
    step1Title: string;
    step1Intro: string;
    itemDeleted: string;
    itemAnonymized: string;
    itemRetained: string;
    itemTokens: string;
    continueButton: string;
    cancelButton: string;
    step2Title: string;
    step2Instruction: string;
    emailLabel: string;
    confirmButton: string;
    deleting: string;
    backButton: string;
    errorMismatch: string;
    errorAuth: string;
    errorAdmin: string;
    errorFailed: string;
    errorAppleRevoke: string;
    successTitle: string;
    successBody: string;
    successButton: string;
  };
  /** User blocking — {name} is the blocked person's display name. */
  blocking: {
    blockAction: string;
    confirmTitle: string;
    confirmBody: string;
    confirmButton: string;
    cancel: string;
    blocking: string;
    unblockAction: string;
    unblocking: string;
    errorGeneric: string;
    blockedWallTitle: string;
    blockedWallBody: string;
    blockedNoteTitle: string;
    blockedNoteBody: string;
    manageLink: string;
    listTitle: string;
    listHint: string;
    listEmpty: string;
  };
  /** /login — sign-in options beyond Google, and why a sign-in was refused or failed (never provider/technical detail). */
  login: {
    continueWithApple: string;
    errorGeneric: string;
    errorAccountExists: string;
    errorAppleEmailMissing: string;
  };
  profile: {
    pageTitle: string;
    subtitle: string;
    thoughtsLabel: string;
    physicalLabel: string;
    wallHeading: string;
    publicWallLabel: string;
    copyLinkButton: string;
    copied: string;
    wallEmptyMessage: string;
    totalWrittenLabel: string;
    wallVisibilityLabel: string;
    wallVisibilityOnHint: string;
    wallVisibilityOffHint: string;
    wallDescriptionLabel: string;
    wallDescriptionPlaceholder: string;
    wallDescriptionSave: string;
    wallDescriptionSaved: string;
    shareWallDisabledHint: string;
    /** The public-wall consent dialog (PUBLIC_WALL_CONSENT_VERSION) and /me's "waiting for consent" state. */
    wallConsentTitle: string;
    wallConsentIntro: string;
    wallConsentPoints: string[];
    wallConsentCheckbox: string;
    wallConsentConfirm: string;
    wallConsentCancel: string;
    /** "{version}" is replaced with PUBLIC_WALL_CONSENT_VERSION. */
    wallConsentVersionLabel: string;
    wallConsentLegalLinksLabel: string;
    wallConsentRequiredNotice: string;
    wallConsentRequiredAction: string;
    wallConsentError: string;
    myCardsLinkLabel: string;
  };
  archive: {
    deleteOrderBlocked: string;
    cardMenuLabel: string;
    deleteAction: string;
    deleteConfirmTitle: string;
    deleteConfirmBody: string;
    deleteCancel: string;
    deleteConfirmAction: string;
    deleteError: string;
    pageTitle: string;
    subtitle: string;
    allTime: string;
    thisYear: string;
    lastYear: string;
    monthLabel: string;
    orLabel: string;
    fromLabel: string;
    toLabel: string;
    applyRange: string;
    /** Own-archive search — content-only, authenticated-owner-scoped (see getPrivateArchive's own doc comment); never a wall/board-wide search. */
    searchPlaceholder: string;
    searchButton: string;
    clearSearchAction: string;
    /** Shown only while a search is active; `{query}` is replaced with the raw search text, same `{token}` substitution convention as notifications.paginationLabel. */
    searchActiveLabel: string;
    emptyMessage: string;
    emptyMessageAllTime: string;
    /** Shown instead of emptyMessage/emptyMessageAllTime when a search is active and matches nothing. */
    emptyMessageSearch: string;
    statePending: string;
    statePublished: string;
    stateNotPublished: string;
    viewOnBoardAction: string;
    addToWallAction: string;
    removeFromWallAction: string;
    /** EPIC: Published Note Edit + Re-approval — a published note's own "Düzenle" flow, kept separate from `moderation`'s admin-facing revision vocabulary above even though they describe the same underlying state, since these are the *author's* words for it. */
    editAction: string;
    editDialogTitle: string;
    editSubmitAction: string;
    editCancelAction: string;
    editSuccessMessage: string;
    /** Under the edit dialog's date checkbox: it applies at once, unlike the text. */
    showDateEditHint: string;
    savedAtOnceMessage: string;
    editExplanation: string;
    editPendingBadge: string;
    editRejectedNotice: string;
    editErrorEmpty: string;
    editErrorTooLong: string;
    editErrorGeneric: string;
    filterAll: string;
    filterLabel: string;
    stateHidden: string;
    emptyMessageState: string;
    showAllAction: string;
    pdfAfterPublishHint: string;
    pdfUnavailableHint: string;
    savedHeading: string;
    savedSubtitle: string;
  };
  publicWall: {
    notFoundTitle: string;
    notFoundBody: string;
    disabledTitle: string;
    disabledBody: string;
    emptyMessage: string;
    shareWallButton: string;
    openCardLabel: string;
  };
  /**
   * /tokens (Token Al V1, manual model): the three Shopier packages. Payment happens on Shopier and an
   * admin credits the Tokens by hand — never promise a time. Placeholders: {count}, {email}.
   */
  tokenPurchase: {
    pageTitle: string;
    intro: string;
    packageTokens: string;
    buyOnShopier: string;
    /** Screen-reader hint on the Shopier links (target="_blank"). */
    opensInNewTab: string;
    notOnSale: string;
    noneOnSale: string;
    signInPrompt: string;
    balance: string;
    accountEmail: string;
    emailMatchHint: string;
    howItWorksTitle: string;
    howItWorksSteps: [string, string, string];
    manualNotice: string;
    /** Support line under the manual-crediting notice; `{email}` is rendered as a mailto link. */
    supportHint: string;
  };
  /** The /how-it-works page. Section ids are the same in every locale: they are the page's anchors. */
  guide: {
    aboutSentence: string;
    aboutLinkLabel: string;
    intro: string;
    tocLabel: string;
    packagesLabel: string;
    privacyLinkLabel: string;
    faqTitle: string;
    sections: { id: string; title: string; paragraphs: string[]; steps: string[] }[];
    faq: { question: string; answer: string }[];
  };
  onboarding: {
    reopenLabel: string;
    closeLabel: string;
    skipLabel: string;
    backLabel: string;
    nextLabel: string;
    finishLabel: string;
    stepIndicatorLabel: string;
    step1Heading: string;
    step1Body: string;
    step2Heading: string;
    step2Body: string;
    step2StyleLabel: string;
    step3Heading: string;
    step3Body: string;
    step3SubmittedLabel: string;
    step3BoardLabel: string;
    step4Heading: string;
    step4Body: string;
  };
  states: {
    unexpectedTitle: string;
    unexpectedBody: string;
    retry: string;
    home: string;
    board: string;
    notFoundTitle: string;
    notFoundBody: string;
    loadingTitle: string;
  };
  /** EPIC 023: NotificationBell (header dropdown) + the /notifications full-history page. Per-notification copy is derived from its `type` via `typeMessageApproved`/etc. below, never stored pre-rendered — see schema.ts's notificationTypeEnum comment. */
  notifications: {
    bellLabel: string;
    panelTitle: string;
    /** sr-only trailing word after a numeric unread count, same pattern as common.adminNavPendingCountLabel. */
    unreadCountLabel: string;
    /** sr-only per-item marker so unread/read state isn't conveyed by color alone. */
    unreadBadgeLabel: string;
    markAsRead: string;
    markAllAsRead: string;
    markingAllAsRead: string;
    viewAllLink: string;
    emptyTitle: string;
    emptyBody: string;
    loading: string;
    error: string;
    retry: string;
    typeMessageApproved: string;
    typeMessageRejected: string;
    typeReportResolved: string;
    typeReportDismissed: string;
    pageTitle: string;
    pageSubtitle: string;
    signInRequiredBody: string;
    paginationPrev: string;
    paginationNext: string;
    /** "{page}" and "{total}" tokens replaced manually, same convention as write.characterCount's "{count} / {max}". */
    paginationLabel: string;
  };
  legal: {
    lastReviewed: string;
    /** The Privacy Policy's own "last updated" line (it changes separately from Terms and Guidelines). */
    privacyLastReviewed: string;
    reviewNotice: string;
    privacyTitle: string;
    privacyIntro: string;
    privacySections: { title: string; body: string }[];
    termsTitle: string;
    termsIntro: string;
    termsSections: { title: string; body: string }[];
    guidelinesTitle: string;
    guidelinesIntro: string;
    guidelinesSections: { title: string; body: string }[];
  };
}
