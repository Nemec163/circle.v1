import type { FeedItem, UploadStatus } from '@circle/contracts';

import { getUploadStatusLabel } from './upload-status-ui';

export const localSearchPromptChips = [
  'golden hour',
  'studio',
  'morning coffee',
  'winter light',
  'city walk',
  'skate',
] as const;

export type LocalSearchCircle = {
  actionLabel: string;
  badge: string;
  href: '/' | `/upload/${string}`;
  id: string;
  imageUrl: string | null;
  source: 'feed' | 'upload';
  subtitle: string;
  title: string;
};

export type LocalSearchResults = {
  circles: LocalSearchCircle[];
};

export function buildLocalSearchResults(params: {
  feedItems?: FeedItem[];
  query: string;
  uploadItems: UploadStatus[];
}): LocalSearchResults {
  const query = normalize(params.query);
  const uploadResults = buildUploadResults(params.uploadItems);
  const feedResults = buildFeedResults(params.feedItems ?? []);

  return {
    circles: [...feedResults, ...uploadResults]
      .filter((item) => {
        if (!query) {
          return true;
        }

        return normalize(
          `${item.title} ${item.subtitle} ${item.badge}`,
        ).includes(query);
      })
      .slice(0, 8),
  };
}

function buildFeedResults(items: FeedItem[]) {
  return items.map(
    (item) =>
      ({
        actionLabel: 'Watch',
        badge: 'Feed',
        href: '/',
        id: item.id,
        imageUrl: item.posterUrl,
        source: 'feed',
        subtitle: getFeedResultSubtitle(item),
        title: item.caption?.trim() || `Circle from ${getCreatorName(item)}`,
      }) satisfies LocalSearchCircle,
  );
}

function buildUploadResults(items: UploadStatus[]) {
  return items
    .slice()
    .sort(
      (left, right) =>
        Date.parse(right.updatedAt ?? '') - Date.parse(left.updatedAt ?? ''),
    )
    .map((item) => {
      const label = getUploadStatusLabel(item.status, item.moderationStatus);

      return {
        actionLabel: 'Open',
        badge: item.moderationStatus === 'published' ? 'Published' : 'Upload',
        href: `/upload/${item.uploadId}`,
        id: item.uploadId,
        imageUrl: item.posterUrl,
        source: 'upload',
        subtitle: getSearchResultSubtitle(item),
        title: label,
      } satisfies LocalSearchCircle;
    });
}

function normalize(value?: string | null) {
  return (value ?? '').trim().toLowerCase();
}

function getCreatorName(item: FeedItem) {
  return item.creator.displayName?.trim() || 'Circle';
}

function getFeedResultSubtitle(item: FeedItem) {
  const creatorName = getCreatorName(item);

  return `${creatorName} - ${item.durationSeconds}s - Local feed item`;
}

function getSearchResultSubtitle(item: UploadStatus) {
  if (item.status === 'failed') {
    return 'Saved draft can be sent again after you retry.';
  }

  if (item.status !== 'ready') {
    return 'Circle is still uploading or processing for this session.';
  }

  if (item.moderationStatus === 'published') {
    return 'Your circle is live in the feed.';
  }

  if (item.moderationStatus === 'rejected') {
    return 'This circle was rejected and stays visible only to you.';
  }

  return 'Visible to you while review finishes.';
}
