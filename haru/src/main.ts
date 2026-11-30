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
import { mountTemplates } from './timetable/templates-ui';
import { trackHistory } from './timetable/history';
import { mountSchoolAuto } from './timetable/school-auto';
import { mountTodayViews } from './timetable/views/today-views';
import { mountReminders } from './timetable/reminders';
import { mountStreaks } from './timetable/streaks';
import { mountGreeting } from './ui/greeting';
import { mountPwa } from './ui/pwa';
import { mountTitlebar } from './ui/titlebar';
import { lang } from './ui/i18n';
import { mountFeatures } from './ui/features';
import { mountPageOrder, mountRailAll } from './ui/page-order';
import { mountSaver } from './ui/saver';
import { addSplit } from './ui/splitter';
import { mountCheers } from './cloud/cheers';
import { viewing } from './cloud/viewing';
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
// (the dictionary comes in its own file, only with Korean picked: English never loads it)
if (lang() === 'ko') {
  try {
    (await import('./ui/i18n-ko')).mountKorean();
  } finally {
    // shown again, translated (index.html hid it until now)
    document.documentElement.classList.remove('ko-wait');
  }
}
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
mountCheers();
mountGreeting(byId('stage'));
mountTemplates({ list: byId('tpl-list'), form: byId<HTMLFormElement>('tpl-save'), status: byId('tpl-status') });
mountTitlebar();
mountDrawers(document.querySelector<HTMLElement>('.dial-wrap')!);
mountPwa();
// Today first: everything below (the other pages, Settings, search, sign-in and sync) is built right after the
// first frame, when the browser has a moment, so the dial shows without waiting for pages that aren't on screen.
// Landing on another page builds it all at once.
async function rest(): Promise<void> {
  // their code comes in its own files, fetched now in one go; then each part is built in a task of its own, so a
  // slow phone never has one long freeze (a click or a key in between is answered right away)
  const [settings, palette, changelog, journal, insights, archive, viewingMod, peek, profile, winbar, backup, calendar, account, activity, tour] = await Promise.all([
    import('./ui/settings'), import('./ui/palette'), import('./ui/changelog'), import('./journal/journal'), import('./journal/insights'),
    import('./archive/archive'), import('./cloud/viewing'), import('./timetable/views/peek'), import('./timetable/views/profile-card'),
    import('./ui/winbar'), import('./storage/backup'), import('./calendar/calendar'), import('./cloud/account'), import('./cloud/activity'), import('./ui/tour'),
  ]);
  const breath = () => new Promise<void>((r) => setTimeout(r, 0));
  settings.mountSettings();
  await breath();
  palette.mountPalette();
  changelog.mountChangelog();
  await breath();
  journal.mountJournal(byId('journal-body'));
  await breath();
  insights.mountInsights(byId('journal'));
  await breath();
  archive.mountArchive(byId('archive-body'), byId('archive-sum'));
  await breath();
  // someone else's Today, read only
  viewingMod.mountViewing();
  peek.mountPeek(byId('stage'));
  profile.mountProfileCard(byId('stage'));
  winbar.mountWinBarLink();
  backup.mountBackup({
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
  await breath();
  calendar.mountCalendar({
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

  await breath();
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
  await breath();
  // the weekly and daily cards that come up by themselves (a few seconds in, at most once a day)
  void import('./timetable/review').then((m) => m.mountReview());
  void import('./timetable/views/brief').then((m) => m.mountBrief());
  account.mountAccount({ section: byId('account') });
  await breath();
  activity.mountActivity();
  // each page's tour, the first time it is opened (Archive → 사용 안내 shows them again)
  tour.mountTours();
  // what the new parts put on the page in English is translated, its icons drawn
  hydrateIcons();
}
// (another page: right after this module has finished running — the pages' own code, fetched on demand, needs it whole)
const startRest = () => void rest();
// (or still behind the connecting screen: nothing of Today is seen yet, and signing in is part of the rest)
if (currentView() !== 'today' || document.documentElement.classList.contains('pre-gate')) setTimeout(startRest, 0);
else if ('requestIdleCallback' in window) requestIdleCallback(startRest, { timeout: 400 });
else setTimeout(startRest, 60);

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

