import { icon, type IconName } from './icons';
import { TEXT_COLORS, type TextColor } from './md-draw';
import type { MdEditor } from './md-editor';

/** The inline formats the bar and the keys put on words. */
export type Format = 'bold' | 'italic' | 'strike' | 'code' | 'hl' | 'link';
/** The kinds of block a line can be turned into. */
export type TurnInto = 'text' | 'h1' | 'h2' | 'h3' | 'ul' | 'ol' | 'todo' | 'toggle' | 'quote' | 'callout' | 'code';

const button = (ic: IconName, label: string, run: () => void, cls = '') => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = cls;
  b.setAttribute('aria-label', label);
  b.title = label;
  b.append(icon(ic));
  b.addEventListener('click', run);
  return b;
};
/** A box of colour dots: the text's own colour, then each named one. */
function colorDots(pick: (c: TextColor | null) => void): HTMLElement {
  const row = document.createElement('div');
  row.className = 'md-dots';
  for (const c of [null, ...TEXT_COLORS]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'md-dot';
    b.dataset.c = c ?? 'none';
    b.setAttribute('aria-label', c ? `${c[0]!.toUpperCase()}${c.slice(1)} text` : 'Default colour');
    b.title = b.getAttribute('aria-label')!;
    b.addEventListener('click', () => pick(c));
    row.append(b);
  }
  return row;
}

/**
 * The bar over chosen words (Notion's): bold, italic, strike, code, highlight, colour, link. It never takes the
 * focus (presses keep the selection where it is); the editor shows it while words are chosen.
 */
export class FormatBar {
  private el: HTMLElement | null = null;
  private dots: HTMLElement | null = null;
  constructor(private readonly ed: MdEditor) {}

  private build(): HTMLElement {
    const el = document.createElement('div');
    el.className = 'md-bar';
    el.setAttribute('role', 'toolbar');
    el.setAttribute('aria-label', 'Format');
    el.addEventListener('pointerdown', (e) => e.preventDefault());
    const f = (k: Format) => () => this.ed.format(k);
    this.dots = colorDots((c) => {
      this.ed.color(c);
      this.dots!.hidden = true;
    });
    this.dots.hidden = true;
    el.append(
      button('bold', 'Bold  ⌘B', f('bold')),
      button('italic', 'Italic  ⌘I', f('italic')),
      button('strikethrough', 'Strike  ⌘⇧X', f('strike')),
      button('code', 'Code  ⌘E', f('code')),
      button('highlighter', 'Highlight  ⌘⇧H', f('hl')),
      button('baseline', 'Colour', () => (this.dots!.hidden = !this.dots!.hidden), 'md-bar-color'),
      button('link', 'Link  ⌘K', f('link')),
      this.dots,
    );
    document.body.append(el);
    return el;
  }
  show(): void {
    const sel = getSelection();
    if (!sel?.rangeCount) return;
    const r = sel.getRangeAt(0).getBoundingClientRect();
    if (!r.width && !r.height) return;
    this.el ??= this.build();
    this.el.hidden = false;
    const w = this.el.offsetWidth;
    const h = this.el.offsetHeight;
    this.el.style.left = `${Math.max(8, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 8))}px`;
    this.el.style.top = `${r.top - h - 8 < 8 ? r.bottom + 8 : r.top - h - 8}px`;
  }
  hide(): void {
    if (!this.el) return;
    this.el.hidden = true;
    if (this.dots) this.dots.hidden = true;
  }
}

/**
 * Notion's handles beside the block under the pointer: + adds a line under it (with the / menu open), ⋮⋮ picks
 * the block and opens its menu (add above/below, duplicate, copy, move, turn into, colour, delete) or, dragged,
 * moves the block — a line and the lines indented under it — to where the bar shows. Shift+click on ⋮⋮ picks
 * every block from the last one to it, ⌘-click adds or takes one; picked blocks go with the keys (Delete, ⌘C,
 * ⌘X, ⌘D, ↑ ↓, ⌘⇧↑ ↓, Enter to type, Esc). A right-click on a block opens the same menu, for it or for all
 * picked ones.
 */
