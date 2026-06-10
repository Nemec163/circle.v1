import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

import type {
  AccountDeletionResponse,
  ClaimSessionProfile,
  Session,
  SessionAuthProvider,
  SessionTokenResponse,
  SessionUser,
} from '@circle/contracts';

import {
  consumePasswordVerificationTime,
  hashPassword,
  verifyPasswordHash,
} from '../lib/password-hash.js';
import type { VerifiedIdentity } from './identity-verifier.js';

const DEFAULT_ACTIVE_SESSION_PAGE_SIZE = 500;
const DEFAULT_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1_000;
const MAX_FAILED_PASSWORD_ATTEMPTS = 5;
const PASSWORD_LOCKOUT_WINDOW_MS = 15 * 60 * 1_000;

type StoredUserProfile = {
  authProviders: SessionAuthProvider[];
  avatarUrl: string | null;
  displayName: string;
  id: string;
};

export type StoredSession = Session & {
  bannedAt: string | null;
  installId: string;
  revokedAt: string | null;
  tokenHash: string;
  user: SessionUser | null;
  userProfileId: string | null;
};

export type SessionViewer = {
  sessionId: string;
  userProfileId: string | null;
};

type ClaimSessionParams = {
  currentSession: StoredSession | null;
  identity: VerifiedIdentity;
  profile?: ClaimSessionProfile | undefined;
};

type DeleteAccountParams = {
  requestedBySessionId: string;
  userProfileId: string;
};

type AccountDeletionResult = AccountDeletionResponse & {
  cleanupUploadIds: string[];
};

type ListActiveSessionIdsOptions = {
  afterId?: string;
  limit?: number;
};

type LoginEmailSessionParams = {
  currentSession: StoredSession | null;
  email: string;
  password: string;
};

type RegisterEmailSessionParams = {
  currentSession: StoredSession | null;
  displayName?: string | null;
  email: string;
  password: string;
};

export interface SessionStore {
  banSession(sessionId: string, reason: string): Promise<boolean>;
  claimSession(params: ClaimSessionParams): Promise<SessionTokenResponse>;
  createSession(): Promise<SessionTokenResponse>;
  deleteAccount(params: DeleteAccountParams): Promise<AccountDeletionResult>;
  findByToken(token: string): Promise<StoredSession | null>;
  loginEmailSession(
    params: LoginEmailSessionParams,
  ): Promise<SessionTokenResponse>;
  listActiveSessionIds(
    options?: ListActiveSessionIdsOptions,
  ): Promise<string[]>;
  registerEmailSession(
    params: RegisterEmailSessionParams,
  ): Promise<SessionTokenResponse>;
  revokeSession(sessionId: string): Promise<boolean>;
}

export class SessionStoreError extends Error {
  readonly code: string;
  readonly retryable: boolean;
  readonly statusCode: number;

