import './ui/motion';
import './styles/tokens.css';

const byIdEarly = (id: string): HTMLElement => document.getElementById(id)!;
import './styles/app.css';
import { mountBulk } from './timetable/bulk';
import { mountDial } from './timetable/dial';
import { mountEditor } from './timetable/editor';
import { mountOverview } from './timetable/overview';
import { mountSchedule } from './timetable/schedule';
import { clearSelection, closeDraft, deleteDraftBlock, deleteSelected, select, setState, state, undo, redo } from './timetable/state';
import { mountDrawers } from './ui/drawers';
import { hydrateIcons } from './ui/icons';
import { currentView, mountRouter, onView, type View } from './ui/router';
import { mountViewSwipe } from './ui/view-swipe';
import { mountCalendar } from './calendar/calendar';
import { mountBackup } from './storage/backup';
import { mountWinBarLink } from './ui/winbar';
import { mountTemplates } from './timetable/templates-ui';
import { trackHistory } from './timetable/history';
import { mountSchoolAuto } from './timetable/school-auto';
import { mountTodayViews } from './timetable/views/today-views';
import { mountReminders } from './timetable/reminders';
import { mountStreaks } from './timetable/streaks';
import { mountReview } from './timetable/review';
import { mountAccount } from './cloud/account';
import { mountActivity } from './cloud/activity';
import { mountJournal } from './journal/journal';
import { mountSettings } from './ui/settings';
import { mountPalette } from './ui/palette';
import { mountGreeting } from './ui/greeting';
import { mountPwa } from './ui/pwa';
import { mountTitlebar } from './ui/titlebar';
import { mountChangelog } from './ui/changelog';
import { mountI18n } from './ui/i18n';
import { mountFeatures } from './ui/features';
import { mountPageOrder, mountRailAll } from './ui/page-order';
import { mountSaver } from './ui/saver';
import { mountArchive } from './archive/archive';
import { mountTours } from './ui/tour';
import { mountInsights } from './journal/insights';
import { addSplit } from './ui/splitter';
import { mountPeek } from './timetable/views/peek';
import { mountProfileCard } from './timetable/views/profile-card';
import { mountBrief } from './timetable/views/brief';
import { mountCheers } from './cloud/cheers';
import { mountViewing, viewing } from './cloud/viewing';
import { anyPopOpen } from './ui/popover';

hydrateIcons();
// Korean labels (if picked) go on before the pages render, and follow everything they render later
// a part of the build gone after a deploy (a page left open since the old version): load the new build, once a minute
// at most so a part that's really missing can't reload forever
window.addEventListener('vite:preloadError', (e) => {
  try {
    const last = Number(sessionStorage.getItem('haru:preload-reload')) || 0;
    if (Date.now() - last < 60_000) return;
    sessionStorage.setItem('haru:preload-reload', String(Date.now()));
  } catch {
    return;
  }
  e.preventDefault();
  location.reload();
});
mountI18n();
mountViewSwipe({ today: byIdEarly('stage'), calendar: byIdEarly('calendar'), news: byIdEarly('news'), words: byIdEarly('words'), journal: byIdEarly('journal'), archive: byIdEarly('archive'), board: byIdEarly('board'), library: byIdEarly('library') });
mountRouter();
mountFeatures();
// the tabs (Today, Journal, Calendar), then the other pages behind All
mountPageOrder();
mountRailAll();
// Haru left open and unused goes dark and holds still until touched
mountSaver();

// labels, icons and links are not draggable content
document.addEventListener('dragstart', (e) => {
  if (!(e.target instanceof Element && e.target.closest('input, textarea, md-editor, [draggable="true"]'))) e.preventDefault();
});

const byId = <T extends HTMLElement>(id: string): T => {
  const node = document.getElementById(id);
  if (!node) throw new Error(`#${id} not found`);
  return node as T;
};

