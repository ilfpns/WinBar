/**
 * Pasting from Notion, Google Docs or a web page into <md-editor>: the clipboard's HTML read back as the Markdown
 * Haru writes — headings, lists (nested, to-dos), quotes, code, tables, toggles, rules, and bold, italic, strike,
 * code, highlight and links inside the lines. Anything else gives its words only. Scripts, styles and pictures
 * are left out (a picture can't be kept as a link to someone else's page).
 */
const BLOCK = new Set(['P', 'DIV', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'MAIN', 'ASIDE', 'NAV', 'FIGURE', 'FIGCAPTION', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'PRE', 'HR', 'TABLE', 'DETAILS', 'SUMMARY', 'DL', 'DT', 'DD']);
const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'IMG', 'svg', 'SVG', 'BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'META', 'LINK', 'HEAD', 'TITLE']);
const SAFE_URL = /^(https?:\/\/|mailto:)/i;

/** The words inside an element, with its inline formatting as Markdown marks, on one line. */
function inline(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return (node.textContent ?? '').replace(/[\s ]+/g, ' ');
  if (!(node instanceof Element) || SKIP.has(node.tagName)) return '';
  if (node.tagName === 'BR') return '\u2028';
  const kids = [...node.childNodes].map(inline).join('');
  const style = (node as HTMLElement).style;
  const wrap = (mark: string, close = mark) => {
    // marks hug the words: spaces stay outside them (`** a **` isn't bold)
    const m = /^(\s*)(.*?)(\s*)$/s.exec(kids)!;
    return m[2] ? `${m[1]}${mark}${m[2]}${close}${m[3]}` : kids;
  };
  switch (node.tagName) {
    case 'STRONG': case 'B': return node.tagName === 'B' && style.fontWeight === 'normal' ? kids : wrap('**');
    case 'EM': case 'I': return wrap('*');
    case 'S': case 'DEL': case 'STRIKE': return wrap('~~');
    case 'CODE': case 'KBD': case 'SAMP': return kids.trim() ? `\`${kids.replace(/`/g, '')}\`` : kids;
    case 'MARK': return wrap('==');
    case 'A': {
      const href = node.getAttribute('href') ?? '';
      const text = kids.trim();
      if (!SAFE_URL.test(href) || !text) return kids;
      return text === href ? href : `[${text.replace(/[[\]]/g, '')}](${href.replace(/\)/g, '%29')})`;
    }
  }
  // Google Docs and Notion carry weight and slant as styles on spans
  const weight = Number(style.fontWeight) || (style.fontWeight === 'bold' ? 700 : 0);
  let out = kids;
  if (weight >= 600) out = wrap('**');
  if (style.fontStyle === 'italic') out = /^\s*\*\*/.test(out) ? out : wrap('*');
  if (/line-through/.test(style.textDecoration)) out = wrap('~~');
  return out;
}

const clean = (s: string) => s.replace(/ +/g, ' ').replace(/ ?\u2028 ?/g, '  \n').trim();

/** Each block element as its lines; `depth` is the list level it sits at. */
function blocks(el: Element, out: string[], depth = 0): void {
  let run = '';
  const flush = () => {
    const t = clean(run);
    if (t) out.push(...t.split('\n'));
    run = '';
  };
  for (const n of el.childNodes) {
    if (!(n instanceof Element)) {
      run += inline(n);
      continue;
    }
    if (SKIP.has(n.tagName)) continue;
    if (!BLOCK.has(n.tagName)) {
      run += inline(n);
      continue;
    }
    flush();
    const tag = n.tagName;
    const pad = '  '.repeat(depth);
    if (/^H[1-6]$/.test(tag)) {
      const t = clean(inline(n)).replace(/\n/g, ' ');
      if (t) out.push(`${'#'.repeat(Math.min(3, Number(tag[1])))} ${t}`);
    } else if (tag === 'UL' || tag === 'OL') {
      let k = Number(n.getAttribute('start')) || 1;
      for (const li of n.children) {
        if (li.tagName !== 'LI') continue;
        // the item's own words, then any list inside it one level deeper
        const box = li.querySelector(':scope > input[type="checkbox"], :scope > * > input[type="checkbox"]') as HTMLInputElement | null;
        const own = document.createElement('div');
        const nested: Element[] = [];
        for (const c of li.childNodes) {
          if (c instanceof Element && (c.tagName === 'UL' || c.tagName === 'OL')) nested.push(c);
          else own.append(c.cloneNode(true));
        }
        const lines: string[] = [];
        blocks(own, lines, 0);
        const text = lines.join(' ').trim();
        const checked = box?.checked || li.classList.contains('checked') || li.getAttribute('aria-checked') === 'true';
        const mark = box || li.getAttribute('role') === 'checkbox' ? `- [${checked ? 'x' : ' '}] ` : tag === 'OL' ? `${k++}. ` : '- ';
        out.push(`${pad}${mark}${text}`);
        for (const sub of nested) {
          const wrap = document.createElement('div');
          wrap.append(sub.cloneNode(true));
          blocks(wrap, out, depth + 1);
        }
      }
    } else if (tag === 'BLOCKQUOTE') {
      const lines: string[] = [];
      blocks(n, lines, 0);
      out.push(...lines.filter((l) => l.trim()).map((l) => `| ${l}`));
    } else if (tag === 'PRE') {
      const code = (n.textContent ?? '').replace(/\n$/, '');
      out.push('```', ...code.split('\n'), '```');
    } else if (tag === 'HR') {
      out.push('---');
    } else if (tag === 'TABLE') {
      const rows = [...n.querySelectorAll('tr')].map((tr) => [...tr.children].map((c) => clean(inline(c)).replace(/\n/g, ' ').replace(/\|/g, '/')));
      if (rows.length) {
        const cols = Math.max(...rows.map((r) => r.length));
        const line = (r: string[]) => `| ${Array.from({ length: cols }, (_, k) => r[k] ?? '').join(' | ')} |`;
        out.push(line(rows[0]!), `|${' --- |'.repeat(cols)}`, ...rows.slice(1).map(line));
      }
    } else if (tag === 'DETAILS') {
      const summary = n.querySelector(':scope > summary');
      out.push(`${pad}${(n as HTMLDetailsElement).open ? '▾' : '▸'} ${summary ? clean(inline(summary)).replace(/\n/g, ' ') : ''}`);
      const body = document.createElement('div');
      for (const c of n.childNodes) if (c !== summary) body.append(c.cloneNode(true));
      const lines: string[] = [];
      blocks(body, lines, 0);
      out.push(...lines.filter((l) => l.trim()).map((l) => `${pad}  ${l}`));
    } else {
      // a paragraph or a box of them: its own lines, a blank line after a paragraph
      const before = out.length;
      blocks(n, out, depth);
      if (tag === 'P' && out.length > before && depth === 0) out.push('');
    }
  }
  flush();
}

/** The clipboard's HTML as Markdown; null when there's nothing it adds over the plain text. */
export function htmlToMarkdown(html: string): string | null {
  // Haru's own lines (copied from an editor): the plain text is already the Markdown
  if (!html || /class="?md-l\b/.test(html)) return null;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  // nothing to keep: no structure and no formatting
  if (!doc.body.querySelector('h1,h2,h3,h4,h5,h6,ul,ol,blockquote,pre,table,hr,strong,b,em,i,s,del,code,a[href],mark,details,[style*="font-weight"],[style*="italic"]')) return null;
  const out: string[] = [];
  blocks(doc.body, out);
  // no runs of blank lines, none at the ends
  return out.join('\n').replace(/\n{3,}/g, '\n\n').replace(/^\n+|\n+$/g, '');
}