  constructor(
    code: string,
    message: string,
    statusCode: number,
    retryable = false,
  ) {
    super(message);
    this.name = 'SessionStoreError';
    this.code = code;
    this.retryable = retryable;
    this.statusCode = statusCode;
  }
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function toSessionViewer(
  session: Pick<StoredSession, 'id' | 'userProfileId'>,
): SessionViewer {
  return {
    sessionId: session.id,
    userProfileId: session.userProfileId ?? null,
  };
}

type SessionStoreOptions = {
  now?: () => Date;
  pageSize?: number;
  sessionTtlMs?: number;
};

type SessionRow = {
  auth_providers: unknown;
  avatar_url: string | null;
  banned_at: string | null;
  created_at: string;
  expires_at: string;
  id: string;
  install_id: string;
  revoked_at: string | null;
  user_profile_id: string | null;
  display_name: string | null;
};

type LockedSessionRow = {
  id: string;
  install_id: string;
  user_profile_id: string | null;
};

type IdentityRow = {
  id?: string;
  user_profile_id: string;
};

type PasswordCredentialRow = {
  auth_identity_id: string;
  failed_attempt_count: number;
  locked_until: string | null;
  password_hash: string;
  user_profile_id: string;
};

type UserProfileRow = {
  avatar_url: string | null;
  display_name: string | null;
  id: string;
};

type AccountDeletionVideoRow = {
  id: string;
  mux_asset_id: string | null;
  upload_intent_id: string;
};

export function createInMemorySessionStore(
  options: SessionStoreOptions = {},
): SessionStore {
  const now = options.now ?? (() => new Date());
  const pageSize = normalizePageSize(options.pageSize);
  const sessionTtlMs = options.sessionTtlMs ?? DEFAULT_SESSION_TTL_MS;
  const sessionsByHash = new Map<string, StoredSession>();
  const identitiesByKey = new Map<
    string,
    { provider: SessionAuthProvider; subject: string; userProfileId: string }
  >();
  const passwordCredentialsByIdentityKey = new Map<
    string,
    {
      failedAttemptCount: number;
      lockedUntil: string | null;
      passwordHash: string;
      userProfileId: string;
    }
  >();
  const usersById = new Map<string, StoredUserProfile>();

  return {
    async banSession(sessionId, reason) {
      for (const session of sessionsByHash.values()) {
        if (session.id === sessionId) {
          session.bannedAt = new Date().toISOString();
          void reason;
          return true;
        }
      }

      return false;
    },
    async claimSession(params) {
      const currentSession = getCurrentInMemorySession(
        sessionsByHash,
        params.currentSession,
        now(),
      );

      const identityKey = getIdentityKey(
        params.identity.provider,
        params.identity.subject,
      );
      const existingIdentity = identitiesByKey.get(identityKey) ?? null;
      const currentUserId = currentSession?.userProfileId ?? null;
      const existingUserId = existingIdentity?.userProfileId ?? null;

      if (currentUserId && existingUserId && currentUserId !== existingUserId) {
        throw new SessionStoreError(
          'AUTH_IDENTITY_ALREADY_LINKED',
          'That sign-in is already linked to another Circle profile.',
          409,
        );
      }

      const targetUserId = currentUserId ?? existingUserId ?? randomUUID();
      const existingUser = usersById.get(targetUserId) ?? null;
      const nextUser = upsertInMemoryUserProfile(
        existingUser,
        targetUserId,
        params.identity,
        params.profile,
      );

      usersById.set(targetUserId, nextUser);
      identitiesByKey.set(identityKey, {
        provider: params.identity.provider,
        subject: params.identity.subject,
        userProfileId: targetUserId,
      });

      const createdAt = now();

      if (currentSession) {
        return rotateInMemorySession({
          currentSession,
          createdAt,
          sessionTtlMs,
          sessionsByHash,
          user: nextUser,
        });
      }

      return createInMemoryUserSession({
        createdAt,
        installId: randomUUID(),
        sessionTtlMs,
        sessionsByHash,
        user: nextUser,
      });
    },
    async createSession() {
      return createInMemoryAnonymousSession({
        createdAt: now(),
        installId: randomUUID(),
        sessionTtlMs,
        sessionsByHash,
      });
    },
    async deleteAccount(params) {
      const deletedAt = now().toISOString();
      let sessionsDeleted = 0;

      for (const [tokenHash, session] of sessionsByHash.entries()) {
        if (session.userProfileId === params.userProfileId) {
          sessionsByHash.delete(tokenHash);
          sessionsDeleted += 1;
        }
      }

      for (const [identityKey, identity] of identitiesByKey.entries()) {
        if (identity.userProfileId === params.userProfileId) {
          identitiesByKey.delete(identityKey);
          passwordCredentialsByIdentityKey.delete(identityKey);
        }
      }

      usersById.delete(params.userProfileId);

      return {
        accountDeleted: true,
        cleanupUploadIds: [],
        deletedAt,
        providerAssetDeletion: 'not_applicable',
        reportsDeleted: 0,
        reportsResolved: 0,
        sessionsDeleted,
        uploadsDeleted: 0,
        videosDeleted: 0,
        notificationsDeleted: 0,
        pushTokensDeleted: 0,
      };
    },
    async findByToken(token) {
      const session = sessionsByHash.get(hashToken(token)) ?? null;

      if (!session) {
        return null;
      }

      if (isExpiredSession(session, now())) {
        sessionsByHash.delete(session.tokenHash);
        return null;
      }

      if (session.revokedAt) {
        return null;
      }

      return session;
    },
    async loginEmailSession(params) {
      const currentSession = getCurrentInMemorySession(
        sessionsByHash,
        params.currentSession,
        now(),
      );

      const normalizedEmail = normalizeEmailAddress(params.email);
      const identityKey = getIdentityKey('password', normalizedEmail);
      const passwordCredential =
        passwordCredentialsByIdentityKey.get(identityKey) ?? null;
      const existingIdentity = identitiesByKey.get(identityKey) ?? null;
      const targetUserId =
        existingIdentity?.userProfileId ??
        passwordCredential?.userProfileId ??
        null;

      if (!passwordCredential || !existingIdentity || !targetUserId) {
        await consumePasswordVerificationTime(params.password);
        throw new SessionStoreError(
          'AUTH_INVALID_CREDENTIALS',
          'The email or password is incorrect.',
          401,
        );
      }

      if (
        currentSession?.userProfileId &&
        currentSession.userProfileId !== targetUserId
      ) {
        throw new SessionStoreError(
          'AUTH_SESSION_CONFLICT',
          'Sign out of the current Circle profile before switching accounts.',
          409,
        );
      }

      if (isLockoutActive(passwordCredential.lockedUntil, now())) {
        throw new SessionStoreError(
          'AUTH_TOO_MANY_ATTEMPTS',
          'Too many sign-in attempts. Try again later.',
          429,
          true,
        );
      }

      const isValidPassword = await verifyPasswordHash(
        params.password,
        passwordCredential.passwordHash,
      );

      if (!isValidPassword) {
        const failedAttemptCount = passwordCredential.failedAttemptCount + 1;
        const lockedUntil = getPasswordLockoutUntil(failedAttemptCount, now());

        passwordCredentialsByIdentityKey.set(identityKey, {
          ...passwordCredential,
          failedAttemptCount,
          lockedUntil,
        });

        throw new SessionStoreError(
          lockedUntil ? 'AUTH_TOO_MANY_ATTEMPTS' : 'AUTH_INVALID_CREDENTIALS',
          lockedUntil
            ? 'Too many sign-in attempts. Try again later.'
            : 'The email or password is incorrect.',
          lockedUntil ? 429 : 401,
          Boolean(lockedUntil),
        );
      }

      passwordCredentialsByIdentityKey.set(identityKey, {
        ...passwordCredential,
        failedAttemptCount: 0,
        lockedUntil: null,
      });

      const nextUser = usersById.get(targetUserId);

      if (!nextUser) {
        throw new SessionStoreError(
          'AUTH_IDENTITY_INVALID',
          'The email or password is incorrect.',
          401,
        );
      }

      const createdAt = now();

      if (currentSession) {
        return rotateInMemorySession({
          currentSession,
          createdAt,
          sessionTtlMs,
          sessionsByHash,
          user: nextUser,
        });
      }

      return createInMemoryUserSession({
        createdAt,
        installId: randomUUID(),
        sessionTtlMs,
        sessionsByHash,
        user: nextUser,
      });
    },
    async listActiveSessionIds(queryOptions = {}) {
      const currentTime = now();
      const afterId = queryOptions.afterId ?? null;
      const limit = normalizePageSize(queryOptions.limit ?? pageSize);
      const activeSessions = [...sessionsByHash.values()]
        .filter((session) => {
          if (isExpiredSession(session, currentTime)) {
            sessionsByHash.delete(session.tokenHash);
            return false;
          }

          return !session.bannedAt && !session.revokedAt;
        })
        .map((session) => session.id)
        .sort();

      return activeSessions
        .filter((sessionId) => (afterId ? sessionId > afterId : true))
        .slice(0, limit);
    },
    async registerEmailSession(params) {
      const currentSession = getCurrentInMemorySession(
        sessionsByHash,
        params.currentSession,
        now(),
      );

      const normalizedEmail = normalizeEmailAddress(params.email);
      const identityKey = getIdentityKey('password', normalizedEmail);

      if (identitiesByKey.has(identityKey)) {
        throw new SessionStoreError(
          'AUTH_EMAIL_UNAVAILABLE',
          'This email cannot be used for sign up.',
          409,
        );
      }

      const targetUserId = currentSession?.userProfileId ?? randomUUID();
      const existingUser = usersById.get(targetUserId) ?? null;
      const nextUser = upsertInMemoryUserProfile(
        existingUser,
        targetUserId,
        buildPasswordIdentity(normalizedEmail, params.displayName ?? null),
        params.displayName ? { displayName: params.displayName } : undefined,
      );

      usersById.set(targetUserId, nextUser);
      identitiesByKey.set(identityKey, {
        provider: 'password',
        subject: normalizedEmail,
        userProfileId: targetUserId,
      });
      passwordCredentialsByIdentityKey.set(identityKey, {
        failedAttemptCount: 0,
        lockedUntil: null,
        passwordHash: await hashPassword(params.password),
        userProfileId: targetUserId,
      });

      const createdAt = now();

      if (currentSession) {
        return rotateInMemorySession({
          currentSession,
          createdAt,
          sessionTtlMs,
          sessionsByHash,
          user: nextUser,
        });
      }

      return createInMemoryUserSession({
        createdAt,
        installId: randomUUID(),
        sessionTtlMs,
        sessionsByHash,
        user: nextUser,
      });
    },
    async revokeSession(sessionId) {
      for (const session of sessionsByHash.values()) {
        if (session.id === sessionId && !session.revokedAt) {
          const revokedAt = now().toISOString();
          session.revokedAt = revokedAt;
          session.expiresAt = revokedAt;
          return true;
        }
      }

      return false;
    },
  };
}

export function createPostgresSessionStore(
  pool: Pool,
  options: SessionStoreOptions = {},
): SessionStore {
  const pageSize = normalizePageSize(options.pageSize);
  const sessionTtlMs = options.sessionTtlMs ?? DEFAULT_SESSION_TTL_MS;
  const now = options.now ?? (() => new Date());

  return {
    async banSession(sessionId, reason) {
      const result = await pool.query<{ id: string }>(
        `
          update device_session
          set
            ban_reason = $2,
            banned_at = coalesce(banned_at, now()),
            updated_at = now()
          where id = $1
            and revoked_at is null
          returning id
        `,
        [sessionId, reason],
      );

      return Boolean(result.rows[0]);
    },
    async claimSession(params) {
      const token = randomBytes(32).toString('hex');
      const tokenHash = hashToken(token);
      const timestamp = now().toISOString();
      const expiresAt = getSessionExpiresAt(new Date(timestamp), sessionTtlMs);
      const nextSessionId = randomUUID();

      return withTransaction(pool, async (client) => {
        const lockedSession = await lockOptionalSessionForClaim(
          client,
          params.currentSession,
        );

        const existingIdentity = await selectIdentityByProviderSubject(
          client,
          params.identity.provider,
          params.identity.subject,
        );
        const currentUserId = lockedSession?.user_profile_id ?? null;
        const existingUserId = existingIdentity?.user_profile_id ?? null;

        if (
          currentUserId &&
          existingUserId &&
          currentUserId !== existingUserId
        ) {
          throw new SessionStoreError(
            'AUTH_IDENTITY_ALREADY_LINKED',
            'That sign-in is already linked to another Circle profile.',
            409,
          );
        }

        let targetUserId = currentUserId ?? existingUserId ?? randomUUID();
        const currentProfile = await selectUserProfile(client, targetUserId);
        const targetDisplayName = resolveDisplayName({
          email: params.identity.email,
          existingDisplayName: currentProfile?.display_name ?? null,
          identityDisplayName: params.identity.displayName,
          profileDisplayName: params.profile?.displayName ?? null,
        });
        const targetAvatarUrl =
          currentProfile?.avatar_url ??
          params.identity.avatarUrl ??
          params.profile?.avatarUrl ??
          null;
        const createdUserProfile = !currentProfile;

        if (!currentProfile) {
          await client.query(
            `
              insert into user_profile (
                id,
                display_name,
                avatar_url,
                created_at,
                updated_at
              )
              values ($1, $2, $3, $4::timestamptz, $4::timestamptz)
            `,
            [targetUserId, targetDisplayName, targetAvatarUrl, timestamp],
          );
        } else if (
          (currentProfile.display_name === null && targetDisplayName) ||
          (currentProfile.avatar_url === null && targetAvatarUrl)
        ) {
          await client.query(
            `
              update user_profile
              set
                display_name = coalesce(display_name, $2),
                avatar_url = coalesce(avatar_url, $3),
                updated_at = $4::timestamptz
              where id = $1
            `,
            [targetUserId, targetDisplayName, targetAvatarUrl, timestamp],
          );
        }

        if (existingIdentity) {
          await client.query(
            `
              update auth_identity
              set
                email = coalesce($4, email),
                email_verified_at = coalesce($5::timestamptz, email_verified_at),
                display_name_snapshot = coalesce($6, display_name_snapshot),
                avatar_url_snapshot = coalesce($7, avatar_url_snapshot),
                last_sign_in_at = $8::timestamptz,
                updated_at = $8::timestamptz
              where provider = $1::auth_provider
                and provider_subject = $2
                and user_profile_id = $3
            `,
            [
              params.identity.provider,
              params.identity.subject,
              targetUserId,
              params.identity.email,
              params.identity.emailVerifiedAt,
              params.identity.displayName,
              params.identity.avatarUrl,
              timestamp,
            ],
          );
        } else {
          try {
            await client.query(
              `
                insert into auth_identity (
                  id,
                  user_profile_id,
                  provider,
                  provider_subject,
                  email,
                  email_verified_at,
                  display_name_snapshot,
                  avatar_url_snapshot,
                  last_sign_in_at,
                  created_at,
                  updated_at
                )
                values (
                  $1,
                  $2,
                  $3::auth_provider,
                  $4,
                  $5,
                  $6::timestamptz,
                  $7,
                  $8,
                  $9::timestamptz,
                  $9::timestamptz,
                  $9::timestamptz
                )
              `,
              [
                randomUUID(),
                targetUserId,
                params.identity.provider,
                params.identity.subject,
                params.identity.email,
                params.identity.emailVerifiedAt,
                params.identity.displayName,
                params.identity.avatarUrl,
                timestamp,
              ],
            );
          } catch (error) {
            if (isPgUniqueViolation(error, 'auth_identity_user_provider_idx')) {
              throw new SessionStoreError(
                'AUTH_PROVIDER_ALREADY_LINKED',
                'This Circle profile already has a linked sign-in for that provider.',
                409,
              );
            }

            if (
              !isPgUniqueViolation(error, 'auth_identity_provider_subject_idx')
            ) {
              throw error;
            }

            const concurrentIdentity = await selectIdentityByProviderSubject(
              client,
              params.identity.provider,
              params.identity.subject,
            );

            if (!concurrentIdentity) {
              throw error;
            }

            if (
              currentUserId &&
              concurrentIdentity.user_profile_id !== currentUserId
            ) {
              throw new SessionStoreError(
                'AUTH_IDENTITY_ALREADY_LINKED',
                'That sign-in is already linked to another Circle profile.',
                409,
              );
            }

            if (
              createdUserProfile &&
              concurrentIdentity.user_profile_id !== targetUserId
            ) {
              await deleteUserProfileIfUnclaimed(client, targetUserId);
            }

            targetUserId = concurrentIdentity.user_profile_id;
          }
        }

        const nextSession = lockedSession
          ? await finalizeUserSessionReplacement({
              client,
              currentSessionId: lockedSession.id,
              expiresAt,
              installId: lockedSession.install_id,
              nextSessionId,
              targetUserId,
              timestamp,
              tokenHash,
            })
          : await createPostgresUserSession({
              client,
              expiresAt,
              installId: randomUUID(),
              nextSessionId,
              targetUserId,
              timestamp,
              tokenHash,
            });

        return buildSessionTokenResponse(token, nextSession);
      });
    },
    async createSession() {
      const token = randomBytes(32).toString('hex');
      const tokenHash = hashToken(token);

      return withTransaction(pool, async (client) => {
        const timestamp = now().toISOString();
        const expiresAt = getSessionExpiresAt(
          new Date(timestamp),
          sessionTtlMs,
        );
        const nextSession = await createPostgresAnonymousSession({
          client,
          expiresAt,
          installId: randomUUID(),
          nextSessionId: randomUUID(),
          timestamp,
          tokenHash,
        });

        return buildSessionTokenResponse(token, nextSession);
      });
    },
    async deleteAccount(params) {
      return withTransaction(pool, async (client) => {
        const timestamp = now().toISOString();
        const profile = await selectUserProfile(client, params.userProfileId);

        if (!profile) {
          throw new SessionStoreError(
            'ACCOUNT_NOT_FOUND',
            'Circle account was not found.',
            404,
          );
        }

        const sessionRows = await client.query<{ id: string }>(
          `
            select id
            from device_session
            where user_profile_id = $1
            for update
          `,
          [params.userProfileId],
        );
        const sessionIds = sessionRows.rows.map((row) => row.id);

        if (!sessionIds.includes(params.requestedBySessionId)) {
          throw new SessionStoreError(
            'ACCOUNT_SESSION_MISMATCH',
            'Current session is not linked to this Circle account.',
            409,
          );
        }

        const videoRows = await client.query<AccountDeletionVideoRow>(
          `
            select
              va.id,
              va.mux_asset_id,
              va.upload_intent_id
            from video_asset va
            inner join upload_intent ui on ui.id = va.upload_intent_id
            where va.user_profile_id = $1
              or ui.user_profile_id = $1
              or va.device_session_id = any($2::uuid[])
              or ui.device_session_id = any($2::uuid[])
            for update of va
          `,
          [params.userProfileId, sessionIds],
        );
        const videoIds = videoRows.rows.map((row) => row.id);
        const cleanupUploadIds = [
          ...new Set(videoRows.rows.map((row) => row.upload_intent_id)),
        ];
        const hasProviderAssets = videoRows.rows.some((row) =>
          Boolean(row.mux_asset_id),
        );

        const reportsDeleted = await client.query(
          `
            delete from report
            where device_session_id = any($1::uuid[])
          `,
          [sessionIds],
        );
        const reportsResolved = await client.query(
          `
            update report
            set
              status = 'resolved',
              updated_at = $2::timestamptz
            where video_asset_id = any($1::uuid[])
              and status in ('open', 'reviewing')
          `,
          [videoIds, timestamp],
        );
        const notificationsDeleted = await client.query(
          `
            delete from notification
            where user_profile_id = $1
              or device_session_id = any($2::uuid[])
          `,
          [params.userProfileId, sessionIds],
        );
        const pushTokensDeleted = await client.query(
          `
            delete from push_token
            where user_profile_id = $1
              or device_session_id = any($2::uuid[])
          `,
          [params.userProfileId, sessionIds],
        );
        await client.query(
          `
            update video_visibility
            set
              state = 'deleted',
              hidden_reason = 'account_deletion',
              updated_at = $2::timestamptz
            where video_asset_id = any($1::uuid[])
              and state <> 'deleted'
          `,
          [videoIds, timestamp],
        );
        const videosDeleted = await client.query(
          `
            update video_asset
            set
              status = 'deleted',
              mux_playback_id = null,
              device_session_id = null,
              user_profile_id = null,
              updated_at = $2::timestamptz
            where id = any($1::uuid[])
              and status <> 'deleted'
          `,
          [videoIds, timestamp],
        );
        const uploadsDeleted = await client.query(
          `
            update upload_intent
            set
              status = case
                when status in ('failed', 'expired') then status
                else 'failed'::upload_intent_status
              end,
              failure_code = coalesce(failure_code, 'account_deleted'),
              failure_message = coalesce(
                failure_message,
                'This upload was removed because the account was deleted.'
              ),
              device_session_id = null,
              user_profile_id = null,
              updated_at = $3::timestamptz
            where user_profile_id = $1
              or device_session_id = any($2::uuid[])
              or id in (
                select upload_intent_id
                from video_asset
                where id = any($4::uuid[])
              )
          `,
          [params.userProfileId, sessionIds, timestamp, videoIds],
        );
        const sessionsDeleted = await client.query(
          `
            delete from device_session
            where user_profile_id = $1
          `,
          [params.userProfileId],
        );

        await client.query(
          `
            delete from user_profile
            where id = $1
          `,
          [params.userProfileId],
        );

        return {
          accountDeleted: true,
          cleanupUploadIds,
          deletedAt: timestamp,
          providerAssetDeletion: hasProviderAssets
            ? ('scheduled' as const)
            : ('not_applicable' as const),
          reportsDeleted: reportsDeleted.rowCount ?? 0,
          reportsResolved: reportsResolved.rowCount ?? 0,
          sessionsDeleted: sessionsDeleted.rowCount ?? 0,
          uploadsDeleted: uploadsDeleted.rowCount ?? 0,
          videosDeleted: videosDeleted.rowCount ?? 0,
          notificationsDeleted: notificationsDeleted.rowCount ?? 0,
          pushTokensDeleted: pushTokensDeleted.rowCount ?? 0,
        };
      });
    },
    async findByToken(token) {
      const tokenHash = hashToken(token);
      const result = await pool.query<SessionRow>(
        `
          select
            ds.id,
            ds.install_id,
            ds.user_profile_id,
            ds.created_at,
            ds.expires_at,
            ds.banned_at,
            ds.revoked_at,
            up.display_name,
            up.avatar_url,
            array_remove(array_agg(ai.provider order by ai.provider), null) as auth_providers
          from device_session ds
          left join user_profile up on up.id = ds.user_profile_id
          left join auth_identity ai on ai.user_profile_id = ds.user_profile_id
          where ds.token_hash = $1
            and ds.expires_at > now()
            and ds.revoked_at is null
          group by
            ds.id,
            ds.install_id,
            ds.user_profile_id,
            ds.created_at,
            ds.expires_at,
            ds.banned_at,
            ds.revoked_at,
            up.display_name,
            up.avatar_url
          limit 1
        `,
        [tokenHash],
      );
      const session = result.rows[0];

      return session ? mapSessionRow(session, tokenHash) : null;
    },
    async loginEmailSession(params) {
      const normalizedEmail = normalizeEmailAddress(params.email);
      const token = randomBytes(32).toString('hex');
      const tokenHash = hashToken(token);

      return withTransaction(pool, async (client) => {
        const timestamp = now().toISOString();
        const expiresAt = getSessionExpiresAt(
          new Date(timestamp),
          sessionTtlMs,
        );
        const nextSessionId = randomUUID();
        const lockedSession = await lockOptionalSessionForClaim(
          client,
          params.currentSession,
        );

        const passwordCredential = await selectPasswordCredentialByEmail(
          client,
          normalizedEmail,
        );

        if (!passwordCredential) {
          await consumePasswordVerificationTime(params.password);
          throw new SessionStoreError(
            'AUTH_INVALID_CREDENTIALS',
            'The email or password is incorrect.',
            401,
          );
        }

        if (isLockoutActive(passwordCredential.locked_until, new Date())) {
          throw new SessionStoreError(
            'AUTH_TOO_MANY_ATTEMPTS',
            'Too many sign-in attempts. Try again later.',
            429,
            true,
          );
        }

        const isValidPassword = await verifyPasswordHash(
          params.password,
          passwordCredential.password_hash,
        );

        if (!isValidPassword) {
          const failedAttemptCount =
            passwordCredential.failed_attempt_count + 1;
          const lockedUntil = getPasswordLockoutUntil(
            failedAttemptCount,
            new Date(),
          );

          await client.query(
            `
              update auth_password_credential
              set
                failed_attempt_count = $2,
                locked_until = $3::timestamptz,
                last_failed_at = $4::timestamptz,
                updated_at = $4::timestamptz
              where auth_identity_id = $1
            `,
            [
              passwordCredential.auth_identity_id,
              failedAttemptCount,
              lockedUntil,
              timestamp,
            ],
          );

          throw new SessionStoreError(
            lockedUntil ? 'AUTH_TOO_MANY_ATTEMPTS' : 'AUTH_INVALID_CREDENTIALS',
            lockedUntil
              ? 'Too many sign-in attempts. Try again later.'
              : 'The email or password is incorrect.',
            lockedUntil ? 429 : 401,
            Boolean(lockedUntil),
          );
        }

        if (
          lockedSession?.user_profile_id &&
          lockedSession.user_profile_id !== passwordCredential.user_profile_id
        ) {
          throw new SessionStoreError(
            'AUTH_SESSION_CONFLICT',
            'Sign out of the current Circle profile before switching accounts.',
            409,
          );
        }

        await client.query(
          `
            update auth_password_credential
            set
              failed_attempt_count = 0,
              locked_until = null,
              last_sign_in_at = $2::timestamptz,
              updated_at = $2::timestamptz
            where auth_identity_id = $1
          `,
          [passwordCredential.auth_identity_id, timestamp],
        );
        await client.query(
          `
            update auth_identity
            set
              last_sign_in_at = $2::timestamptz,
              updated_at = $2::timestamptz
            where id = $1
          `,
          [passwordCredential.auth_identity_id, timestamp],
        );

        const nextSession = lockedSession
          ? await finalizeUserSessionReplacement({
              client,
              currentSessionId: lockedSession.id,
              expiresAt,
              installId: lockedSession.install_id,
              nextSessionId,
              targetUserId: passwordCredential.user_profile_id,
              timestamp,
              tokenHash,
            })
          : await createPostgresUserSession({
              client,
              expiresAt,
              installId: randomUUID(),
              nextSessionId,
              targetUserId: passwordCredential.user_profile_id,
              timestamp,
              tokenHash,
            });

        return buildSessionTokenResponse(token, nextSession);
      });
    },
    async listActiveSessionIds(queryOptions = {}) {
      const limit = normalizePageSize(queryOptions.limit ?? pageSize);
      const result = await pool.query<{ id: string }>(
        `
          select id
          from device_session
          where banned_at is null
            and revoked_at is null
            and expires_at > now()
            and ($1::uuid is null or id > $1::uuid)
          order by id asc
          limit $2
        `,
        [queryOptions.afterId ?? null, limit],
      );

      return result.rows.map((row) => row.id);
    },
    async registerEmailSession(params) {
      const normalizedEmail = normalizeEmailAddress(params.email);
      const identity = buildPasswordIdentity(
        normalizedEmail,
        params.displayName ?? null,
      );
      const passwordHash = await hashPassword(params.password);
      const token = randomBytes(32).toString('hex');
      const tokenHash = hashToken(token);

      return withTransaction(pool, async (client) => {
        const timestamp = now().toISOString();
        const expiresAt = getSessionExpiresAt(
          new Date(timestamp),
          sessionTtlMs,
        );
        const nextSessionId = randomUUID();
        const lockedSession = await lockOptionalSessionForClaim(
          client,
          params.currentSession,
        );

        const existingIdentity = await selectIdentityByProviderSubject(
          client,
          'password',
          normalizedEmail,
        );

        if (existingIdentity) {
          throw new SessionStoreError(
            'AUTH_EMAIL_UNAVAILABLE',
            'This email cannot be used for sign up.',
            409,
          );
        }

        const currentUserId = lockedSession?.user_profile_id ?? null;
        const targetUserId = currentUserId ?? randomUUID();
        const currentProfile = await selectUserProfile(client, targetUserId);
        const targetDisplayName = resolveDisplayName({
          email: normalizedEmail,
          existingDisplayName: currentProfile?.display_name ?? null,
          identityDisplayName: identity.displayName,
          profileDisplayName: params.displayName ?? null,
        });
        const createdUserProfile = !currentProfile;

        if (!currentProfile) {
          await client.query(
            `
              insert into user_profile (
                id,
                display_name,
                avatar_url,
                created_at,
                updated_at
              )
              values ($1, $2, null, $3::timestamptz, $3::timestamptz)
            `,
            [targetUserId, targetDisplayName, timestamp],
          );
        } else if (currentProfile.display_name === null && targetDisplayName) {
          await client.query(
            `
              update user_profile
              set
                display_name = coalesce(display_name, $2),
                updated_at = $3::timestamptz
              where id = $1
            `,
            [targetUserId, targetDisplayName, timestamp],
          );
        }

        const authIdentityId = randomUUID();

        try {
          await client.query(
            `
              insert into auth_identity (
                id,
                user_profile_id,
                provider,
                provider_subject,
                email,
                email_verified_at,
                display_name_snapshot,
                avatar_url_snapshot,
                last_sign_in_at,
                created_at,
                updated_at
              )
              values (
                $1,
                $2,
                'password'::auth_provider,
                $3,
                $3,
                null,
                $4,
                null,
                $5::timestamptz,
                $5::timestamptz,
                $5::timestamptz
              )
            `,
            [
              authIdentityId,
              targetUserId,
              normalizedEmail,
              targetDisplayName,
              timestamp,
            ],
          );
        } catch (error) {
          if (createdUserProfile) {
            await deleteUserProfileIfUnclaimed(client, targetUserId);
          }

          if (
            isPgUniqueViolation(error, 'auth_identity_provider_subject_idx')
          ) {
            throw new SessionStoreError(
              'AUTH_EMAIL_UNAVAILABLE',
              'This email cannot be used for sign up.',
              409,
            );
          }

          if (isPgUniqueViolation(error, 'auth_identity_user_provider_idx')) {
            throw new SessionStoreError(
              'AUTH_PASSWORD_ALREADY_LINKED',
              'This Circle profile already has an email sign-in.',
              409,
            );
          }

          throw error;
        }

        await client.query(
          `
            insert into auth_password_credential (
              auth_identity_id,
              password_hash,
              hash_scheme,
              password_changed_at,
              last_sign_in_at,
              failed_attempt_count,
              locked_until,
              last_failed_at,
              created_at,
              updated_at
            )
            values (
              $1,
              $2,
              'scrypt-v1',
              $3::timestamptz,
              $3::timestamptz,
              0,
              null,
              null,
              $3::timestamptz,
              $3::timestamptz
            )
          `,
          [authIdentityId, passwordHash, timestamp],
        );

        const nextSession = lockedSession
          ? await finalizeUserSessionReplacement({
              client,
              currentSessionId: lockedSession.id,
              expiresAt,
              installId: lockedSession.install_id,
              nextSessionId,
              targetUserId,
              timestamp,
              tokenHash,
            })
          : await createPostgresUserSession({
              client,
              expiresAt,
              installId: randomUUID(),
              nextSessionId,
              targetUserId,
              timestamp,
              tokenHash,
            });

        return buildSessionTokenResponse(token, nextSession);
      });
    },
    async revokeSession(sessionId) {
      const result = await pool.query<{ id: string }>(
        `
          update device_session
          set
            revoked_at = coalesce(revoked_at, now()),
            expires_at = least(expires_at, now()),
            updated_at = now()
          where id = $1
            and revoked_at is null
          returning id
        `,
        [sessionId],
      );

      return Boolean(result.rows[0]);
    },
  };
}

function buildSessionTokenResponse(
  token: string,
  session: Pick<StoredSession, 'id' | 'createdAt' | 'expiresAt' | 'user'>,
): SessionTokenResponse {
  return {
    token,
    session: {
      id: session.id,
      createdAt: session.createdAt,
      expiresAt: session.expiresAt,
      user: session.user,
    },
  };
}

function buildPasswordIdentity(
  email: string,
  displayName?: string | null,
): VerifiedIdentity {
  return {
    avatarUrl: null,
    displayName: normalizeText(displayName) ?? null,
    email,
    emailVerifiedAt: null,
    provider: 'password',
    subject: email,
  };
}

function getIdentityKey(provider: SessionAuthProvider, subject: string) {
  return `${provider}:${subject}`;
}

function getPasswordLockoutUntil(failedAttemptCount: number, nowTime: Date) {
  if (failedAttemptCount < MAX_FAILED_PASSWORD_ATTEMPTS) {
    return null;
  }

  return new Date(nowTime.getTime() + PASSWORD_LOCKOUT_WINDOW_MS).toISOString();
}

function getSessionExpiresAt(createdAt: Date, sessionTtlMs: number): string {
  return new Date(createdAt.getTime() + sessionTtlMs).toISOString();
}

function isExpiredSession(session: Pick<Session, 'expiresAt'>, nowTime: Date) {
  return session.expiresAt !== null && new Date(session.expiresAt) <= nowTime;
}

function isRevokedOrExpiredSession(session: StoredSession, nowTime: Date) {
  return Boolean(session.revokedAt) || isExpiredSession(session, nowTime);
}

function isLockoutActive(
  lockedUntil: string | null | undefined,
  nowTime: Date,
) {
  return typeof lockedUntil === 'string' && new Date(lockedUntil) > nowTime;
}

function parsePostgresArrayLiteral(value: string) {
  const trimmed = value.trim();

  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) {
    return [];
  }

