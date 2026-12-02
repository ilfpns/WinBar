import { DAY, SNAP, mod } from './time';
import { type Gone, cleanGone } from '../storage/gone';

export const CATEGORIES = {
  work: 'Work',
  study: 'Study',
  school: 'School',
  project: 'Project',
  meeting: 'Meeting',
  meal: 'Meal',
  health: 'Health',
  reading: 'Reading',
  hobby: 'Hobby',
  social: 'Social',
  rest: 'Rest',
  personal: 'Personal',
  commute: 'Commute',
  chores: 'Chores',
  sleep: 'Sleep',
  etc: 'Other',
} as const;

export type Category = keyof typeof CATEGORIES;
export const CATEGORY_KEYS = Object.keys(CATEGORIES) as Category[];

export interface Block {
  id: string;
  title: string;
  cat: Category;
  /** Minute of day the block starts at. */
  start: number;
  /** Length in minutes; a block may wrap past midnight. */
  dur: number;
  /** Checked off as a finished task. */
  done: boolean;
  /** Started but not finished ("In progress"). Absent: not started yet. Ignored once done. */
  doing?: boolean;
  /** More about the task, written in the editor (a dot by its name says there is some). */
  note?: string;
  /** When the task last changed on any device (stamped by setState), for merging Today between devices. */
  u?: number;
  /** Put on Today by Haru itself (a day's plan, the school's lessons or meals) and not changed by hand since.
   *  Dropped as soon as the task is changed by hand. */
  auto?: AutoSource;
}

export type AutoSource = 'plan' | 'school' | 'meal';

/**
 * The id of a task Haru puts on a day by itself: the same on every device. Each device fills Today on opening —
 * before sign-in, so before the sync can tell it another device already did — and with ids of their own the two
 * fills would both stay when the copies are merged: every lesson twice. With this id they are one task.
 */
export function autoId(source: AutoSource, date: string, b: Pick<Block, 'start' | 'title'>): string {
  let h = 0;
  for (const ch of b.title) h = (Math.imul(h, 31) + ch.codePointAt(0)!) >>> 0;
  return `${source}-${date}-${b.start}-${h.toString(36)}`;
}

/**
 * Two devices' copies of Today merged can overlap (each filled the day by itself before they met), which the app
 * never allows on its own. Settles it without losing anything someone did:
 *  - the same task twice (title, category, time): one is kept — the one checked off or with a note, else the newer;
 *  - a task Haru put there by itself and nobody touched (not started, no note) gives way to an overlapping one
 *    that ranks higher: your own tasks, then a day's plan, then lessons and meals. A lesson or meal from before
 *    the `auto` mark counts as Haru's when it sits at exactly the same time as the other task.
 * Anything else that overlaps is left as it is. Returns the tasks kept and the ones dropped.
 */
export function settleOverlaps(blocks: readonly Block[]): { list: Block[]; dropped: Block[] } {
  const untouched = (b: Block) => !b.done && !b.doing && !b.note;
  const sameSpan = (a: Block, b: Block) => a.start === b.start && a.dur === b.dur;
  const weight = (b: Block) => (b.done ? 4 : b.doing ? 2 : 0) + (b.note ? 1 : 0);
  const rank = (x: Block, other: Block) => {
    if (x.auto) return x.auto === 'plan' ? 1 : 0;
    // lessons and meals put on Today before v2.03 carry no mark
    if ((x.cat === 'school' || x.cat === 'meal') && untouched(x) && sameSpan(x, other)) return 0;
    return 2;
  };
  const dropped = new Set<Block>();
  for (let i = 0; i < blocks.length; i++) {
    for (let j = i + 1; j < blocks.length; j++) {
      const a = blocks[i]!;
      const b = blocks[j]!;
      if (dropped.has(a) || dropped.has(b)) continue;
      if (!(mod(a.start - b.start) < b.dur || mod(b.start - a.start) < a.dur)) continue;
      if (a.title === b.title && a.cat === b.cat && sameSpan(a, b)) {
        const [keep, lose] = weight(a) !== weight(b) ? (weight(a) > weight(b) ? [a, b] : [b, a]) : (Number(a.u) || 0) >= (Number(b.u) || 0) ? [a, b] : [b, a];
        // two different notes: both are someone's writing, both stay
        if (!lose.note || lose.note === keep.note) dropped.add(lose);
        continue;
      }
      const ra = rank(a, b);
      const rb = rank(b, a);
      if (ra === rb) continue;
      const lose = ra < rb ? a : b;
      if (untouched(lose)) dropped.add(lose);
    }
  }
  return { list: blocks.filter((b) => !dropped.has(b)), dropped: [...dropped] };
}

