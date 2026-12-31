import { CARD_MARK } from "../config/mindotCards";
import { cardCqw } from "../lib/cardText";

/** The MINDOT signature at a flat card's bottom centre: a dot over the letter-spaced name. */
export function CardMark({ color }: { color: string }) {
  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 flex flex-col items-center" style={{ bottom: cardCqw(CARD_MARK.bottom), color }}>
      <span className="block rounded-full" style={{ width: cardCqw(CARD_MARK.dot), height: cardCqw(CARD_MARK.dot), backgroundColor: color }} />
      <span
        className="block font-bold"
        style={{
          marginTop: cardCqw(CARD_MARK.gap),
          // The last letter's spacing would otherwise pull the word off centre.
          paddingLeft: cardCqw(CARD_MARK.letterSpacingEm * CARD_MARK.textPx),
          fontSize: cardCqw(CARD_MARK.textPx),
          lineHeight: cardCqw(CARD_MARK.textHeight),
          letterSpacing: cardCqw(CARD_MARK.letterSpacingEm * CARD_MARK.textPx),
        }}
      >
        MINDOT
      </span>
    </span>
  );
}