  const content = trimmed.slice(1, -1);

  if (!content) {
    return [];
  }

  return content
    .split(',')
    .map((item) => item.trim().replace(/^"(.*)"$/, '$1'))
    .filter(Boolean);
}

function mapAuthProviders(value: unknown) {
  const providers = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? parsePostgresArrayLiteral(value)
      : [];

  return providers
    .filter(
      (provider): provider is SessionAuthProvider =>
        provider === 'apple' ||
        provider === 'google' ||
        provider === 'password',
    )
    .sort();
}

function mapSessionRow(row: SessionRow, tokenHash: string): StoredSession {
  const authProviders = mapAuthProviders(row.auth_providers);

  return {
    id: row.id,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    bannedAt: row.banned_at,
    installId: row.install_id,
    revokedAt: row.revoked_at,
    tokenHash,
    user: row.user_profile_id
      ? {
          id: row.user_profile_id,
          displayName: resolveDisplayName({
            email: null,
            existingDisplayName: row.display_name,
            identityDisplayName: null,
            profileDisplayName: null,
          }),
          avatarUrl: row.avatar_url,
          authProviders,
        }
      : null,
    userProfileId: row.user_profile_id,
  };
}

function normalizePageSize(value?: number) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 1) {
    return DEFAULT_ACTIVE_SESSION_PAGE_SIZE;
  }

  return Math.min(Math.trunc(value), DEFAULT_ACTIVE_SESSION_PAGE_SIZE);
}

