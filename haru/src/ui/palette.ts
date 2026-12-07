import { labelOf } from '../timetable/model';
import { allDays, dayOf } from '../timetable/history';
import { allPlans } from '../timetable/plans';
import { openDraft, state } from '../timetable/state';
import { hhmm } from '../timetable/time';
import { openReview } from '../timetable/review';
import { notesStore } from '../calendar/notes';
import { journalStore } from '../journal/journal-store';
import { featureOn, type Feature } from './features';
import { icon, type IconName } from './icons';
import { lang } from './i18n';
import { goTo, type View } from './router';

/**
 * Search everything (⌘K / Ctrl K, or the rail's search button): one box over today's tasks, the days planned
 * ahead, past days, Journal pages and day memos — and commands (go to a page, a new task, the day's review, a
 * theme, Settings). Typing filters as you go; ↑ ↓ pick, Enter opens, Esc closes. With nothing typed it shows the
 * commands. Inside a page's text ⌘K stays the link key (md-editor); the rail button still opens this.
 */
interface Item {
  group: string;
  icon: IconName;
  title: string;
  sub?: string;
  /** Words it is found by besides the title (a page's text, a command's other names). */
  also?: string;
  run: () => void;
}

const ko = () => lang() === 'ko';
const short = (date: string) => new Date(`${date}T00:00`).toLocaleDateString(ko() ? 'ko-KR' : 'en-US', { month: 'short', day: 'numeric' });
const norm = (s: string) => s.toLowerCase().normalize('NFC');

function commands(): Item[] {
  const page = (v: View, name: string, ic: IconName, also = ''): Item => ({
    group: 'Go to', icon: ic, title: name, also: `${v} ${also}`, run: () => goTo(v),
  });
  const theme = (t: string, name: string, ic: IconName): Item => ({
    group: 'Commands', icon: ic, title: `Theme: ${name}`, also: `theme 테마 ${t}`,
    run: () => document.querySelector<HTMLButtonElement>(`[data-theme-pick="${t}"]`)?.click(),
  });
  const pages: Item[] = [
    page('today', 'Today', 'clock', '오늘'),
    page('journal', 'Journal', 'notebook-pen', '일기'),
    page('calendar', 'Calendar', 'calendar', '캘린더 달력'),
    ...([['news', 'News', 'newspaper', '뉴스'], ['words', 'Words', 'languages', '단어'], ['archive', 'Archive', 'archive', '아카이브'],
      ['board', 'Dot board', 'hexagon', '도트 보드'], ['library', 'Library', 'library', '라이브러리']] as const)
      .filter(([v]) => v === 'archive' || featureOn(v as Feature))
      .map(([v, n, i, a]) => page(v, n, i, a)),
  ];
  return [
    { group: 'Commands', icon: 'plus', title: 'New task', also: 'add 할 일 추가 새', run: () => {
      goTo('today');
      document.getElementById('new')?.click();
    } },
    { group: 'Commands', icon: 'notebook-pen', title: 'New journal page', also: '일기 새 페이지', run: () => {
      goTo('journal');
      setTimeout(() => document.querySelector<HTMLButtonElement>('.j-new')?.click(), 60);
    } },
    { group: 'Commands', icon: 'chart-column', title: 'Review the day', also: 'review 하루 돌아보기 리뷰', run: () => void openReview(dayOf(), 'day') },
    { group: 'Commands', icon: 'chart-column', title: 'Review the week', also: 'review 한 주 리뷰', run: () => void openReview(dayOf(), 'week') },
    ...pages,
    { group: 'Commands', icon: 'settings', title: 'Settings', also: '설정 preferences', run: () => document.getElementById('settings-open')?.click() },
    theme('dark', 'Dark', 'moon'),
    theme('light', 'Light', 'sun'),
    theme('neon', 'Neon', 'zap'),
    theme('liquid', 'Liquid', 'droplet'),
    theme('moss', 'Moss', 'leaf'),
    theme('terminal', 'Terminal', 'terminal'),
  ];
}

