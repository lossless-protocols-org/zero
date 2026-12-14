/** The major number of an app version ("2.8.0" → 2), or null for anything that does not start with one. */
export const majorOf = (version: string | null): number | null => {
  const major = /^(\d+)\./.exec(version ?? '')?.[1];
  return major === undefined ? null : Number(major);
};

/** The release that introduced zero Pro. */
export const PRO_MAJOR = 3;

/**
 * Whether this install used zero before Pro: the version it first ran is below 3 (pricing round
 * 3, ruling 4: they also read a thank-you line). Unknown or unreadable is not.
 */
export const usedZeroBeforePro = (firstSeenVersion: string | null): boolean => {
  const major = majorOf(firstSeenVersion);
  return major !== null && major < PRO_MAJOR;
};
