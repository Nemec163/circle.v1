CREATE TYPE "public"."notification_channel" AS ENUM('in_app', 'push');--> statement-breakpoint
CREATE TYPE "public"."report_status" AS ENUM('open', 'reviewing', 'resolved', 'dismissed');--> statement-breakpoint
CREATE TYPE "public"."upload_intent_status" AS ENUM('created', 'uploading', 'client_complete', 'processing', 'ready', 'failed', 'expired');--> statement-breakpoint
CREATE TYPE "public"."video_asset_status" AS ENUM('created', 'uploading', 'processing', 'ready', 'failed', 'hidden', 'deleted');--> statement-breakpoint
CREATE TYPE "public"."video_visibility_state" AS ENUM('shadow', 'eligible', 'hidden', 'banned', 'deleted');--> statement-breakpoint
CREATE TABLE "device_session" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_hash" text NOT NULL,
	"install_id" text NOT NULL,
	"user_profile_id" uuid,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "device_session_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "moderation_audit_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_id" text NOT NULL,
	"target_entity_type" text NOT NULL,
	"target_entity_id" text NOT NULL,
	"action" text NOT NULL,
	"metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notification" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"device_session_id" uuid,
	"user_profile_id" uuid,
	"channel" "notification_channel" DEFAULT 'in_app' NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"deep_link" text,
	"payload" jsonb,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "push_token" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"device_session_id" uuid,
	"user_profile_id" uuid,
	"expo_push_token" text NOT NULL,
	"platform" varchar(16) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "push_token_expo_push_token_unique" UNIQUE("expo_push_token")
);
--> statement-breakpoint
CREATE TABLE "report" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"device_session_id" uuid,
	"video_asset_id" uuid,
	"reason" text NOT NULL,
	"details" text,
	"status" "report_status" DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "runtime_config" (
	"key" text PRIMARY KEY NOT NULL,
	"description" text,
	"value" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "upload_intent" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"device_session_id" uuid,
	"user_profile_id" uuid,
	"mux_upload_id" text,
	"local_object_key" text,
	"status" "upload_intent_status" DEFAULT 'created' NOT NULL,
	"expires_at" timestamp with time zone,
	"client_completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_profile" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"handle" varchar(32),
	"display_name" varchar(80),
	"avatar_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_profile_handle_unique" UNIQUE("handle")
);
--> statement-breakpoint
CREATE TABLE "video_asset" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"upload_intent_id" uuid NOT NULL,
	"device_session_id" uuid,
	"user_profile_id" uuid,
	"mux_asset_id" text,
	"mux_playback_id" text,
	"status" "video_asset_status" DEFAULT 'created' NOT NULL,
	"duration_seconds" integer,
	"ready_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "video_asset_mux_asset_id_unique" UNIQUE("mux_asset_id"),
	CONSTRAINT "video_asset_mux_playback_id_unique" UNIQUE("mux_playback_id")
);
--> statement-breakpoint
CREATE TABLE "video_visibility" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"video_asset_id" uuid NOT NULL,
	"state" "video_visibility_state" DEFAULT 'shadow' NOT NULL,
	"hidden_reason" text,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "video_visibility_video_asset_id_unique" UNIQUE("video_asset_id")
);
--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_device_session_id_device_session_id_fk" FOREIGN KEY ("device_session_id") REFERENCES "public"."device_session"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_user_profile_id_user_profile_id_fk" FOREIGN KEY ("user_profile_id") REFERENCES "public"."user_profile"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_token" ADD CONSTRAINT "push_token_device_session_id_device_session_id_fk" FOREIGN KEY ("device_session_id") REFERENCES "public"."device_session"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_token" ADD CONSTRAINT "push_token_user_profile_id_user_profile_id_fk" FOREIGN KEY ("user_profile_id") REFERENCES "public"."user_profile"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report" ADD CONSTRAINT "report_device_session_id_device_session_id_fk" FOREIGN KEY ("device_session_id") REFERENCES "public"."device_session"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report" ADD CONSTRAINT "report_video_asset_id_video_asset_id_fk" FOREIGN KEY ("video_asset_id") REFERENCES "public"."video_asset"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "upload_intent" ADD CONSTRAINT "upload_intent_device_session_id_device_session_id_fk" FOREIGN KEY ("device_session_id") REFERENCES "public"."device_session"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "upload_intent" ADD CONSTRAINT "upload_intent_user_profile_id_user_profile_id_fk" FOREIGN KEY ("user_profile_id") REFERENCES "public"."user_profile"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_asset" ADD CONSTRAINT "video_asset_upload_intent_id_upload_intent_id_fk" FOREIGN KEY ("upload_intent_id") REFERENCES "public"."upload_intent"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_asset" ADD CONSTRAINT "video_asset_device_session_id_device_session_id_fk" FOREIGN KEY ("device_session_id") REFERENCES "public"."device_session"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_asset" ADD CONSTRAINT "video_asset_user_profile_id_user_profile_id_fk" FOREIGN KEY ("user_profile_id") REFERENCES "public"."user_profile"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_visibility" ADD CONSTRAINT "video_visibility_video_asset_id_video_asset_id_fk" FOREIGN KEY ("video_asset_id") REFERENCES "public"."video_asset"("id") ON DELETE cascade ON UPDATE no action;