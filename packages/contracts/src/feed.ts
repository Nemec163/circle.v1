import { z } from 'zod';

import { UploadModerationStatusSchema } from './upload.js';

export const FeedItemSchema = z.object({
  id: z.uuid(),
  playbackId: z.string().min(1),
  playbackUrl: z.url(),
  fallbackPlaybackUrl: z.url().nullable().optional(),
  posterUrl: z.url().nullable(),
  caption: z.string().trim().min(1).nullable(),
  durationSeconds: z.int().positive(),
  creator: z.object({
    id: z.uuid(),
    displayName: z.string().trim().min(1).nullable(),
  }),
  publishedAt: z.iso.datetime(),
  viewerContext: z
    .object({
      moderationStatus: UploadModerationStatusSchema,
      relation: z.enum(['own_upload']),
      uploadId: z.uuid(),
    })
    .nullable()
    .optional(),
});

export const FeedResponseSchema = z.object({
  item: FeedItemSchema.nullable(),
  emptyReason: z.enum(['inventory_empty', 'session_exhausted']).nullable(),
});

export const FeedListResponseSchema = z.object({
  items: z.array(FeedItemSchema),
  emptyReason: z.enum(['inventory_empty']).nullable(),
});

export const HideFeedCreatorResponseSchema = z.object({
  creatorId: z.uuid(),
  hidden: z.literal(true),
});

export type FeedItem = z.infer<typeof FeedItemSchema>;
export type FeedResponse = z.infer<typeof FeedResponseSchema>;
export type FeedListResponse = z.infer<typeof FeedListResponseSchema>;
export type HideFeedCreatorResponse = z.infer<
  typeof HideFeedCreatorResponseSchema
>;
