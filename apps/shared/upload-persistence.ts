export type UploadLifecycleRow = {
  upload_id: string;
  device_session_id: string | null;
  user_profile_id: string | null;
  mux_upload_id: string | null;
  local_object_key: string | null;
  upload_status:
    | 'created'
    | 'uploading'
    | 'client_complete'
    | 'processing'
    | 'ready'
    | 'failed'
    | 'expired';
  expires_at: string | null;
  upload_created_at: string;
  upload_updated_at: string;
  client_completed_at: string | null;
  failure_code: string | null;
  failure_message: string | null;
  video_asset_id: string;
  mux_asset_id: string | null;
  mux_playback_id: string | null;
  asset_status:
    | 'created'
    | 'uploading'
    | 'processing'
    | 'ready'
    | 'failed'
    | 'hidden'
    | 'deleted';
  ready_at: string | null;
  visibility_state:
    | 'shadow'
    | 'eligible'
    | 'hidden'
    | 'banned'
    | 'deleted'
    | null;
  visibility_updated_at: string | null;
};

const uploadLifecycleRowSelect = `
  select
    ui.id as upload_id,
    ui.device_session_id,
    ui.user_profile_id,
    ui.mux_upload_id,
    ui.local_object_key,
    ui.status as upload_status,
    ui.expires_at,
    ui.created_at as upload_created_at,
    ui.updated_at as upload_updated_at,
    ui.client_completed_at,
    ui.failure_code,
    ui.failure_message,
    va.id as video_asset_id,
    va.mux_asset_id,
    va.mux_playback_id,
    va.status as asset_status,
    va.ready_at,
    vv.state as visibility_state,
    vv.updated_at as visibility_updated_at
  from upload_intent ui
  inner join video_asset va on va.upload_intent_id = ui.id
  left join video_visibility vv on vv.video_asset_id = va.id
`;

export type PgClient = {
  query<T>(queryText: string, values?: unknown[]): Promise<{ rows: T[] }>;
  release(): void;
};

export type PgTransactionPool = {
  connect(): Promise<PgClient>;
};

export type UploadViewer = {
  sessionId: string;
  userProfileId: string | null;
};

export async function withTransaction<T>(
  pool: PgTransactionPool,
  callback: (client: PgClient) => Promise<T>,
) {
  const client = await pool.connect();

  try {
    await client.query('begin');
    const result = await callback(client);
    await client.query('commit');
    return result;
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function selectUploadLifecycleRow(
  client: PgClient,
  uploadId: string,
  viewer?: UploadViewer,
) {
  const result = await client.query<UploadLifecycleRow>(
    `
      ${uploadLifecycleRowSelect}
      where ui.id = $1
        and (
          ($2::uuid is not null and ui.user_profile_id = $2::uuid)
          or ($2::uuid is null and ($3::uuid is null or ui.device_session_id = $3::uuid))
        )
      limit 1
      for update of ui, va
    `,
    [uploadId, viewer?.userProfileId ?? null, viewer?.sessionId ?? null],
  );

  return result.rows[0] ?? null;
}

export async function selectUploadLifecycleRowsBySession(
  client: PgClient,
  viewer: UploadViewer,
) {
  const result = await client.query<UploadLifecycleRow>(
    `
      ${uploadLifecycleRowSelect}
      where (
        ($1::uuid is not null and ui.user_profile_id = $1::uuid)
        or ($1::uuid is null and ui.device_session_id = $2::uuid)
      )
      order by ui.updated_at desc
      for update of ui, va
    `,
    [viewer.userProfileId ?? null, viewer.sessionId],
  );

  return result.rows;
}
