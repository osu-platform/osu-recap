export interface SceneData {
  month?: number;
  previous?: number;
  blend?: number;
  pins?: number[];
  windows?: number;
  fallback?: boolean;
  weeks?: number;
  cells?: number;
  stacks?: number[];
  value?: number;
  total?: number;
  count?: number;
  hero?: boolean;
  line?: boolean;
  grades?: boolean;
  rows?: boolean;
}

export interface Frame extends SceneData {
  id: string;
  elapsed: number;
  duration: number;
  hasGate?: boolean;
  hasLongest?: boolean;
}

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => x * x * (3 - 2 * x);
type Material = 'pop' | 'reader' | 'wing' | 'wood' | 'pearl' | 'frost' | 'step' | 'finish';
type Pulse = { material: Material; phase: number; level: number };

// Quantize visible motion, never wall time. Coalesce missed subdivisions to
// one touch per painted frame; large jumps are seeks, not a backlog to play.
export function motion(last: Frame, f: Frame): Pulse | undefined {
  const { elapsed: now, duration, count = 0 } = f;
  const before = last.elapsed;
  if (f.id !== last.id || now <= before || now - before > 200) return;
  let pulse: Pulse | undefined;
  function point(at: number, material: Material = 'pearl', level = .78, phase = .5) {
    if (before < at && at <= now) pulse = { material, phase, level };
  }
  function sweep(start: number, end: number, n: number, material: Material = 'wood',
                 curve = smooth, level = .66) {
    const index = (ms: number) => Math.floor(n * curve(clamp((ms - start) / (end - start))));
    if (n > 0 && index(now) > index(before)) pulse = { material, phase: index(now) / n, level };
  }
  const linear = (x: number) => x;
  switch (f.id) {
    case 'opening':
      if (f.fallback) break;
      for (let i = 0; i < count; i++) {
        point(1750 + i * 1360 / Math.max(1, count - 1), 'frost', .58, i / count);
      }
      point(4880, 'finish', .58);
      point(5450, 'wing', .8); point(5820, 'wing', .59);
      point(6190, 'wing', .45); point(6630, 'frost', .47);
      break;
    case 'entrances': {
      // Watch the actual pin opacity, including reversed order and ties.
      const pins = f.pins ?? [];
      const i = pins.findIndex((opacity, j) => opacity >= .38 && (last.pins?.[j] ?? 0) < .38);
      if (i !== -1) pulse = { material: 'pop', phase: 1 - i / pins.length, level: i === 0 ? 1 : .79 };
      break;
    }
    case 'campus-time': {
      const total = f.total ?? 0;
      const value = f.value ?? 0;
      if (!total || last.value == null || value <= last.value) break;
      const steps = Math.min(42, total);
      const bucket = (v: number) => steps === total ? v
        : Math.floor(steps * (.62 * v / total + .38 * smooth(v / total)));
      const k = bucket(value);
      if (value >= total) pulse = { material: 'finish', phase: 1, level: 1 };
      else if (k > bucket(last.value)) {
        const glass = Math.floor(value / 60) !== Math.floor(last.value / 60);
        pulse = { material: glass ? 'pearl' : 'wood', phase: value / total, level: glass ? .72 : .5 };
      }
      break;
    }
    case 'crossing': point(2120, 'step'); point(3320, 'step', .61); point(4220); break;
    case 'familiar-gate': point(3510, 'reader', 1); break;
    case 'longest-day': {
      const start = f.hasGate ? 3500 : 600;
      sweep(start, start + 7200, 24, 'wood', linear, .46);
      point(start + 7430, 'finish', .72);
      break;
    }
    case 'shortest': if (f.hasLongest) sweep(400, 2500, 7, 'wood', smooth, .55); break;
    case 'weekday': sweep(420, 4870, 19, 'wood', linear); point(4870, 'finish'); break;
    case 'rhythm':
      for (let i = 0; i < count; i++) sweep(2000 + i * 3000, 4350 + i * 3000, 9, 'pearl', linear, .45);
      break;
    case 'dawn': sweep(950, 1850, 3, 'frost', smooth, .39); break;
    case 'early': point(850); if (duration === 6500) { sweep(2000, 3100, 4); point(3440, 'pearl'); } break;
    case 'study': {
      // Landing of the focus week's cells, other weeks, then the three stacks.
      const { weeks = 0, cells = 0, stacks = [] } = f;
      for (let i = 0; i < cells; i++) point(300 + 850 * i / cells, 'wood', .5, i / cells);
      for (let i = 0; i < weeks; i++) point(1900 + 1850 * i / weeks, 'pop', .42, i / weeks);
      const max = Math.max(1, ...stacks);
      stacks.forEach((size, type) => {
        if (size) point(5150 + 780 * (size - 1) / max + 130 * type, 'pearl', .85, type / 3);
      });
      break;
    }
    case 'quiz-answer':
      sweep(130, 730, 5, 'wood', linear);
      sweep(735, 1350, 4, 'pearl', x => 1 - (1 - x) ** 3);
      point(1350, 'finish'); break;
    case 'teachers':
      for (let i = 0; i < count; i++) {
        point(i === 0 ? 4510 : 5560 + (i - 1) * 750, 'pearl', i === 0 ? .75 : .48, .8 - i * .21);
      }
      break;
    case 'sport': sweep(750, 3900, 13, 'step'); point(3900, 'pearl'); break;
    case 'single':
      sweep(480, 1170, 3);
      for (let t = 1790; t <= duration - 3600; t += 240) point(t, 'wood', .59);
      break;
    case 'gap': sweep(950, 4400, 14, 'pearl', smooth, .48); break;
    case 'presence': {
      const lit = (ms: number) => Math.floor((f.windows ?? 0) * smooth(clamp((ms - 420) / 2350)));
      if (lit(now) > lit(before)) pulse = { material: 'frost', phase: lit(now) / 20, level: .52 };
      point(2675, 'pearl', .53);
      break;
    }
    case 'subject-presence':
      for (let i = 0; i < (duration - 4900) / 800; i++) sweep(860 + i * 680, 1760 + i * 680, 4);
      break;
    case 'streak': {
      const span = duration - 2800;
      point(600, 'frost');
      if (count > 1) sweep(600, 600 + span, count - 1, 'frost', linear);
      point(duration - 2200, 'finish'); break;
    }
    case 'grades':
      if (count) sweep(350, 1450, 7, 'pearl');
      else point(900);
      for (let i = 0; i < count; i++) sweep(1450 + 300 * i, 2150 + 300 * i, 3);
      break;
    case 'year-pass':
      if (f.grades) sweep(0, 1600, 5, 'pearl', smooth, .49);
      if (f.hero) point(1060, 'pearl');
      if (f.line) point(1560, 'wood', .55);
      if (f.rows) point(1990, 'wood', .62);
      if (f.grades) point(2380, 'pearl');
      point(3140, 'frost', .54, .23);
      point(3320, 'frost', .62, .68);
      point(3540, 'finish', .86); break;
  }
  return pulse;
}

