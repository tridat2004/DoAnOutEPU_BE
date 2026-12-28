const DONE_NAMES = new Set([
  'done',
  'completed',
  'complete',
  'closed',
  'finished',
  'xong',
  'hoàn thành',
  'hoan thanh',
]);

/** Whether a new column with this name holds finished work. Stored as `task_statuses.is_done` from then on. */
export const isDoneName = (name: string) =>
  DONE_NAMES.has(name.normalize('NFC').trim().toLowerCase());
