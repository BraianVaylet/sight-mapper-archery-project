import { v7 as uuidv7 } from 'uuid';
import type { Attack } from '../helpers/isolation.js';

/** Archer B against the comments of archer A (nothing reads them back but the export). */
export const feedbackAttacks: Attack[] = [
  {
    route: 'POST /api/v1/feedback',
    async run({ call, userA, userB }) {
      const marker = `comment-for-${uuidv7()}`;
      // B names A as the owner in the body.
      const answer = await call(userB, 'POST', '/api/v1/feedback', {
        body: { id: uuidv7(), message: marker, appVersion: '1.0.0', userId: userA },
        headers: { 'idempotency-key': uuidv7() },
      });
      if (answer.status !== 201) return `B could not send their own comment (${answer.status})`;
      const ofA = await (await call(userA, 'GET', '/api/v1/me/export')).text();
      if (ofA.includes(marker)) return "B wrote a comment in A's name";
      const ofB = await (await call(userB, 'GET', '/api/v1/me/export')).text();
      return ofB.includes(marker) ? null : "B's own comment is not in B's export";
    },
  },
];
