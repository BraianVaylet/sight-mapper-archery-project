#!/usr/bin/env node
// Did the backup come back whole? (F0-20). Compares two databases, collection by collection: how
// many documents and which indexes. Read-only on both. Exit 1 on any difference.
//
//   SOURCE_URI='mongodb+srv://…' RESTORED_URI='mongodb+srv://…' node scripts/check-restore.mjs

import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** What makes two indexes the same: the version and namespace the server adds do not count. */
const RULES = ['unique', 'sparse', 'partialFilterExpression', 'expireAfterSeconds', 'collation'];

/** An index as one line of text, comparable. The order of its keys is part of what it is. */
export function indexText(index) {
  const rules = RULES.filter((rule) => index[rule] !== undefined && index[rule] !== false).map(
    (rule) => [rule, index[rule]],
  );
  return JSON.stringify([index.name, Object.entries(index.key), rules]);
}

/**
 * The comparison from plain snapshots, `{ [collection]: { count, indexes } }`. Pure, so it is
 * tested without a database. MongoDB empties the collections with a TTL index by itself: their
 * count is shown but is not a difference.
 */
export function compare(source, restored) {
  const names = [...new Set([...Object.keys(source), ...Object.keys(restored)])].sort();
  const lines = [];
  let same = true;
  for (const name of names) {
    const before = source[name];
    const after = restored[name];
    if (before === undefined || after === undefined) {
      same = false;
      lines.push(`DISTINTO  ${name}: ${before === undefined ? 'sobra' : 'falta'} en la restaurada`);
      continue;
    }
    const expires = before.indexes.some((index) => index.expireAfterSeconds !== undefined);
    const problems = [];
    if (before.count !== after.count && !expires) problems.push('conteo');
    const wanted = before.indexes.map(indexText).sort();
    const found = after.indexes.map(indexText).sort();
    if (JSON.stringify(wanted) !== JSON.stringify(found)) problems.push('indices');
    if (problems.length > 0) same = false;
    const note = problems.length > 0 ? ` (${problems.join(', ')})` : expires ? ' (vence sola)' : '';
    lines.push(
      `${problems.length > 0 ? 'DISTINTO' : 'igual   '}  ${name}: ${before.count} -> ${after.count}${note}`,
    );
  }
  // Two empty databases are equal and prove nothing.
  const documents = Object.values(source).reduce((total, { count }) => total + count, 0);
  if (documents === 0) {
    same = false;
    lines.push('DISTINTO  la base de origen no tiene documentos: no hay nada que comprobar');
  }
  return { same, text: lines.join('\n') };
}

async function snapshot(MongoClient, uri) {
  const client = new MongoClient(uri);
  await client.connect();
  try {
    const db = client.db();
    const collections = await db.listCollections({ type: 'collection' }).toArray();
    const entries = await Promise.all(
      collections
        .filter(({ name }) => !name.startsWith('system.'))
        .map(async ({ name }) => {
          const collection = db.collection(name);
          const [count, indexes] = await Promise.all([
            collection.countDocuments(),
            collection.indexes(),
          ]);
          return [name, { count, indexes }];
        }),
    );
    return Object.fromEntries(entries);
  } finally {
    await client.close();
  }
}

async function main() {
  const { SOURCE_URI, RESTORED_URI } = process.env;
  if (!SOURCE_URI || !RESTORED_URI) {
    process.stderr.write('usage: SOURCE_URI=… RESTORED_URI=… node scripts/check-restore.mjs\n');
    return 2;
  }
  if (SOURCE_URI === RESTORED_URI) {
    process.stderr.write('SOURCE_URI and RESTORED_URI are the same database\n');
    return 2;
  }
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const { MongoClient } = createRequire(join(root, 'apps', 'api', 'package.json'))('mongodb');
  const source = await snapshot(MongoClient, SOURCE_URI);
  const { same, text } = compare(source, await snapshot(MongoClient, RESTORED_URI));
  process.stdout.write(
    `${text}\n\n${same ? 'La copia volvio entera.' : 'La copia NO coincide.'}\n`,
  );
  return same ? 0 : 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  // exitCode, not exit(): on Windows, exiting while the driver closes its sockets crashes Node.
  main().then(
    (code) => {
      process.exitCode = code;
    },
    (error) => {
      process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
      process.exitCode = 1;
    },
  );
}
