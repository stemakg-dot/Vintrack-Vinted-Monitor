-- New monitors default to Vinted Ireland and Irish time.
ALTER TABLE "monitors" ALTER COLUMN "region" SET DEFAULT 'ie';
ALTER TABLE "monitors" ALTER COLUMN "quiet_hours_timezone" SET DEFAULT 'Europe/Dublin';
ALTER TABLE "finance_settings" ALTER COLUMN "time_zone" SET DEFAULT 'Europe/Dublin';
