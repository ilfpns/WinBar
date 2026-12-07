import { DAY, mod } from './time';
import { passedOf } from './model';
import { resetAt } from './day-reset';
import { lessMotion, onMotion } from '../ui/motion';

/**
 * Dot-matrix emblem in the dial's centre hole (after alphamark's Monobotics identity).
 *
 * Drawn on a small <canvas> from one requestAnimationFrame loop: breathing, colour changes,
 * pointer swell and one-off effects are all evaluated on the same clock, so motion never snaps
 * or gets cut short, and a frame costs a fraction of a millisecond — well inside a 120–144 Hz budget.
 */
const R = 112;        // emblem radius in dial units
const GAP = 17;       // grid pitch
const CORE = 50;      // clear zone around the centre dot
const REACH = 72;     // pointer influence radius
export const ORB_SPAN = 280; // the canvas covers this many dial units, centred on the dial
const BREATH_MS = 3600;
const FX_MS = 1150;
const SPREAD_MS = 700;
/** Between two frames of the idle breathing (8 fps: a slow 3.6 s swell of a few pixels needs no more). */
const IDLE_MS = 125;
/** Below this the breathing moves a dot by under 1% of its size: it counts as stopped (and the loop may end). */
const BREATH_GONE = 0.02;
/** No pointer or key for this long: the breathing eases to a stop and the canvas is left alone. */
const REST_MS = 10_000;

type RGB = [number, number, number];

interface Dot {
  x: number;
  y: number;
  d: number;
  base: number;
  /** Minute of day this dot stands for: dots are laid out clockwise from 12 o'clock like the ring. */
  minute: number;
  /** Breathing phase offset (the wave travels outward from the centre). */
  phase: number;
  // displayed values ease toward their targets every frame
  rgb: RGB;
  alpha: number;
  swell: number;
  // targets
  doneRgb: RGB | null;
  hlRgb: RGB | null;
  /** Slices view: the colour of the task at this dot's minute, and whether that time has passed. */
  sliceRgb: RGB | null;
  slicePast: boolean;
  /** The task at this dot's minute is finished (slices view). */
  sliceDone: boolean;
}

/** A time range to tint on the emblem; `color` is any CSS colour (custom properties allowed). */
export interface OrbRange {
  start: number;
  dur: number;
  color: string;
  /** Slices view: a finished task (its dots in full colour; an unfinished one's stay pale). */
  done?: boolean;
}

/** Entrance orders for effects: each maps a dot to a 0..1 start delay. One is picked at random. */
const PATTERNS: Record<string, (dot: Dot) => number> = {
  'ripple-out': (p) => p.d / R,
  'ripple-in': (p) => 1 - p.d / R,
  cross: (p) => Math.min(Math.abs(p.x), Math.abs(p.y)) / R,
  diagonal: (p) => Math.min(Math.abs(p.x - p.y), Math.abs(p.x + p.y)) / (R * Math.SQRT2),
  spiral: (p) => ((p.minute / DAY) + (p.d / R) * 0.6) % 1,
  sweep: (p) => p.minute / DAY,
  rain: (p) => (p.y + R) / (2 * R),
  twinkle: () => Math.random(),
};

/** Which entrance orders and motions suit each moment; both are drawn at random every time. */
const MOMENTS = {
  save: { orders: ['ripple-out', 'sweep', 'rain', 'twinkle', 'spiral'], motions: ['pop', 'flare', 'wave'], ms: FX_MS, spread: SPREAD_MS },
  done: { orders: ['cross', 'ripple-out', 'diagonal', 'spiral', 'ripple-in'], motions: ['pop', 'blink', 'wave'], ms: FX_MS, spread: SPREAD_MS },
  delete: { orders: ['ripple-in', 'twinkle', 'sweep', 'rain'], motions: ['collapse', 'blink'], ms: FX_MS, spread: SPREAD_MS },
  undone: { orders: ['sweep', 'ripple-in', 'diagonal'], motions: ['sink', 'collapse'], ms: FX_MS, spread: SPREAD_MS },
  // cancel is over almost as soon as it starts: the abandoned stretch just blinks away
  cancel: { orders: ['ripple-in', 'twinkle', 'sweep'], motions: ['fizzle', 'dissolve'], ms: 480, spread: 160 },
} as const;
export type OrbMoment = keyof typeof MOMENTS;

