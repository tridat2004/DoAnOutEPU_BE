type DatabaseError = { code?: string; detail?: string };

/** True when a save lost a race for a unique value that was still free when it was checked. */
export function isUniqueViolation(error: unknown) {
  return (error as DatabaseError | null)?.code === '23505';
}

/** True when the value that was already taken belongs to this column. */
export function isDuplicateOf(error: unknown, column: string) {
  return (
    isUniqueViolation(error) && !!(error as DatabaseError).detail?.startsWith(`Key (${column})=`)
  );
}
