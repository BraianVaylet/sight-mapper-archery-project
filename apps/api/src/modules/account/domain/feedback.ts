import type { Temporal } from '@js-temporal/polyfill';

/** A comment for the author of the app (RF-ACC-08). Written once: nothing edits it. */
export type Feedback = {
  readonly id: string;
  readonly message: string;
  readonly appVersion: string;
  readonly createdAt: Temporal.Instant;
};

export type FeedbackRepository = {
  /** When the latest comments after `since` were sent, newest first, up to `limit`. */
  sentSince(since: Temporal.Instant, limit: number): Promise<readonly Temporal.Instant[]>;
  insert(feedback: Feedback): Promise<void>;
};

export type FeedbackRepositories = { forUser(userId: string): FeedbackRepository };