const smooth = (t: number) => t * t * (3 - 2 * t);
/** 0 → 1 → 0 hump peaking at `peak`. */
const bump = (t: number, peak: number) => (t < peak ? smooth(t / peak) : smooth((1 - t) / (1 - peak)));

/**
 * Motions over t ∈ [0, 1]: size multiplier, radial push (dial units, + = outward) and how far
 * toward the task's softened tone a dot leans. Colours stay soft; the movement carries the moment.
 */
type Motion = (t: number) => { scale: number; push: number; tint: number };
const MOTIONS: Record<string, Motion> = {
  pop: (t) => ({ scale: 1 + 1.1 * bump(t, 0.38), push: 0, tint: bump(t, 0.38) }),
  flare: (t) => ({ scale: 1 + 0.8 * bump(t, 0.45), push: 8 * bump(t, 0.45), tint: bump(t, 0.45) }),
  blink: (t) => ({
    scale: t < 0.28 ? 1 - 0.6 * smooth(t / 0.28) : t < 0.62 ? 0.4 + 1.5 * smooth((t - 0.28) / 0.34) : 1.9 - 0.9 * smooth((t - 0.62) / 0.38),
    push: 0,
    tint: bump(t, 0.6),
  }),
  wave: (t) => ({ scale: 1 + 0.7 * bump(t, 0.42), push: 15 * Math.sin(Math.PI * t) * (1 - t * 0.35), tint: bump(t, 0.42) }),
  collapse: (t) => ({ scale: 1 - 0.85 * bump(t, 0.42), push: -14 * bump(t, 0.42), tint: 0.6 * bump(t, 0.3) }),
  sink: (t) => ({ scale: 1 - 0.6 * bump(t, 0.5), push: -8 * bump(t, 0.5), tint: 0.45 * bump(t, 0.5) }),
  // cancel: a nervous little shake that settles, or a quick fade-out-and-back — "never mind"
  fizzle: (t) => ({ scale: 1 - 0.35 * bump(t, 0.3), push: 6 * Math.sin(t * Math.PI * 7) * (1 - t) ** 2, tint: 0.5 * bump(t, 0.3) }),
  dissolve: (t) => ({ scale: 1 - 0.8 * bump(t, 0.35), push: 5 * bump(t, 0.35), tint: 0.4 * bump(t, 0.35) }),
};

interface Effect {
  start: number;
  ms: number;
  dots: { dot: Dot; delay: number }[];
  motion: Motion;
  tint: RGB;
}

const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!;
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export interface Orb {
  /** Dots inside finished tasks take a faint tint of the task's colour. */
  setDone(ranges: OrbRange[]): void;
  /** Tint the dots that fall inside these ranges and fade the rest; null clears. */
  focus(ranges: OrbRange[] | null): void;
  /** Swell the dots near a point in dial coordinates; null relaxes them. */
  attract(p: { x: number; y: number } | null): void;
  /** One-off effect for a moment (task saved, task done) over that task's own dots. */
  play(moment: OrbMoment, color: string, range: { start: number; dur: number }): void;
  /**
   * Slices view: every dot takes the colour of the task at its minute — lit where the day has passed, faint
   * ahead — and a radar trail glows just behind the clock hand. null returns to the plain emblem.
   */
  setSlices(ranges: OrbRange[] | null, now: number): void;
}

const SWEEP_TRAIL = 150; // minutes of afterglow behind the hand

