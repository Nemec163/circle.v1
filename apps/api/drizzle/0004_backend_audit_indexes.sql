ALTER TABLE "device_session"
ADD COLUMN IF NOT EXISTS "expires_at" timestamp with time zone;
--> statement-breakpoint
UPDATE "device_session"
SET "expires_at" = COALESCE("expires_at", "created_at" + interval '30 days');
--> statement-breakpoint
ALTER TABLE "device_session"
ALTER COLUMN "expires_at" SET NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "device_session_active_lookup_idx"
ON "device_session" ("banned_at", "expires_at", "id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "upload_intent_mux_upload_id_idx"
ON "upload_intent" ("mux_upload_id")
WHERE "mux_upload_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "upload_intent_session_status_idx"
ON "upload_intent" ("device_session_id", "status", "updated_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "upload_intent_status_expiry_idx"
ON "upload_intent" ("status", "expires_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "video_asset_upload_intent_idx"
ON "video_asset" ("upload_intent_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "video_asset_session_status_idx"
ON "video_asset" ("device_session_id", "status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "video_asset_feed_ready_idx"
ON "video_asset" ("status", "ready_at", "created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "video_visibility_state_published_idx"
ON "video_visibility" ("state", "published_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "notification_session_channel_created_idx"
ON "notification" ("device_session_id", "channel", "created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "push_token_session_lookup_idx"
ON "push_token" ("device_session_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "report_video_asset_status_created_idx"
ON "report" ("video_asset_id", "status", "created_at");