function normalizeEmailAddress(email: string) {
  return email.trim().toLowerCase();
}

function resolveDisplayName(params: {
  email: string | null;
  existingDisplayName: string | null;
  identityDisplayName: string | null;
  profileDisplayName: string | null;
}) {
  return (
    normalizeText(params.existingDisplayName) ??
    normalizeText(params.profileDisplayName) ??
    normalizeText(params.identityDisplayName) ??
    deriveDisplayNameFromEmail(params.email) ??
    'circle user'
  );
}

function normalizeText(value: string | null | undefined) {
  const normalized = value?.trim() ?? '';
  return normalized.length > 0 ? normalized : null;
}

function deriveDisplayNameFromEmail(email: string | null) {
  const normalizedEmail = normalizeText(email);

  if (!normalizedEmail || !normalizedEmail.includes('@')) {
    return null;
  }

  const localPart = normalizedEmail
    .split('@')[0]
    ?.replace(/[._-]+/g, ' ')
    .trim();

  return localPart && localPart.length > 0 ? localPart : null;
}

function isPgUniqueViolation(error: unknown, constraint: string) {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === '23505' &&
    'constraint' in error &&
    (error as { constraint?: unknown }).constraint === constraint
  );
}

function toSessionUser(profile: StoredUserProfile): SessionUser {
  return {
    id: profile.id,
    displayName: profile.displayName,
    avatarUrl: profile.avatarUrl,
    authProviders: [...profile.authProviders].sort(),
  };
}

