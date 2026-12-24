/** `%keyword%` for LIKE/ILIKE, with the wildcards inside the keyword taken literally. */
export const containsPattern = (keyword: string) =>
  `%${keyword.trim().replace(/[\\%_]/g, '\\$&')}%`;
