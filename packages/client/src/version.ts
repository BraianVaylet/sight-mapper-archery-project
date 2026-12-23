const parts = (version: string): number[] | undefined => {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:\+.*)?$/.exec(version);
  return match === null ? undefined : match.slice(1).map(Number);
};

/**
 * Whether an app is older than the oldest one the API still takes marks from (ADR-003). What is
 * after a `+` is only the commit it was built from. A version nobody can read blocks nobody.
 */
export function isOlder(version: string, minimum: string): boolean {
  const mine = parts(version);
  const wanted = parts(minimum);
  if (mine === undefined || wanted === undefined) return false;
  const different = mine.findIndex((part, index) => part !== wanted[index]);
  return different !== -1 && (mine[different] ?? 0) < (wanted[different] ?? 0);
}
