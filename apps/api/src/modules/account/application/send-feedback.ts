import { FEEDBACK, type CreateFeedback } from '@sight-mapper/schemas';
import { AppError } from '../../../core/http/errors.js';
import type { FeedbackRepositories } from '../domain/feedback.js';
import type { Clock } from '../domain/profile.js';

const WINDOW_HOURS = 24;

/**
 * `POST /feedback` (HU-ACC-07). Up to `FEEDBACK.perDay` in any 24 hours; past that, the answer says
 * how long until the oldest of them stops counting. The same request sent again never gets here:
 * the idempotency store answers it, so a lost answer does not use up a comment.
 */
export function createSendFeedback(deps: {
  readonly feedback: FeedbackRepositories;
  readonly clock: Clock;
}) {
  return async function sendFeedback(userId: string, input: CreateFeedback): Promise<void> {
    const feedback = deps.feedback.forUser(userId);
    const now = deps.clock.now();
    const sent = await feedback.sentSince(now.subtract({ hours: WINDOW_HOURS }), FEEDBACK.perDay);
    const oldest = sent[FEEDBACK.perDay - 1];
    if (oldest !== undefined) {
      const free = oldest.add({ hours: WINDOW_HOURS });
      const seconds = Math.ceil((free.epochMilliseconds - now.epochMilliseconds) / 1000);
      throw new AppError('SM-CORE-429-001', { retryAfterS: Math.max(1, seconds) });
    }
    await feedback.insert({
      id: input.id,
      message: input.message,
      appVersion: input.appVersion,
      createdAt: now,
    });
  };
}
