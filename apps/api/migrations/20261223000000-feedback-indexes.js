// F1-48: the comments of the archers. The only lookup the app makes is "how many in the last 24
// hours", by archer. Same rule as the other migrations: never edit an applied one, add a new file.

const NAME = 'user_created';

/** @param {import('mongodb').Db} db */
export async function up(db) {
  await db.collection('feedback').createIndex({ userId: 1, createdAt: -1 }, { name: NAME });
}

/** @param {import('mongodb').Db} db */
export async function down(db) {
  await db.collection('feedback').dropIndex(NAME);
}