export function warmth(f: SceneData) {
  const season = (m = 11) => .5 - .5 * Math.cos(m * Math.PI / 6);
  const a = season(f.previous);
  return a + (season(f.month) - a) * (f.blend ?? 1);
}

// Bound only while sound is requested. A blocked resume can stay pending
// indefinitely, so a real gesture must be able to retry synchronously.
export function enableSound(target: EventTarget, audio: { current: Foley | null }) {
  const unlock = (event?: Event) => {
    if (event && !event.isTrusted) return;
    try {
      const engine = audio.current ??= new Foley();
      if (engine.context.state !== 'running') {
        void engine.context.resume().catch(() => {});
      }
    } catch {
      // Some webviews also restrict creation until user activation.
    }
  };
  const gestures = ['pointerdown', 'pointerup', 'keydown', 'click'];
  unlock();
  for (const event of gestures) target.addEventListener(event, unlock, { capture: true });
  return () => {
    for (const event of gestures) target.removeEventListener(event, unlock, { capture: true });
    audio.current?.dispose();
    audio.current = null;
  };
}


// Short, softly struck resonators. Each particle has a different mass,
// inharmonic overtones, a little pitch relaxation and a smooth release.
const shapes = {
  // body frequency, length, overtone ratio, overtone level, peak
  reader: [2630, .103, 3, .16, .052],
  pop: [475, .31, 2.37, .1, .113],
  wing: [280, .36, 1, 0, .09],
  wood: [420, .19, 2.67, .17, .124],
  pearl: [635, .29, 2.18, .16, .102],
  frost: [960, .47, 1.83, .12, .069],
  step: [178, .18, 2.44, .29, .137],
  finish: [562, .73, 2.13, .22, .114],
  bird: [1680, .29, 1.99, .06, .018],
};
const tau = 2 * Math.PI;
export function particle(kind: keyof typeof shapes, phase: number, colour: number, rate = 24000) {
  const [base, duration, ratio, sheen, level] = shapes[kind];
  const out = new Float32Array(Math.ceil(duration * rate));
  const hz = base * (.86 + .21 * phase + .11 * colour);
  if (kind === 'reader') {
    // Piezo sounder: almost rectangular gate, faint third harmonic.
    for (let i = 0; i < out.length; i++) {
      const a = tau * base * i / rate;
      const gate = smooth(clamp(i / (.002 * rate))) * smooth(clamp((out.length - i) / (.006 * rate)));
      out[i] = level * gate * (Math.sin(a) + sheen * Math.sin(3 * a));
    }
    return out;
  }
  if (kind === 'wing' || kind === 'step') {
    let soft = 0, slow = 0;
    for (let i = 0; i < out.length; i++) {
      const x = i / out.length;
      soft += .19 * (Math.random() * 2 - 1 - soft);
      slow += .06 * (soft - slow);
      const env = kind === 'wing' ? Math.sin(Math.PI * x) ** 2 : smooth(clamp(x * 12)) * (1 - x) ** 3;
      out[i] = level * env * (soft - slow + (kind === 'step' ? .53 * Math.sin(158 * tau * i / rate) : 0));
    }
    return out;
  }
  const bird = kind === 'bird';
  for (let i = 0; i < out.length; i++) {
    const t = i / rate, x = t / duration;
    const rise = smooth(clamp(t / (bird ? .065 : .013)));
    const envelope = rise * (1 - x) ** (bird ? 2 : 3.8);
    const bend = kind === 'pop' ? -.023 * (1 - Math.exp(-t * 21)) : bird ? .031 * Math.sin(x * 5) : .0022 * (1 - Math.exp(-t * 49));
    const a = tau * hz * (t + bend);
    const body = Math.sin(a) + sheen * Math.sin(a * ratio) * (1 - x);
    const glint = kind === 'finish' || kind === 'frost'
      ? .21 * Math.sin(a * 1.009) + .1 * Math.sin(a * 2.73) * Math.sin(Math.PI * x) : 0;
    out[i] = level * envelope * (body + glint);
  }
  return out;
}

