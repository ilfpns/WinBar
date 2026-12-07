import { onSession, session } from '../cloud/session';
import { featureOn, type Feature } from './features';
import { icon } from './icons';
import { lang } from './i18n';
import { currentView, onView, type View } from './router';
import type { Tour } from './tour-steps';

/**
 * Tours: the first time a page is opened, a few steps point at its parts and say what they do — a spotlight on the
 * part, a card beside it, Back / Next, Skip (or Esc) to stop. Each page's tour shows once per account: what was
 * seen is kept on this device (`haru:tour-seen:<uid>`) and in the account (`users/{uid}/meta/tour`), so a new
 * device doesn't show it again. Archive → 사용 안내 replays any page's tour (see archive/guide.ts).
 * The words are in English, or Korean with Korean picked.
 */

const localKey = (uid: string) => `haru:tour-seen:${uid}`;
let seen: Record<string, number> = {};
let uidNow = 'local';

function loadLocal(uid: string): Record<string, number> {
  try {
    const v = JSON.parse(localStorage.getItem(localKey(uid)) ?? '{}') as unknown;
    return v && typeof v === 'object' ? (v as Record<string, number>) : {};
  } catch {
    return {};
  }
}
function keep(): void {
  try {
    localStorage.setItem(localKey(uidNow), JSON.stringify(seen));
  } catch {
    // shown again next visit
  }
  const s = session();
  if (!s) return;
  const { fs, db } = s.fb;
  // the whole list each time (not merged), so a tour asked for again stays asked for
  void fs.setDoc(fs.doc(db, `users/${s.uid}/meta/tour`), { seen, updated: Date.now() }).catch(() => {});
}

export const tourSeen = (v: View): boolean => !!seen[v];

/** Forgets that `views` were seen, so they show again next time (Archive → 사용 안내 → Show all again). */
export function resetTours(views?: View[]): void {
  if (!views) seen = {};
  else for (const v of views) delete seen[v];
  keep();
}

// ---------- the tour on screen
let running: { stop: () => void } | null = null;

export function startTour(view: View, done?: () => void): void {
  running?.stop();
  // its words come in their own file, the first time a tour shows; meanwhile nothing else starts one
  const wait = { stop: () => void (cancelled = true) };
  let cancelled = false;
  running = wait;
  void import('./tour-steps').then(({ TOURS }) => {
    if (cancelled || running !== wait) return;
    running = null;
    show(TOURS[view], view, done);
  });
}

