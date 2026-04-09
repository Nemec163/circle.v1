alter table "device_session"
  add column "ban_reason" text,
  add column "banned_at" timestamp with time zone;
