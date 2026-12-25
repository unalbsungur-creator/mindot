import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { describe, it } from "node:test";
import nextConfig from "../../../next.config";
import { locales } from "@/i18n/config";
import { getDictionary } from "@/i18n/translations";

describe("addresses replaced by My Cards and the guide", () => {
  it("redirect, so old bookmarks and stored notification links keep working", async () => {
    const redirects = await nextConfig.redirects!();
    const target = (source: string) => redirects.find((rule) => rule.source === source)?.destination;
    assert.equal(target("/me/archive"), "/me/cards");
    assert.equal(target("/me/memories"), "/me/cards");
    assert.equal(target("/nasil-kullanilir"), "/how-it-works");
    assert.ok(redirects.every((rule) => "permanent" in rule && rule.permanent === false));
  });

  it("point at pages that exist", () => {
    for (const page of ["src/app/me/cards/page.tsx", "src/app/how-it-works/page.tsx"]) assert.ok(existsSync(page), page);
  });

  it("the guide has the same anchors in every language, including the ones pages link to", () => {
    const ids = (locale: (typeof locales)[number]) => getDictionary(locale).guide.sections.map((section) => section.id);
    const first = ids(locales[0]);
    for (const locale of locales) assert.deepEqual(ids(locale), first, locale);
    for (const anchor of ["my-cards", "write"]) assert.ok(first.includes(anchor), anchor);
  });
});