function show(t: Tour, view: View, done?: () => void): void {
  const ko = lang() === 'ko';
  const visible = (sel?: string): HTMLElement | null => {
    if (!sel) return null;
    for (const e of document.querySelectorAll<HTMLElement>(sel)) {
      const r = e.getBoundingClientRect();
      if (r.width > 4 && r.height > 4 && getComputedStyle(e).visibility !== 'hidden' && r.bottom > 0 && r.top < innerHeight) return e;
    }
    return null;
  };
  // the steps whose part is on screen now (and the ones with none)
  const steps = t.steps.filter((s) => !s.target || visible(s.target));
  if (!steps.length) return;
  let at = 0;
  const before = document.activeElement as HTMLElement | null;

  const layer = document.createElement('div');
  layer.className = 'tour';
  layer.setAttribute('role', 'dialog');
  layer.setAttribute('aria-modal', 'true');
  const spot = document.createElement('div');
  spot.className = 'tour-spot';
  const card = document.createElement('div');
  card.className = 'tour-card';
  layer.append(spot, card);
  document.body.append(layer);

  const finish = () => {
    seen[view] = Date.now();
    keep();
    stop();
    done?.();
  };
  function stop(): void {
    removeEventListener('resize', place);
    document.removeEventListener('keydown', key, true);
    layer.classList.add('out');
    setTimeout(() => layer.remove(), 180);
    running = null;
    // back to where the focus was before it (the page's text, a field)
    if (before?.isConnected && before !== document.body) before.focus({ preventScroll: true });
  }
  function key(e: KeyboardEvent): void {
    if (e.key === 'Escape') finish();
    else if (e.key === 'ArrowRight' || e.key === 'Enter') go(1);
    else if (e.key === 'ArrowLeft') go(-1);
    else return;
    e.preventDefault();
    e.stopPropagation();
  }
  function go(by: number): void {
    const to = at + by;
    if (to < 0) return;
    if (to >= steps.length) return finish();
    at = to;
    paint();
  }
  function place(): void {
    const target = visible(steps[at]!.target);
    const pad = 8;
    const cw = Math.min(340, innerWidth - 32);
    card.style.width = `${cw}px`;
    if (!target) {
      spot.classList.add('none');
      card.style.left = `${(innerWidth - cw) / 2}px`;
      card.style.top = `${Math.max(16, (innerHeight - card.offsetHeight) / 2)}px`;
      return;
    }
    spot.classList.remove('none');
    const r = target.getBoundingClientRect();
    const box = { x: Math.max(4, r.left - pad), y: Math.max(4, r.top - pad), w: Math.min(innerWidth - 8, r.width + 2 * pad), h: Math.min(innerHeight - 8, r.height + 2 * pad) };
    Object.assign(spot.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px`, height: `${box.h}px` });
    // the card where it fits: right of the part, left, below, above, else over it at the bottom
    const ch = card.offsetHeight;
    const gap = 14;
    const fits = [
      { x: box.x + box.w + gap, y: box.y, ok: box.x + box.w + gap + cw < innerWidth - 12 },
      { x: box.x - gap - cw, y: box.y, ok: box.x - gap - cw > 12 },
      { x: box.x, y: box.y + box.h + gap, ok: box.y + box.h + gap + ch < innerHeight - 12 },
      { x: box.x, y: box.y - gap - ch, ok: box.y - gap - ch > 12 },
    ].find((f) => f.ok) ?? { x: (innerWidth - cw) / 2, y: innerHeight - ch - 16 };
    card.style.left = `${Math.min(Math.max(12, fits.x), innerWidth - cw - 12)}px`;
    card.style.top = `${Math.min(Math.max(12, fits.y), innerHeight - ch - 12)}px`;
  }
  function paint(): void {
    const s = steps[at]!;
    const [title, body] = ko ? s.ko : s.en;
    card.replaceChildren();
    const top = document.createElement('div');
    top.className = 'tour-top';
    const count = document.createElement('span');
    count.className = 'tour-count';
    count.textContent = `${t.name[ko ? 1 : 0]} · ${at + 1}/${steps.length}`;
    const skip = document.createElement('button');
    skip.type = 'button';
    skip.className = 'tour-skip';
    skip.textContent = ko ? '건너뛰기' : 'Skip';
    skip.addEventListener('click', finish);
    top.append(count, skip);
    const h = document.createElement('h3');
    h.className = 'tour-title';
    h.textContent = title;
    const p = document.createElement('p');
    p.className = 'tour-body';
    p.textContent = body;
    const doIt = s.try ? document.createElement('p') : null;
    if (doIt && s.try) {
      doIt.className = 'tour-try';
      const tag = document.createElement('span');
      tag.textContent = ko ? '해 보기' : 'Try';
      doIt.append(tag, s.try[ko ? 1 : 0]);
    }
    const dots = document.createElement('div');
    dots.className = 'tour-dots';
    steps.forEach((_, k) => dots.append(Object.assign(document.createElement('i'), { className: k === at ? 'on' : '' })));
    const nav = document.createElement('div');
    nav.className = 'tour-nav';
    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'btn-sm tour-back';
    back.append(icon('chevron-left'), ko ? '이전' : 'Back');
    back.disabled = at === 0;
    back.addEventListener('click', () => go(-1));
    const next = document.createElement('button');
    next.type = 'button';
    next.className = 'btn-accent tour-next';
    const last = at === steps.length - 1;
    next.append(last ? (ko ? '시작하기' : 'Got it') : (ko ? '다음' : 'Next'), ...(last ? [] : [icon('chevron-right')]));
    next.addEventListener('click', () => go(1));
    nav.append(dots, back, next);
    card.append(top, h, p, ...(doIt ? [doIt] : []), nav);
    place();
    next.focus({ preventScroll: true });
  }
  // a click on the dimmed part does nothing (the tour is ended with Skip, Esc or the last step)
  layer.addEventListener('pointerdown', (e) => {
    if (!(e.target as Element).closest('.tour-card')) e.preventDefault();
  });
  addEventListener('resize', place);
  document.addEventListener('keydown', key, true);
  running = { stop };
  paint();
}

/** Shows a page's tour the first time it is opened (signed in, the page switched on, nothing else open). */
export function mountTours(): void {
  seen = loadLocal(uidNow);
  let timer = 0;
  let lastKey = 0;
  // someone already writing (a page opened straight into its text, a title being typed) is never cut off: the
  // tour waits until they leave the field and have stopped typing for a moment
  const typing = () =>
    !!document.activeElement?.matches('input, textarea, [contenteditable="true"], md-editor') || Date.now() - lastKey < 1500;
  document.addEventListener('keydown', () => (lastKey = Date.now()), { capture: true, passive: true });
  document.addEventListener('focusout', () => {
    if (!running && !tourSeen(currentView())) maybe();
  });
  const maybe = () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      const v = currentView();
      if (tourSeen(v) || running || document.body.classList.contains('gated')) return;
      if (v !== 'today' && !featureOn(v as Feature)) return;
      if (document.querySelector('dialog[open], .tour') || document.body.classList.contains('planning')) return;
      if (typing()) return;
      startTour(v);
    }, 900);
  };
  onView(() => maybe());
  onSession(async (s) => {
    uidNow = s?.uid ?? 'local';
    seen = loadLocal(uidNow);
    if (s) {
      // what this account has seen on other devices
      const { fs, db } = s.fb;
      const snap = await fs.getDoc(fs.doc(db, `users/${s.uid}/meta/tour`)).catch(() => null);
      const cloud = (snap?.data() as { seen?: Record<string, number> } | undefined)?.seen ?? {};
      seen = { ...cloud, ...seen };
    }
    maybe();
  });
  // the gate going away (signed in) is the moment to start
  // and the gate coming back (signed out) ends a tour on screen, so it never sits over the sign-in card
  new MutationObserver(() => {
    if (!document.body.classList.contains('gated')) maybe();
    else running?.stop();
  }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  maybe();
}
