CREATE OR REPLACE FUNCTION "set_updated_at_timestamp"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW."updated_at" = now();
  RETURN NEW;
END;
$$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS "device_session_set_updated_at" ON "device_session";
CREATE TRIGGER "device_session_set_updated_at"
BEFORE UPDATE ON "device_session"
FOR EACH ROW
EXECUTE FUNCTION "set_updated_at_timestamp"();
--> statement-breakpoint
DROP TRIGGER IF EXISTS "user_profile_set_updated_at" ON "user_profile";
CREATE TRIGGER "user_profile_set_updated_at"
BEFORE UPDATE ON "user_profile"
FOR EACH ROW
EXECUTE FUNCTION "set_updated_at_timestamp"();
--> statement-breakpoint
DROP TRIGGER IF EXISTS "upload_intent_set_updated_at" ON "upload_intent";
CREATE TRIGGER "upload_intent_set_updated_at"
BEFORE UPDATE ON "upload_intent"
FOR EACH ROW
EXECUTE FUNCTION "set_updated_at_timestamp"();
--> statement-breakpoint
DROP TRIGGER IF EXISTS "video_asset_set_updated_at" ON "video_asset";
CREATE TRIGGER "video_asset_set_updated_at"
BEFORE UPDATE ON "video_asset"
FOR EACH ROW
EXECUTE FUNCTION "set_updated_at_timestamp"();
--> statement-breakpoint
DROP TRIGGER IF EXISTS "video_visibility_set_updated_at" ON "video_visibility";
CREATE TRIGGER "video_visibility_set_updated_at"
BEFORE UPDATE ON "video_visibility"
FOR EACH ROW
EXECUTE FUNCTION "set_updated_at_timestamp"();
--> statement-breakpoint
DROP TRIGGER IF EXISTS "notification_set_updated_at" ON "notification";
CREATE TRIGGER "notification_set_updated_at"
BEFORE UPDATE ON "notification"
FOR EACH ROW
EXECUTE FUNCTION "set_updated_at_timestamp"();
--> statement-breakpoint
DROP TRIGGER IF EXISTS "push_token_set_updated_at" ON "push_token";
CREATE TRIGGER "push_token_set_updated_at"
BEFORE UPDATE ON "push_token"
FOR EACH ROW
EXECUTE FUNCTION "set_updated_at_timestamp"();
--> statement-breakpoint
DROP TRIGGER IF EXISTS "report_set_updated_at" ON "report";
CREATE TRIGGER "report_set_updated_at"
BEFORE UPDATE ON "report"
FOR EACH ROW
EXECUTE FUNCTION "set_updated_at_timestamp"();
--> statement-breakpoint
DROP TRIGGER IF EXISTS "runtime_config_set_updated_at" ON "runtime_config";
CREATE TRIGGER "runtime_config_set_updated_at"
BEFORE UPDATE ON "runtime_config"
FOR EACH ROW
EXECUTE FUNCTION "set_updated_at_timestamp"();
