import { icon } from './icons';
import { IMG_LINE, imageLine } from './markdown';
import { CALLOUT_ICON, COL_END, COL_START, NL, TOGGLE, type TextColor, ZW, blockOf, contLine, isHiddenMark, isRow, isSep, line, pipesOf, unZW } from './md-draw';
import { BLOCKS, type EditorCommand, MARKER, type MenuItem, SlashMenu } from './md-menu';
import { htmlToMarkdown } from './md-paste';
import { BlockGutter, FormatBar, type Format, type TurnInto } from './md-blocks';

export type { EditorCommand } from './md-menu';

/**
 * <md-editor>: a note you write in Markdown that shows its formatting as you type — a `# ` line is a
 * heading at once, **bold** is bold, `- [ ]` is a box you can tick — while the marks stay in the text,
 * dimmed, so what is saved is plain Markdown. Notion-style extras: `/` opens a menu of blocks, Tab and
 * Shift+Tab indent, Enter carries a list on (and ends it on an empty item).
 *
 * It answers like a <textarea> — value, selectionStart/End, setSelectionRange, setRangeText, placeholder,
 * focus, blur, and the native input / keydown / beforeinput / paste / composition events — so the pages
 * that used a textarea keep their logic. Each line is one block element; Korean (IME) composition is never
 * re-rendered mid-syllable; undo and redo are its own (re-rendering would break the browser's).
 */

/**
 * A line's drawing depends only on its text, whether it sits in a code block, and whether the line after it is a
 * table's separator (which makes it a header row): drawn once and kept, so typing on a long page parses only the
 * line being typed into. Shared by every editor; emptied when it grows past a few thousand lines.
 */
const drawn = new Map<string, ReturnType<typeof line>>();
function drawLine(src: string, fence: boolean, next?: string): ReturnType<typeof line> {
  const key = `${fence ? 1 : 0}${next !== undefined && isSep(next) ? 1 : 0}${src}`;
  let d = drawn.get(key);
  if (!d) {
    d = line(src, fence, next);
    // (a bare link's label can still change, once its page title comes in: drawn fresh each time)
    if (!src.includes('http')) {
      if (drawn.size > 4000) drawn.clear();
      drawn.set(key, d);
    }
  }
  return d;
}

export class MdEditor extends HTMLElement {
  /**
   * Where a photo line's picture comes from (null: not here, or not yet). A click on a photo, or its copy /
   * remove button, comes out as an `md-image` event ({ id, action: 'open' | 'copy' | 'remove' }); on
   * remove the line is gone already.
   */
  imageUrl: ((id: string) => string | null) | null = null;
  /** The people `@` can name (null: no mentions here). */
  people: (() => { uid: string; name: string; photo: string | null }[]) | null = null;
  /** Commands of the page this editor is on (the chat's /변경요청), above the blocks in the / menu: picking one
   *  puts its text in place of the "/query" typed for it. */
  commands: (() => EditorCommand[]) | null = null;
  /** Whether / also offers the Markdown blocks (off in the chat, where / is for commands only). */
  slashBlocks = true;
  private composing = false;
  private placeholderText = '';
  private history: { text: string; caret: number }[] = [];
  private future: { text: string; caret: number }[] = [];
  private lastPush = 0;
  private lastCaret = 0;
  private menu = new SlashMenu(this);
  private menuAt = 0;
  private bar = new FormatBar(this);

  constructor() {
    super();
    // the + and ⋮⋮ handles beside the block under the pointer (they listen to the editor themselves)
    new BlockGutter(this);
    this.addEventListener('input', () => this.onInput());
    this.addEventListener('compositionstart', () => {
      this.composing = true;
      // a syllable on its way is already text: the placeholder goes now, not when it commits
      this.classList.remove('empty');
    });
    // a key that types (or an IME's "processing" key) clears the placeholder before any letter is drawn; the next
    // frame sets it back from what is really there
    this.addEventListener('keydown', (e) => {
      if (!this.classList.contains('empty') || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key.length !== 1 && e.keyCode !== 229) return;
      this.classList.remove('empty');
      requestAnimationFrame(() => {
        if (!this.composing) this.classList.toggle('empty', !unZW(this.textContent).length);
      });
    });
    this.addEventListener('compositionend', () => {
      this.composing = false;
      this.onInput();
    });
    this.addEventListener('keydown', (e) => this.onKey(e));
    this.addEventListener('beforeinput', (e) => this.onBeforeInput(e));
    this.addEventListener('paste', (e) => this.onPaste(e));
    this.addEventListener('click', (e) => this.onClick(e));
    this.addEventListener('pointerdown', (e) => this.onGrip(e));
    this.addEventListener('dblclick', (e) => {
      const grip = (e.target as Element).closest('.md-img-grip');
      if (grip) this.resizePhoto(grip.closest<HTMLElement>('.md-img')!, null);
    });
    this.addEventListener('blur', () => {
      this.closeMenu();
      this.bar.hide();
      // away from the editor no line is being edited: links and mentions read as chips again
      this.querySelectorAll('.md-l.active').forEach((l) => l.classList.remove('active'));
    });
    document.addEventListener('selectionchange', () => {
      if (document.activeElement !== this || this.composing) return;
      this.markActive();
      const sel = getSelection();
      // a stretch of text chosen: the formatting bar over it
      if (sel && !sel.isCollapsed && this.contains(sel.anchorNode) && this.contains(sel.focusNode)) this.bar.show();
      else this.bar.hide();
      const c = this.caret();
      if (sel?.isCollapsed) {
        const { start } = this.lineAt(this.value, c);
        const mark = this.markOfLine(c);
        // the table's separator row is hidden: the caret goes on to the row below it
        if (this.lineEl()?.classList.contains('tsep')) {
          const v = this.value;
          const end = v.indexOf('\n', c);
          this.placeCaret(end === -1 ? Math.max(0, start - 1) : end + 1);
          return;
        }
        if (mark && c - start < mark) {
          this.placeCaret(start + mark);
          return;
        }
        const brk = this.breakAt(this.value, start, this.lineAt(this.value, c).text);
        if (brk >= 0 && c > brk) {
          this.placeCaret(brk);
          return;
        }
        // parked at the end of a hidden mark (a click, an arrow key): step past it, where typing shows
        const f = sel.focusNode;
        if (f instanceof Text && sel.focusOffset === f.data.length && isHiddenMark(f) && !this.lineEl()?.matches('.hr, .img')) {
          const spot = this.caretSpot(c);
          if (spot && spot[0] !== f) {
            sel.collapse(spot[0], spot[1]);
            return;
          }
        }
      }
      this.lastCaret = c;
    });
  }

  connectedCallback(): void {
    // the attribute, not isContentEditable (which works out the element's style, mid-startup for every editor)
    if (this.getAttribute('contenteditable') === 'true') return;
    this.contentEditable = 'true';
    this.setAttribute('role', 'textbox');
    this.setAttribute('aria-multiline', 'true');
    this.spellcheck = false;
    if (!this.firstChild) this.render(this.textContent ?? '');
  }

  // ---------- the textarea-like face
  get value(): string {
    return this.serialize();
  }
  set value(v: string) {
    this.render(v.replace(/\r\n?/g, '\n'));
    this.history = [];
    this.future = [];
    this.lastCaret = Math.min(this.lastCaret, v.length);
  }
  get placeholder(): string {
    return this.placeholderText;
  }
  set placeholder(v: string) {
    this.placeholderText = v;
    this.dataset.placeholder = v;
  }
  get selectionStart(): number {
    return document.activeElement === this ? this.caret() : this.lastCaret;
  }
  get selectionEnd(): number {
    const sel = getSelection();
    if (document.activeElement !== this || !sel || sel.isCollapsed) return this.selectionStart;
    return Math.max(this.offsetOf(sel.anchorNode!, sel.anchorOffset), this.offsetOf(sel.focusNode!, sel.focusOffset));
  }
  setSelectionRange(start: number, _end?: number): void {
    this.placeCaret(start);
  }
  /** Replaces [start, end) with `text`; mode 'end' leaves the caret after it. */
  setRangeText(text: string, start: number, end: number, mode?: 'end' | 'start' | 'select' | 'preserve'): void {
    const v = this.value;
    this.remember(v, this.caret());
    this.render(v.slice(0, start) + text + v.slice(end));
    this.placeCaret(mode === 'start' ? start : start + text.length);
  }

