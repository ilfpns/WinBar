import {
  ArrowRight, BookOpen, Bus, Zap, Droplet, Leaf, Terminal, Bold, Italic, Strikethrough, Highlighter, Baseline, Type, Heading1, Heading2, Heading3, ListOrdered, ListTodo, TextQuote, ArrowDown, GripVertical, RemoveFormatting, Columns2, Columns3, BookMarked, Code, Briefcase, Calendar, CalendarClock, CalendarPlus, Check, ChevronDown, ChevronLeft, ChevronRight,
  CircleCheck, CircleDot, Clock, Coffee, Dumbbell, House, Moon, Newspaper, Plus, Search, Sparkles, X, ImagePlus, Image, Flame, ChartColumn, LogOut, ChartPie, Target, TrendingUp, TrendingDown,
  Languages, NotebookPen, Settings, RotateCcw, Shuffle, Volume2, FileDown, Sun, Monitor, PanelLeft,
  Palette, HardDrive, Eraser, Keyboard, Info, User, ChevronUp, Ellipsis, Pencil, Trash2, Share2, Archive, Users, Eye, GraduationCap, Utensils, Copy, Pin, Link, Folder, FolderOpen, FolderPlus, FolderTree, MessageSquare, MessagesSquare, Smile, ArrowUp, Brush, Lightbulb, TriangleAlert, Quote, Bell, BellOff, FileText, List, Heart, RefreshCw, Download, Asterisk, CircleDashed, Hourglass, EyeOff, Focus, ChartGantt, Grip, Hexagon, LayoutGrid, LayoutTemplate, StickyNote, History,
  Library, Gem, GitBranch, BookText, LoaderCircle, ArrowUpRight, Workflow, Maximize2, Minimize2, GitCommitHorizontal, CloudUpload,
  type IconNode, createElement,
} from 'lucide';

/** Every UI icon comes from Lucide; one size and stroke across the app. */
const ICONS: Record<string, IconNode> = {
  'arrow-right': ArrowRight, leaf: Leaf, terminal: Terminal, 'book-open': BookOpen, briefcase: Briefcase, calendar: Calendar,
  'calendar-clock': CalendarClock, 'calendar-plus': CalendarPlus, check: Check, 'chevron-down': ChevronDown, 'chevron-left': ChevronLeft,
  'chevron-right': ChevronRight, 'circle-check': CircleCheck, 'circle-dot': CircleDot, clock: Clock,
  coffee: Coffee, dumbbell: Dumbbell, house: House, moon: Moon, newspaper: Newspaper, plus: Plus,
  bus: Bus, zap: Zap, droplet: Droplet, bold: Bold, italic: Italic, strikethrough: Strikethrough, highlighter: Highlighter, baseline: Baseline, type: Type,
  'heading-1': Heading1, 'heading-2': Heading2, 'heading-3': Heading3, 'list-ordered': ListOrdered, 'list-todo': ListTodo, 'text-quote': TextQuote, 'arrow-down': ArrowDown,
  'grip-vertical': GripVertical, 'remove-formatting': RemoveFormatting, 'columns-2': Columns2, 'columns-3': Columns3, 'book-marked': BookMarked, code: Code, search: Search, sparkles: Sparkles, x: X, 'image-plus': ImagePlus, image: Image, flame: Flame, 'chart-column': ChartColumn, 'log-out': LogOut, 'chart-pie': ChartPie, target: Target, 'trending-up': TrendingUp, 'trending-down': TrendingDown,
  languages: Languages, 'notebook-pen': NotebookPen, settings: Settings, 'rotate-ccw': RotateCcw, shuffle: Shuffle, 'volume-2': Volume2, 'file-down': FileDown, sun: Sun, monitor: Monitor, 'panel-left': PanelLeft,
  palette: Palette, 'hard-drive': HardDrive, eraser: Eraser, keyboard: Keyboard, info: Info, user: User, 'chevron-up': ChevronUp, ellipsis: Ellipsis, pencil: Pencil, trash: Trash2,
  heart: Heart, share: Share2, archive: Archive, users: Users, eye: Eye, 'graduation-cap': GraduationCap, utensils: Utensils, copy: Copy, pin: Pin, link: Link, folder: Folder, 'folder-open': FolderOpen, 'folder-plus': FolderPlus, message: MessageSquare, messages: MessagesSquare, smile: Smile, 'arrow-up': ArrowUp, brush: Brush, lightbulb: Lightbulb, 'triangle-alert': TriangleAlert, quote: Quote, bell: Bell, 'bell-off': BellOff, 'folder-tree': FolderTree, 'file-text': FileText, list: List, refresh: RefreshCw, download: Download, asterisk: Asterisk, 'circle-dashed': CircleDashed, hourglass: Hourglass, 'eye-off': EyeOff, focus: Focus, 'chart-gantt': ChartGantt, grip: Grip, hexagon: Hexagon, 'layout-grid': LayoutGrid, 'layout-template': LayoutTemplate, 'sticky-note': StickyNote, history: History,
  library: Library, gem: Gem, 'git-branch': GitBranch, 'book-text': BookText, 'loader-circle': LoaderCircle, 'arrow-up-right': ArrowUpRight, workflow: Workflow, 'maximize-2': Maximize2, 'minimize-2': Minimize2, 'git-commit': GitCommitHorizontal, 'cloud-upload': CloudUpload,
};

export type IconName = keyof typeof ICONS;

export function icon(name: IconName, cls = 'ic'): SVGElement {
  const el = createElement(ICONS[name]!, { class: cls, width: 16, height: 16, 'stroke-width': 1.75, 'aria-hidden': 'true' });
  // normalised length lets CSS "draw" every stroke on hover regardless of its real length
  el.querySelectorAll('*').forEach((part, n) => {
    part.setAttribute('pathLength', '1');
    (part as SVGElement).style.setProperty('--n', String(n));
  });
  return el;
}

/** Replaces `<i data-icon="name">` placeholders in static markup. */
export function hydrateIcons(root: ParentNode = document): void {
  root.querySelectorAll<HTMLElement>('i[data-icon]').forEach((slot) => {
    slot.replaceWith(icon(slot.dataset.icon as IconName, `ic ${slot.className}`.trim()));
  });
}
