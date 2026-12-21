// Procedural sounds for a PAL CRT set on Indian mains.

const MAINS_HZ = 50;
const SILENT = 0.001;
const MASTER = 0.6;

let context: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;
const pending = new Set<AudioScheduledSourceNode>();

function getContext() {
  if (!context) {
    context = new AudioContext();
    master = new GainNode(context, { gain: MASTER });
    master.connect(context.destination);
  }
  if (context.state === "suspended") void context.resume();
  return { ctx: context, out: master! };
}

function getNoise(ctx: AudioContext) {
  if (!noise) {
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  return noise;
}

function envelope(
  ctx: AudioContext,
  out: AudioNode,
  start: number,
  peak: number,
  attack: number,
  end: number,
) {
  const gain = new GainNode(ctx, { gain: SILENT });
  gain.gain.setValueAtTime(SILENT, start);
  gain.gain.exponentialRampToValueAtTime(peak, start + attack);
  gain.gain.exponentialRampToValueAtTime(SILENT, end);
  gain.connect(out);
  return gain;
}

function schedule(
  source: AudioScheduledSourceNode,
  nodes: AudioNode[],
  start: number,
  end: number,
  offset?: number,
) {
  pending.add(source);
  source.onended = () => {
    pending.delete(source);
    for (const node of [source, ...nodes]) node.disconnect();
  };
  if (source instanceof AudioBufferSourceNode) source.start(start, offset);
  else source.start(start);
  source.stop(end);
}

function noiseBurst(
  start: number,
  duration: number,
  peak: number,
  filter: BiquadFilterOptions,
  attack = 0.001,
) {
  const { ctx, out } = getContext();
  const end = start + duration;
  const source = new AudioBufferSourceNode(ctx, { buffer: getNoise(ctx) });
  const shape = new BiquadFilterNode(ctx, filter);
  const gain = envelope(ctx, out, start, peak, attack, end);
  source.connect(shape).connect(gain);
  // Random offset so repeated bursts don't sound identical.
  schedule(source, [shape, gain], start, end, Math.random() * 1.5);
}

const between = (min: number, max: number) => min + Math.random() * (max - min);

// A tiny dry tick: the relay, a key, or the case creaking.
function tick(t: number, peak: number, frequency: number) {
  noiseBurst(t, between(0.003, 0.007), peak, {
    type: "bandpass",
    frequency,
    Q: 4,
  });
}

function switchClick(t: number) {
  // Two contacts closing a few milliseconds apart.
  noiseBurst(t, 0.01, 0.4, { type: "bandpass", frequency: 3200, Q: 2.5 });
  noiseBurst(t + 0.008, 0.02, 0.18, {
    type: "bandpass",
    frequency: 1400,
    Q: 3,
  });
}

// The degauss coil: a loud mains hum through the shadow mask that dies away
// over most of a second, with the chassis ringing underneath it.
function degauss(t: number) {
  const { ctx, out } = getContext();
  const end = t + 0.9;

  const hum = new OscillatorNode(ctx, { type: "sawtooth", frequency: MAINS_HZ });
  const body = new BiquadFilterNode(ctx, { type: "lowpass", Q: 6 });
  body.frequency.setValueAtTime(520, t);
  body.frequency.exponentialRampToValueAtTime(110, end);
  const humGain = envelope(ctx, out, t, 0.5, 0.012, end);
  hum.connect(body).connect(humGain);
  schedule(hum, [body, humGain], t, end);

  // The rubbery "bwang" as the mask flexes.
  const ring = new OscillatorNode(ctx, { type: "sine" });
  ring.frequency.setValueAtTime(118, t);
  ring.frequency.exponentialRampToValueAtTime(64, t + 0.55);
  const wobble = new OscillatorNode(ctx, { type: "sine", frequency: 7 });
  const wobbleDepth = new GainNode(ctx, { gain: 6 });
  wobble.connect(wobbleDepth).connect(ring.frequency);
  const ringGain = envelope(ctx, out, t, 0.35, 0.006, t + 0.6);
  ring.connect(ringGain);
  schedule(ring, [ringGain], t, t + 0.6);
  schedule(wobble, [wobbleDepth], t, t + 0.6);
}

// Plastic and metal ticking as the set warms up.
function warmUpCreaks(t: number) {
  for (let i = 0; i < 5; i++) {
    tick(t + between(1.2, 7), between(0.04, 0.1), between(1200, 3000));
  }
}

function cancelPending() {
  for (const source of pending) {
    source.onended = null;
    source.stop();
    source.disconnect();
  }
  pending.clear();
}

export function playPowerOn() {
  const { ctx } = getContext();
  const t = ctx.currentTime;
  cancelPending();
  switchClick(t);
  degauss(t + 0.04);
  warmUpCreaks(t);
}

export function playPowerOff() {
  const { ctx } = getContext();
  const t = ctx.currentTime;
  cancelPending();
  switchClick(t);
}

// The tuner's relay clicking over to the next station.
export function playChannelChange() {
  const { ctx } = getContext();
  tick(ctx.currentTime, 0.2, 2600);
}

// One detent of the volume rocker; it sits a little higher as the level rises.
export function playVolumeStep(level: number) {
  const { ctx } = getContext();
  tick(ctx.currentTime, 0.08 + level * 0.1, 1800 + level * 1600);
}

// The lamp's pull switch.
export function playLampClick() {
  const { ctx } = getContext();
  switchClick(ctx.currentTime);
}

// The click wheel's detent, one per row scrolled.
export function playWheelTick() {
  const { ctx } = getContext();
  tick(ctx.currentTime, 0.1, 3400);
}

export function silence() {
  if (!context) return;
  cancelPending();
}
