/**
 * Archived projects are read-only for everyone except system admins.
 * A permission is "read" when it only lets you look (`*.view`); anything else changes data.
 */
export const isReadPermission = (code: string) => code.endsWith('.view');

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * True when a request would change an archived project. Reads that happen to need a write
 * permission (e.g. listing trash with task.delete) stay allowed, and so do POST routes that
 * only need view permissions (AI summary, leaving the project).
 */
export function blockedByArchive(method: string, requiredPermissions: string[]): boolean {
  return (
    !SAFE_METHODS.has(method.toUpperCase()) &&
    requiredPermissions.some((code) => !isReadPermission(code))
  );
}

/** What a non-admin may still do in an archived project: the view permissions they already have. */
export const archivedPermissions = (codes: string[]) => codes.filter(isReadPermission);
