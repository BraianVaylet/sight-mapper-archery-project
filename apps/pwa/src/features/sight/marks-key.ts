/** The cached marks of one (setup, arrow set) pair, as the server last said them. */
export const marksKey = (setupId: string, arrowSetId: string) =>
  ['marks', setupId, arrowSetId] as const;