const dial = mountDial(document.querySelector<SVGSVGElement>('#dial')!);
mountEditor(byId<HTMLFormElement>('editor'));
mountOverview({
  clock: byId('clock'),
  date: byId('date'),
  nowCard: byId('now-card'),
  dayRings: byId('day-rings'),
  catRings: byId('cat-rings'),
  clear: byId('clear'),
});
mountSchedule({ list: byId('list'), count: byId('count'), add: byId('new'), sum: byId('day-sum'), editor: byId<HTMLFormElement>('editor') });
mountBulk(byId('bulk'));
trackHistory();
// the school's lessons and meals, every day by themselves when switched on (Settings → Today)
mountSchoolAuto();
mountTodayViews(document.querySelector<HTMLElement>('.dial-wrap')!, byId('stage'), dial);
mountReminders();
mountStreaks();
mountReview();
mountBrief();
mountCheers();
mountGreeting(byId('stage'));
mountTemplates({ list: byId('tpl-list'), form: byId<HTMLFormElement>('tpl-save'), status: byId('tpl-status') });
mountTitlebar();
mountDrawers(document.querySelector<HTMLElement>('.dial-wrap')!);
mountPwa();
// Today first: everything below (the other pages, Settings, search, sign-in and sync) is built right after the
// first frame, when the browser has a moment, so the dial shows without waiting for pages that aren't on screen.
// Landing on another page builds it all at once.
function rest(): void {
  mountSettings();
  mountPalette();
  mountChangelog();
  mountJournal(byId('journal-body'));
  mountInsights(byId('journal'));
  mountArchive(byId('archive-body'), byId('archive-sum'));
  // someone else's Today, read only
  mountViewing();
  mountPeek(byId('stage'));
  mountProfileCard(byId('stage'));
  mountWinBarLink();
  mountBackup({
    status: byId('backup-status'),
    auto: byId('backup-auto'),
    exportBtn: byId('backup-export'),
    importBtn: byId('backup-import'),
    file: byId('backup-file'),
  });
  // pages most people never open (News, Words, Library, Dot board — off until switched on) are built the first time
  // they are shown: their code is fetched then, and nothing of them runs, draws or polls before
  function onFirstShow(view: View, start: () => Promise<unknown>): void {
    let started = false;
    const go = () => {
      if (started) return;
      started = true;
      void start().then(() => hydrateIcons());
    };
    if (currentView() === view) go();
    else onView((v) => v === view && go());
  }
  onFirstShow('news', async () => {
    const [{ mountNews }, { mountAttendance }] = await Promise.all([import('./news/news'), import('./calendar/attendance')]);
    mountNews({
      canvas: byId<HTMLCanvasElement>('globe'),
      readout: byId('globe-readout'),
      updated: byId('news-updated'),
      live: byId('news-live'),
      scope: byId('news-scope'),
      week: byId('news-week'),
      topics: byId('news-topics'),
      list: byId('news-list'),
    });
    mountAttendance(byId('news'));
  });
  onFirstShow('words', async () => {
    (await import('./words/words')).mountWords(byId('words-body'), byId('words-sum'));
    // the seam beside the word list, once the page is built
    const wb = byId('words-body');
    addSplit(wb, { key: 'words', axis: 'x', pane: wb.lastElementChild as HTMLElement, after: true, prop: '--side-w', min: 260, max: () => wb.getBoundingClientRect().width - 420 });
  });
  onFirstShow('library', async () => {
    (await import('./library/library')).mountLibrary(byId('library-body'), byId('library-sum'));
    // how wide Recent is beside the note, and how tall the cards are above them
    const lb = byId('library-body');
    const lower = lb.querySelector<HTMLElement>('.lib-lower')!;
    addSplit(lower, { key: 'library-recent', axis: 'x', pane: lower.querySelector<HTMLElement>('.lib-recent')!, prop: '--side-w', min: 260, max: () => lower.getBoundingClientRect().width - 320 });
    addSplit(lb, { key: 'library-stage', axis: 'y', pane: lb.querySelector<HTMLElement>('.lib-stage')!, prop: '--stage-h', min: 240, max: () => innerHeight - 260, enabled: () => innerWidth > 760 });
  });
  onFirstShow('board', async () => (await import('./board/board')).mountBoard(byId('board-body'), byId('board-sum')));
  mountCalendar({
    month: byId('cal-month'),
    year: byId('cal-year'),
    prev: byId('cal-prev'),
    next: byId('cal-next'),
    today: byId('cal-today'),
    stats: byId('cal-stats'),
    mode: byId('cal-mode'),
    plan: byId('cal-plan'),
    filters: byId('cal-filters'),
    week: byId('cal-week'),
    grid: byId('cal-grid'),
    day: byId('cal-day'),
  });

  // seams between the panels: drag to give one more room (kept per page; double-click resets)
  {
    const side = (host: HTMLElement, key: string, pane: HTMLElement, after: boolean, min: number, keep: number) =>
      addSplit(host, { key, axis: 'x', pane, after, prop: '--side-w', min, max: () => host.getBoundingClientRect().width - keep });
    const jb = byId('journal-body');
    side(jb, 'journal', jb.querySelector<HTMLElement>('.j-side')!, false, 220, 420);
    const ab = byId('archive-body');
    side(ab, 'archive', ab.querySelector<HTMLElement>('.j-side')!, false, 220, 420);
    const cb = document.querySelector<HTMLElement>('.cal-body')!;
    side(cb, 'calendar', cb.lastElementChild as HTMLElement, true, 220, 480);
    // Journal's Your days: its height (it scrolls inside when made shorter than its contents)
    const jv = byId('journal');
    const card = jv.querySelector<HTMLElement>('.insights')!;
    // only while it is opened: closed, it is just its numbers
    addSplit(jv, { key: 'journal-top', axis: 'y', pane: card, target: card, prop: '--top-h', min: 120, max: () => card.scrollHeight, enabled: () => card.classList.contains('open') });
  }

  // sign-in and cloud sync start once the local stores exist (memos and images are created by the calendar)
  mountAccount({ section: byId('account') });
  mountActivity();
  // each page's tour, the first time it is opened (Archive → 사용 안내 shows them again)
  mountTours();
}
// (another page: right after this module has finished running — the pages' own code, fetched on demand, needs it whole)
if (currentView() !== 'today') setTimeout(rest, 0);
else if ('requestIdleCallback' in window) requestIdleCallback(rest, { timeout: 400 });
else setTimeout(rest, 60);