export class BlockGutter {
  private el: HTMLElement | null = null;
  private menu: HTMLElement | null = null;
  private drop: HTMLElement | null = null;
  /** The line the handles stand by. */
  private line: HTMLElement | null = null;
  private sub: HTMLElement | null = null;
  private hideTimer = 0;
  /** The picked blocks (their first lines), in order; `anchor`: where Shift+click and Shift+↑ ↓ reach from. */
  private picked: number[] = [];
  private anchor = 0;

  constructor(private readonly ed: MdEditor) {
    ed.addEventListener('pointermove', (e) => this.track(e));
    ed.addEventListener('pointerleave', () => this.hideSoon());
    // typing: the handles step aside
    ed.addEventListener('keydown', () => this.hide());
    // any change to the text: the lines were drawn again, nothing is picked any more
    ed.addEventListener('input', () => this.unpick());
    ed.addEventListener('contextmenu', (e) => this.onContext(e));
  }

  private build(): HTMLElement {
    const el = document.createElement('div');
    el.className = 'md-gutter';
    el.addEventListener('pointerenter', () => clearTimeout(this.hideTimer));
    el.addEventListener('pointerleave', () => this.hideSoon());
    const add = button('plus', 'Add a block below', () => this.line && this.ed.addBelow(this.ed.indexOfLine(this.line)), 'md-g-add');
    const grip = button('grip-vertical', 'Drag to move · click for options', () => {}, 'md-g-grip');
    grip.addEventListener('pointerdown', (e) => this.press(e, grip));
    grip.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (!this.line) return;
      const i = this.ed.indexOfLine(this.line);
      if (!this.picked.includes(i)) this.pick(i);
      this.openMenu(e.clientX, e.clientY);
    });
    el.append(add, grip);
    document.body.append(el);
    return el;
  }

  /** The lines of the block `line` starts (it and the lines carried on from it or indented under it). */
  private blockLines(line: HTMLElement): HTMLElement[] {
    const [s, e] = this.ed.blockRange(this.ed.indexOfLine(line));
    return ([...this.ed.children] as HTMLElement[]).slice(s, e);
  }
  private track(e: PointerEvent): void {
    if (e.pointerType === 'touch' || this.menu) return;
    const t = (e.target as Element).closest?.('md-editor > .md-l') as HTMLElement | null;
    if (!t) return;
    // a line carried on from the one above (Shift+Enter) is part of that one's block: the handles go by its first line
    const first = this.ed.children[this.ed.blockRange(this.ed.indexOfLine(t))[0]] as HTMLElement | undefined ?? t;
    if (first === this.line) {
      // back on the same line before the handles went (having left the editor for a moment): they stay
      clearTimeout(this.hideTimer);
      return;
    }
    this.ed.querySelectorAll('.md-hover').forEach((l) => l.classList.remove('md-hover'));
    this.line = first;
    this.blockLines(first).forEach((l) => l.classList.add('md-hover'));
    this.place();
  }
  private place(): void {
    if (!this.line) return;
    this.el ??= this.build();
    clearTimeout(this.hideTimer);
    const r = this.line.getBoundingClientRect();
    const box = this.ed.getBoundingClientRect();
    // beside the line's first row of text, in the editor's left margin (inside it, when there is no margin)
    const lh = parseFloat(getComputedStyle(this.line).lineHeight) || 24;
    const left = Math.max(4, Math.min(r.left, box.left) - 50);
    this.el.style.left = `${left}px`;
    this.el.style.top = `${r.top + Math.min(lh, r.height) / 2 - 12}px`;
    this.el.hidden = false;
    this.el.classList.add('on');
  }
  private hideSoon(): void {
    clearTimeout(this.hideTimer);
    this.hideTimer = window.setTimeout(() => this.hide(), 260);
  }
  hide(): void {
    if (this.menu) return;
    this.el?.classList.remove('on');
    this.ed.querySelectorAll('.md-hover').forEach((l) => l.classList.remove('md-hover'));
    this.line = null;
  }

  /** A press on ⋮⋮: a drag moves the block, a click opens its menu. */
  private press(e: PointerEvent, grip: HTMLElement): void {
    if (e.button !== 0 || !this.line) return;
    e.preventDefault();
    const from = this.ed.indexOfLine(this.line);
    const x0 = e.clientX;
    const y0 = e.clientY;
    let dragging = false;
    let to = -1;
    const lines = () => [...this.ed.children] as HTMLElement[];
    const move = (ev: PointerEvent) => {
      if (!dragging && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 5) return;
      if (!dragging) {
        dragging = true;
        this.unpick();
        if (this.line) this.blockLines(this.line).forEach((l) => l.classList.add('md-dragging'));
        this.drop ??= Object.assign(document.createElement('div'), { className: 'md-drop' });
        document.body.append(this.drop);
      }
      // away from the text (well outside the editor): no place to drop, and letting go there moves nothing
      const box = this.ed.getBoundingClientRect();
      if (ev.clientX < box.left - 80 || ev.clientX > box.right + 80 || ev.clientY < box.top - 40 || ev.clientY > box.bottom + 40) {
        to = -1;
        this.drop!.style.display = 'none';
        return;
      }
      this.drop!.style.display = '';
      // the gap nearest the pointer: before line k (k = lines.length: after the last)
      const all = lines();
      let best = all.length;
      let y = all.at(-1)?.getBoundingClientRect().bottom ?? 0;
      let x = this.ed.getBoundingClientRect().left;
      let w = this.ed.clientWidth;
      // only between blocks: never between a line and the lines carried on from it
      const starts = new Set<number>();
      for (let k = 0; k < all.length; k = Math.max(k + 1, this.ed.blockRange(k)[1])) starts.add(k);
      for (let k = 0; k < all.length; k++) {
        if (!starts.has(k)) continue;
        const r = all[k]!.getBoundingClientRect();
        if (ev.clientY < r.top + r.height / 2 && (ev.clientX >= r.left - 60 && ev.clientX <= r.right + 60)) {
          best = k;
          y = r.top;
          x = r.left;
          w = r.width;
          break;
        }
      }
      to = best;
      Object.assign(this.drop!.style, { left: `${x}px`, top: `${y - 1}px`, width: `${w}px` });
    };
    // followed on the whole window, and ended however it ends (released anywhere, cancelled, the window left):
    // the drop bar never stays behind
    const end = (drop: boolean) => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', onUp);
      removeEventListener('pointercancel', onCancel);
      removeEventListener('blur', onCancel);
      removeEventListener('keydown', onKey, true);
      this.drop?.remove();
      lines().forEach((l) => l.classList.remove('md-dragging'));
      if (dragging) {
        if (drop && to >= 0) this.ed.moveBlock(from, to);
        this.hide();
      } else if (drop) {
        // Shift: every block from the last picked one to here; ⌘: this one added or taken; else this one, and its menu
        if (e.shiftKey && this.picked.length) this.pick(from, 'range');
        else if (e.metaKey || e.ctrlKey) this.pick(from, 'toggle');
        else {
          this.pick(from);
          const r = grip.getBoundingClientRect();
          this.openMenu(r.right + 6, r.top);
        }
      }
    };
    const onUp = () => end(true);
    const onCancel = () => end(false);
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return;
      ev.preventDefault();
      end(false);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', onUp);
    addEventListener('pointercancel', onCancel);
    addEventListener('blur', onCancel);
    addEventListener('keydown', onKey, true);
  }

  // ---------- picked blocks
  /** The first lines of the blocks from line `a` to line `b` (both picked). */
  private between(a: number, b: number): number[] {
    const [lo, hi] = a <= b ? [a, b] : [b, a];
    const out: number[] = [];
    for (let k = lo; k <= hi && k < this.ed.children.length; k = Math.max(k + 1, this.ed.blockRange(k)[1])) out.push(k);
    return out;
  }
  private pick(i: number, how: 'only' | 'range' | 'toggle' = 'only'): void {
    if (how === 'range') this.picked = this.between(this.anchor, i);
    else if (how === 'toggle' && this.picked.includes(i)) this.picked = this.picked.filter((k) => k !== i);
    else this.picked = how === 'toggle' ? [...this.picked, i].sort((a, b) => a - b) : [i];
    if (how !== 'range') this.anchor = i;
    if (!this.picked.length) {
      this.unpick();
      return;
    }
    // blocks picked, not words: the caret leaves the text (the keys go to the blocks)
    if (this.ed.contains(document.activeElement) || document.activeElement === this.ed) {
      getSelection()?.removeAllRanges();
      this.ed.blur();
    }
    this.paintPicked();
    if (!this.offPick) {
      const key = (e: KeyboardEvent) => this.onPickedKey(e);
      const away = (e: PointerEvent) => {
        const t = e.target as Element;
        // (a right-click on a picked block keeps them all: its menu is theirs)
        if (!t.closest?.(e.button === 2 ? '.md-gutter, .md-bmenu, .md-picked' : '.md-gutter, .md-bmenu')) this.unpick();
      };
      document.addEventListener('keydown', key, { capture: true });
      document.addEventListener('pointerdown', away, { capture: true });
      this.offPick = () => {
        document.removeEventListener('keydown', key, { capture: true });
        document.removeEventListener('pointerdown', away, { capture: true });
      };
    }
  }
  private offPick: (() => void) | null = null;
  private unpick(): void {
    if (!this.picked.length && !this.offPick) return;
    this.picked = [];
    this.offPick?.();
    this.offPick = null;
    this.paintPicked();
  }
  private paintPicked(): void {
    this.ed.querySelectorAll('.md-picked').forEach((l) => l.classList.remove('md-picked'));
    const kids = [...this.ed.children] as HTMLElement[];
    for (const i of this.picked) {
      const [s, e] = this.ed.blockRange(i);
      kids.slice(s, e).forEach((l) => l.classList.add('md-picked'));
    }
    kids[this.picked.at(-1) ?? -1]?.scrollIntoView({ block: 'nearest' });
  }
  private copyPicked(): void {
    void navigator.clipboard?.writeText(this.ed.blocksText(this.picked)).catch(() => {});
  }
  private onPickedKey(e: KeyboardEvent): void {
    // the menu is up: its own keys (Esc closes it, the blocks stay picked)
    if (this.menu || !this.picked.length) return;
    const mod = e.metaKey || e.ctrlKey;
    const k = e.key;
    const take = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    const first = this.picked[0]!;
    const last = this.picked.at(-1)!;
    if (k === 'Escape') {
      take();
      this.unpick();
    } else if (k === 'Backspace' || k === 'Delete') {
      take();
      this.ed.deleteBlocks(this.picked);
    } else if (mod && (k === 'c' || k === 'x')) {
      take();
      this.copyPicked();
      if (k === 'x') this.ed.deleteBlocks(this.picked);
    } else if (mod && k === 'd') {
      take();
      this.ed.duplicateBlocks(this.picked);
    } else if (mod && e.shiftKey && (k === 'ArrowUp' || k === 'ArrowDown')) {
      take();
      if (this.picked.length !== 1) return;
      this.pick(this.ed.nudge(first, k === 'ArrowUp' ? -1 : 1));
    } else if (k === 'ArrowUp' || k === 'ArrowDown') {
      take();
      const up = k === 'ArrowUp';
      const at = up ? (e.shiftKey && this.anchor < last ? last : first) : e.shiftKey && this.anchor > first ? first : last;
      const next = up ? (at > 0 ? this.ed.blockRange(at - 1)[0] : at) : this.ed.blockRange(at)[1];
      if (next >= this.ed.children.length) return;
      if (!e.shiftKey) this.pick(next);
      else if (up ? at === last && last > this.anchor : at === first && first < this.anchor) {
        // Shift back toward the anchor: the far end lets go of one
        this.picked = this.between(this.anchor, up ? this.ed.blockRange(last - 1)[0] : this.ed.blockRange(first)[1]);
        this.paintPicked();
      } else this.pick(next, 'range');
    } else if (k === 'Enter') {
      take();
      this.unpick();
      this.ed.editAt(this.ed.blockRange(last)[0]);
    } else if (!mod && (k.length === 1 || k === 'Tab')) {
      // no line is being typed in: the key does nothing (and doesn't reach the app's shortcuts either)
      take();
    }
  }
  /** A right-click on a block: its menu (all picked ones', when it is one of them); words chosen keep the browser's. */
  private onContext(e: MouseEvent): void {
    if ((e as PointerEvent).pointerType === 'touch') return;
    const line = (e.target as Element).closest?.('md-editor > .md-l') as HTMLElement | null;
    if (!line || this.ed.indexOfLine(line) < 0) return;
    const sel = getSelection();
    if (sel && !sel.isCollapsed && sel.rangeCount && this.ed.contains(sel.anchorNode)) {
      for (const r of sel.getRangeAt(0).getClientRects()) if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) return;
    }
    e.preventDefault();
    const i = this.ed.blockRange(this.ed.indexOfLine(line))[0];
    if (!this.picked.includes(i)) this.pick(i);
    this.openMenu(e.clientX, e.clientY);
  }

  /** The menu of the picked blocks, at (x, y). */
  private openMenu(x: number, y: number): void {
    this.closeMenu();
    const blocks = [...this.picked];
    if (!blocks.length) return;
    const one = blocks.length === 1;
    const first = blocks[0]!;
    const last = blocks.at(-1)!;
    // from the last line up: a turn into code adds lines, the ones above stay where they are
    const each = (fn: (i: number) => void) => () => [...blocks].reverse().forEach(fn);
    const m = this.list('md-bmenu');
    const item = (ic: IconName, label: string, run: () => void, hint = '', into: HTMLElement = m) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'menuitem');
      b.append(icon(ic), Object.assign(document.createElement('span'), { textContent: label }));
      if (hint) b.append(Object.assign(document.createElement('kbd'), { textContent: hint }));
      b.addEventListener('click', () => {
        this.closeMenu();
        run();
      });
      if (into === m) b.addEventListener('pointerenter', () => this.closeSub());
      into.append(b);
      return b;
    };
    /** An item that opens a menu beside it (on hover, or a click). */
    const more = (ic: IconName, label: string, fill: (sub: HTMLElement) => void) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'md-bmenu-more';
      b.setAttribute('aria-haspopup', 'menu');
      b.append(icon(ic), Object.assign(document.createElement('span'), { textContent: label }), icon('chevron-right'));
      const open = () => {
        if (this.sub?.dataset.of === label) return;
        this.closeSub();
        const sub = this.list('md-bmenu md-sub');
        sub.dataset.of = label;
        fill(sub);
        document.body.append(sub);
        const r = b.getBoundingClientRect();
        const w = sub.offsetWidth;
        const mr = m.getBoundingClientRect();
        sub.style.left = `${mr.right + 4 + w > innerWidth - 8 ? Math.max(8, mr.left - 4 - w) : mr.right + 4}px`;
        sub.style.top = `${Math.max(8, Math.min(r.top - 5, innerHeight - sub.offsetHeight - 8))}px`;
        this.sub = sub;
        b.classList.add('open');
      };
      b.addEventListener('pointerenter', open);
      b.addEventListener('click', open);
      m.append(b);
    };
    const head = (t: string, into: HTMLElement = m) => into.append(Object.assign(document.createElement('p'), { className: 'md-bmenu-head', textContent: t }));
    const sep = () => m.append(Object.assign(document.createElement('hr'), { className: 'md-bmenu-sep' }));

    if (!one) head(`${blocks.length} blocks`);
    item('plus', 'Add above', () => this.ed.addAbove(first));
    item('plus', 'Add below', () => this.ed.addBelow(last));
    sep();
    item('copy', 'Duplicate', () => this.ed.duplicateBlocks(blocks), '⌘D');
    item('file-text', 'Copy', () => this.copyPicked(), '⌘C');
    if (one) {
      item('arrow-up', 'Move up', () => this.ed.nudge(first, -1), '⌘⇧↑');
      item('arrow-down', 'Move down', () => this.ed.nudge(first, 1), '⌘⇧↓');
    }
    sep();
    more('type', 'Turn into', (sub) => {
      const turn = (k: TurnInto) => each((i) => this.ed.turnInto(i, k));
      const opts: [IconName, string, TurnInto, string][] = [
        ['type', 'Text', 'text', '⌘⌥0'], ['heading-1', 'Heading 1', 'h1', '⌘⌥1'], ['heading-2', 'Heading 2', 'h2', '⌘⌥2'],
        ['heading-3', 'Heading 3', 'h3', '⌘⌥3'], ['list-todo', 'To-do', 'todo', '⌘⌥4'], ['list', 'Bulleted list', 'ul', '⌘⌥5'],
        ['list-ordered', 'Numbered list', 'ol', '⌘⌥6'], ['lightbulb', 'Callout', 'callout', '⌘⌥7'], ['chevron-right', 'Toggle', 'toggle', ''],
        ['text-quote', 'Quote', 'quote', '⌘⌥8'], ['code', 'Code', 'code', '⌘⌥9'],
      ];
      for (const [ic, label, k, hint] of opts) item(ic, label, turn(k), hint, sub);
    });
    more('palette', 'Colour', (sub) => {
      head('Text colour', sub);
      sub.append(colorDots((c) => {
        this.closeMenu();
        each((i) => this.ed.colorLine(i, c))();
      }));
    });
    sep();
    item('trash', 'Delete', () => this.ed.deleteBlocks(blocks), 'Del').classList.add('danger');

    document.body.append(m);
    const h = m.offsetHeight;
    m.style.left = `${Math.max(8, Math.min(x, innerWidth - m.offsetWidth - 8))}px`;
    m.style.top = `${Math.max(8, Math.min(y, innerHeight - h - 8))}px`;
    this.menu = m;
    m.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    const away = (ev: Event) => {
      if (ev instanceof KeyboardEvent) {
        if (ev.key === 'Escape') {
          ev.preventDefault();
          ev.stopPropagation();
          this.closeMenu();
        } else if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
          // up and down the items (of the menu beside, when the pointer opened one)
          ev.preventDefault();
          ev.stopPropagation();
          const into = this.sub?.contains(document.activeElement) ? this.sub : m;
          const all = [...into.querySelectorAll<HTMLElement>(':scope > button')];
          const at = all.indexOf(document.activeElement as HTMLElement);
          all[(at + (ev.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus();
        } else if (ev.key === 'ArrowRight' && (document.activeElement as Element)?.classList.contains('md-bmenu-more')) {
          ev.preventDefault();
          (document.activeElement as HTMLElement).click();
          this.sub?.querySelector<HTMLElement>('button')?.focus();
        } else if (ev.key === 'ArrowLeft' && this.sub?.contains(document.activeElement)) {
          ev.preventDefault();
          const back = m.querySelector<HTMLElement>('.md-bmenu-more.open');
          this.closeSub();
          back?.focus();
        }
        return;
      }
      const t = ev.target as Node;
      if (m.contains(t) || this.sub?.contains(t)) return;
      this.closeMenu();
    };
    // the keys at once (an Esc right away closes it); a press from the next moment (not the one that opened it)
    document.addEventListener('keydown', away, { capture: true });
    setTimeout(() => this.menu === m && document.addEventListener('pointerdown', away, { capture: true }));
    this.offMenu = () => {
      document.removeEventListener('pointerdown', away, { capture: true });
      document.removeEventListener('keydown', away, { capture: true });
    };
  }
  private list(cls: string): HTMLElement {
    const m = document.createElement('div');
    m.className = cls;
    m.setAttribute('role', 'menu');
    // presses inside keep the focus where it is (an editor's caret, or the picked blocks)
    m.addEventListener('pointerdown', (e) => e.preventDefault());
    return m;
  }
  private closeSub(): void {
    this.sub?.remove();
    this.sub = null;
    this.menu?.querySelector('.md-bmenu-more.open')?.classList.remove('open');
  }
  private offMenu: (() => void) | null = null;
  private closeMenu(): void {
    this.offMenu?.();
    this.offMenu = null;
    this.closeSub();
    this.menu?.remove();
    this.menu = null;
    this.el?.classList.remove('on');
  }
}