function upsertInMemoryUserProfile(
  existingUser: StoredUserProfile | null,
  userId: string,
  identity: VerifiedIdentity,
  profile?: ClaimSessionProfile,
): StoredUserProfile {
  const authProviders = new Set<SessionAuthProvider>(
    existingUser?.authProviders ?? [],
  );
  authProviders.add(identity.provider);

  return {
    id: userId,
    displayName: resolveDisplayName({
      email: identity.email,
      existingDisplayName: existingUser?.displayName ?? null,
      identityDisplayName: identity.displayName,
      profileDisplayName: profile?.displayName ?? null,
    }),
    avatarUrl:
      existingUser?.avatarUrl ??
      identity.avatarUrl ??
      profile?.avatarUrl ??
      null,
    authProviders: [...authProviders].sort(),
  };
}

function getCurrentInMemorySession(
  sessionsByHash: Map<string, StoredSession>,
  currentSession: StoredSession | null,
  nowTime: Date,
) {
  if (!currentSession) {
    return null;
  }

  const storedSession = sessionsByHash.get(currentSession.tokenHash);

  if (!storedSession || isRevokedOrExpiredSession(storedSession, nowTime)) {
    throw new SessionStoreError(
      'SESSION_INVALID',
      'Session token is invalid or expired.',
      401,
    );
  }

  return storedSession;
}

