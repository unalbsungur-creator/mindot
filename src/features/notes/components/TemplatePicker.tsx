"use client";

import { useMemo, useState } from "react";
import { useLocale } from "@/i18n/LocaleProvider";
import { isAtaturkCard } from "../config/ataturkCards";
import { DEFAULT_TEMPLATE_ID, mindotTemplateId } from "../config/mindotCards";
import { getActiveNoteTemplates, getNoteTemplate } from "../config/templates";
import { templateDisplayName } from "../lib/templateDisplayName";
import { HorizontalTemplateRail } from "./HorizontalTemplateRail";
import { MindotCardControls } from "./MindotCardControls";
import { TemplateCategoryNav, type TemplateCategoryFilter } from "./TemplateCategoryNav";
import type { NoteTemplate } from "../types";

interface TemplatePickerProps {
  value: string;
  onChange: (templateId: string) => void;
  /** Accessible group label for the picker as a whole — announced once, ahead of the category chips (the per-category radiogroup itself gets its own, more specific label — see HorizontalTemplateRail's `groupLabel`). */
  label: string;
  /** The design a card already has (editing): offered even if retired, so it can be kept. */
  currentTemplateId?: string;
}

function isStandard(template: NoteTemplate) {
  return !template.collection && (template.category === undefined || template.category === "standard");
}

/** The rail a template lives in — "all" only when the id isn't an active template. */
function categoryOf(templates: NoteTemplate[], templateId: string): TemplateCategoryFilter {
  const template = templates.find((tpl) => tpl.id === templateId);
  if (!template) return "all";
  if (template.collection === "ataturk") return "ataturk";
  if (template.category === "seasonal") return "seasonal";
  if (template.category === "sports") return "sports";
  return "standard";
}

/**
 * EPIC 039: "Bir Nokta Bırak" Kart Seçimini Kategori + Yatay Kaydırmalı
 * Tasarıma Dönüştürme. Replaces the old single flat/grouped grid with a
 * category chip row (`TemplateCategoryNav`) plus one horizontally
 * scrollable card rail per category (`HorizontalTemplateRail`) — the
 * underlying selection is still one piece of state (`value`/`onChange`,
 * unchanged contract), and template ids/availability rules are completely
 * untouched (`getActiveNoteTemplates`, same as before this EPIC).
 *
 * "All" shows every active template in registration order (the pre-EPIC-039
 * flat list); "Standard"/"Special occasions"/"Sports" filter on
 * `NoteTemplate.category`, "Atatürk" on `NoteTemplate.collection`. Switching category only swaps which rail is
 * mounted — never scrolls the page, never touches `value` itself.
 */