/** What there is to find, gathered when the box opens (past days come in a moment later). */
function content(past: Item[]): Item[] {
  const today = dayOf();
  const items: Item[] = [];
  for (const b of [...state.blocks].sort((a, c) => a.start - c.start)) {
    items.push({
      group: 'Today', icon: b.done ? 'check' : 'clock', title: labelOf(b), sub: `${hhmm(b.start)}–${hhmm(b.start + b.dur)}`, also: b.note,
      run: () => {
        goTo('today');
        openDraft({ ...b });
      },
    });
  }
  for (const p of allPlans().filter((x) => x.date > today).sort((a, c) => a.date.localeCompare(c.date))) {
    for (const b of p.blocks) {
      items.push({
        group: 'Planned', icon: 'calendar-clock', title: b.title || 'Untitled', sub: `${short(p.date)} · ${hhmm(b.start)}`,
        run: () => openDay(p.date),
      });
    }
  }
  for (const e of [...journalStore.all()].sort((a, c) => c.updated - a.updated)) {
    items.push({
      group: 'Journal', icon: 'file-text', title: e.title || 'Untitled', sub: short(e.date), also: e.body,
      run: () => {
        goTo('journal');
        dispatchEvent(new CustomEvent('haru:open-page', { detail: e.id }));
      },
    });
  }
  for (const n of [...(notesStore()?.all() ?? [])].filter((r) => r.text.trim()).sort((a, c) => c.date.localeCompare(a.date))) {
    const first = n.text.trim().split('\n')[0]!.replace(/^[#>\-*!\s]+/, '');
    items.push({ group: 'Memos', icon: 'sticky-note', title: first || short(n.date), sub: short(n.date), also: n.text, run: () => openDay(n.date) });
  }
  return [...items, ...past];
}

function openDay(date: string): void {
  goTo('calendar');
  // the calendar hears it once it is on screen
  setTimeout(() => dispatchEvent(new CustomEvent('haru:open-day', { detail: date })), 30);
}

/** Every past day's tasks (newest first), each title once per day. */
async function pastItems(): Promise<Item[]> {
  const today = dayOf();
  const days = (await allDays().catch(() => [])).filter((d) => d.date < today).sort((a, b) => b.date.localeCompare(a.date));
  return days.flatMap((d) => {
    const seen = new Set<string>();
    return d.blocks.flatMap((b) => {
      const t = labelOf(b);
      if (seen.has(t)) return [];
      seen.add(t);
      return [{ group: 'Past days', icon: 'history' as IconName, title: t, sub: `${short(d.date)} · ${hhmm(b.start)}`, also: b.note, run: () => openDay(d.date) }];
    });
  });
}

/** Where `q` is in the item, best first: the title's start, a word's start in it, anywhere in it, then the rest. */
function score(it: Item, q: string): number {
  const t = norm(it.title);
  if (t.startsWith(q)) return 0;
  if (t.includes(` ${q}`)) return 1;
  if (t.includes(q)) return 2;
  if (it.sub && norm(it.sub).includes(q)) return 3;
  if (it.also && norm(it.also).includes(q)) return 4;
  return -1;
}

const GROUP_ORDER = ['Commands', 'Go to', 'Today', 'Planned', 'Journal', 'Memos', 'Past days'];
const PER_GROUP = 6;

/**
 * The box is made once and kept (hidden) between uses, and shown as a popover, not a modal dialog: a modal makes the
 * whole rest of the page inert, which has the browser restyle every element of it on opening and again on closing
 * (≈ 30 ms each time on a full Today). A popover sits on top just the same, closes on Esc or a press outside it,
 * and leaves the page alone.
 */
let box: { el: HTMLElement; open: () => void } | null = null;
/** Browsers without popovers (Safari before 17): shown and hidden by hand, Esc and outside presses handled here. */
const native = typeof HTMLElement.prototype.showPopover === 'function';
const isOpen = () => !!box && (native ? box.el.matches(':popover-open') : !box.el.hidden);

export function openPalette(): void {
  box ??= build();
  if (isOpen()) return void box.el.querySelector('input')?.select();
  box.open();
}

function build(): { el: HTMLElement; open: () => void } {
  const d = document.createElement('div');
  d.className = 'modal palette';
  if (native) d.popover = 'auto';
  else d.hidden = true;
  d.setAttribute('role', 'dialog');
  d.setAttribute('aria-label', 'Search');
  d.innerHTML = `
    <div class="modal-card palette-card">
      <label class="palette-q"><span class="palette-ic"></span><input type="text" role="combobox" aria-expanded="true" aria-controls="palette-list" autocomplete="off" spellcheck="false"><kbd>esc</kbd></label>
      <ul class="palette-list" id="palette-list" role="listbox"></ul>
      <p class="palette-foot meta"><span><kbd>↑</kbd><kbd>↓</kbd> pick</span><span><kbd>↵</kbd> open</span><span><kbd>⌘K</kbd> search</span></p>
    </div>`;
  const input = d.querySelector('input')!;
  const list = d.querySelector<HTMLUListElement>('.palette-list')!;
  d.querySelector('.palette-ic')!.append(icon('search'));
  input.placeholder = ko() ? '할 일, 일기, 메모, 명령 검색' : innerWidth < 500 ? 'Search everything' : 'Search tasks, pages, memos, commands';

  let cmds: Item[] = [];
  let past: Item[] = [];
  let pool: Item[] = [];
  let shown: Item[] = [];
  let at = 0;

  const mark = (text: string, q: string): DocumentFragment => {
    const f = document.createDocumentFragment();
    const i = q ? norm(text).indexOf(q) : -1;
    if (i < 0) {
      f.append(text);
      return f;
    }
    f.append(text.slice(0, i), Object.assign(document.createElement('mark'), { textContent: text.slice(i, i + q.length) }), text.slice(i + q.length));
    return f;
  };
  /** The words around where `q` is in a page's text, for a hit that isn't in its title. */
  const around = (text: string | undefined, q: string): string => {
    if (!text || !q) return '';
    const flat = text.replace(/\s+/g, ' ');
    const i = norm(flat).indexOf(q);
    if (i < 0) return '';
    const from = Math.max(0, i - 24);
    return `${from ? '…' : ''}${flat.slice(from, i + q.length + 40).trim()}…`;
  };

  function paint(): void {
    const q = norm(input.value.trim());
    let found: Item[];
    if (!q) found = [...cmds.filter((c) => c.group === 'Commands').slice(0, 4), ...cmds.filter((c) => c.group === 'Go to'), ...pool.filter((p) => p.group === 'Today').slice(0, 4)];
    else {
      const ranked = [...cmds, ...pool].map((it) => ({ it, s: score(it, q) })).filter((x) => x.s >= 0);
      found = GROUP_ORDER.flatMap((g) => ranked.filter((x) => x.it.group === g).sort((a, b) => a.s - b.s).slice(0, PER_GROUP).map((x) => x.it));
    }
    shown = found;
    at = Math.min(at, Math.max(0, shown.length - 1));
    list.replaceChildren();
    if (!shown.length) {
      list.append(Object.assign(document.createElement('li'), { className: 'palette-none', textContent: ko() ? '찾는 게 없어요' : 'Nothing found' }));
      return;
    }
    let group = '';
    shown.forEach((it, i) => {
      if (it.group !== group) {
        group = it.group;
        list.append(Object.assign(document.createElement('li'), { className: 'palette-group', textContent: group, role: 'presentation' }));
      }
      const li = document.createElement('li');
      li.className = 'palette-item';
      li.id = `pal-${i}`;
      li.setAttribute('role', 'option');
      li.dataset.i = String(i);
      const ic = document.createElement('span');
      ic.className = 'palette-item-ic';
      ic.append(icon(it.icon));
      const text = document.createElement('span');
      text.className = 'palette-text';
      const title = document.createElement('span');
      title.className = 'palette-title';
      title.append(mark(it.title, q));
      text.append(title);
      const hit = !norm(it.title).includes(q) ? around(it.also, q) : '';
      if (hit) text.append(Object.assign(document.createElement('span'), { className: 'palette-hit' }));
      if (hit) text.lastElementChild!.append(mark(hit, q));
      li.append(ic, text);
      if (it.sub) li.append(Object.assign(document.createElement('span'), { className: 'palette-sub', textContent: it.sub }));
      list.append(li);
    });
    pick(at, false);
  }
  function pick(i: number, scroll = true): void {
    at = i;
    for (const li of list.querySelectorAll<HTMLElement>('.palette-item')) li.classList.toggle('on', Number(li.dataset.i) === i);
    input.setAttribute('aria-activedescendant', `pal-${i}`);
    if (scroll) list.querySelector(`#pal-${i}`)?.scrollIntoView({ block: 'nearest' });
  }
  function go(i: number): void {
    const it = shown[i];
    if (!it) return;
    close();
    it.run();
  }
  function close(): void {
    if (native) d.hidePopover();
    else d.hidden = true;
    holding(false);
  }
  if (!native) {
    addEventListener('keydown', (e) => isOpen() && e.key === 'Escape' && close(), true);
    addEventListener('pointerdown', (e) => isOpen() && !d.contains(e.target as Node) && close(), true);
  }

  input.addEventListener('input', () => {
    at = 0;
    paint();
  });
  input.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (shown.length) pick((at + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % shown.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      go(at);
    }
  });
  list.addEventListener('pointermove', (e) => {
    const li = (e.target as Element).closest<HTMLElement>('.palette-item');
    if (li && Number(li.dataset.i) !== at) pick(Number(li.dataset.i), false);
  });
  list.addEventListener('click', (e) => {
    const li = (e.target as Element).closest<HTMLElement>('.palette-item');
    if (li) go(Number(li.dataset.i));
  });
  // (a press outside the card, or Esc, closes it: the popover's own light dismiss)
  document.body.append(d);
  if (native) d.addEventListener('toggle', (e) => (e as ToggleEvent).newState === 'closed' && holding(false));
  // while it is up, nothing behind it moves: a wheel or a swipe neither turns the page nor scrolls it, only the
  // list scrolls (taken here, before the page turner and the pages get it)
  // (listening only while it is up: a blocking wheel listener would hold up every scroll of the app)
  const hold = (e: Event) => {
    e.stopPropagation();
    if (e.cancelable && (e.type === 'wheel' || e.type === 'touchmove') && !(e.target instanceof Node && list.contains(e.target))) e.preventDefault();
  };
  const GESTURES = ['wheel', 'touchstart', 'touchmove', 'touchend'];
  const holding = (on: boolean) => {
    for (const type of GESTURES) {
      if (on) addEventListener(type, hold, { capture: true, passive: false });
      else removeEventListener(type, hold, { capture: true });
    }
  };

  /** Shows it with what there is now (commands, today, pages, memos); past days are added when they are read. */
  const open = () => {
    cmds = commands();
    pool = content(past);
    input.value = '';
    at = 0;
    if (native) d.showPopover();
    else d.hidden = false;
    holding(true);
    paint();
    input.focus();
    void pastItems().then((p) => {
      past = p;
      pool = content(past);
      if (isOpen()) paint();
    });
  };
  return { el: d, open };
}

export function mountPalette(): void {
  addEventListener('keydown', (e) => {
    if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'k') return;
    // in a page's text ⌘K is the link key
    if ((e.target as Element | null)?.closest?.('md-editor')) return;
    e.preventDefault();
    openPalette();
  });
  document.getElementById('rail-search')?.addEventListener('click', openPalette);
  // the box itself is made ahead, when the browser has a moment, so the first ⌘K opens as quickly as the rest
  const ahead = () => void (box ??= build());
  if ('requestIdleCallback' in window) requestIdleCallback(ahead, { timeout: 3000 });
  else setTimeout(ahead, 1000);
}
