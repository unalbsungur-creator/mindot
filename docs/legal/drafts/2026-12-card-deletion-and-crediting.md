# For the lawyer — card deletion and crediting time, 2026-12-25 (hukuk incelemesi gerekli)

**LEGAL REVIEW REQUIRED.** Both changes are published by the owner's decision before legal review, once PR #46 is merged.

## 1. Privacy Policy — new section "Deleting a single card"

Added to all five dictionaries (`src/i18n/translations/{tr,en,de,fr,es}.ts`, `legal.privacySections`), before "Deleting your account"; "last updated" now reads December 2026.

TR:

> **Tek bir kartı silme** — Kartınızı “Kartlarım” sayfasından silebilirsiniz. Kartın metni, adınız ve aldığı beğeniler silinir. Token ve satın alma kayıtları, karta bağlantısı olmadan muhasebe için saklanır. Bildirilmiş ya da hakkında moderasyon kararı verilmiş (yayından kaldırılmış, yayınlanmamış veya öncelikli incelemeye alınmış) kartlarda, kötüye kullanımı önlemek amacıyla kartı kimin yazdığı bilgisi 90 gün saklanır ve sonra silinir; bu bilgiyi yalnızca yöneticiler görür. Hesabınızı silerseniz bu bilgi de silinir. Devam eden bir siparişi olan kartı silmek için destek@mind-ot.com adresine yazmanız gerekir.

EN:

> **Deleting a single card** — You can delete a card from the “My Cards” page. The card's text, your name and the likes it received are deleted. Token and purchase records are kept for accounting, with no link to the card. For cards that were reported or had a moderation decision (taken down, not published or marked for priority review), who wrote the card is kept for 90 days to prevent abuse and then deleted; only administrators can see it. If you delete your account, that information is deleted too. To delete a card with an order in progress, you need to write to destek@mind-ot.com.

Points to review:

- Legal basis (legitimate interest) for keeping who wrote a reported or moderated card for 90 days, and whether 90 days is proportionate.
- "Priority review" is a possible self-harm risk marked by the automatic pre-screen. No such marker is stored with the retained identity, but a card being in this trail can follow from it: is that special-category (health) data under KVKK/GDPR?
- The reporter's free text on a deleted card's reports is deleted; the reason, date and reporter stay.
- Token, unlock, access-code and order records stay linked to the account (as before) but no longer to the card. The paragraph says "no link to the card".
- Deleting the account also removes the 90-day record.
- The account-deletion paragraph is unchanged.

## 2. Terms — Token crediting time, 24 → 48 hours

The "Buying Tokens (Shopier)" text now promises crediting within **48 hours** of payment confirmation (was 24), in all five dictionaries; the same on the Tokens page and in the guide (`CREDIT_DEADLINE_HOURS`). Review: the change for orders paid before it, and whether the Terms' date should change.