export function TemplatePicker({ value, onChange, label, currentTemplateId }: TemplatePickerProps) {
  const { dictionary } = useLocale();
  const t = dictionary.write;

  function templateName(template: NoteTemplate): string {
    return templateDisplayName(template, dictionary);
  }
  // The MINDOT card is one entry in the rail, shown in the color and format
  // last chosen; the controls under the rail pick between its registry entries.
  const [mindot, setMindot] = useState(() => getNoteTemplate(value).mindot ?? getNoteTemplate(DEFAULT_TEMPLATE_ID).mindot!);
  const chosenMindot = getNoteTemplate(value).mindot;
  if (chosenMindot && (chosenMindot.color !== mindot.color || chosenMindot.format !== mindot.format)) setMindot(chosenMindot);
  const mindotId = mindotTemplateId(mindot.color, mindot.format);

  const templates = useMemo(() => {
    const active = getActiveNoteTemplates().filter((tpl) => !tpl.mindot);
    const current = currentTemplateId ? getNoteTemplate(currentTemplateId) : null;
    const kept = current?.retired ? [current] : [];
    return [getNoteTemplate(mindotId), ...kept, ...active];
  }, [mindotId, currentTemplateId]);

  const standardTemplates = useMemo(() => templates.filter(isStandard), [templates]);
  const ataturkTemplates = useMemo(() => templates.filter((tpl) => tpl.collection === "ataturk"), [templates]);
  const occasionTemplates = useMemo(() => templates.filter((tpl) => tpl.category === "seasonal"), [templates]);
  const sportsTemplates = useMemo(() => templates.filter((tpl) => tpl.category === "sports"), [templates]);

  // Defaults to whichever category the current selection actually belongs
  // to (so restoring a saved draft, or the initial default template, opens
  // on a rail that actually shows the selected card) rather than always
  // starting on "All".
  const [activeCategory, setActiveCategory] = useState<TemplateCategoryFilter>(() => categoryOf(templates, value));

  // A selection changed from outside the rail — a restored draft, set after
  // this component's first render — can belong to a category that isn't
  // showing. Follow it, so the picker never shows a rail without the
  // selected card. Adjusted during render (React's "storing information from
  // previous renders" pattern), not in an effect, so the wrong rail never
  // paints first. Clicks and arrow keys only ever pick from the visible rail,
  // so they never trigger this.
  const [syncedValue, setSyncedValue] = useState(value);
  if (value !== syncedValue) {
    setSyncedValue(value);
    const category = categoryOf(templates, value);
    if (activeCategory !== "all" && category !== "all" && category !== activeCategory) {
      setActiveCategory(category);
    }
  }

  const categoryLabels: Record<TemplateCategoryFilter, string> = {
    all: t.templateCategoryAllLabel,
    standard: t.templateStandardLabel,
    ataturk: t.templateCategoryAtaturkLabel,
    seasonal: t.templateOccasionLabel,
    sports: t.templateCategorySportsLabel,
  };

  const visibleTemplates =
    activeCategory === "all"
      ? templates
      : activeCategory === "standard"
        ? standardTemplates
        : activeCategory === "ataturk"
          ? ataturkTemplates
          : activeCategory === "seasonal"
          ? occasionTemplates
          : sportsTemplates;

  // Shown with the Atatürk tab, and while editing a card that has (or is
  // being given) an Atatürk design, whichever tab is open.
  const showAtaturkNote = activeCategory === "ataturk" || (currentTemplateId !== undefined && isAtaturkCard(value));

  function sportsAriaLabel(template: NoteTemplate): string {
    const colorNames = t.sportsColorNames;
    const primary = template.primaryColor ? colorNames[template.primaryColor] : "";
    const secondary = template.secondaryColor ? colorNames[template.secondaryColor] : "";
    return t.sportsCardAriaLabel.replace("{primary}", primary).replace("{secondary}", secondary);
  }

  return (
    <div className="flex min-w-0 flex-col gap-3" aria-label={label}>
      <TemplateCategoryNav active={activeCategory} onChange={setActiveCategory} labels={categoryLabels} />
      {showAtaturkNote && <p className="text-xs leading-relaxed text-ink-soft">{t.ataturkRespectNote}</p>}
      <HorizontalTemplateRail
        // Remounts on category switch — without this, React reuses the
        // same scroll container across categories, so a rail scrolled
        // partway through a long category (e.g. "All") would carry that
        // same scroll offset into a shorter one, potentially opening on
        // blank space past its actual content.
        key={activeCategory}
        templates={visibleTemplates}
        value={value}
        onChange={onChange}
        groupLabel={`${label} — ${categoryLabels[activeCategory]}`}
        prevLabel={t.templateRailPrevLabel}
        nextLabel={t.templateRailNextLabel}
        sportsAriaLabel={sportsAriaLabel}
        templateName={templateName}
      />
      {chosenMindot && visibleTemplates.some((tpl) => tpl.id === value) && (
        <MindotCardControls color={chosenMindot.color} format={chosenMindot.format} onChange={(color, format) => onChange(mindotTemplateId(color, format))} />
      )}
    </div>
  );
}
