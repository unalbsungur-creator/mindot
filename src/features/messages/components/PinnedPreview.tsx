"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { Note } from "@/features/notes/components/Note";
import type { NoteData } from "@/features/notes/types";
import { useLocale } from "@/i18n/LocaleProvider";

/** Below Tailwind's `lg`, where the form is one column. */
const NARROW_QUERY = "(max-width: 1023px)";
/** Share of the visible screen the pinned preview takes: at rest, tapped larger, and with the keyboard up. */
const HEIGHT_SHARE = { small: 0.33, large: 0.62, typing: 0.26 };

interface PinnedPreviewProps {
  note: NoteData;
  /** The form's own preview: this one shows only while that one is out of sight. */
  anchorRef: RefObject<HTMLElement | null>;
  formRef: RefObject<HTMLElement | null>;
}

interface Frame {
  visible: boolean;
  top: number;
  viewport: number;
}

const HIDDEN: Frame = { visible: false, top: 0, viewport: 0 };

function isTextField(element: Element | null): element is HTMLElement {
  if (element instanceof HTMLTextAreaElement) return true;
  return element instanceof HTMLInputElement && (element.type === "text" || element.type === "search");
}

/**
 * Phones and tablets: a small live preview pinned at the top of the screen once the
 * form's preview has scrolled (or been pushed by the keyboard) out of sight.
 * Tapping it makes it larger or smaller. It follows the visual viewport, so
 * with the keyboard up it shrinks and the field being typed in is scrolled
 * clear of it.
 */
export function PinnedPreview({ note, anchorRef, formRef }: PinnedPreviewProps) {
  const { dictionary } = useLocale();
  const [frame, setFrame] = useState<Frame>(HIDDEN);
  const [large, setLarge] = useState(false);
  const [typing, setTyping] = useState(false);
  const [cardSize, setCardSize] = useState({ width: 0, height: 0 });
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const narrow = window.matchMedia(NARROW_QUERY);
    const viewport = window.visualViewport;
    let request = 0;
    function measure() {
      request = 0;
      const anchor = anchorRef.current;
      if (!anchor || !narrow.matches) {
        setFrame(HIDDEN);
        return;
      }
      const height = viewport?.height ?? window.innerHeight;
      const offset = viewport?.offsetTop ?? 0;
      const header = document.querySelector("header")?.getBoundingClientRect().bottom ?? 0;
      const writing = isTextField(document.activeElement) && Boolean(formRef.current?.contains(document.activeElement));
      // The top of the screen, over the header: under it (two rows on a phone) the two would cover
      // half the screen.
      const top = offset;
      const rect = anchor.getBoundingClientRect();
      const clear = Math.max(header, offset);
      const seen = Math.min(rect.bottom, offset + height) - Math.max(rect.top, clear);
      // Out of sight above, or — while typing — hidden below, behind the keyboard.
      const visible = seen < rect.height / 2 && (rect.top < clear || writing);
      setTyping(writing);
      setFrame((previous) => (previous.visible === visible && previous.top === top && previous.viewport === height ? previous : { visible, top, viewport: height }));
    }
    const schedule = () => {
      if (!request) request = requestAnimationFrame(measure);
    };
    const events = ["focusin", "focusout"] as const;
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    viewport?.addEventListener("resize", schedule);
    viewport?.addEventListener("scroll", schedule);
    events.forEach((name) => document.addEventListener(name, schedule));
    schedule();
    return () => {
      cancelAnimationFrame(request);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      viewport?.removeEventListener("resize", schedule);
      viewport?.removeEventListener("scroll", schedule);
      events.forEach((name) => document.removeEventListener(name, schedule));
    };
  }, [anchorRef, formRef]);

  const share = typing ? HEIGHT_SHARE.typing : large ? HEIGHT_SHARE.large : HEIGHT_SHARE.small;
  const height = Math.round(frame.viewport * share);
  const bottom = frame.top + height;

  // The field being typed in stays clear of the pinned preview.
  useEffect(() => {
    if (!frame.visible || !typing) return;
    const timer = window.setTimeout(() => {
      const field = document.activeElement;
      if (!isTextField(field)) return;
      // The page's sticky header may reach further down than this small preview.
      const covered = Math.max(bottom, document.querySelector("header")?.getBoundingClientRect().bottom ?? 0);
      const hidden = covered + 8 - field.getBoundingClientRect().top;
      if (hidden > 0) window.scrollBy({ top: -hidden });
    }, 250);
    return () => window.clearTimeout(timer);
    // `note.content`: a new line can grow the field up under the preview.
  }, [frame.visible, typing, bottom, note.content]);

  // The card's own size (transforms don't change it), to scale it into the bar.
  useEffect(() => {
    const element = cardRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setCardSize({ width: element.offsetWidth, height: element.offsetHeight }));
    observer.observe(element);
    return () => observer.disconnect();
  }, [frame.visible]);

  if (!frame.visible) return null;
  // Room for the card's rotation and shadow.
  const scale = cardSize.height ? Math.min((height - 28) / cardSize.height, (window.innerWidth - 48) / cardSize.width) : 1;

  return (
    <div
      role="button"
      tabIndex={0}
      aria-expanded={large}
      aria-label={dictionary.write.previewResizeLabel}
      data-pinned-preview=""
      // Keeps the focus (and the keyboard) where it was.
      onPointerDown={(event) => event.preventDefault()}
      onClick={() => setLarge((value) => !value)}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        setLarge((value) => !value);
      }}
      className="fixed inset-x-0 z-[calc(var(--z-header)+1)] flex cursor-pointer items-center justify-center overflow-hidden border-b border-border bg-canvas/95 pt-[var(--safe-top)] shadow-card backdrop-blur focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-orange lg:hidden"
      style={{ top: frame.top, height }}
    >
      <div className="flex shrink-0 items-center justify-center" style={{ transform: `scale(${scale})`, visibility: cardSize.height ? "visible" : "hidden" }}>
        <div ref={cardRef}>
          <Note note={{ ...note, id: `${note.id}-pinned` }} variant="static" />
        </div>
      </div>
    </div>
  );
}