  // ---------- text <-> blocks
  private serialize(): string {
    const lines: string[] = [];
    for (const n of this.childNodes) lines.push(n.nodeName === 'BR' ? '' : unZW(n.textContent).replace(/\n/g, ''));
    return lines.join('\n');
  }
  /** Draws the text as line blocks, touching only the lines that changed. */
  private render(text: string): void {
    const lines = text.split('\n');
    let fence = false;
    const want = lines.map((l, i) => {
      const d = drawLine(l, fence, lines[i + 1]);
      if (/^\s*```/.test(l)) fence = !fence;
      return { ...d, src: l };
    });
    // a plain line indented past the list item above it goes on inside that item (Shift+Enter made it)
    let item: { kind: string; indent: number; lead: number } | null = null;
    want.forEach((w, i) => {
      const kind = w.cls.split(' ')[1] ?? '';
      const lead = /^\s*/.exec(w.src)![0].length;
      if (kind === 'li' || kind === 'ol' || kind === 'task') item = { kind, indent: w.indent, lead };
      else if (item && w.cls === 'md-l' && w.src.trim() && lead > item.lead) want[i] = { ...contLine(w.src, item.kind, item.indent), src: w.src };
      else if (!want[i]!.cls.includes('cont')) item = null;
      // plain words after a line that ends in two spaces (Markdown's line break, Shift+Enter) go on the same paragraph
      const prev = want[i - 1];
      // (a line of spaces alone is an empty line inside it: Shift+Enter in the middle of one, not typed into yet)
      if (want[i]!.cls === 'md-l' && (w.src.trim() || / {2}$/.test(w.src)) && prev && / {2}$/.test(prev.src) && /^md-l( cont cont-p)?$/.test(prev.cls) && (prev.src.trim() || prev.cls.includes('cont-p'))) want[i]!.cls = 'md-l cont cont-p';
    });
    // a toggle holds the lines indented under it (up to a blank line or one as shallow as it): plain ones line up
    // with its title, and all of them are folded away while it is closed (nested toggles alike)
    const open: { depth: number; open: boolean }[] = [];
    want.forEach((w, i) => {
      const d = MdEditor.depth(w.src);
      // a blank line ends it, unless it is indented inside (a new line there, not typed into yet)
      if (!w.src.trim() && (!open.length || d <= open.at(-1)!.depth)) return void (open.length = 0);
      while (open.length && d <= open.at(-1)!.depth) open.pop();
      if (open.length) {
        if (w.cls === 'md-l') {
          const lead = /^\s*/.exec(w.src)![0];
          want[i] = { cls: 'md-l tg-text', html: `<span class="mk mk-ind">${lead}</span>${line(w.src.slice(lead.length), false).html}`, mark: lead.length, indent: open.length, src: w.src };
        }
        want[i]!.cls += ` tg-child${open.some((o) => !o.open) ? ' folded' : ''}`;
      }
      if (/\btoggle\b/.test(want[i]!.cls)) open.push({ depth: d, open: want[i]!.cls.includes(' open') });
    });
    // a run of callout lines of one kind is one box: mark which lines carry on from the one above or below
    const kindOf = (src?: string) => (src === undefined ? null : /^\s*> ?\[!(\w+)\]/.exec(src)?.[1]?.toLowerCase() ?? null);
    want.forEach((w, i) => {
      const k = w.cls.includes('callout') ? kindOf(w.src) : null;
      if (!k) return;
      if (kindOf(want[i - 1]?.src) === k) w.cls += ' co-up';
      if (kindOf(want[i + 1]?.src) === k) w.cls += ' co-down';
    });
    // only the run of lines that changed is drawn again: the lines before it and after it that still match stay as
    // they are (a new line near the top of a long page doesn't redraw everything under it)
    const kids = [...this.childNodes];
    const same = (cur: ChildNode | undefined, w: (typeof want)[number]) =>
      cur instanceof HTMLElement && cur.tagName === 'DIV' && cur.dataset.src === w.src && cur.dataset.cls === w.cls && unZW(cur.textContent) === w.src;
    let head = 0;
    while (head < want.length && head < kids.length && same(kids[head], want[head]!)) head++;
    let tail = 0;
    while (tail < want.length - head && tail < kids.length - head && same(kids[kids.length - 1 - tail], want[want.length - 1 - tail]!)) tail++;
    const old = kids.slice(head, kids.length - tail);
    const after = kids[kids.length - tail] ?? null;
    want.slice(head, want.length - tail).forEach((w, k) => {
      const cur = old[k];
      if (same(cur, w)) return;
      const div = document.createElement('div');
      div.className = w.cls;
      div.dataset.cls = w.cls;
      div.dataset.src = w.src;
      if (w.mark) div.dataset.mark = String(w.mark);
      if (w.indent) div.style.setProperty('--ind', String(w.indent));
      // an empty item still needs a line box, and a place after its hidden mark, to hold the caret
      div.innerHTML = w.html + (w.mark && w.mark === w.src.length && !/\b(hr|img)\b/.test(w.cls) ? ZW : '');
      // a line coming out of a toggle just opened slides in (typing in it later doesn't)
      if (cur instanceof HTMLElement && cur.dataset.cls?.includes(' folded') && !w.cls.includes(' folded')) div.classList.add('unfold');
      if (cur) cur.replaceWith(div);
      else this.insertBefore(div, after);
    });
    for (const extra of old.slice(want.length - tail - head)) extra.remove();
    this.layoutColumns(lines);
    this.refreshImages();
    this.classList.toggle('empty', !text);
    this.markActive();
  }

  /** Puts each photo line's picture in (again): call when the images it shows arrive or change. */
  refreshImages(): void {
    for (const box of this.querySelectorAll<HTMLElement>('.md-img')) {
      const img = box.querySelector('img')!;
      const url = this.imageUrl?.(box.dataset.ref!) ?? null;
      if (url && img.getAttribute('src') !== url) img.src = url;
      if (!url) img.removeAttribute('src');
      box.classList.toggle('missing', !url);
      for (const b of box.querySelectorAll<HTMLElement>('.md-img-btn:empty')) b.append(icon(b.dataset.act === 'copy' ? 'copy' : 'x'));
    }
    // callouts: their icon
    for (const slot of this.querySelectorAll<HTMLElement>('.md-callout-ic:empty')) slot.append(icon(CALLOUT_ICON[slot.dataset.kind!] ?? 'lightbulb'));
    // links: the site's logo, or a chain when it has none (or can't be reached)
    for (const slot of this.querySelectorAll<HTMLElement>('.md-fav:empty')) {
      const host = slot.dataset.host;
      const chain = () => slot.replaceChildren(icon('link', 'ic md-fav-ic'));
      if (!host) {
        chain();
        continue;
      }
      const img = document.createElement('img');
      img.alt = '';
      img.decoding = 'async';
      img.addEventListener('error', chain, { once: true });
      // the service answers a site it has no logo for with its own 48px placeholder (status 404, which an
      // <img> can't see): that, or a blank 1px answer, counts as no logo
      img.addEventListener('load', () => {
        const [w, h] = [img.naturalWidth, img.naturalHeight];
        if (w <= 1 || (w === 48 && h === 48)) chain();
      }, { once: true });
      img.src = `https://icons.duckduckgo.com/ip3/${encodeURIComponent(host)}.ico`;
      slot.append(img);
    }
  }

  /** Where `node`/`off` sits in the text. */
  private offsetOf(node: Node, off: number): number {
    if (node === this) {
      let n = 0;
      for (let i = 0; i < off; i++) n += (this.childNodes[i]!.nodeName === 'BR' ? 0 : unZW(this.childNodes[i]!.textContent).length) + 1;
      return Math.max(0, n - (off ? 0 : 0));
    }
    let lineNode: Node | null = node;
    while (lineNode && lineNode.parentNode !== this) lineNode = lineNode.parentNode;
    if (!lineNode) return 0;
    let n = 0;
    for (const c of this.childNodes) {
      if (c === lineNode) break;
      n += (c.nodeName === 'BR' ? 0 : unZW(c.textContent).length) + 1;
    }
    const r = document.createRange();
    r.setStart(lineNode, 0);
    r.setEnd(node, off);
    return n + unZW(r.toString()).length;
  }
  private caret(): number {
    const sel = getSelection();
    if (!sel || !sel.focusNode || !this.contains(sel.focusNode)) return this.lastCaret;
    return this.offsetOf(sel.focusNode, sel.focusOffset);
  }
  private placeCaret(offset: number): void {
    this.lastCaret = offset;
    if (document.activeElement !== this) return;
    const spot = this.caretSpot(offset);
    if (spot) getSelection()?.collapse(spot[0], spot[1]);
    else getSelection()?.collapse(this, this.childNodes.length);
  }
  /**
   * The DOM spot for text offset `offset`. Where a hidden mark ends, the spot is the start of what follows
   * it (the item's words, or the zero-width space of an empty item), so typing never lands in the mark.
   */
  private caretSpot(offset: number): [Node, number] | null {
    let rest = offset;
    for (const lineEl of this.childNodes) {
      const len = lineEl.nodeName === 'BR' ? 0 : unZW(lineEl.textContent).length;
      if (rest <= len) {
        const walker = document.createTreeWalker(lineEl, NodeFilter.SHOW_TEXT);
        let last: [Node, number] = [lineEl, 0];
        for (let t = walker.nextNode() as Text | null; t; t = walker.nextNode() as Text | null) {
          const n = unZW(t.data).length;
          // at a node's end, go past any zero-width space: before it, the browser types into the mark again
          if (rest < n || (rest === n && !isHiddenMark(t))) return [t, rest === n ? t.data.length : rest];
          last = [t, t.data.length];
          rest -= n;
        }
        return last;
      }
      rest -= len + 1;
    }
    return null;
  }
  /** The line element the caret is on (or null). */
  private lineEl(): HTMLElement | null {
    const sel = getSelection();
    let n: Node | null = sel?.focusNode ?? null;
    if (!n || !this.contains(n)) return null;
    if (n === this) return (this.childNodes[Math.min(sel!.focusOffset, this.childNodes.length - 1)] as HTMLElement) ?? null;
    while (n && n.parentNode !== this) n = n.parentNode;
    return n as HTMLElement | null;
  }
  private markActive(): void {
    const el = document.activeElement === this ? this.lineEl() : null;
    for (const c of this.querySelectorAll('.md-l.active')) if (c !== el) c.classList.remove('active');
    el?.classList?.add('active');
  }
  /** How long the hidden block mark is on the line at text offset `c`. */
  private markOfLine(c: number): number {
    const i = this.value.slice(0, c).split('\n').length - 1;
    const el = this.childNodes[i] as HTMLElement | undefined;
    return Number(el?.dataset?.mark ?? 0);
  }

  override focus(options?: FocusOptions): void {
    super.focus(options);
    this.placeCaret(this.lastCaret);
  }

  // ---------- history (the browser's would break on every re-render)
  private remember(text: string, caret: number): void {
    const now = Date.now();
    const top = this.history.at(-1);
    // typing in one go is one undo step
    if (top && now - this.lastPush < 900 && top.text !== text) this.lastPush = now;
    else if (!top || top.text !== text) {
      this.history.push({ text, caret });
      if (this.history.length > 200) this.history.shift();
      this.lastPush = now;
    }
    this.future = [];
  }
  private step(back: boolean): void {
    const from = back ? this.history : this.future;
    const to = back ? this.future : this.history;
    const s = from.pop();
    if (!s) return;
    to.push({ text: this.value, caret: this.caret() });
    this.render(s.text);
    this.placeCaret(s.caret);
    this.dispatchEvent(new Event('input', { bubbles: true }));
  }

  // ---------- editing
  private pending: { text: string; caret: number } | null = null;
  /**
   * Backspace right after a line's block mark: the mark goes first (the number, the bullet…), the indent stays;
   * the next Backspace then takes the indent away a level (two spaces, or a tab) at a time. A divider or photo
   * line goes whole. False when the caret isn't there.
   */
  private unmark(): boolean {
    const v = this.value;
    const c = this.selectionStart;
    if (c !== this.selectionEnd) return false;
    const { start, text } = this.lineAt(v, c);
    const b = blockOf(text);
    const mark = b ? b.indent.length + b.marker.length : 0;
    let next: string;
    let caret: number;
    if (b && mark && c === start + mark) {
      next = b.kind === 'hr' || b.kind === 'img' ? '' : b.indent + b.rest;
      caret = start + (b.kind === 'hr' || b.kind === 'img' ? 0 : b.indent.length);
    } else {
      // the caret at the end of a line's leading indent: out a level
      const lead = /^[ \t]*/.exec(text)![0];
      if (!lead || c !== start + lead.length) return false;
      // …but a line carried on inside a list item (Shift+Enter) joins the line above again
      if (start > 0 && this.lineEl()?.classList.contains('cont')) {
        this.remember(v, c);
        this.render(v.slice(0, start - 1) + v.slice(start + lead.length));
        this.placeCaret(start - 1);
        this.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
      }
      const cut = lead.endsWith('\t') ? 1 : Math.min(2, lead.length);
      next = text.slice(0, lead.length - cut) + text.slice(lead.length);
      caret = c - cut;
    }
    this.remember(v, c);
    this.render(v.slice(0, start) + next + v.slice(start + text.length));
    this.placeCaret(caret);
    this.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  }

  private onBeforeInput(e: InputEvent): void {
    // the same Backspace when it comes only as an input (a Korean IME sends its keydown as "processing", 229, which
    // the key handler leaves alone): without this the hidden mark could never be deleted
    if (e.inputType === 'deleteContentBackward' && !this.composing && !e.isComposing && this.unmark()) {
      e.preventDefault();
      return;
    }
    if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') {
      e.preventDefault();
      this.step(e.inputType === 'historyUndo');
      return;
    }
    // formatting shortcuts (Ctrl+B …) would add markup the text can't hold
    if (e.inputType.startsWith('format')) {
      e.preventDefault();
      return;
    }
    // typing on a photo's line goes on a new line after it (the photo stays whole)
    if (this.lineEl()?.classList.contains('img') && (e.inputType === 'insertText' || e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak')) {
      e.preventDefault();
      const { end } = this.lineAt(this.value, this.caret());
      this.insert(`\n${e.inputType === 'insertText' ? e.data ?? '' : ''}`, end, end);
      return;
    }
    // Notion's shortcuts at a line's start, on the space after them: [] a to-do, > a toggle, " a quote
    if (e.inputType === 'insertText' && e.data === ' ' && !this.composing && !e.isComposing) {
      const v = this.value;
      const c = this.caret();
      const { start } = this.lineAt(v, c);
      const m = /^(\s*)(\[[ xX]?\]|>|")$/.exec(v.slice(start, c));
      const to = m && !this.lineEl()?.matches('.code, .fence') ? (m[2] === '>' ? '▾ ' : m[2] === '"' ? '| ' : `- [${/x/i.test(m[2]!) ? 'x' : ' '}] `) : null;
      if (to) {
        e.preventDefault();
        this.insert(m![1] + to, start, c);
        return;
      }
    }
    if (!this.pending) this.pending = { text: this.value, caret: this.caret() };
    // a soft break (Shift+Enter): a new line inside the same block — in a list item it goes on under the item's
    // words, in a quote or callout the box carries on; elsewhere a plain new line
    if (e.inputType === 'insertLineBreak' && !e.defaultPrevented) {
      e.preventDefault();
      if (!this.breakWords()) this.insert(this.softBreak());
    }
  }
  /**
   * What a soft break (Shift+Enter) puts in: a new line with spaces under a list item's words, or a quote's or
   * callout's mark; in plain words, Markdown's line break (two spaces before it), so the paragraph goes on.
   */
  private softBreak(): string {
    const v = this.value;
    const c = this.caret();
    const { start, text } = this.lineAt(v, c);
    const el = this.lineEl();
    if (el?.classList.contains('cont') && !el.classList.contains('cont-p')) return `\n${/^\s*/.exec(text)![0]}`;
    const b = blockOf(text);
    if (b && (b.kind === 'li' || b.kind === 'ol' || b.kind === 'task')) return `\n${' '.repeat(b.indent.length + b.marker.length)}`;
    if (b && (b.kind === 'quote' || b.kind === 'callout')) return `\n${b.indent}${b.marker}`;
    // plain words (not in code, a table or a heading): two spaces end the line, unless it has them already
    if (!b && text.trim() && !el?.matches('.code, .tr, .fence') && c - start > 0) return / {2}$/.test(v.slice(0, c)) ? '\n' : '  \n';
    return '\n';
  }
  /**
   * Shift+Enter in plain words: the line breaks where the caret is and stays one with the lines around it — the
   * part before ends in the two spaces, the part after goes on (with them too when the run went on past it).
   * False when it isn't plain words (a list, a quote … : softBreak's).
   */
  private breakWords(): boolean {
    const v = this.value;
    const [c, z] = this.range();
    const { start, end, text } = this.lineAt(v, c);
    if (z > end) return false;
    const el = this.lineEl();
    const inRun = !!el?.classList.contains('cont-p');
    if (blockOf(text) || el?.matches('.code, .tr, .fence, .tsep') || (el?.classList.contains('cont') && !inRun)) return false;
    const before = v.slice(start, c).replace(/ +$/, '');
    // at the start of a paragraph's first line (or an empty one): just a new line above
    if (!before && !inRun) return false;
    const after = v.slice(z, end);
    const words = after.replace(/ +$/, '');
    const goesOn = / {2}$/.test(text) && this.breakAt(v, start, text) >= 0;
    const s = `${before}  \n${words}${goesOn || (words && / {2}$/.test(after)) ? '  ' : ''}`;
    this.remember(v, c);
    this.render(v.slice(0, start) + s + v.slice(end));
    this.placeCaret(start + before.length + 3);
    this.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  }
  /** The list item a carried-on line (Shift+Enter) belongs to: the nearest item above it, less indented. */
  private ownerOf(lines: string[], i: number): { indent: string; marker: string } | null {
    const lead = /^\s*/.exec(lines[i]!)![0].length;
    for (let j = i - 1; j >= 0; j--) {
      const b = blockOf(lines[j]!);
      if (b && (b.kind === 'li' || b.kind === 'ol' || b.kind === 'task') && b.indent.length < lead) return b;
      if (!lines[j]!.trim()) return null;
    }
    return null;
  }
  private onInput(): void {
    // the placeholder follows what is there at once (mid-syllable too, while the redraw waits)
    this.classList.toggle('empty', !unZW(this.textContent).length);
    if (this.pending) {
      this.remember(this.pending.text, this.pending.caret);
      this.pending = null;
    }
    // mid-syllable (Korean IME): leave the DOM alone until the syllable commits
    if (this.composing) return;
    const caret = this.caret();
    const text = this.serialize();
    this.render(text);
    this.placeCaret(caret);
    this.updateMenu(text, caret);
  }
  /** Types `s` at the caret (replacing the selection), as one undo step. */
  private insert(s: string, from = this.selectionStart, to = this.selectionEnd): void {
    const v = this.value;
    this.remember(v, from);
    this.render(v.slice(0, from) + s + v.slice(to));
    this.placeCaret(from + s.length);
    this.dispatchEvent(new Event('input', { bubbles: true }));
  }
  /** ⌘⇧V was pressed: the paste that follows is the plain text. */
  private plainPaste = false;
  private onPaste(e: ClipboardEvent): void {
    // an image paste is the page's business (it may have taken it already)
    const t = (e.clipboardData?.getData('text/plain') ?? '').replace(/\r\n?/g, '\n');
    const html = e.clipboardData?.getData('text/html') ?? '';
    e.preventDefault();
    const plain = this.plainPaste;
    this.plainPaste = false;
    // a link pasted over chosen words links them
    const [s0, s1] = this.range();
    if (s0 !== s1 && /^https?:\/\/\S+$/.test(t.trim()) && !this.value.slice(s0, s1).includes(NL)) {
      return this.insert(`[${this.value.slice(s0, s1)}](${t.trim()})`, s0, s1);
    }
    // from Notion, Docs or a web page: its headings, lists and formatting as Markdown (not inside code)
    const md = plain || this.lineEl()?.matches('.code, .fence') ? null : htmlToMarkdown(html);
    const text = md ?? t;
    if (text) this.insert(text);
  }
  private lineAt(v: string, caret: number): { start: number; end: number; text: string } {
    const start = v.lastIndexOf('\n', caret - 1) + 1;
    const nl = v.indexOf('\n', caret);
    const end = nl === -1 ? v.length : nl;
    return { start, end, text: v.slice(start, end) };
  }
  private onKey(e: KeyboardEvent): void {
    if (this.menu.isOpen && this.menu.onKey(e)) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && !e.altKey && (e.key.toLowerCase() === 'z' || e.key.toLowerCase() === 'y')) {
      e.preventDefault();
      this.step(e.key.toLowerCase() === 'z' && !e.shiftKey);
      return;
    }
    if (e.isComposing || e.keyCode === 229) return;
    if (mod && e.shiftKey && e.key.toLowerCase() === 'v') this.plainPaste = true;
    if (mod && this.shortcut(e)) {
      e.preventDefault();
      return;
    }
    // Backspace at the start of the line after a photo (or Delete at the end of the line before one) takes
    // the photo's line out whole, as a block; joining the two would break the photo's line
    if ((e.key === 'Backspace' || e.key === 'Delete') && !mod && !e.altKey && this.selectionStart === this.selectionEnd) {
      const v = this.value;
      const c = this.selectionStart;
      const { start, end } = this.lineAt(v, c);
      const lines = v.split(NL);
      const i = v.slice(0, c).split(NL).length - 1;
      const j = e.key === 'Backspace' && c === start ? i - 1 : e.key === 'Delete' && c === end ? i + 1 : -1;
      if (j >= 0 && j < lines.length && IMG_LINE.test(lines[j]!)) {
        e.preventDefault();
        const [gone] = lines.splice(j, 1);
        this.remember(v, c);
        this.render(lines.join(NL));
        this.placeCaret(e.key === 'Backspace' ? c - gone!.length - 1 : c);
        this.dispatchEvent(new Event('input', { bubbles: true }));
        return;
      }
    }
    // at a line's break (Shift+Enter, its two spaces after the caret): Delete joins the next line on, → goes to it
    if ((e.key === 'Delete' || e.key === 'ArrowRight') && !mod && !e.shiftKey && !e.altKey && this.selectionStart === this.selectionEnd) {
      const v = this.value;
      const c = this.selectionStart;
      const { start, end, text } = this.lineAt(v, c);
      if (c === this.breakAt(v, start, text)) {
        e.preventDefault();
        if (e.key === 'ArrowRight') return this.placeCaret(end + 1);
        this.remember(v, c);
        this.render(v.slice(0, c) + v.slice(end + 1));
        this.placeCaret(c);
        this.dispatchEvent(new Event('input', { bubbles: true }));
        return;
      }
    }
    // Backspace at the start of a paragraph's soft-broken line joins it back (its two spaces go too)
    if (e.key === 'Backspace' && !mod && !e.altKey && this.selectionStart === this.selectionEnd && this.lineEl()?.classList.contains('cont-p')) {
      const v = this.value;
      const c = this.selectionStart;
      const { start } = this.lineAt(v, c);
      const gap = / {2,}\n$/.exec(v.slice(0, start))?.[0].length ?? 0;
      if (c === start && gap) {
        e.preventDefault();
        this.remember(v, c);
        this.render(v.slice(0, start - gap) + v.slice(start));
        this.placeCaret(start - gap);
        this.dispatchEvent(new Event('input', { bubbles: true }));
        return;
      }
    }
    if ((e.key === 'Backspace' || e.key === 'ArrowLeft') && !mod && !e.shiftKey && !e.altKey) {
      const v = this.value;
      const c = this.selectionStart;
      if (c === this.selectionEnd) {
        const { start, text } = this.lineAt(v, c);
        const b = blockOf(text);
        const mark = b ? b.indent.length + b.marker.length : 0;
        if (b && mark && c === start + mark) {
          e.preventDefault();
          if (e.key === 'ArrowLeft') {
            this.placeCaret(start > 0 ? start - 1 : start + mark);
            return;
          }
          this.unmark();
          return;
        }
        if (e.key === 'Backspace' && this.unmark()) {
          e.preventDefault();
          return;
        }
      }
    }
    if ((e.key === 'Tab' || e.key === 'Enter') && !mod && !e.altKey && this.selectionStart === this.selectionEnd) {
      const v = this.value;
      const c = this.selectionStart;
      const { start, end, text } = this.lineAt(v, c);
      if (isRow(text) && !isSep(text)) {
        e.preventDefault();
        const pipes = pipesOf(text);
        const at = c - start;
        const cells = pipes.length - 1;
        const newRow = `|${'  |'.repeat(cells)}`;
        const addRow = () => {
          this.remember(v, c);
          this.render(`${v.slice(0, end)}
${newRow}${v.slice(end)}`);
          this.placeCaret(end + 3);
          this.dispatchEvent(new Event('input', { bubbles: true }));
        };
        if (e.key === 'Enter') return addRow();
        if (e.shiftKey) {
          // the cell before this one (or the last cell of the row above)
          const before = pipes.filter((p) => p < at);
          if (before.length >= 2) this.placeCaret(start + before[before.length - 2]! + 2);
          else if (start > 0) {
            const up = this.lineAt(v, start - 1);
            const upPipes = pipesOf(up.text);
            this.placeCaret(isRow(up.text) && !isSep(up.text) && upPipes.length > 1 ? up.start + upPipes[upPipes.length - 2]! + 2 : start - 1);
          }
          return;
        }
        // the next cell, the next row's first cell, or a new row
        const nextPipe = pipes.find((p) => p >= at);
        const after = pipes.filter((p) => p >= at);
        if (nextPipe !== undefined && after.length >= 2) return this.placeCaret(start + nextPipe + 2);
        let n = end + 1;
        let below = n <= v.length ? this.lineAt(v, n) : null;
        if (below && isSep(below.text)) {
          n = below.end + 1;
          below = n <= v.length ? this.lineAt(v, n) : null;
        }
        if (below && isRow(below.text) && n <= v.length) return this.placeCaret(below.start + (pipesOf(below.text)[0] ?? 0) + 2);
        return addRow();
      }
    }
    if (e.key === 'Tab') {
      // indent / outdent every line the selection touches
      e.preventDefault();
      const v = this.value;
      const a = this.selectionStart;
      const b = this.selectionEnd;
      const first = v.lastIndexOf('\n', a - 1) + 1;
      const lines = v.slice(first, this.lineAt(v, b).end).split('\n');
      let shift = 0;
      const out = lines.map((l, i) => {
        if (!e.shiftKey) {
          if (i === 0) shift = 2;
          return `  ${l}`;
        }
        const cut = /^ {1,2}|^\t/.exec(l)?.[0].length ?? 0;
        if (i === 0) shift = -cut;
        return l.slice(cut);
      });
      this.remember(v, a);
      const end = first + lines.join('\n').length;
      this.render(v.slice(0, first) + out.join('\n') + v.slice(end));
      this.placeCaret(Math.max(first, a + shift));
      this.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey && !mod) {
      // a list carries on; an empty item ends it
      const v = this.value;
      const c = this.selectionStart;
      if (c !== this.selectionEnd) return;
      const { start, text } = this.lineAt(v, c);
      // a toggle: Enter on its title starts the first line inside it (opening it); an empty one drops its arrow.
      // Inside it, Enter goes on at the same depth, and on an empty line steps back out of it.
      const tg = TOGGLE.exec(text);
      if (tg) {
        e.preventDefault();
        if (!tg[3]!.trim()) {
          this.remember(v, c);
          this.render(v.slice(0, start) + tg[1] + v.slice(start + text.length));
          this.placeCaret(start + tg[1]!.length);
          this.dispatchEvent(new Event('input', { bubbles: true }));
          return;
        }
        const opened = tg[2]!.startsWith('▸') ? `${v.slice(0, start)}${tg[1]}▾ ${v.slice(start + tg[1]!.length + 2)}` : v;
        // (▸ and ▾ are one character each: the caret stays where it was)
        const at = c;
        this.remember(v, c);
        const nl = `\n${tg[1]}  `;
        const end = this.lineAt(opened, at).end;
        // mid-title: the rest of the title goes inside with the caret
        const tail = opened.slice(at, end);
        this.render(opened.slice(0, at) + nl + tail + opened.slice(end));
        this.placeCaret(at + nl.length);
        this.dispatchEvent(new Event('input', { bubbles: true }));
        return;
      }
      if (this.lineEl()?.classList.contains('tg-text')) {
        e.preventDefault();
        const lead = /^\s*/.exec(text)![0];
        if (!text.trim()) {
          const out = lead.slice(0, Math.max(0, lead.length - 2));
          this.remember(v, c);
          this.render(v.slice(0, start) + out + v.slice(start + text.length));
          this.placeCaret(start + out.length);
          this.dispatchEvent(new Event('input', { bubbles: true }));
          return;
        }
        this.insert(`\n${lead}`);
        return;
      }
      // on a line carried on inside an item: the next item
      if (this.lineEl()?.classList.contains('cont')) {
        const lines = v.split(NL);
        const owner = this.ownerOf(lines, v.slice(0, c).split(NL).length - 1);
        if (owner) {
          e.preventDefault();
          const num = /^(\d+)\. $/.exec(owner.marker);
          this.insert(`\n${owner.indent}${num ? `${Number(num[1]) + 1}. ` : owner.marker.replace(/\[[xX]\]/, '[ ]')}`);
          return;
        }
      }
      // plain words broken by Shift+Enter: Enter splits the line in two where the caret is — the rows before end
      // there (their break goes), the rest is a line of its own (with the rows after it)
      const el = this.lineEl();
      const brk = this.breakAt(v, start, text);
      const inRun = !!el?.classList.contains('cont-p');
      if ((inRun || brk >= 0) && !blockOf(text) && !e.isComposing) {
        e.preventDefault();
        const left = c === start && inRun ? v.slice(0, start - 1).replace(/ +$/, '') : v.slice(0, c).replace(/ +$/, '');
        const right = c === brk ? `\n${v.slice(this.lineAt(v, c).end + 1)}` : v.slice(c);
        this.remember(v, c);
        this.render(`${left}\n${right}`);
        this.placeCaret(left.length + 1);
        this.dispatchEvent(new Event('input', { bubbles: true }));
        return;
      }
      const m = /^(\s*)([-*] \[[ xX]\] |[-*+] |(\d+)\. |> ?\[!\w+\] ?|> |\| (?!.*\|\s*$))/.exec(text);
      if (!m) return;
      e.preventDefault();
      if (text.trim() === m[0].trim()) {
        // empty item: a nested one steps out a level, a top-level one drops its marker
        const indent = m[1]!;
        const next = indent ? indent.slice(0, Math.max(0, indent.length - 2)) + m[2] : '';
        this.remember(v, c);
        this.render(v.slice(0, start) + next + v.slice(start + text.length));
        this.placeCaret(start + next.length);
        this.dispatchEvent(new Event('input', { bubbles: true }));
        return;
      }
      const next = m[3] ? `${Number(m[3]) + 1}. ` : m[2]!.replace(/\[[xX]\]/, '[ ]');
      this.insert(`\n${m[1]}${next}`);
    }
  }
  /**
   * Notion's keys: ⌘B bold, ⌘I italic, ⌘⇧X strike, ⌘E code, ⌘⇧H highlight, ⌘K link; ⌘D a copy of the block,
   * ⌘⇧↑/↓ moves it, ⌘⌥0–8 turns it into text, a heading, a to-do, a list, a quote, a callout or code;
   * ⌘Enter ticks a to-do. True when the key was one of them.
   */
  private shortcut(e: KeyboardEvent): boolean {
    const k = e.key.toLowerCase();
    if (!e.altKey) {
      if (k === 'b' && !e.shiftKey) return this.format('bold'), true;
      if (k === 'i' && !e.shiftKey) return this.format('italic'), true;
      if (k === 'x' && e.shiftKey) return this.format('strike'), true;
      if (k === 'e' && !e.shiftKey) return this.format('code'), true;
      if (k === 'h' && e.shiftKey) return this.format('hl'), true;
      if (k === 'k' && !e.shiftKey) return this.format('link'), true;
      if (k === 'd' && !e.shiftKey) return this.duplicateBlock(this.lineIndexAtCaret()), true;
      if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && e.shiftKey) return this.nudgeBlock(e.key === 'ArrowUp' ? -1 : 1), true;
      if (e.key === 'Enter' && !e.shiftKey) {
        const i = this.lineIndexAtCaret();
        const lines = this.value.split(NL);
        if (!/^\s*[-*] \[[ xX]\] /.test(lines[i] ?? '')) return false;
        const v = this.value;
        lines[i] = lines[i]!.replace(/\[([ xX])\]/, (_, c: string) => (c === ' ' ? '[x]' : '[ ]'));
        this.commit(lines.join(NL), v, this.caret());
        return true;
      }
      return false;
    }
    const turn: Record<string, TurnInto> = { Digit0: 'text', Digit1: 'h1', Digit2: 'h2', Digit3: 'h3', Digit4: 'todo', Digit5: 'ul', Digit6: 'ol', Digit7: 'callout', Digit8: 'quote', Digit9: 'code' };
    const to = turn[e.code];
    if (!to) return false;
    this.turnInto(this.lineIndexAtCaret(), to);
    return true;
  }
  /** Dragging a photo's corner: it follows the pointer live, and the width goes into its line on release. */
  private onGrip(e: PointerEvent): void {
    const grip = (e.target as Element).closest<HTMLElement>('.md-img-grip');
    if (!grip || e.button !== 0) return;
    e.preventDefault();
    const box = grip.closest<HTMLElement>('.md-img')!;
    const img = box.querySelector('img')!;
    const x0 = e.clientX;
    const w0 = img.getBoundingClientRect().width;
    const max = this.clientWidth;
    let w = w0;
    box.classList.add('resizing', 'sized');
    try {
      grip.setPointerCapture(e.pointerId);
    } catch { /* a pointer that can't be captured still drags while over the corner */ }
    const move = (ev: PointerEvent) => {
      w = Math.max(80, Math.min(max, w0 + ev.clientX - x0));
      img.style.width = `${w}px`;
    };
    const up = () => {
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', up);
      grip.removeEventListener('pointercancel', up);
      box.classList.remove('resizing');
      // a click on the corner leaves the size alone
      if (Math.abs(w - w0) >= 2) this.resizePhoto(box, w >= max - 1 ? max : w);
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
    grip.addEventListener('pointercancel', up);
  }
  /** Writes a photo's width into its line (null: back to its own size), as one undo step. */
  private resizePhoto(box: HTMLElement, width: number | null): void {
    const i = [...this.childNodes].indexOf(box.parentElement!);
    if (i < 0) return;
    const v = this.value;
    const lines = v.split(NL);
    const next = imageLine(box.dataset.ref!, width);
    if (lines[i] === next) return;
    lines[i] = next;
    this.remember(v, this.caret());
    this.render(lines.join(NL));
    this.dispatchEvent(new Event('input', { bubbles: true }));
  }
  private onClick(e: MouseEvent): void {
    const t = e.target as HTMLElement;
    if (t.closest('.md-img-grip')) return;
    // a photo: opens large; its buttons copy it or take it out of the text
    const photo = t.closest<HTMLElement>('.md-img');
    if (photo) {
      const action = t.closest<HTMLElement>('.md-img-btn')?.dataset.act ?? 'open';
      if (action === 'remove') {
        const i = [...this.childNodes].indexOf(photo.parentElement!);
        if (i < 0) return;
        const v = this.value;
        const lines = v.split('\n');
        lines.splice(i, 1);
        this.remember(v, this.caret());
        this.render(lines.join('\n'));
        this.dispatchEvent(new Event('input', { bubbles: true }));
      }
      this.dispatchEvent(new CustomEvent('md-image', { bubbles: true, detail: { id: photo.dataset.ref, action } }));
      return;
    }
    // a toggle's arrow folds it or opens it
    const tg = t.closest('.mk-tg');
    if (tg) {
      const i = [...this.childNodes].indexOf(tg.parentElement!);
      if (i >= 0) this.fold(i);
      return;
    }
    // a box ticks
    const box = t.closest('.mk-task');
    if (box) {
      const lineEl = box.parentElement!;
      const i = [...this.childNodes].indexOf(lineEl);
      if (i < 0) return;
      const v = this.value.split('\n');
      v[i] = v[i]!.replace(/\[([ xX])\]/, (_, c: string) => (c === ' ' ? '[x]' : '[ ]'));
      this.remember(this.value, this.caret());
      this.render(v.join('\n'));
      this.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    // Ctrl/⌘-click opens a link
    const link = t.closest<HTMLElement>('.md-link');
    if (link && (e.ctrlKey || e.metaKey)) window.open(link.dataset.href, '_blank', 'noopener');
  }


  // ---------- columns: `::: col` starts a column (the first one starts the row of columns), `:::` ends the row.
  // The lines stay one list (that is the text); a grid puts each column's lines side by side.
  private layoutColumns(lines: string[]): void {
    const kids = [...this.childNodes] as HTMLElement[];
    const any = lines.some((l) => COL_START.test(l));
    this.classList.toggle('has-cols', any);
    if (!any) {
      for (const k of kids) if (k.style?.gridArea) k.style.gridArea = '';
      return;
    }
    let row = 1;
    let i = 0;
    while (i < lines.length) {
      if (!COL_START.test(lines[i]!)) {
        kids[i]!.style.gridArea = `${row++} / 1 / auto / -1`;
        i++;
        continue;
      }
      // a row of columns: its columns' lines, until `:::` (or the end)
      const cols: number[][] = [];
      while (i < lines.length && !COL_END.test(lines[i]!)) {
        if (COL_START.test(lines[i]!)) cols.push([]);
        cols.at(-1)!.push(i);
        i++;
      }
      const span = 12 / Math.min(4, cols.length) | 0;
      cols.forEach((col, k) => col.forEach((at, r) => {
        const from = k < 4 ? k * span + 1 : 1;
        kids[at]!.style.gridArea = `${row + r} / ${from} / auto / span ${span}`;
      }));
      row += Math.max(...cols.map((c) => c.length));
      if (i < lines.length) kids[i]!.style.gridArea = `${row++} / 1 / auto / -1`;
      i++;
    }
  }

  // ---------- the selection, as text offsets
  /** The selection's start and end in the text (in order). */
  range(): [number, number] {
    const sel = getSelection();
    if (!sel?.anchorNode || !sel.focusNode || !this.contains(sel.anchorNode) || !this.contains(sel.focusNode)) return [this.lastCaret, this.lastCaret];
    const a = this.offsetOf(sel.anchorNode, sel.anchorOffset);
    const f = this.offsetOf(sel.focusNode, sel.focusOffset);
    return a <= f ? [a, f] : [f, a];
  }
  private select(start: number, end: number): void {
    const a = this.caretSpot(start);
    const b = this.caretSpot(end);
    if (a && b) getSelection()?.setBaseAndExtent(a[0], a[1], b[0], b[1]);
  }
  private commit(next: string, from: string, caret: number, sel?: [number, number]): void {
    this.remember(from, caret);
    this.render(next);
    // the page hears the change first (its redraw puts the caret back), then the words stay chosen
    this.dispatchEvent(new Event('input', { bubbles: true }));
    if (sel) this.select(sel[0], sel[1]);
  }

  /** The marks each inline format puts around words. */
  private static MARKS: Record<Exclude<Format, 'link'>, [string, string]> = { bold: ['**', '**'], italic: ['*', '*'], strike: ['~~', '~~'], code: ['`', '`'], hl: ['==', '=='] };

  /**
   * Bold, italic, strike, code or highlight on the selection (each line's words on their own, block marks left
   * out), or off when it is that already; with nothing chosen the marks go in with the caret between them.
   * A link wraps the words as [words](…) with the caret where the address goes.
   */
  format(kind: Format): void {
    const v = this.value;
    const [s, e] = this.range();
    if (kind === 'link') {
      const words = v.slice(s, e).replace(/\n/g, ' ');
      const ins = `[${words}]()`;
      this.commit(v.slice(0, s) + ins + v.slice(e), v, s);
      this.placeCaret(s + (words ? ins.length - 1 : 1));
      return;
    }
    const [open, close] = MdEditor.MARKS[kind];
    this.wrap(v, s, e, open, close);
  }
  /** A text colour on the selection (null: back to the text's own colour). */
  color(name: TextColor | null): void {
    const v = this.value;
    const [s, e] = this.range();
    // already coloured right around it: change or drop that colour
    const before = /\{(\w+)\}$/.exec(v.slice(Math.max(0, s - 10), s));
    if (before && v.slice(e, e + 3) === '{/}') {
      const from = s - before[0].length;
      const open = name ? `{${name}}` : '';
      const inner = v.slice(s, e);
      this.commit(v.slice(0, from) + open + inner + (name ? '{/}' : '') + v.slice(e + 3), v, s, [from + open.length, from + open.length + inner.length]);
      return;
    }
    if (!name) return;
    this.wrap(v, s, e, `{${name}}`, '{/}');
  }
  private wrap(v: string, s: number, e: number, open: string, close: string): void {
    if (s === e) {
      this.commit(v.slice(0, s) + open + close + v.slice(e), v, s);
      this.placeCaret(s + open.length);
      return;
    }
    // on already: the marks come off
    if (v.slice(s - open.length, s) === open && v.slice(e, e + close.length) === close) {
      const inner = v.slice(s, e);
      this.commit(v.slice(0, s - open.length) + inner + v.slice(e + close.length), v, s, [s - open.length, e - open.length]);
      return;
    }
    // each line's part on its own: past its block mark, without the spaces at its ends
    const parts: [number, number][] = [];
    let at = v.lastIndexOf('\n', s - 1) + 1;
    while (at <= e) {
      const nl = v.indexOf('\n', at);
      const end = nl === -1 ? v.length : nl;
      const b = blockOf(v.slice(at, end));
      let a = Math.max(s, at + (b ? b.indent.length + b.marker.length : 0));
      let z = Math.min(e, end);
      while (a < z && v[a] === ' ') a++;
      while (z > a && v[z - 1] === ' ') z--;
      if (z > a) parts.push([a, z]);
      if (nl === -1) break;
      at = nl + 1;
    }
    if (!parts.length) return;
    let out = v;
    for (const [a, z] of [...parts].reverse()) out = out.slice(0, a) + open + out.slice(a, z) + close + out.slice(z);
    const first = parts[0]!;
    const last = parts.at(-1)!;
    this.commit(out, v, s, [first[0] + open.length, last[1] + (parts.length - 1) * (open.length + close.length) + open.length]);
  }

  // ---------- blocks: a line, the lines carried on from it (Shift+Enter) and the lines under it that are indented
  // deeper (its children)
  /** The line index of `el` (a line of this editor), or -1. */
  indexOfLine(el: Element): number {
    return [...this.childNodes].indexOf(el as ChildNode);
  }
  private static depth = (l: string) => /^[ \t]*/.exec(l)![0].replace(/\t/g, '  ').length;
  /**
   * Line j goes on from the plain line above it (that one ends in two spaces: Shift+Enter) — one line, broken.
   * A line of spaces alone in such a run is an empty row of it; an empty line ends it.
   */
  private static soft = (lines: string[], j: number): boolean => {
    if (j <= 0 || blockOf(lines[j]!) || !/ {2}$/.test(lines[j - 1]!) || blockOf(lines[j - 1]!)) return false;
    if (!lines[j]!.trim() && !/ {2}$/.test(lines[j]!)) return false;
    return !!lines[j - 1]!.trim() || MdEditor.soft(lines, j - 1);
  };
  /** The end of line i's own lines: it and the lines broken off it (Shift+Enter), not the ones under it. */
  private ownEnd(lines: string[], i: number): number {
    let j = i + 1;
    while (j < lines.length && (MdEditor.soft(lines, j) || this.carried(lines, j))) j++;
    return j;
  }
  /** Where line `text` (starting at `start`) breaks on to the next one (Shift+Enter): before its two spaces; or -1. */
  private breakAt(v: string, start: number, text: string): number {
    if (!/ {2}$/.test(text) || blockOf(text)) return -1;
    const lines = v.slice(0, start).split(NL);
    const j = lines.length;
    const all = v.split(NL);
    return MdEditor.soft(all, j) ? start + text.replace(/ +$/, '').length : -1;
  }
  /** Line j is carried on inside the list item above it (Shift+Enter there). */
  private carried(lines: string[], j: number): boolean {
    return !blockOf(lines[j]!) && /^\s+\S/.test(lines[j]!) && !!this.ownerOf(lines, j);
  }
  /** Lines i…end-1 are line i's block. */
  private blockEnd(lines: string[], i: number): number {
    const d = MdEditor.depth(lines[i]!);
    let j = i + 1;
    if (!lines[i]!.trim()) return j;
    while (j < lines.length && ((lines[j]!.trim() && MdEditor.depth(lines[j]!) > d) || MdEditor.soft(lines, j))) j++;
    return j;
  }
  /** The first line of the block line i is in (a carried-on line belongs to the line it goes on from). */
  private blockStart(lines: string[], i: number): number {
    while (i > 0 && (MdEditor.soft(lines, i) || this.carried(lines, i))) i--;
    return i;
  }
  /** Lines [start, end) of the block line i is in. */
  blockRange(i: number): [number, number] {
    const lines = this.value.split(NL);
    const s = this.blockStart(lines, Math.max(0, Math.min(i, lines.length - 1)));
    return [s, this.blockEnd(lines, s)];
  }
  /** The block the caret is in: its first line. */
  private lineIndexAtCaret(): number {
    const i = this.value.slice(0, this.range()[0]).split(NL).length - 1;
    return this.blockStart(this.value.split(NL), i);
  }
  /** Opens toggle line `i`, or folds it away. */
  fold(i: number): void {
    const v = this.value;
    const lines = v.split(NL);
    const m = TOGGLE.exec(lines[i] ?? '');
    if (!m) return;
    lines[i] = `${m[1]}${m[2]!.startsWith('▾') ? '▸' : '▾'} ${m[3]}`;
    this.commit(lines.join(NL), v, this.caret());
  }
  /** Turns line `i` into another kind of block (its words kept, with the lines broken off it: one line). */
  turnInto(i: number, kind: TurnInto): void {
    const v = this.value;
    const lines = v.split(NL);
    const text = lines[i];
    if (text === undefined) return;
    const m = MARKER.exec(text)!;
    const indent = m[1] ?? '';
    const e = this.ownEnd(lines, i);
    // each row's words, without what carried it on (a list's indent, the break's two spaces)
    const rows = [text.slice(m[0].length), ...lines.slice(i + 1, e).map((l) => l.replace(/^\s+/, ''))].map((w) => w.replace(/ +$/, ''));
    const prefix: Record<TurnInto, string> = { text: '', h1: '# ', h2: '## ', h3: '### ', ul: '- ', ol: '1. ', todo: '- [ ] ', toggle: '▾ ', quote: '| ', callout: '> [!note] ', code: '' };
    const p = prefix[kind];
    let out: string[];
    if (kind === 'code') out = ['```', ...rows, '```'];
    // one-row blocks: the rows run on as one
    else if (kind.startsWith('h') || kind === 'toggle') out = [(kind === 'toggle' ? indent : '') + p + rows.filter(Boolean).join(' ')];
    // plain words: the rows broken (two spaces), an empty one kept as spaces alone
    else if (kind === 'text') out = rows.map((w, k) => (k ? '' : indent) + w + (k < rows.length - 1 ? '  ' : ''));
    // a list item: the rows go on under its words
    else if (kind === 'ul' || kind === 'ol' || kind === 'todo') out = [indent + p + rows[0], ...rows.slice(1).filter(Boolean).map((w) => indent + ' '.repeat(p.length) + w)];
    // a quote or a callout: a row each, one box
    else out = rows.map((w) => indent + p + w);
    lines.splice(i, e - i, ...out);
    const startOf = lines.slice(0, i).join(NL).length + (i ? 1 : 0);
    this.commit(lines.join(NL), v, this.caret());
    this.focus();
    this.placeCaret(startOf + (kind === 'code' ? 4 + rows[0]!.length : out[0]!.length));
  }
  /** A copy of line i's block right under it. */
  duplicateBlock(i: number): void {
    const v = this.value;
    const lines = v.split(NL);
    if (i < 0 || i >= lines.length) return;
    const end = this.blockEnd(lines, i);
    lines.splice(end, 0, ...lines.slice(i, end));
    this.commit(lines.join(NL), v, this.caret());
  }
  deleteBlock(i: number): void {
    const v = this.value;
    const lines = v.split(NL);
    if (i < 0 || i >= lines.length) return;
    lines.splice(i, this.blockEnd(lines, i) - i);
    const at = Math.min(lines.slice(0, i).join(NL).length + (i ? 1 : 0), lines.join(NL).length);
    this.commit(lines.join(NL), v, this.caret());
    this.placeCaret(at);
  }
  /** Moves line i's block so it starts at line `to` (counted before the move). */
  moveBlock(i: number, to: number): void {
    const v = this.value;
    const lines = v.split(NL);
    if (i < 0 || i >= lines.length) return;
    const end = this.blockEnd(lines, i);
    if (to >= i && to <= end) return;
    const block = lines.splice(i, end - i);
    const at = to > i ? to - block.length : to;
    lines.splice(at, 0, ...block);
    this.commit(lines.join(NL), v, this.caret());
    if (document.activeElement === this) this.placeCaret(lines.slice(0, at).join(NL).length + (at ? 1 : 0) + block[0]!.length);
  }
  /** One block up or down past its neighbour (the block the caret is in). */
  private nudgeBlock(dir: -1 | 1): void {
    this.nudge(this.lineIndexAtCaret(), dir);
  }
  /** Line i's block one block up or down past its neighbour at its depth; where it starts now (or i, unmoved). */
  nudge(i: number, dir: -1 | 1): number {
    const lines = this.value.split(NL);
    if (i < 0 || i >= lines.length) return i;
    const d = MdEditor.depth(lines[i]!);
    const size = this.blockEnd(lines, i) - i;
    if (dir < 0) {
      if (i === 0) return i;
      // the start of the block above at this depth
      let j = this.blockStart(lines, i - 1);
      while (j > 0 && lines[j]!.trim() && MdEditor.depth(lines[j]!) > d) j = this.blockStart(lines, j - 1);
      this.moveBlock(i, j);
      return j;
    }
    const end = this.blockEnd(lines, i);
    if (end >= lines.length) return i;
    const to = this.blockEnd(lines, end);
    this.moveBlock(i, to);
    return to - size;
  }
  /** A new empty line under line i's block, with the / menu open on it. */
  addBelow(i: number): void {
    const v = this.value;
    const lines = v.split(NL);
    const end = Math.min(lines.length, this.blockEnd(lines, Math.max(0, i)));
    lines.splice(end, 0, '/');
    const at = lines.slice(0, end).join(NL).length + (end ? 1 : 0) + 1;
    this.commit(lines.join(NL), v, this.caret());
    this.focus();
    this.placeCaret(at);
    this.updateMenu(this.value, at);
  }
  /** A new empty line over line i's block, with the / menu open on it. */
  addAbove(i: number): void {
    const v = this.value;
    const lines = v.split(NL);
    const at = this.blockStart(lines, Math.max(0, Math.min(i, lines.length - 1)));
    lines.splice(at, 0, '/');
    const c = lines.slice(0, at).join(NL).length + (at ? 1 : 0) + 1;
    this.commit(lines.join(NL), v, this.caret());
    this.focus();
    this.placeCaret(c);
    this.updateMenu(this.value, c);
  }
  /** The blocks starting at lines `starts`, in order, each once (a block inside another picked one goes with it). */
  private spans(starts: number[]): [number, number][] {
    const lines = this.value.split(NL);
    const out: [number, number][] = [];
    for (const i of [...new Set(starts)].sort((a, b) => a - b)) {
      if (i < 0 || i >= lines.length || (out.length && i < out.at(-1)![1])) continue;
      out.push([i, this.blockEnd(lines, i)]);
    }
    return out;
  }
  /** The text of those blocks (as copied). */
  blocksText(starts: number[]): string {
    const lines = this.value.split(NL);
    return this.spans(starts).map(([s, e]) => lines.slice(s, e).join(NL)).join(NL);
  }
  /** Those blocks gone, in one step (one undo). */
  deleteBlocks(starts: number[]): void {
    const v = this.value;
    const lines = v.split(NL);
    const spans = this.spans(starts);
    if (!spans.length) return;
    for (const [s, e] of spans.reverse()) lines.splice(s, e - s);
    const i = spans.at(-1)![0];
    const at = Math.min(lines.slice(0, i).join(NL).length + (i ? 1 : 0), lines.join(NL).length);
    this.commit(lines.join(NL), v, this.caret());
    this.placeCaret(at);
  }
  /** A copy of each of those blocks right under it, in one step. */
  duplicateBlocks(starts: number[]): void {
    const v = this.value;
    const lines = v.split(NL);
    const spans = this.spans(starts);
    if (!spans.length) return;
    for (const [s, e] of spans.reverse()) lines.splice(e, 0, ...lines.slice(s, e));
    this.commit(lines.join(NL), v, this.caret());
  }
  /** The caret at the end of line i's first row (to type there). */
  editAt(i: number): void {
    const lines = this.value.split(NL);
    if (i < 0 || i >= lines.length) return;
    this.focus();
    this.placeCaret(lines.slice(0, i + 1).join(NL).length);
  }
  /** Line i's words in a colour (null: its own) — with the lines broken off it (Shift+Enter), one line. */
  colorLine(i: number, name: TextColor | null): void {
    const v = this.value;
    const lines = v.split(NL);
    if (lines[i] === undefined) return;
    for (let k = i; k < this.ownEnd(lines, i); k++) {
      const text = lines[k]!;
      const b = k === i ? blockOf(text) : null;
      // past the block's mark (or a carried row's indent); the break's spaces stay outside the colour
      const mark = b ? b.indent.length + b.marker.length : /^\s*/.exec(text)![0].length;
      const [, body, tail] = /^(.*?)( *)$/.exec(text.slice(mark))!;
      let words = body!.replace(/^\{\w+\}((?:(?!\{\/\}).)*)\{\/\}$/, '$1');
      if (name && words) words = `{${name}}${words}{/}`;
      lines[k] = text.slice(0, mark) + words + tail;
    }
    this.commit(lines.join(NL), v, this.caret());
  }

  // ---------- the / menu (blocks) and the @ menu (people)
  private updateMenu(text: string, caret: number): void {
    const { start, text: ln } = this.lineAt(text, caret);
    const before = ln.slice(0, caret - start);
    const at = this.people ? /(^|\s)@([^\s@\[\]()]{0,20})$/.exec(before) : null;
    if (at) {
      const q = at[2]!.toLowerCase();
      const items: MenuItem[] = this.people!().filter((p) => !q || p.name.toLowerCase().includes(q))
        .slice(0, 8).map((p) => ({ label: p.name, hint: '@', face: p, run: () => this.applyMention(p) }));
      if (!items.length) return this.closeMenu();
      this.menuAt = caret - at[2]!.length - 1;
      return this.menu.show(items);
    }
    const m = /(^|\s)\/([^\s/]{0,20})$/.exec(before);
    if (!m) return this.closeMenu();
    const q = m[2]!.toLowerCase();
    const commands: MenuItem[] = (this.commands?.() ?? [])
      .filter((c) => !q || c.label.toLowerCase().includes(q) || (c.text ?? '').toLowerCase().includes(q) || (c.keys ?? []).some((k) => k.includes(q)))
      .map((c) => ({ label: c.label, hint: c.hint, example: c.example, icon: c.icon, run: () => this.applyCommand(c) }));
    const blocks = this.slashBlocks ? BLOCKS : [];
    const items: MenuItem[] = [...commands, ...blocks.filter((b) => !q || b.label.toLowerCase().includes(q) || b.keys.includes(q))
      .map((b) => ({ label: b.label, hint: b.hint, icon: b.icon, run: () => this.applyBlock(b) }))];
    if (!items.length) return this.closeMenu();
    this.menuAt = caret - m[2]!.length - 1;
    this.menu.show(items);
  }
  private closeMenu(): void {
    this.menu.close();
  }
  /** Puts a mention of `p` where "@query" was typed (a space after it, to type on). */
  private applyMention(p: { uid: string; name: string }): void {
    const v = this.value;
    const caret = this.caret();
    this.closeMenu();
    const ins = `@[${p.name.replace(/[\[\]()]/g, '')}](user:${p.uid}) `;
    this.remember(v, caret);
    this.render(v.slice(0, this.menuAt) + ins + v.slice(caret));
    this.placeCaret(this.menuAt + ins.length);
    this.dispatchEvent(new Event('input', { bubbles: true }));
  }
  /** Puts a command's text where its "/query" was typed, or clears that and runs it. */
  private applyCommand(c: EditorCommand): void {
    const v = this.value;
    const caret = this.caret();
    const at = this.menuAt;
    this.closeMenu();
    const text = c.text ?? '';
    this.remember(v, caret);
    this.render(v.slice(0, at) + text + v.slice(caret));
    this.placeCaret(at + text.length);
    this.dispatchEvent(new Event('input', { bubbles: true }));
    c.run?.();
  }
  /** Turns the line into the block (the "/query" typed for it goes). */
  private applyBlock(b: (typeof BLOCKS)[number]): void {
    const v = this.value;
    const caret = this.caret();
    this.closeMenu();
    const without = v.slice(0, this.menuAt) + v.slice(caret);
    const { start, end, text } = this.lineAt(without, this.menuAt);
    this.remember(v, caret);
    // (Text has an empty prefix: the line's mark comes off)
    if (b.prefix !== undefined) {
      const m = MARKER.exec(text)!;
      const rest = text.slice(m[0].length);
      const lineText = m[1] + b.prefix + rest.replace(/\s+$/, '');
      this.render(without.slice(0, start) + lineText + without.slice(end));
      this.placeCaret(start + lineText.length);
    } else {
      const ins = b.insert!();
      const at = this.menuAt;
      this.render(without.slice(0, at) + ins + without.slice(at));
      // a code block: the caret goes inside it; a table: into its first header cell
      // columns: into the first column
      this.placeCaret(b.id === 'code' ? at + 4 : b.id === 'table' ? at + 2 : b.id.startsWith('cols') ? at + 8 : at + ins.length);
    }
    this.dispatchEvent(new Event('input', { bubbles: true }));
  }
}

if (!customElements.get('md-editor')) customElements.define('md-editor', MdEditor);

declare global {
  interface HTMLElementTagNameMap {
    'md-editor': MdEditor;
  }
}
