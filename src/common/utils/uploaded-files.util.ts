import { unlink } from 'fs/promises';
import { join } from 'path';

/** Deletes files from disk; one that is already gone is fine. */
export const removeFiles = (paths: string[]) =>
  Promise.all(paths.map((path) => unlink(path).catch(() => undefined)));

/** `fileUrl` is what the database stores, e.g. `/uploads/task-comments/<name>`. */
export const removeStoredFiles = (fileUrls: string[]) =>
  removeFiles(
    fileUrls
      .filter((url) => url.startsWith('/uploads/'))
      .map((url) => join(process.cwd(), url.replace(/^\//, ''))),
  );