export class Foley {
  readonly context = new AudioContext({ latencyHint: 'interactive' });
  private master = this.context.createGain();
  private yard = this.context.createGain();
  private space = this.context.createGain();
  private active = new Set<AudioBufferSourceNode>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running = false;
  private summer = 0;
  private next = 0;
  private serial = 0;
  private cache = new Map<string, AudioBuffer>();

  constructor() {
    const ctx = this.context;
    this.master.gain.value = this.yard.gain.value = 0;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -17;
    limiter.knee.value = 9;
    limiter.ratio.value = 9;
    limiter.attack.value = .004;
    limiter.release.value = .16;
    this.master.connect(limiter).connect(ctx.destination);
    this.yard.connect(this.master);
    // Two diffuse courtyard reflections, without a feedback loop.
    for (const [seconds, pan] of [[.073, -.48], [.131, .53]]) {
      const echo = ctx.createDelay();
      echo.delayTime.value = seconds;
      const side = ctx.createStereoPanner();
      side.pan.value = pan;
      this.space.connect(echo).connect(side).connect(this.master);
    }
    this.space.gain.value = .09;
  }

  // Sparse distant details with silence between them. No looping sources.
  private distant = () => {
    if (!this.running) return;
    if (this.context.state === 'running') {
      const bird = Math.random() < this.summer * .8;
      const side = Math.random() * 1.5 - .75;
      const kind = bird ? 'bird' : 'frost';
      this.voice(kind, .25, bird ? 1 : .24, side, 0, true);
      this.voice(kind, .72, bird ? .7 : .16, side + .09, bird ? .22 : .39, true);
    }
    this.timer = setTimeout(this.distant, 8300 + Math.random() * 4800);
  };