/** A block being created (id null) or edited. */
export type Draft = Omit<Block, 'id'> & { id: string | null };

/** Where a task stands: not started yet, in progress, or done. New tasks start as `yet`. */
export type Status = 'yet' | 'doing' | 'done';
export const STATUSES: Status[] = ['yet', 'doing', 'done'];
export const STATUS_LABEL: Record<Status, string> = { yet: 'Yet', doing: 'In progress', done: 'Done' };
export const statusOf = (b: Pick<Block, 'done' | 'doing'>): Status => (b.done ? 'done' : b.doing ? 'doing' : 'yet');
/** The task (or draft) put in `status`. The `doing` key is left out unless set: the cloud copy takes no undefined fields. */
export function withStatus<T extends Pick<Block, 'done' | 'doing'>>(b: T, status: Status): T {
  const { doing: _, ...rest } = b;
  return (status === 'doing' ? { ...rest, done: false, doing: true } : { ...rest, done: status === 'done' }) as T;
}

/**
 * Day progress in minutes: how much of the 24h day is planned, and how much of that is done.
 * Progress is measured against the whole day, so a full, fully-done day is 100%.
 */
export function progressOf(blocks: readonly Block[]): { done: number; planned: number } {
  const sum = (bs: readonly Block[]) => bs.reduce((m, b) => m + b.dur, 0);
  return { done: sum(blocks.filter((b) => b.done)), planned: sum(blocks) };
}

export const labelOf = (b: Pick<Block, 'title' | 'cat'>): string => b.title || CATEGORIES[b.cat];
export const contains = (b: Pick<Block, 'start' | 'dur'>, m: number): boolean => mod(m - b.start) < b.dur;

/**
 * Minutes of `b` gone by at `now`, in a day that begins at `dayStart` (the New day time; 0: midnight): all of a
 * task that ended earlier that day, the elapsed part of the running one, none of one still ahead. A task before
 * the day's start on the clock (00:15 with a 01:30 start) belongs to the day's end, so it is still ahead; one across
 * it belongs to the side holding most of it: 01:14–03:29 with a 01:20 start begins the day, gone once it ended.
 */
export function passedOf(b: Pick<Block, 'start' | 'dur'>, now: number, dayStart = 0): number {
  if (contains(b, now)) return mod(now - b.start);
  let at = mod(b.start - dayStart);
  if (at + b.dur - DAY > DAY - at) at -= DAY;
  return at + b.dur <= mod(now - dayStart) ? b.dur : 0;
}

export function blockAt(blocks: readonly Block[], m: number, excludeId?: string | null): Block | undefined {
  return blocks.find((b) => b.id !== excludeId && contains(b, m));
}

export function overlaps(blocks: readonly Block[], c: Draft): boolean {
  return blocks.some((b) => b.id !== c.id && (mod(c.start - b.start) < b.dur || mod(b.start - c.start) < c.dur));
}

/**
 * The tasks a draft runs into give way: one it reaches into from the front loses its start, one it reaches into
 * from the back loses its end (each keeps the rest). `hit`: a task it would cover whole (or all but a sliver
 * under SNAP), or cut in two — those don't give way.
 */
export function makeRoom(blocks: readonly Block[], d: Draft): { list: Block[]; hit: Block | null } {
  let hit: Block | null = null;
  const list = blocks.map((b) => {
    if (b.id === d.id || hit) return b;
    const into = mod(b.start - d.start); // how far into the draft the task begins
    const from = mod(d.start - b.start); // how far into the task the draft begins
    if (into < d.dur) {
      // the draft's end runs into it: what's left starts where the draft ends
      const dur = b.dur - (d.dur - into);
      if (dur < SNAP) hit = b;
      return dur < SNAP ? b : { ...b, start: mod(d.start + d.dur), dur };
    }
    if (from < b.dur) {
      // the draft starts inside it: it ends there (a draft that also ends inside it would cut it in two)
      if (from + d.dur < b.dur || from < SNAP) {
        hit = b;
        return b;
      }
      return { ...b, dur: from };
    }
    return b;
  });
  return { list, hit };
}

/** Free minutes clockwise (fwd) and counter-clockwise (back) from `m` before hitting another block. */
export function freeAround(blocks: readonly Block[], m: number, excludeId?: string | null): { fwd: number; back: number } {
  const others = blocks.filter((b) => b.id !== excludeId);
  let fwd = DAY;
  let back = DAY;
  for (const b of others) {
    fwd = Math.min(fwd, mod(b.start - m));
    back = Math.min(back, mod(m - (b.start + b.dur)));
  }
  if (others.some((b) => contains(b, m + 0.01))) fwd = 0;
  if (others.some((b) => contains(b, m - 0.01))) back = 0;
  return { fwd, back };
}

