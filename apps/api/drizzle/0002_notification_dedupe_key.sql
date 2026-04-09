alter table notification
  add column if not exists dedupe_key text;

update notification
set dedupe_key = payload ->> 'dedupeKey'
where dedupe_key is null
  and payload ? 'dedupeKey';

update notification
set kind = case kind
  when 'asset_ready' then 'upload_update'
  when 'moderation_update' then 'moderation_action'
  when 'system' then 'product_broadcast'
  else kind
end
where kind in ('asset_ready', 'moderation_update', 'system');

create unique index if not exists notification_session_dedupe_idx
  on notification (device_session_id, dedupe_key)
  where dedupe_key is not null;