function createInMemoryUserSession(params: {
  createdAt: Date;
  installId: string;
  sessionTtlMs: number;
  sessionsByHash: Map<string, StoredSession>;
  user: StoredUserProfile;
}) {
  const token = randomBytes(32).toString('hex');
  const tokenHash = hashToken(token);
  const nextSession: StoredSession = {
    id: randomUUID(),
    createdAt: params.createdAt.toISOString(),
    expiresAt: getSessionExpiresAt(params.createdAt, params.sessionTtlMs),
    bannedAt: null,
    installId: params.installId,
    revokedAt: null,
    tokenHash,
    user: toSessionUser(params.user),
    userProfileId: params.user.id,
  };

  params.sessionsByHash.set(tokenHash, nextSession);

  return buildSessionTokenResponse(token, nextSession);
}

function createInMemoryAnonymousSession(params: {
  createdAt: Date;
  installId: string;
  sessionTtlMs: number;
  sessionsByHash: Map<string, StoredSession>;
}) {
  const token = randomBytes(32).toString('hex');
  const tokenHash = hashToken(token);
  const nextSession: StoredSession = {
    id: randomUUID(),
    createdAt: params.createdAt.toISOString(),
    expiresAt: getSessionExpiresAt(params.createdAt, params.sessionTtlMs),
    bannedAt: null,
    installId: params.installId,
    revokedAt: null,
    tokenHash,
    user: null,
    userProfileId: null,
  };

  params.sessionsByHash.set(tokenHash, nextSession);

  return buildSessionTokenResponse(token, nextSession);
}

