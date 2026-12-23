import type { Model } from 'mongoose';
import { createBusinessSchema } from '../../../core/db/base-schema.js';
import type { DbConnection } from '../../../core/db/connection.js';
import { readAllOf } from '../../../core/db/export.js';
import { fromDate, toDate } from '../../../core/db/temporal.js';
import { rethrowDuplicateId } from '../../../core/db/versioned.js';
import type { ExportSource } from '../application/export-data.js';
import type { FeedbackRepositories } from '../domain/feedback.js';

const COLLECTION = 'feedback';

const schema = createBusinessSchema(
  {
    message: { type: String, required: true },
    appVersion: { type: String, required: true },
  },
  { collection: COLLECTION },
);

type Row = {
  _id: string;
  userId: string;
  message: string;
  appVersion: string;
  createdAt: Date;
  updatedAt: Date;
};

/** Every query carries the user id fixed here; the isolation plugin refuses one that does not. */
export function createFeedbackRepositories(connection: DbConnection): FeedbackRepositories {
  const Comments = connection.model('Feedback', schema) as unknown as Model<Row>;
  return {
    forUser(userId) {
      return {
        async sentSince(since, limit) {
          const rows = await Comments.find({ userId, createdAt: { $gt: toDate(since) } })
            .sort({ createdAt: -1 })
            .limit(limit)
            .select({ createdAt: 1 })
            .lean<Row[]>();
          return rows.map((row) => fromDate(row.createdAt));
        },
        async insert(feedback) {
          const at = toDate(feedback.createdAt);
          try {
            await Comments.create({
              _id: feedback.id,
              userId,
              message: feedback.message,
              appVersion: feedback.appVersion,
              createdAt: at,
              updatedAt: at,
            });
          } catch (error) {
            rethrowDuplicateId(error, 'feedback');
          }
        },
      };
    },
  };
}

/** The comments of the archer, for the download of their data (RF-ACC-05). */
export const createFeedbackExport =
  (connection: DbConnection): ExportSource =>
  async (userId) => ({ feedback: await readAllOf(connection, COLLECTION, userId) });