/** Says so, briefly, when Ctrl+Z (or its redo) has nothing to take back. */
function flashNothing(again: boolean): void {
  let t = document.querySelector<HTMLElement>('.undo-tip');
  if (!t) {
    t = document.createElement('div');
    t.className = 'undo-tip';
    t.setAttribute('role', 'status');
    document.body.append(t);
  }
  t.textContent = again ? 'Nothing to redo' : 'Nothing to undo';
  t.classList.remove('on');
  void t.offsetWidth;
  t.classList.add('on');
}

document.addEventListener('keydown', (e) => {
  const typing = (e.target as Element).closest('input, select, textarea, md-editor');
  // Esc inside an open time picker or dialog (stats, image) only closes that
  if (e.key === 'Escape' && (anyPopOpen() || document.querySelector('dialog[open]'))) return;
  if (e.key === 'Escape') {
    // Esc peels one layer at a time: editor / selection first, then the drawers
    if (state.draft) closeDraft();
    else if (state.selected.length) clearSelection();
    else if (state.drawers.left || state.drawers.right) setState({ drawers: { left: false, right: false } });
  }
  // Ctrl+Z right after a slip on the dial: a drag that opened a new task (its fields still empty — the title
  // field has the focus by then) closes it; a drag that picked tasks lets them go. Only then does Ctrl+Z take back
  // changes to the tasks (below).
  const undoKey = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'z';
  if (undoKey && !viewing() && currentView() === 'today') {
    const d = state.draft;
    const untouched = d && d.id === null && !d.title.trim() && !(d.note ?? '').trim();
    if (untouched && (!typing || (e.target as Element).closest('.drawer-right'))) {
      e.preventDefault();
      closeDraft();
      return;
    }
    if (!typing && state.selected.length) {
      e.preventDefault();
      clearSelection();
      return;
    }
  }
  // while someone else's Haru is on screen, keys never reach your own tasks; and Today's keys (select all,
  // delete) belong to Today only: elsewhere Ctrl+A, Delete and the rest keep their usual meaning
  if (typing || viewing() || currentView() !== 'today') return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
    e.preventDefault();
    select(state.blocks.map((b) => b.id));
    return;
  }
  // Ctrl+Z takes back the last change to the tasks; Ctrl+Shift+Z (or Ctrl+Y) brings it back
  if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key.toLowerCase() === 'z' || e.key.toLowerCase() === 'y')) {
    e.preventDefault();
    const again = e.key.toLowerCase() === 'y' || e.shiftKey;
    if (!(again ? redo() : undo())) flashNothing(again);
    return;
  }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'Delete' || e.key === 'Backspace') {
    const n = state.selected.length;
    if (n) deleteSelected();
    else if (state.draft?.id) deleteDraftBlock();
  }
});

