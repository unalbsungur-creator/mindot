-- Card fonts: the admin's settings for every note typeface (on/off, category,
-- order) and the fonts uploaded from the admin panel. Hand-written (not
-- drizzle-kit generate), additive only: one new table, nothing existing
-- changes. A shipped font has a row only once an admin changes it; the upload
-- columns are filled only for an uploaded one (id "u-…"), whose files are in R2.
CREATE TABLE "card_fonts" (
	"id" text PRIMARY KEY NOT NULL,
	"category" text NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"name" text,
	"source_note" text,
	"advances" text,
	"size_factor" real,
	"line_height" real,
	"name_path" text,
	"name_view_box" text,
	"engine_key" text,
	"web_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "card_fonts_category_check" CHECK ("category" IN ('hand', 'elegant', 'modern', 'decorative')),
	CONSTRAINT "card_fonts_upload_check" CHECK (
		("id" LIKE 'u-%') = (
			"name" IS NOT NULL AND "advances" IS NOT NULL AND "size_factor" IS NOT NULL AND "line_height" IS NOT NULL
			AND "name_path" IS NOT NULL AND "name_view_box" IS NOT NULL AND "engine_key" IS NOT NULL AND "web_key" IS NOT NULL
		)
	)
);
