#!/usr/bin/env node
// The comments the archers sent from the app (F1-48, RF-ACC-08), oldest first. Read-only. It prints
// the date, the version and the text: never who wrote it, because the output gets pasted around.
//
//   MONGODB_URI='mongodb+srv://…' node scripts/feedback.mjs [--since 2027-01-01]

import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/**
 * A comment is text somebody else wrote: without its control characters it cannot move the cursor,
 * change colours or rewrite what the terminal already shows. Line breaks stay.
 */
export function printable(text) {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/\t/g, ' ')
    .replace(/(?!\n)[\p{Cc}\p{Cf}\u2028\u2029]/gu, '');
}

/** The report from plain rows (`Date` instants). Pure, so it is tested without a database. */
export function report(rows) {
  if (rows.length === 0) return 'Sin comentarios.';
  const blocks = [...rows]
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    .map(({ createdAt, appVersion, message }) => {
      const when = createdAt.toISOString().slice(0, 16).replace('T', ' ');
      const body = printable(message)
        .split('\n')
        .map((line) => `  ${line}`.trimEnd())
        .join('\n');
      return `${when} UTC · v${printable(appVersion)}\n${body}`;
    });
  return `${blocks.join('\n\n')}\n\nComentarios: ${rows.length}`;
}

async function readRows(uri, since) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const { MongoClient } = createRequire(join(root, 'apps', 'api', 'package.json'))('mongodb');
  const client = new MongoClient(uri, { readPreference: 'secondaryPreferred' });
  await client.connect();
  try {
    return await client
      .db()
      .collection('feedback')
      .find(since === undefined ? {} : { createdAt: { $gte: since } }, {
        projection: { _id: 0, createdAt: 1, appVersion: 1, message: 1 },
      })
      .toArray();
  } finally {
    await client.close();
  }
}

async function main(argv) {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    process.stderr.write('usage: MONGODB_URI=… node scripts/feedback.mjs [--since YYYY-MM-DD]\n');
    return 2;
  }
  const at = argv.indexOf('--since');
  const since = at === -1 ? undefined : new Date(`${argv[at + 1]}T00:00:00Z`);
  if (since !== undefined && Number.isNaN(since.getTime())) {
    process.stderr.write('--since takes a date: YYYY-MM-DD\n');
    return 2;
  }
  process.stdout.write(`${report(await readRows(uri, since))}\n`);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  // exitCode, not exit(): on Windows, exiting while the driver closes its sockets crashes Node.
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (error) => {
      process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
      process.exitCode = 1;
    },
  );
}
