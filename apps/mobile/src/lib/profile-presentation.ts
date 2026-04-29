import type {
  Session,
  SessionAuthProvider,
  UploadStatus,
} from '@circle/contracts';

export type ProfileTab = 'circles' | 'pending' | 'published';
export type ProfileEmptyState = {
  body: string;
  cta: string;
  title: string;
};

export function formatProfileHandle(displayName?: string | null) {
  const normalized = displayName
    ?.trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');

  return normalized ? `@${normalized.slice(0, 24)}` : '@circle';
}

export function formatProfileJoinedLabel(createdAt?: string | null) {
  if (!createdAt) {
    return 'joined this session';
  }

  const parsedDate = new Date(createdAt);

  if (Number.isNaN(parsedDate.getTime())) {
    return 'joined this session';
  }

  return `joined ${parsedDate
    .toLocaleString('en-US', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    })
    .toLowerCase()}`;
}

export function getProfileStats(uploads: UploadStatus[]) {
  const publishedCount = uploads.filter(
    (upload) =>
      upload.status === 'ready' && upload.moderationStatus === 'published',
  ).length;
  const pendingCount = uploads.filter(
    (upload) =>
      upload.status !== 'ready' || upload.moderationStatus === 'under_review',
  ).length;

  return [
    { label: 'Circles', value: String(uploads.length) },
    { label: 'Published', value: String(publishedCount) },
    { label: 'Pending', value: String(pendingCount) },
  ] as const;
}

export function getProfileUploadsForTab(
  uploads: UploadStatus[],
  tab: ProfileTab,
) {
  switch (tab) {
    case 'pending':
      return uploads.filter(
        (upload) =>
          upload.status !== 'ready' ||
          upload.moderationStatus === 'under_review',
      );
    case 'published':
      return uploads.filter(
        (upload) =>
          upload.status === 'ready' && upload.moderationStatus === 'published',
      );
    default:
      return uploads;
  }
}

export function getProfileTileTone(
  upload: Pick<UploadStatus, 'moderationStatus' | 'status'>,
) {
  if (upload.status === 'failed' || upload.moderationStatus === 'rejected') {
    return 'danger';
  }

  if (upload.status === 'ready' && upload.moderationStatus === 'published') {
    return 'default';
  }

  return 'muted';
}

export function getProfileDisplayName(session: Session | null) {
  return session?.user?.displayName ?? 'you';
}

export function getProfileBio(session: Session | null) {
  if (session?.user) {
    return 'Short video without the noise. Your circles, notifications, and recovery stay attached to this identity across devices.';
  }

  return 'Sign in to keep circles, notifications, and recovery attached to one profile.';
}

export function getProfilePrimaryActionLabel(session: Session | null) {
  return session?.user ? 'New circle' : 'Sign in';
}

export function getProfileEmptyState(
  tab: ProfileTab,
  session: Session | null,
): ProfileEmptyState {
  switch (tab) {
    case 'published':
      return {
        title: 'Nothing published yet',
        body: 'Published circles show up here as soon as review finishes.',
        cta: session?.user ? 'Record a circle' : 'Claim or recover',
      };
    case 'pending':
      return {
        title: 'Nothing pending right now',
        body: 'Uploading, processing, and under-review circles stay visible here for the creator.',
        cta: session?.user ? 'Open uploads' : 'Claim or recover',
      };
    default:
      return {
        title: 'No circles yet',
        body: 'Record a circle and its status stays visible here, even before it reaches the public feed.',
        cta: session?.user ? 'Record a circle' : 'Claim or recover',
      };
  }
}

export function getProviderLabel(provider: SessionAuthProvider | string) {
  switch (provider) {
    case 'apple':
      return 'Apple';
    case 'google':
      return 'Google';
    case 'password':
      return 'Email';
    default:
      return provider;
  }
}

export function getProviderSummary(
  providers: SessionAuthProvider[] | undefined,
) {
  if (!providers || providers.length === 0) {
    return 'Anonymous session';
  }

  return providers.map((provider) => getProviderLabel(provider)).join(' + ');
}
