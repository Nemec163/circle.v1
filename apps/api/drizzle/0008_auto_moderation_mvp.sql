CREATE TYPE "public"."moderation_run_status" AS ENUM('queued', 'running', 'completed', 'failed');
--> statement-breakpoint
CREATE TYPE "public"."moderation_outcome" AS ENUM('green', 'gray', 'red');
--> statement-breakpoint
ALTER TABLE "video_asset"
ADD COLUMN "auto_moderation_outcome" "moderation_outcome";
--> statement-breakpoint
ALTER TABLE "video_asset"
ADD COLUMN "auto_moderation_completed_at" timestamp with time zone;
--> statement-breakpoint
CREATE TABLE "moderation_run" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "video_asset_id" uuid NOT NULL,
  "upload_intent_id" uuid NOT NULL,
  "policy_version" text NOT NULL,
  "status" "moderation_run_status" DEFAULT 'queued' NOT NULL,
  "outcome" "moderation_outcome",
  "visual_summary_json" jsonb,
  "transcript_summary_json" jsonb,
  "risk_summary_json" jsonb,
  "vendor_versions_json" jsonb,
  "started_at" timestamp with time zone,
  "completed_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "moderation_run_video_asset_id_video_asset_id_fk"
    FOREIGN KEY ("video_asset_id")
    REFERENCES "public"."video_asset"("id")
    ON DELETE cascade
    ON UPDATE no action,
  CONSTRAINT "moderation_run_upload_intent_id_upload_intent_id_fk"
    FOREIGN KEY ("upload_intent_id")
    REFERENCES "public"."upload_intent"("id")
    ON DELETE cascade
    ON UPDATE no action
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "moderation_run_asset_created_idx"
ON "moderation_run" ("video_asset_id", "created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "moderation_run_status_created_idx"
ON "moderation_run" ("status", "created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "moderation_run_outcome_completed_idx"
ON "moderation_run" ("outcome", "completed_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "moderation_run_upload_created_idx"
ON "moderation_run" ("upload_intent_id", "created_at");
--> statement-breakpoint
DROP TRIGGER IF EXISTS "moderation_run_set_updated_at" ON "moderation_run";
CREATE TRIGGER "moderation_run_set_updated_at"
BEFORE UPDATE ON "moderation_run"
FOR EACH ROW
EXECUTE FUNCTION "set_updated_at_timestamp"();