export function createOrb(canvas: HTMLCanvasElement): Orb {
  const ctx = canvas.getContext('2d')!;

  // resolve CSS colours (custom properties, color-mix) to numbers once per change, not per frame
  const probe = document.createElement('span');
  probe.style.display = 'none';
  document.body.append(probe);
  const known = new Map<string, RGB>();
  const rgbOf = (css: string): RGB => {
    const hit = known.get(css);
    if (hit) return hit;
    probe.style.color = css;
    const m = getComputedStyle(probe).color.match(/[\d.]+/g) ?? ['0', '0', '0'];
    const rgb: RGB = [Number(m[0]), Number(m[1]), Number(m[2])];
    known.set(css, rgb);
    return rgb;
  };
  // a new theme: the same names mean new colours
  // (and the colours handed in last time are worked out again: doneSig / focusSig)
  const newColours = () => {
    known.clear();
    doneSig = focusSig = sliceSig = '';
  };
  new MutationObserver(newColours).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', newColours);
  // colours are worked out at the first frame, not while the page is being put together: asking for a computed colour
  // then would make the browser lay out the whole page early, only to do it again a moment later
  let restRgb: RGB = [0, 0, 0];
  let styled = false;
  /** What the dial asked for before the first frame, applied then. */
  const early: (() => void)[] = [];

  const dots: Dot[] = [];
  for (let y = -R; y <= R; y += GAP) {
    for (let x = -R; x <= R; x += GAP) {
      const d = Math.hypot(x, y);
      if (d > R || d < CORE) continue;
      // a horizontal channel through the middle splits the emblem into two lobes
      if (Math.abs(y) < GAP / 2 && Math.abs(x) < R * 0.6) continue;
      // smooth pseudo-noise so dot sizes swell and shrink across the field
      const base = 2.2 + 4.6 * (0.5 + 0.5 * Math.sin(x * 0.043 + 1.3) * Math.cos(y * 0.051 - 0.7));
      const minute = (((Math.atan2(x, -y) / (Math.PI * 2)) + 1) % 1) * DAY;
      dots.push({ x, y, d, base, minute, phase: (d / R) * 2400, rgb: [...restRgb], alpha: 1, swell: 0, doneRgb: null, hlRgb: null, sliceRgb: null, slicePast: false, sliceDone: false });
    }
  }
  const inRange = (dot: Dot, r: { start: number; dur: number }) => mod(dot.minute - r.start) < r.dur;

  let focused = false;
  let slices = false;
  let sliceNow = 0;
  let sliceAt = 0; // when sliceNow was taken, so the hand keeps moving between updates
  const glow: RGB = [235, 255, 245];
  let pointer: { x: number; y: number } | null = null;
  const effects: Effect[] = [];

  // keep the bitmap sharp at the element's layout size and pixel ratio (transforms don't change it)
  let scale = 1;
  let cssW = 0;
  const fit = () => {
    const css = canvas.offsetWidth;
    cssW = css;
    const dpr = Math.min(devicePixelRatio || 1, 3);
    canvas.width = Math.max(1, Math.round(css * dpr));
    canvas.height = canvas.width;
    scale = canvas.width / ORB_SPAN;
  };
  // (measured by the observer, after layout: its first call comes right after the first one)
  new ResizeObserver(() => {
    fit();
    wake();
  }).observe(canvas);

  let last = performance.now();
  let painted = false;
  // the loop runs only while the dial is in sight; anything that changes what it shows wakes it
  let running = false;
  let poked = performance.now();
  let idleTimer = 0;
  /** What setDone and focus were last given (the same again changes nothing). */
  let doneSig = '';
  let focusSig = '';
  let sliceSig = '';
  /** How much the dots breathe now (0…1), and when someone last moved or typed. */
  let breathAmt = 1;
  let lastInput = performance.now();
  // someone back at the page: the breathing comes back (without the full-rate frames a real change gets)
  const stir = () => {
    lastInput = performance.now();
    if (running || !shown() || lessMotion()) return;
    running = true;
    last = performance.now();
    requestAnimationFrame(frame);
  };
  for (const t of ['pointermove', 'pointerdown', 'keydown', 'wheel']) addEventListener(t, stir, { passive: true, capture: true });
  /** One more frame (the loop ends again right after it when nothing else is going on). */
  function redraw(): void {
    if (running) return;
    running = true;
    last = performance.now();
    requestAnimationFrame(frame);
  }
  function wake(): void {
    poked = performance.now();
    // asleep between two slow frames: the next one comes now
    if (idleTimer) {
      clearTimeout(idleTimer);
      idleTimer = 0;
      if (running) return void requestAnimationFrame(frame);
    }
    if (running) return;
    running = true;
    last = performance.now();
    requestAnimationFrame(frame);
  }
  const shown = () => {
    const body = document.body;
    // (power saver: held still until it wakes — ui/saver.ts)
    return cssW > 0 && body.dataset.view === 'today' && !body.classList.contains('switching') && !body.classList.contains('saver') && !canvas.parentElement?.classList.contains('alt');
  };
  const watch = new MutationObserver(() => {
    if (shown()) wake();
  });
  watch.observe(document.body, { attributes: true, attributeFilter: ['class', 'data-view'] });
  if (canvas.parentElement) watch.observe(canvas.parentElement, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && shown()) wake();
  });
  function frame(now: number): void {
    idleTimer = 0;
    if (!styled && cssW) {
      styled = true;
      restRgb = rgbOf('var(--line-strong)');
      for (const dot of dots) dot.rgb = [...restRgb];
      early.splice(0).forEach((fn) => fn());
    }
    // the time since the last frame: capped for the easing (a long gap must not jump), but the breathing's fade
    // counts it whole (at 8 frames a second the cap made it take twice as long, and the loop ran on for it)
    const gap = now - last;
    const dt = Math.min(64, gap);
    last = now;
    // off screen, sliding with its page (the last frame is held), or under one of Today's charts: the loop
    // stops until something wakes it (it still paints once up front, so it never slides in blank)
    if (!cssW || (painted && !shown()) || document.hidden) {
      running = false;
      return;
    }

    // frame-rate independent easing toward targets (≈ a quarter-second transition)
    const ease = 1 - Math.exp(-dt / 90);
    // breathing while someone is around; left alone, it fades out over a breath and the loop ends
    const breathing = !lessMotion() && now - lastInput < REST_MS;
    breathAmt += ((breathing ? 1 : 0) - breathAmt) * Math.min(1, gap / 900);

    // strongest active effect per dot for this frame
    const fx = new Map<Dot, { scale: number; push: number; tint: number; rgb: RGB; env: number }>();
    for (let i = effects.length - 1; i >= 0; i--) {
      const e = effects[i]!;
      let alive = false;
      for (const { dot, delay } of e.dots) {
        const t = (now - e.start - delay) / e.ms;
        if (t >= 1) continue;
        alive = true;
        if (t <= 0) continue;
        const m = e.motion(t);
        const prev = fx.get(dot);
        // env: how much of the idle breathing to hold back so the effect shows at full size
        if (!prev || Math.abs(m.scale - 1) > Math.abs(prev.scale - 1)) fx.set(dot, { ...m, rgb: e.tint, env: Math.sin(Math.PI * t) });
      }
      if (!alive) effects.splice(i, 1);
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, canvas.width / 2, canvas.height / 2);
    const hand = slices ? mod(sliceNow + (now - sliceAt) / 60_000) : 0;
    for (const dot of dots) {
      // slices: the trail behind the hand (1 right at it, 0 after SWEEP_TRAIL minutes)
      const trail = slices ? Math.max(0, 1 - mod(hand - dot.minute) / SWEEP_TRAIL) : 0;
      // finished tasks in full colour; unfinished ones clearly paler — a little stronger where their time has passed
      const sliced = slices && dot.sliceRgb ? mix(restRgb, dot.sliceRgb, dot.sliceDone ? 0.9 : dot.slicePast ? 0.3 : 0.18) : null;
      const target = dot.hlRgb ? mix(restRgb, dot.hlRgb, 0.55)
        : sliced ? mix(sliced, glow, 0.45 * trail * trail)
        : slices ? mix(restRgb, glow, 0.25 * trail * trail)
        : dot.doneRgb ? mix(restRgb, dot.doneRgb, 0.4) : restRgb;
      dot.rgb = mix(dot.rgb, target, ease);
      const restAlpha = slices && !dot.sliceRgb ? 0.4 + 0.6 * trail : slices && !dot.sliceDone ? 0.55 + 0.45 * trail : 1;
      dot.alpha += ((focused && !dot.hlRgb ? 0.45 : restAlpha) - dot.alpha) * ease;
      const k = pointer ? Math.max(0, 1 - Math.hypot(dot.x - pointer.x, dot.y - pointer.y) / REACH) : 0;
      dot.swell += (0.35 * k * k - dot.swell) * Math.min(1, ease * 1.6);

      const effect = fx.get(dot);
      const idle = breathAmt > BREATH_GONE ? 1 - 0.4 * breathAmt * (0.5 - 0.5 * Math.cos(((now + dot.phase) / BREATH_MS) * Math.PI * 2)) : 1;
      const breath = effect ? idle + (1 - idle) * effect.env : idle;
      const r = dot.base * breath * (1 + dot.swell + 0.45 * trail * trail) * (effect?.scale ?? 1);
      // radial push: dots ride outward (or sink inward) along their spoke from the centre
      const push = effect ? effect.push / (dot.d || 1) : 0;
      // effects only lean toward the task's own softened tone — never a colour that wasn't there
      const rgb = effect ? mix(dot.rgb, mix(restRgb, effect.rgb, 0.5), effect.tint) : dot.rgb;
      ctx.fillStyle = `rgba(${rgb[0] | 0},${rgb[1] | 0},${rgb[2] | 0},${dot.alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(dot.x * (1 + push), dot.y * (1 + push), Math.max(0.3, r), 0, Math.PI * 2);
      ctx.fill();
    }
    painted = true;
    // nothing breathing, touched or playing, and everything settled: the picture is final until something wakes it
    // (a pointer resting on the dial counts as settled: each move of it wakes the loop again through attract)
    if (!breathing && breathAmt <= BREATH_GONE && !effects.length && now - poked > 700) {
      running = false;
      return;
    }
    // nothing being touched or played, and the last change has settled: the slow breathing is drawn 8 times
    // a second, from a timer — the page sleeps between frames instead of waking for every screen refresh
    if (!effects.length && now - poked > 700) idleTimer = window.setTimeout(() => requestAnimationFrame(frame), IDLE_MS);
    else requestAnimationFrame(frame);
  }
  onMotion(wake);
  wake();

  const api: Orb = {
    setDone(ranges) {
      if (!styled) return void (early.push(() => api.setDone(ranges)), wake());
      // the same as last time (a periodic redraw of the dial): nothing to wake for
      const sig = JSON.stringify(ranges);
      if (sig === doneSig) return;
      doneSig = sig;
      wake();
      restRgb = rgbOf('var(--line-strong)');
      const colors = new Map(ranges.map((r) => [r, rgbOf(r.color)]));
      for (const dot of dots) {
        const hit = ranges.find((r) => inRange(dot, r));
        dot.doneRgb = hit ? colors.get(hit)! : null;
      }
    },

    focus(ranges) {
      if (!styled) return void (early.push(() => api.focus(ranges)), wake());
      const sig = JSON.stringify(ranges ?? null);
      if (sig === focusSig) return;
      focusSig = sig;
      wake();
      focused = !!ranges?.length;
      const colors = new Map((ranges ?? []).map((r) => [r, rgbOf(r.color)]));
      for (const dot of dots) {
        const hit = ranges?.find((r) => inRange(dot, r));
        dot.hlRgb = hit ? colors.get(hit)! : null;
      }
    },

    attract(p) {
      wake();
      pointer = p;
    },

    setSlices(ranges, now) {
      if (!styled) return void (early.push(() => api.setSlices(ranges, now)), wake());
      // no slices before and none now, or the same ones within the same minute: nothing to wake for
      const shape = ranges ? JSON.stringify(ranges) : '';
      const sig = ranges ? `${Math.floor(now)}${shape}` : '';
      if (sig === sliceSig) return;
      // only the minute moved (the hand's trail): one fresh frame, not the full-rate settling a real change gets
      const sameShape = !!ranges && sliceSig.endsWith(shape) && sliceSig.length - shape.length <= 6;
      sliceSig = sig;
      if (sameShape) redraw();
      else wake();
      slices = !!ranges;
      sliceNow = now;
      sliceAt = performance.now();
      const colors = new Map((ranges ?? []).map((r) => [r, rgbOf(r.color)]));
      for (const dot of dots) {
        const hit = ranges?.find((r) => inRange(dot, r));
        dot.sliceRgb = hit ? colors.get(hit)! : null;
        // passed: like the ring — all of a task that ended, the elapsed part of the one running
        const passed = hit ? passedOf(hit, now, resetAt() ?? 0) : 0;
        dot.slicePast = !!hit && mod(dot.minute - hit.start) < passed;
        dot.sliceDone = !!hit?.done;
      }
    },

    play(moment, color, range) {
      if (lessMotion() || !styled) return;
      wake();
      const kind = MOMENTS[moment];
      const order = PATTERNS[pick(kind.orders)]!;
      const targets = dots.filter((dot) => inRange(dot, range));
      if (!targets.length) return;
      effects.push({
        start: performance.now(),
        ms: kind.ms,
        dots: targets.map((dot) => ({ dot, delay: order(dot) * kind.spread })),
        motion: MOTIONS[pick(kind.motions)]!,
        tint: rgbOf(color),
      });
    },
  };
  return api;
}
