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
 * Notion's handles beside the block under the pointer: + adds a line under it (with the / menu open), ⋮⋮ opens
 * its menu (turn into, colour, duplicate, move, delete) or, dragged, moves the block — a line and the lines
 * indented under it — to where the bar shows.
 */
export class BlockGutter {
  private el: HTMLElement | null = null;
  private menu: HTMLElement | null = null;
  private drop: HTMLElement | null = null;
  /** The line the handles stand by. */
  private line: HTMLElement | null = null;
  private hideTimer = 0;

  constructor(private readonly ed: MdEditor) {
    ed.addEventListener('pointermove', (e) => this.track(e));
    ed.addEventListener('pointerleave', () => this.hideSoon());
    // typing: the handles step aside
    ed.addEventListener('keydown', () => this.hide());
  }

  private build(): HTMLElement {
    const el = document.createElement('div');
    el.className = 'md-gutter';
    el.addEventListener('pointerenter', () => clearTimeout(this.hideTimer));
    el.addEventListener('pointerleave', () => this.hideSoon());
    const add = button('plus', 'Add a block below', () => this.line && this.ed.addBelow(this.ed.indexOfLine(this.line)), 'md-g-add');
    const grip = button('grip-vertical', 'Drag to move · click for options', () => {}, 'md-g-grip');
    grip.addEventListener('pointerdown', (e) => this.press(e, grip));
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
    if (first === this.line) return;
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
      } else if (drop) this.openMenu(from, grip);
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

  private openMenu(i: number, at: HTMLElement): void {
    this.closeMenu();
    const m = document.createElement('div');
    m.className = 'md-bmenu';
    m.setAttribute('role', 'menu');
    m.addEventListener('pointerdown', (e) => e.preventDefault());
    const item = (ic: IconName, label: string, run: () => void, hint = '') => {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'menuitem');
      b.append(icon(ic), Object.assign(document.createElement('span'), { textContent: label }));
      if (hint) b.append(Object.assign(document.createElement('kbd'), { textContent: hint }));
      b.addEventListener('click', () => {
        this.closeMenu();
        run();
      });
      return b;
    };
    const head = (t: string) => Object.assign(document.createElement('p'), { className: 'md-bmenu-head', textContent: t });
    const turn = (k: TurnInto) => () => this.ed.turnInto(i, k);
    m.append(
      head('Turn into'),
      item('type', 'Text', turn('text'), '⌘⌥0'),
      item('heading-1', 'Heading 1', turn('h1'), '⌘⌥1'),
      item('heading-2', 'Heading 2', turn('h2'), '⌘⌥2'),
      item('heading-3', 'Heading 3', turn('h3'), '⌘⌥3'),
      item('list-todo', 'To-do', turn('todo'), '⌘⌥4'),
      item('list', 'Bulleted list', turn('ul'), '⌘⌥5'),
      item('list-ordered', 'Numbered list', turn('ol'), '⌘⌥6'),
      item('lightbulb', 'Callout', turn('callout'), '⌘⌥7'),
      item('chevron-right', 'Toggle', turn('toggle')),
      item('text-quote', 'Quote', turn('quote'), '⌘⌥8'),
      item('code', 'Code', turn('code'), '⌘⌥9'),
      head('Colour'),
      colorDots((c) => {
        this.closeMenu();
        this.ed.colorLine(i, c);
      }),
      head('Block'),
      item('copy', 'Duplicate', () => this.ed.duplicateBlock(i), '⌘D'),
      item('arrow-up', 'Move up', () => this.ed.moveBlock(i, Math.max(0, i - 1)), '⌘⇧↑'),
      item('arrow-down', 'Move down', () => {
        const kids = this.ed.children.length;
        this.ed.moveBlock(i, Math.min(kids, i + 2));
      }, '⌘⇧↓'),
      item('trash', 'Delete', () => this.ed.deleteBlock(i)),
    );
    m.lastElementChild!.classList.add('danger');
    document.body.append(m);
    const r = at.getBoundingClientRect();
    const h = m.offsetHeight;
    m.style.left = `${Math.min(r.right + 6, innerWidth - m.offsetWidth - 8)}px`;
    m.style.top = `${Math.max(8, Math.min(r.top, innerHeight - h - 8))}px`;
    this.menu = m;
    const away = (ev: Event) => {
      if (ev instanceof KeyboardEvent && ev.key !== 'Escape') return;
      if (ev instanceof PointerEvent && m.contains(ev.target as Node)) return;
      this.closeMenu();
    };
    setTimeout(() => {
      document.addEventListener('pointerdown', away, { capture: true });
      document.addEventListener('keydown', away, { capture: true });
    });
    this.offMenu = () => {
      document.removeEventListener('pointerdown', away, { capture: true });
      document.removeEventListener('keydown', away, { capture: true });
    };
  }
  private offMenu: (() => void) | null = null;
  private closeMenu(): void {
    this.offMenu?.();
    this.offMenu = null;
    this.menu?.remove();
    this.menu = null;
    this.el?.classList.remove('on');
  }
}
