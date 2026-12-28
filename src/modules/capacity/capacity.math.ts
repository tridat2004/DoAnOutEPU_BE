export type ScheduledWork = {
  startDate?: string | null;
  dueDate?: string | null;
  remainingHours?: number | null;
  estimatedHours?: number | null;
};
const DAY = 86400000;
export const todayInVietnam = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
const round = (v: number) => Math.round(v * 100) / 100;
export function isDate(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}
export function weekdays(start: string, end: string): string[] {
  if (
    !isDate(start) ||
    !isDate(end) ||
    end < start ||
    Date.parse(end) - Date.parse(start) > 366 * DAY
  )
    return [];
  const days: string[] = [];
  for (let at = Date.parse(start); at <= Date.parse(end); at += DAY) {
    const date = new Date(at);
    if (date.getUTCDay() !== 0 && date.getUTCDay() !== 6)
      days.push(date.toISOString().slice(0, 10));
  }
  return days;
}
function nextWeekday(date: string) {
  let at = Date.parse(date);
  while ([0, 6].includes(new Date(at).getUTCDay())) at += DAY;
  return new Date(at).toISOString().slice(0, 10);
}
export function allocation(work: ScheduledWork, today = todayInVietnam()) {
  const effort = work.remainingHours ?? work.estimatedHours;
  if (effort === 0) return { days: [] as string[], hours: 0, known: true };
  if (
    !isDate(work.startDate) ||
    !isDate(work.dueDate) ||
    work.dueDate < work.startDate ||
    effort == null ||
    !Number.isFinite(effort) ||
    effort < 0
  )
    return { days: [] as string[], hours: 0, known: false };
  const start = work.startDate < today ? today : work.startDate;
  const end = work.dueDate < today ? nextWeekday(today) : work.dueDate;
  const days = weekdays(start, end);
  return { days, hours: days.length ? effort / days.length : 0, known: days.length > 0 };
}
export function forecast(
  weeklyHours: number,
  work: ScheduledWork[],
  start: string | null | undefined,
  end: string | null | undefined,
  incoming?: ScheduledWork,
  today = todayInVietnam(),
) {
  const base = {
    status: 'unknown' as 'known' | 'partial' | 'unknown',
    startDate: start ?? null,
    endDate: end ?? null,
    weeklyHours,
    capacityHours: 0,
    allocatedHours: 0,
    proposedHours: 0,
    availableHours: 0,
    overloadHours: 0,
    overbookedDays: 0,
    overlappingTasks: 0,
    unknownTasks: 0,
    peakDailyHours: 0,
  };
  if (!isDate(start) || !isDate(end) || end < start) return base;
  const days = weekdays(start < today ? today : start, end < today ? nextWeekday(today) : end);
  if (!days.length) return base;
  const slots = new Map(days.map((d) => [d, 0]));
  let unknown = 0,
    overlaps = 0;
  for (const task of work) {
    const a = allocation(task, today);
    if (!a.known) {
      if (
        !isDate(task.startDate) ||
        !isDate(task.dueDate) ||
        (task.startDate <= days.at(-1)! && (task.dueDate >= days[0] || task.dueDate < today))
      )
        unknown++;
      continue;
    }
    let hit = false;
    for (const d of a.days)
      if (slots.has(d)) {
        slots.set(d, slots.get(d)! + a.hours);
        hit = true;
      }
    if (hit && a.hours > 0) overlaps++;
  }
  const proposed = incoming ? allocation(incoming, today) : { days: [], hours: 0, known: true };
  const capacityPerDay = weeklyHours / 5;
  let allocated = 0,
    added = 0,
    excess = 0,
    overDays = 0,
    peak = 0;
  for (const [d, hours] of slots) {
    const extra = proposed.days.includes(d) ? proposed.hours : 0;
    allocated += hours;
    added += extra;
    peak = Math.max(peak, hours + extra);
    const overload = Math.max(0, hours + extra - capacityPerDay);
    excess += overload;
    if (overload > 1e-8) overDays++;
  }
  return {
    ...base,
    status: !proposed.known ? 'unknown' : unknown ? 'partial' : 'known',
    capacityHours: round(days.length * capacityPerDay),
    allocatedHours: round(allocated),
    proposedHours: round(added),
    // Sum spare time per day, so an overloaded day cannot cancel out free time on other days.
    availableHours: round(
      [...slots.values()].reduce((sum, h) => sum + Math.max(0, capacityPerDay - h), 0),
    ),
    overloadHours: round(excess),
    overbookedDays: overDays,
    overlappingTasks: overlaps,
    unknownTasks: unknown,
    peakDailyHours: round(peak),
  };
}
export type CapacityForecast = ReturnType<typeof forecast>;
/** Existing hours per working day in [start,end] (missing/unknown schedules contribute nothing). */
export function dailyLoad(
  work: ScheduledWork[],
  start: string,
  end: string,
  today = todayInVietnam(),
): Record<string, number> {
  const days = weekdays(start < today ? today : start, end < today ? nextWeekday(today) : end);
  const slots: Record<string, number> = Object.fromEntries(days.map((d) => [d, 0]));
  for (const task of work) {
    const a = allocation(task, today);
    for (const d of a.days) if (d in slots) slots[d] = round(slots[d] + a.hours);
  }
  return slots;
}
