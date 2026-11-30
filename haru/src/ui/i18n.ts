/**
 * Korean for the interface (Settings → Language). The app is written in English; with Korean picked, every
 * label, button, hint and tooltip is swapped for its Korean on the way into the page — static markup and
 * whatever the pages render later (a MutationObserver) — and dates use Korean formats. What you write
 * (tasks, memos, journal, your words) and the vocabulary itself are never touched. Switching reloads.
 * The dictionary and the translating live in i18n-ko.ts, fetched only when Korean is picked.
 */
const LANG_KEY = 'haru:lang';

export const lang = (): 'en' | 'ko' => {
  try {
    return localStorage.getItem(LANG_KEY) === 'ko' ? 'ko' : 'en';
  } catch {
    return 'en';
  }
};
