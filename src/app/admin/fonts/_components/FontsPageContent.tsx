"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { PageContainer } from "@/components/layout/PageContainer";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { deleteUploadedCardFont, moveCardFont, setCardFontCategory, setCardFontEnabled } from "@/features/fonts/admin-actions";
import type { CatalogFont } from "@/features/fonts/catalog";
import { FontName } from "@/features/fonts/components/FontName";
import { FONT_CATEGORY_LABELS } from "@/features/fonts/components/FontPicker";
import { CARD_FONT_CATEGORIES } from "@/features/fonts/types";
import { Note } from "@/features/notes/components/Note";
import type { Dictionary } from "@/i18n/translations/types";
import { useLocale } from "@/i18n/LocaleProvider";

export interface AdminFont extends CatalogFont {
  usage: number;
  missing: string[];
}

const UPLOAD_ERRORS: Record<string, keyof Dictionary["adminFonts"]> = {
  "name-required": "errorNameRequired",
  "invalid-category": "errorInvalidCategory",
  "file-required": "errorFileRequired",
  "too-large": "errorTooLarge",
  "not-a-font": "errorNotAFont",
  broken: "errorBroken",
  variable: "errorVariable",
  "woff2-needs-outline": "errorWoff2NeedsOutline",
  "woff2-mismatch": "errorWoff2Mismatch",
  "cannot-draw": "errorCannotDraw",
  "rate-limited": "errorRateLimited",
  "missing-letters": "errorMissingLetters",
  "in-use": "errorInUse",
};

const FIELD = "min-h-11 w-full rounded-md border border-border bg-surface px-3 py-2 text-base text-navy";

function FontPreview({ font }: { font: AdminFont }) {
  const { dictionary } = useLocale();
  const sentence = dictionary.adminFonts.previewSentence;
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
      <div className="w-full max-w-72">
        <Note
          variant="static"
          note={{
            id: `preview-${font.id}`,
            templateId: "mindot-cream",
            size: "md",
            content: sentence,
            authorName: "MINDOT",
            fontFamily: font.id,
            position: { top: "0", left: "0" },
            rotation: 0,
          }}
        />
      </div>
    </div>
  );
}

