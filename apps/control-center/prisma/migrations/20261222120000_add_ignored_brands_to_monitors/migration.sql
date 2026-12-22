-- Comma-separated brand names whose listings a monitor skips.
ALTER TABLE "monitors" ADD COLUMN "ignored_brands" TEXT;
