import { icon } from './icons';

/**
 * 새 소식(설정 → What's new): 마지막으로 본 버전보다 새 버전에는 표시가 붙고, 설정의 버튼에는 다 볼 때까지 점이 붙는다.
 * 패치노트 자체는 changelog-notes.ts에 있고, 처음 열거나 검색할 때 받는다.
 */
/** 지금 버전: changelog-notes.ts 맨 위 항목과 같아야 한다 (다르면 빌드가 멈춘다). */
export const VERSION = '2.46';

const SEEN_KEY = 'haru:changelog-version';
const seen = (): string => {
  try {
    return localStorage.getItem(SEEN_KEY) ?? '';
  } catch {
    return '';
  }
};
const markSeen = (): void => {
  try {
    localStorage.setItem(SEEN_KEY, VERSION);
  } catch { /* storage may be off */ }
};

const RAN_KEY = 'haru:ran-version';
/**
 * Opened on a newer version than last time (a reload after a deploy, the installed app's next open — the reload
 * card in pwa.ts only shows while an old page is still open): a card says so once and opens What's new.
 */
function announceUpdate(nav: HTMLElement): void {
  const now = VERSION;
  let last: string | null = null;
  try {
    // before this card existed: the version last read in What's new
    last = localStorage.getItem(RAN_KEY) ?? (seen() || null);
    localStorage.setItem(RAN_KEY, now);
  } catch {
    return;
  }
  // the first visit has nothing to compare with
  if (!last || last === now) return;
  const card = document.createElement('div');
  card.className = 'toast toast-update';
  card.setAttribute('role', 'status');
  const go = document.createElement('button');
  go.type = 'button';
  go.className = 'toast-go';
  const text = document.createElement('span');
  text.className = 'toast-text';
  text.append(
    Object.assign(document.createElement('strong'), { textContent: `Haru v${now}` }),
    Object.assign(document.createElement('span'), { className: 'toast-body', textContent: 'See what’s new' }),
  );
  go.append(icon('sparkles'), text);
  const later = document.createElement('button');
  later.type = 'button';
  later.className = 'icon-btn toast-x';
  later.setAttribute('aria-label', 'Close');
  later.append(icon('x'));
  card.append(go, later);
  const dismiss = () => {
    clearTimeout(timer);
    card.classList.add('out');
    setTimeout(() => card.remove(), 260);
  };
  const timer = setTimeout(dismiss, 12_000);
  go.addEventListener('click', () => {
    dismiss();
    document.getElementById('settings-open')?.click();
    nav.click();
  });
  later.addEventListener('click', dismiss);
  document.body.append(card);
}

const fmtDate = (d: string) => {
  const dt = new Date(`${d}T00:00`);
  return `${dt.getFullYear()}.${dt.getMonth() + 1}.${dt.getDate()}`;
};

/** Fills Settings → What's new and marks the unread entries; the page's button carries a dot until they're read. */
export function mountChangelog(): void {
  const page = document.querySelector<HTMLElement>('.set-page[data-page="changelog"]');
  const list = document.getElementById('changelog-list');
  const nav = document.querySelector<HTMLElement>('.set-nav [data-set-page="changelog"]');
  if (!page || !list || !nav) return;
  // what was last read, kept for the NEW marks: the page marks it read as soon as it opens
  const last = seen();
  const unread = last !== VERSION;
  // written in Korean already: the i18n pass leaves it alone
  list.dataset.noI18n = '';
  // the notes (well over a thousand elements, and their text over 60KB by now) are fetched and built the first
  // time they are looked at or searched
  let filled = false;
  const fill = async () => {
    if (filled) return;
    filled = true;
    const { CHANGELOG } = await import('./changelog-notes');
    // the versions newer than the last one seen (all of them, the first time)
    const at = CHANGELOG.findIndex((r) => r.version === last);
    const fresh = at < 0 ? CHANGELOG.length : at;
    list.replaceChildren(...CHANGELOG.map((r, k) => {
    const art = document.createElement('article');
    art.className = 'cl-release';
    const head = document.createElement('div');
    head.className = 'cl-head';
    const title = document.createElement('h3');
    title.className = 'cl-title';
    title.textContent = `v${r.version}`;
    const date = document.createElement('span');
    date.className = 'meta cl-date';
    date.textContent = fmtDate(r.date);
    head.append(title, date);
    if (k < fresh) {
      const n = document.createElement('span');
      n.className = 'cl-new';
      n.append(icon('sparkles'), 'NEW');
      head.append(n);
    }
    const ul = document.createElement('ul');
    ul.className = 'cl-items';
    for (const it of r.items) {
      const li = document.createElement('li');
      li.textContent = it;
      ul.append(li);
    }
    art.append(head, ul);
    return art;
    }));
  };
  document.getElementById('set-search')?.addEventListener('input', () => void fill(), { once: true });
  announceUpdate(nav);
  nav.classList.toggle('has-new', unread);
  if (unread) nav.setAttribute('aria-label', 'What’s new · unread');
  // once the page is opened, everything on it counts as read (the marks stay until next time)
  new MutationObserver(() => {
    if (page.hidden) return;
    void fill();
    markSeen();
    nav.classList.remove('has-new');
  }).observe(page, { attributes: true, attributeFilter: ['hidden'] });
}