export function FontsPageContent({ authorized, fonts }: { authorized: boolean; fonts: AdminFont[] }) {
  const { dictionary } = useLocale();
  const text = dictionary.adminFonts;
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  if (!authorized) {
    return (
      <div className="flex min-h-page-panel items-center justify-center py-16">
        <PageContainer className="mx-auto flex max-w-md flex-col items-center gap-3 text-center">
          <h1 className="font-display text-2xl font-medium text-navy">{dictionary.moderation.unauthorizedTitle}</h1>
          <p className="text-ink-soft">{dictionary.moderation.unauthorizedBody}</p>
        </PageContainer>
      </div>
    );
  }

  const errorText = (error: string) => text[UPLOAD_ERRORS[error] ?? "errorGeneric"];

  function change(run: () => Promise<{ ok: boolean; error?: string }>) {
    setMessage(null);
    startTransition(async () => {
      const result = await run().catch(() => ({ ok: false, error: "generic" }));
      if (!result.ok) setMessage({ ok: false, text: errorText(result.error ?? "generic") });
      router.refresh();
    });
  }

  async function handleUpload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setMessage(null);
    setUploading(true);
    try {
      const response = await fetch("/api/admin/fonts", { method: "POST", body: new FormData(form) });
      const result = (await response.json()) as { ok: boolean; id?: string; missing?: string[]; error?: string };
      if (!result.ok) {
        setMessage({ ok: false, text: errorText(result.error ?? "generic") });
        return;
      }
      const missing = result.missing ?? [];
      setMessage(
        missing.length
          ? { ok: false, text: text.uploadedMissing.replace("{letters}", missing.join(" ")) }
          : { ok: true, text: text.uploadedOk }
      );
      setPreviewId(result.id ?? null);
      form.reset();
      router.refresh();
    } catch {
      setMessage({ ok: false, text: text.errorGeneric });
    } finally {
      setUploading(false);
    }
  }

  return (
    <PageContainer className="flex flex-col gap-10 py-16">
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-3xl font-medium text-navy sm:text-4xl">{text.title}</h1>
        <p className="text-ink-soft">{text.subtitle}</p>
      </div>

      <form onSubmit={handleUpload} className="flex max-w-xl flex-col gap-4 rounded-lg border border-border bg-surface p-5">
        <h2 className="text-lg font-medium text-navy">{text.uploadHeading}</h2>
        <label className="flex flex-col gap-1 text-sm font-medium text-navy">
          {text.nameLabel}
          <input name="name" required maxLength={40} className={FIELD} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium text-navy">
          {text.categoryLabel}
          <select name="category" className={FIELD} defaultValue="hand">
            {CARD_FONT_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {dictionary.write[FONT_CATEGORY_LABELS[category]]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium text-navy">
          {text.sourceLabel}
          <textarea name="sourceNote" maxLength={500} rows={2} className={FIELD} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium text-navy">
          {text.fileLabel}
          <input type="file" name="file" required accept=".ttf,.otf,.woff2" className={FIELD} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium text-navy">
          {text.webFileLabel}
          <input type="file" name="webFile" accept=".woff2" className={FIELD} />
        </label>
        <p className="text-sm text-ink-soft">{text.fileHelp}</p>
        <Button type="submit" disabled={uploading}>
          {uploading ? text.uploading : text.uploadButton}
        </Button>
      </form>

      {message && (
        <p role="status" className={message.ok ? "text-navy" : "font-medium text-red-600"}>
          {message.text}
        </p>
      )}

      {CARD_FONT_CATEGORIES.map((category) => {
        const group = fonts.filter((font) => font.category === category);
        if (!group.length) return null;
        return (
          <section key={category} className="flex flex-col gap-3">
            <h2 className="text-lg font-medium text-navy">{dictionary.write[FONT_CATEGORY_LABELS[category]]}</h2>
            <ul className="flex flex-col gap-3">
              {group.map((font, index) => {
                const isDefault = font.id === "modern";
                return (
                  <li key={font.id} data-font={font.id} className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                      <span className="min-w-40 text-lg text-navy">
                        <FontName font={font} dictionary={dictionary} />
                      </span>
                      <Badge>{font.enabled ? text.enabledLabel : text.disabledLabel}</Badge>
                      <span className="text-sm text-ink-soft">{font.source === "uploaded" ? text.uploadedLabel : text.shippedLabel}</span>
                      <span className="text-sm text-ink-soft">{text.usage.replace("{count}", String(font.usage))}</span>
                      {isDefault && <span className="text-sm text-ink-soft">{text.defaultLabel}</span>}
                    </div>
                    {font.sourceNote && <p className="text-sm text-ink-soft">{font.sourceNote}</p>}
                    {font.missing.length > 0 && (
                      <p className="text-sm font-medium text-red-600">{text.missingLetters.replace("{letters}", font.missing.join(" "))}</p>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant="ghost" size="sm" className="border border-border"
                        disabled={isPending || isDefault || font.missing.length > 0}
                        onClick={() => change(() => setCardFontEnabled(font.id, !font.enabled))}
                      >
                        {font.enabled ? text.disable : text.enable}
                      </Button>
                      <select
                        aria-label={text.categoryLabel}
                        value={font.category}
                        disabled={isPending}
                        onChange={(event) => change(() => setCardFontCategory(font.id, event.target.value))}
                        className="min-h-11 rounded-md border border-border bg-surface px-3 text-base text-navy"
                      >
                        {CARD_FONT_CATEGORIES.map((value) => (
                          <option key={value} value={value}>
                            {dictionary.write[FONT_CATEGORY_LABELS[value]]}
                          </option>
                        ))}
                      </select>
                      <Button variant="ghost" size="sm" className="border border-border" aria-label={text.moveUp} disabled={isPending || index === 0} onClick={() => change(() => moveCardFont(font.id, "up"))}>
                        ↑
                      </Button>
                      <Button
                        variant="ghost" size="sm" className="border border-border"
                        aria-label={text.moveDown}
                        disabled={isPending || index === group.length - 1}
                        onClick={() => change(() => moveCardFont(font.id, "down"))}
                      >
                        ↓
                      </Button>
                      <Button variant="ghost" size="sm" className="border border-border" aria-expanded={previewId === font.id} onClick={() => setPreviewId(previewId === font.id ? null : font.id)}>
                        {previewId === font.id ? text.hidePreview : text.showPreview}
                      </Button>
                      {font.source === "uploaded" && (
                        <Button
                          variant="ghost" size="sm" className="border border-border"
                          disabled={isPending || font.usage > 0}
                          title={font.usage > 0 ? text.errorInUse : undefined}
                          onClick={() => {
                            if (window.confirm(text.confirmDelete.replace("{name}", font.name ?? ""))) change(() => deleteUploadedCardFont(font.id));
                          }}
                        >
                          {text.delete}
                        </Button>
                      )}
                    </div>
                    {previewId === font.id && <FontPreview font={font} />}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </PageContainer>
  );
}
