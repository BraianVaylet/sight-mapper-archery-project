/** What an archer can write about a mark. `note: null` is "no note". */
export type MarkFields = {
  distanceM: number;
  scaleValueMm: number;
  note: string | null;
  measuredAt: string;
};

/** The fields of a mark, or the base windage of a setup: every operation is about some of them. */
export type Values = Partial<MarkFields> & { windageMm?: number | null };

export type OpKind =
  'mark.create' | 'mark.update' | 'mark.delete' | 'mark.restore' | 'setup.windage';

export type OpError = {
  code: string;
  messageKey: string;
  params: Readonly<Record<string, unknown>>;
};

/** One thing the archer did that the server has not confirmed (ADR-014). */
export type OutboxOp = {
  /** Also the `Idempotency-Key`: the same op sent twice counts once. */
  opId: string;
  userId: string;
  kind: OpKind;
  /** The mark, or the setup for a windage. */
  entityId: string;
  setupId: string;
  /** `null` for a windage. With `setupId`, where to read the server's copy of the mark. */
  arrowSetId: string | null;
  /** What to send: every field in a create, only the changed ones in an update, else empty. */
  body: Values;
  /** Every field as the archer saw it before acting; `null` in a create. Conflicts compare to it. */
  base: Values | null;
  /** The version the archer saw. `null` while an op ahead of this one has not been confirmed. */
  baseVersion: number | null;
  createdAt: string;
  status: 'pending' | 'sending' | 'blocked';
  /** Above 0 the server may already have it: it is never folded with another. */
  attempts: number;
  /** Why the server refused it, when `blocked`. */
  error?: OpError;
  /** What the server had instead, when that is the reason. */
  server?: { version: number; values: Values };
};

/** What the caller says; the queue adds the rest. */
export type NewOp = Pick<
  OutboxOp,
  'kind' | 'entityId' | 'setupId' | 'arrowSetId' | 'body' | 'base' | 'baseVersion'
>;

export type SendResult =
  /** The server has it. `version` is the one it left, when there is something left. */
  | { kind: 'applied'; version?: number | undefined }
  /** The server moved on, but not in what this op changes: send it again on top of `version`. */
  | { kind: 'rebase'; version: number }
  | { kind: 'retry' }
  | { kind: 'blocked'; error: OpError; server?: { version: number; values: Values } | undefined };

/** Keep what the phone has, or what the server has. */
export type Choice = 'mine' | 'theirs';