/** Tasks touching the arc `range` (used to sweep-select on the dial). */
export function blocksInRange(blocks: readonly Block[], range: { start: number; dur: number }): Block[] {
  const r = { ...range, dur: Math.max(range.dur, 0.01) };
  return blocks.filter((b) => mod(b.start - r.start) < r.dur || mod(r.start - b.start) < b.dur);
}

/** First free slot (up to an hour) at or after `from`, scanning the day in SNAP steps. */
export function firstFreeSlot(blocks: readonly Block[], from: number): { start: number; dur: number } | null {
  for (let i = 0; i < DAY; i += SNAP) {
    const m = mod(from + i);
    if (blockAt(blocks, m)) continue;
    const { fwd } = freeAround(blocks, m);
    if (fwd >= SNAP) return { start: m, dur: Math.min(60, fwd) };
  }
  return null;
}

export const newId = (): string => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/** A filled-in example day (kept for tests and demos; no longer offered in the UI). */
export function sampleDay(): Block[] {
  const t = (h: number, m = 0) => h * 60 + m;
  const day: Omit<Block, 'id' | 'done'>[] = [
    { title: 'Sleep', cat: 'sleep', start: t(23), dur: 8 * 60 },
    { title: 'Morning routine', cat: 'personal', start: t(7), dur: 60 },
    { title: 'Commute', cat: 'etc', start: t(8), dur: 60 },
    { title: 'Deep work', cat: 'work', start: t(9), dur: 180 },
    { title: 'Lunch', cat: 'personal', start: t(12), dur: 60 },
    { title: 'Meetings', cat: 'work', start: t(13), dur: 300 },
    { title: 'Workout', cat: 'health', start: t(19), dur: 60 },
    { title: 'Study', cat: 'study', start: t(20, 30), dur: 90 },
  ];
  return day.map((b) => ({ ...b, id: newId(), done: false }));
}

// ---------- persistence

const STORE_KEY = 'haru:timetable:v1';

/**
 * A category this version knows, or Other: a task from a newer Haru (with a category added since) is kept, never
 * dropped as broken — it shows as Other here until this device updates.
 */
export const knownCat = (c: unknown): Category => (typeof c === 'string' && c in CATEGORIES ? (c as Category) : 'etc');

export function isBlock(v: unknown): v is Block {
  if (typeof v !== 'object' || v === null) return false;
  const b = v as Record<string, unknown>;
  if (!(typeof b.id === 'string' && typeof b.title === 'string' && typeof b.cat === 'string' && typeof b.start === 'number' && typeof b.dur === 'number')) return false;
  b.cat = knownCat(b.cat);
  return true;
}

export function loadBlocks(): Block[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(STORE_KEY) ?? '[]');
    // blocks saved before `done` existed load as not done
    return Array.isArray(raw) ? raw.filter(isBlock).map((b) => ({ ...b, done: b.done === true })) : [];
  } catch {
    return [];
  }
}

/** Whether this browser holds a timetable at all — an empty one (a new day, Clear all) counts. */
export function blocksStored(): boolean {
  try {
    return localStorage.getItem(STORE_KEY) !== null;
  } catch {
    return false;
  }
}

const GONE_KEY = 'haru:timetable:gone';
/** Tasks deleted from Today and when (by id): with the stamps, how two devices' copies of Today are merged. */
export function blocksGone(): Gone {
  try {
    return cleanGone(JSON.parse(localStorage.getItem(GONE_KEY) ?? '{}'));
  } catch {
    return {};
  }
}
export function setBlocksGone(g: Gone): void {
  try {
    localStorage.setItem(GONE_KEY, JSON.stringify(g));
  } catch {
    // for this visit only
  }
}
/** Whether two tasks are the same apart from their stamp. */
export const sameTask = (a: Block, b: Block): boolean => {
  const { u: _a, ...x } = a;
  const { u: _b, ...y } = b;
  return JSON.stringify(x) === JSON.stringify(y);
};

const STAMP_KEY = 'haru:timetable:updated';
/** When Today's timetable last changed on this device (0 if never recorded). */
export const blocksUpdated = (): number => Number(localStorage.getItem(STAMP_KEY) ?? 0) || 0;
export function stampBlocks(t: number): void {
  try {
    localStorage.setItem(STAMP_KEY, String(t));
  } catch {
    // ignore
  }
}

export function saveBlocks(blocks: readonly Block[]): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(blocks));
  } catch {
    // storage unavailable (private mode etc.) — keep working in memory
  }
}