  private voice(kind: keyof typeof shapes, phase: number, level: number, pan: number, delay = 0, far = false) {
    const ctx = this.context;
    const tint = Math.floor(Math.random() * 5);
    const band = Math.round(phase * 5);
    const key = kind + ':' + band + ':' + tint;
    let clip = this.cache.get(key);
    if (!clip) {
      const samples = particle(kind, band / 5, tint / 4);
      clip = ctx.createBuffer(1, samples.length, 24000);
      clip.getChannelData(0).set(samples);
      this.cache.set(key, clip);
    }
    const source = ctx.createBufferSource(), gain = ctx.createGain(), side = ctx.createStereoPanner();
    source.buffer = clip;
    gain.gain.value = level;
    side.pan.value = pan;
    source.connect(gain).connect(side);
    side.connect(far ? this.yard : this.master);
    if (!far && kind !== 'reader') side.connect(this.space);
    this.active.add(source);
    source.onended = () => {
      this.active.delete(source);
      source.disconnect(); gain.disconnect(); side.disconnect();
    };
    source.start(ctx.currentTime + delay);
  }

  frame(f: Frame, idle: boolean) {
    const ctx = this.context, t = ctx.currentTime;
    if (!this.running) {
      this.running = true;
      this.master.gain.setTargetAtTime(.92, t, .026);
      this.timer = setTimeout(this.distant, 7500);
    }
    const flight = f.id === 'campus-time' ? Math.sin(Math.PI * clamp(f.elapsed / 12800))
      : f.id === 'entrances' ? Math.sin(Math.PI * clamp(f.elapsed / 3600))
      : f.id === 'opening' ? smooth(clamp((f.elapsed - 5350) / 1350)) : 0;
    this.summer = warmth(f);
    this.yard.gain.setTargetAtTime(idle ? .23 : .47 + flight * .29, t, .28);
    this.space.gain.setTargetAtTime(.073 + flight * .067, t, .2);
  }

  play(p: Pulse) {
    const ctx = this.context;
    if (!this.running || ctx.state !== 'running') return;
    if (ctx.currentTime < this.next && !['finish','reader','pop'].includes(p.material)) return;
    this.next = ctx.currentTime + .089;
    const pan = .27 * Math.sin(++this.serial * 1.7);
    this.voice(p.material, p.phase, p.level, pan);
    if (p.material === 'pop') this.voice('frost', p.phase, p.level * .39, -pan, .051);
    if (p.material === 'finish') {
      this.voice('frost', .82, p.level * .6, -pan, .074);
      this.voice('frost', .49, p.level * .38, .52, .157);
      this.voice('frost', .98, p.level * .23, -.45, .27);
    }
  }

  stop() {
    const t = this.context.currentTime;
    this.running = false;
    this.next = 0;
    this.master.gain.setTargetAtTime(0, t, .004);
    clearTimeout(this.timer);
    for (const source of this.active) source.stop(t + .018);
    this.active.clear();
  }

  dispose() {
    this.stop();
    void this.context.close().catch(() => {});
  }
}