function rotateInMemorySession(params: {
  createdAt: Date;
  currentSession: StoredSession;
  sessionTtlMs: number;
  sessionsByHash: Map<string, StoredSession>;
  user: StoredUserProfile;
}) {
  const token = randomBytes(32).toString('hex');
  const tokenHash = hashToken(token);
  params.currentSession.userProfileId = params.user.id;
  params.currentSession.user = toSessionUser(params.user);
  params.currentSession.revokedAt = params.createdAt.toISOString();
  params.currentSession.expiresAt = params.createdAt.toISOString();

  const nextSession: StoredSession = {
    id: randomUUID(),
    createdAt: params.createdAt.toISOString(),
    expiresAt: getSessionExpiresAt(params.createdAt, params.sessionTtlMs),
    bannedAt: null,
    installId: params.currentSession.installId,
    revokedAt: null,
    tokenHash,
    user: toSessionUser(params.user),
    userProfileId: params.user.id,
  };

  params.sessionsByHash.set(tokenHash, nextSession);

  return buildSessionTokenResponse(token, nextSession);
}

async function lockSessionForClaim(client: PoolClient, sessionId: string) {
  const result = await client.query<LockedSessionRow>(
    `
      select
        id,
        install_id,
        user_profile_id
      from device_session
      where id = $1
        and revoked_at is null
        and expires_at > now()
      limit 1
      for update
    `,
    [sessionId],
  );

  return result.rows[0] ?? null;
}

async function lockOptionalSessionForClaim(
  client: PoolClient,
  currentSession: StoredSession | null,
) {
  if (!currentSession) {
    return null;
  }

  const lockedSession = await lockSessionForClaim(client, currentSession.id);

  if (!lockedSession) {
    throw new SessionStoreError(
      'SESSION_INVALID',
      'Session token is invalid or expired.',
      401,
    );
  }

  return lockedSession;
}

async function finalizeUserSessionReplacement(params: {
  client: PoolClient;
  currentSessionId: string;
  expiresAt: string;
  installId: string;
  nextSessionId: string;
  targetUserId: string;
  timestamp: string;
  tokenHash: string;
}) {
  await syncOwnedRecordsToUserProfile(
    params.client,
    params.currentSessionId,
    params.targetUserId,
    params.timestamp,
  );
  await params.client.query(
    `
      insert into device_session (
        id,
        token_hash,
        install_id,
        user_profile_id,
        expires_at,
        created_at,
        updated_at
      )
      values ($1, $2, $3, $4, $5::timestamptz, $6::timestamptz, $6::timestamptz)
    `,
    [
      params.nextSessionId,
      params.tokenHash,
      params.installId,
      params.targetUserId,
      params.expiresAt,
      params.timestamp,
    ],
  );
  await params.client.query(
    `
      update push_token
      set
        device_session_id = $2,
        updated_at = $3::timestamptz
      where device_session_id = $1
    `,
    [params.currentSessionId, params.nextSessionId, params.timestamp],
  );
  await params.client.query(
    `
      update device_session
      set
        revoked_at = $2::timestamptz,
        replaced_by_session_id = $3,
        expires_at = least(expires_at, $2::timestamptz),
        updated_at = $2::timestamptz
      where id = $1
    `,
    [params.currentSessionId, params.timestamp, params.nextSessionId],
  );

  const nextSession = await selectStoredSessionById(
    params.client,
    params.nextSessionId,
  );

  if (!nextSession) {
    throw new SessionStoreError(
      'SESSION_CREATE_FAILED',
      'Could not finalize the claimed session.',
      500,
    );
  }

  return nextSession;
}

async function createPostgresAnonymousSession(params: {
  client: PoolClient;
  expiresAt: string;
  installId: string;
  nextSessionId: string;
  timestamp: string;
  tokenHash: string;
}) {
  await params.client.query(
    `
      insert into device_session (
        id,
        token_hash,
        install_id,
        user_profile_id,
        expires_at,
        created_at,
        updated_at
      )
      values ($1, $2, $3, null, $4::timestamptz, $5::timestamptz, $5::timestamptz)
    `,
    [
      params.nextSessionId,
      params.tokenHash,
      params.installId,
      params.expiresAt,
      params.timestamp,
    ],
  );

  const nextSession = await selectStoredSessionById(
    params.client,
    params.nextSessionId,
  );

  if (!nextSession) {
    throw new SessionStoreError(
      'SESSION_CREATE_FAILED',
      'Could not create anonymous session.',
      500,
    );
  }

  return nextSession;
}

async function createPostgresUserSession(params: {
  client: PoolClient;
  expiresAt: string;
  installId: string;
  nextSessionId: string;
  targetUserId: string;
  timestamp: string;
  tokenHash: string;
}) {
  await params.client.query(
    `
      insert into device_session (
        id,
        token_hash,
        install_id,
        user_profile_id,
        expires_at,
        created_at,
        updated_at
      )
      values ($1, $2, $3, $4, $5::timestamptz, $6::timestamptz, $6::timestamptz)
    `,
    [
      params.nextSessionId,
      params.tokenHash,
      params.installId,
      params.targetUserId,
      params.expiresAt,
      params.timestamp,
    ],
  );

  const nextSession = await selectStoredSessionById(
    params.client,
    params.nextSessionId,
  );

  if (!nextSession) {
    throw new SessionStoreError(
      'SESSION_CREATE_FAILED',
      'Could not create the signed-in session.',
      500,
    );
  }

  return nextSession;
}

async function deleteUserProfileIfUnclaimed(
  client: PoolClient,
  userProfileId: string,
) {
  await client.query(
    `
      delete from user_profile
      where id = $1
        and not exists (
          select 1
          from auth_identity
          where user_profile_id = $1
        )
    `,
    [userProfileId],
  );
}

async function syncOwnedRecordsToUserProfile(
  client: PoolClient,
  currentSessionId: string,
  targetUserId: string,
  timestamp: string,
) {
  await client.query(
    `
      update device_session
      set
        user_profile_id = $2,
        updated_at = $3::timestamptz
      where id = $1
    `,
    [currentSessionId, targetUserId, timestamp],
  );
  await client.query(
    `
      update upload_intent
      set
        user_profile_id = coalesce(user_profile_id, $2),
        updated_at = $3::timestamptz
      where device_session_id = $1
    `,
    [currentSessionId, targetUserId, timestamp],
  );
  await client.query(
    `
      update video_asset
      set
        user_profile_id = coalesce(user_profile_id, $2),
        updated_at = $3::timestamptz
      where device_session_id = $1
    `,
    [currentSessionId, targetUserId, timestamp],
  );
  await client.query(
    `
      update notification
      set
        user_profile_id = coalesce(user_profile_id, $2),
        updated_at = $3::timestamptz
      where device_session_id = $1
    `,
    [currentSessionId, targetUserId, timestamp],
  );
  await client.query(
    `
      update push_token
      set
        user_profile_id = coalesce(user_profile_id, $2),
        updated_at = $3::timestamptz
      where device_session_id = $1
    `,
    [currentSessionId, targetUserId, timestamp],
  );
}

async function selectIdentityByProviderSubject(
  client: PoolClient,
  provider: SessionAuthProvider,
  providerSubject: string,
) {
  const result = await client.query<IdentityRow & { id: string }>(
    `
      select id, user_profile_id
      from auth_identity
      where provider = $1::auth_provider
        and provider_subject = $2
      limit 1
      for update
    `,
    [provider, providerSubject],
  );

  return result.rows[0] ?? null;
}

async function selectPasswordCredentialByEmail(
  client: PoolClient,
  normalizedEmail: string,
) {
  const result = await client.query<PasswordCredentialRow>(
    `
      select
        apc.auth_identity_id,
        apc.password_hash,
        apc.failed_attempt_count,
        apc.locked_until,
        ai.user_profile_id
      from auth_password_credential apc
      inner join auth_identity ai on ai.id = apc.auth_identity_id
      where ai.provider = 'password'::auth_provider
        and ai.provider_subject = $1
      limit 1
      for update
    `,
    [normalizedEmail],
  );

  return result.rows[0] ?? null;
}

async function selectStoredSessionById(client: PoolClient, sessionId: string) {
  const result = await client.query<SessionRow>(
    `
      select
        ds.id,
        ds.install_id,
        ds.user_profile_id,
        ds.created_at,
        ds.expires_at,
        ds.banned_at,
        ds.revoked_at,
        up.display_name,
        up.avatar_url,
        array_remove(array_agg(ai.provider order by ai.provider), null) as auth_providers
      from device_session ds
      left join user_profile up on up.id = ds.user_profile_id
      left join auth_identity ai on ai.user_profile_id = ds.user_profile_id
      where ds.id = $1
      group by
        ds.id,
        ds.install_id,
        ds.user_profile_id,
        ds.created_at,
        ds.expires_at,
        ds.banned_at,
        ds.revoked_at,
        up.display_name,
        up.avatar_url
      limit 1
    `,
    [sessionId],
  );

  const row = result.rows[0];

  return row ? mapSessionRow(row, '') : null;
}

async function selectUserProfile(client: PoolClient, userProfileId: string) {
  const result = await client.query<UserProfileRow>(
    `
      select
        id,
        display_name,
        avatar_url
      from user_profile
      where id = $1
      limit 1
      for update
    `,
    [userProfileId],
  );

  return result.rows[0] ?? null;
}

async function withTransaction<T>(
  pool: Pick<Pool, 'connect'>,
  callback: (client: PoolClient) => Promise<T>,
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
