interface EngineGraph {
  context: AudioContext;
  master: GainNode;
  compressor: DynamicsCompressorNode;
  engine: OscillatorNode;
  engineFilter: BiquadFilterNode;
  engineGain: GainNode;
  intakeFilter: BiquadFilterNode;
  intakeGain: GainNode;
  turbo: OscillatorNode;
  turboGain: GainNode;
  turboNoiseGain: GainNode;
  noiseBuffer: AudioBuffer;
}

// A two-revolution waveform with unequal exhaust pulses gives the V8 a low,
// uneven burble as well as the four firing pulses per crankshaft revolution.
function createV8Wave(context: AudioContext): PeriodicWave {
  const harmonics = 96;
  const real = new Float32Array(harmonics + 1);
  const imaginary = new Float32Array(harmonics + 1);
  const pulseStrengths = [1, 0.74, 0.92, 1, 0.79, 0.97, 0.72, 0.9];
  for (let harmonic = 1; harmonic <= harmonics; harmonic += 1) {
    let cosine = 0;
    let sine = 0;
    for (let pulse = 0; pulse < pulseStrengths.length; pulse += 1) {
      const phase = harmonic * pulse * Math.PI * 2 / pulseStrengths.length;
      cosine += pulseStrengths[pulse] * Math.cos(phase);
      sine += pulseStrengths[pulse] * Math.sin(phase);
    }
    const envelope = Math.exp(-harmonic / 36);
    const phaseLag = Math.atan(harmonic / 15);
    real[harmonic] = (cosine * Math.cos(phaseLag) - sine * Math.sin(phaseLag)) * envelope;
    imaginary[harmonic] = (sine * Math.cos(phaseLag) + cosine * Math.sin(phaseLag)) * envelope;
  }
  return context.createPeriodicWave(real, imaginary);
}

function createNoiseBuffer(context: AudioContext): AudioBuffer {
  const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let index = 0; index < samples.length; index += 1) samples[index] = Math.random() * 2 - 1;
  return buffer;
}

export class EngineAudio {
  private graph: EngineGraph | null = null;
  private active = false;
  private suspendTimer: number | undefined;
  private lastPopTime = -Infinity;
  private lastUpdateTime = -Infinity;
  private failed = false;
  muted = false;

  constructor() {
    try {
      this.muted = localStorage.getItem("apex-engine-muted") === "true";
    } catch {
      // Storage can be unavailable in private browsing.
    }
  }

  get supported(): boolean {
    return typeof AudioContext !== "undefined" && !this.failed;
  }

  get audioContext(): AudioContext | null {
    return this.graph?.context ?? null;
  }

  start(): void {
    this.active = true;
    this.lastUpdateTime = -Infinity;
    window.clearTimeout(this.suspendTimer);
    if (!this.supported) return;
    if (!this.graph) {
      let context: AudioContext | null = null;
      try {
        context = new AudioContext({ latencyHint: "interactive" });
        this.graph = this.createGraph(context);
      } catch (error) {
        this.failed = true;
        if (context) void context.close().catch(() => {});
        console.warn("Engine audio could not start.", error);
        return;
      }
    }
    const { context } = this.graph;
    void context.resume().then(() => {
      if (!this.active) this.stop();
    }).catch(() => {});
    this.setMasterVolume();
  }

  stop(): void {
    this.active = false;
    this.setMasterVolume();
    window.clearTimeout(this.suspendTimer);
    this.suspendTimer = window.setTimeout(() => {
      const context = this.graph?.context;
      if (!this.active && context?.state === "running") void context.suspend().catch(() => {});
    }, 250);
  }

  toggleMute(): void {
    this.muted = !this.muted;
    try {
      localStorage.setItem("apex-engine-muted", String(this.muted));
    } catch {
      // The sound toggle still works for this session.
    }
    if (!this.muted && this.active) this.start();
    this.setMasterVolume();
  }

  update(rpm: number, throttle: boolean, speed: number): void {
    const graph = this.graph;
    if (!graph || !this.active) return;
    const now = graph.context.currentTime;
    if (now - this.lastUpdateTime < 1 / 30) return;
    this.lastUpdateTime = now;
    const load = throttle ? 1 : 0;
    const revs = Math.max(900, Math.min(6800, rpm));
    const ratio = (revs - 900) / 5900;
    const motion = Math.min(1, Math.abs(speed) / 125);
    const smooth = (parameter: AudioParam, value: number, time = 0.045) => parameter.setTargetAtTime(value, now, time);
    smooth(graph.engine.frequency, revs / 120, 0.025);
    smooth(graph.engineFilter.frequency, 700 + ratio * 3500 + load * 350, 0.06);
    smooth(graph.engineGain.gain, 0.19 + ratio * 0.12 + load * 0.09);
    smooth(graph.intakeFilter.frequency, 450 + ratio * 1300);
    smooth(graph.intakeGain.gain, 0.012 + ratio * 0.035 + load * ratio * 0.045);
    smooth(graph.turbo.frequency, 650 + revs * 0.21 + motion * 160, 0.07);
    smooth(graph.turboGain.gain, 0.001 + load * ratio * 0.035, 0.08);
    smooth(graph.turboNoiseGain.gain, 0.002 + load * ratio * 0.025, 0.08);
  }

  downshift(): void {
    const graph = this.graph;
    if (!graph || !this.active || this.muted || graph.context.state !== "running") return;
    const context = graph.context;
    const start = context.currentTime + 0.005;
    if (start - this.lastPopTime < 0.09) return;
    this.lastPopTime = start;

    const noise = context.createBufferSource();
    noise.buffer = graph.noiseBuffer;
    const filter = context.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = 0.7;
    filter.frequency.setValueAtTime(1650, start);
    filter.frequency.exponentialRampToValueAtTime(520, start + 0.13);
    const popGain = context.createGain();
    popGain.gain.setValueAtTime(0.0001, start);
    popGain.gain.exponentialRampToValueAtTime(0.72, start + 0.003);
    popGain.gain.exponentialRampToValueAtTime(0.025, start + 0.035);
    popGain.gain.exponentialRampToValueAtTime(0.18, start + 0.045);
    popGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.15);
    noise.connect(filter).connect(popGain).connect(graph.compressor);
    noise.onended = () => { noise.disconnect(); filter.disconnect(); popGain.disconnect(); };
    noise.start(start, Math.random() * 1.7, 0.16);

    const thump = context.createOscillator();
    const thumpGain = context.createGain();
    thump.frequency.setValueAtTime(105, start);
    thump.frequency.exponentialRampToValueAtTime(47, start + 0.09);
    thumpGain.gain.setValueAtTime(0.0001, start);
    thumpGain.gain.exponentialRampToValueAtTime(0.28, start + 0.004);
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.1);
    thump.connect(thumpGain).connect(graph.compressor);
    thump.onended = () => { thump.disconnect(); thumpGain.disconnect(); };
    thump.start(start);
    thump.stop(start + 0.11);
  }

  private setMasterVolume(): void {
    if (!this.graph) return;
    const { context, master } = this.graph;
    const now = context.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setTargetAtTime(this.active && !this.muted ? 0.45 : 0, now, 0.035);
  }

  private createGraph(context: AudioContext): EngineGraph {
    const master = context.createGain();
    master.gain.value = 0;
    const compressor = context.createDynamicsCompressor();
    compressor.threshold.value = -18;
    compressor.knee.value = 18;
    compressor.ratio.value = 3;
    compressor.attack.value = 0.005;
    compressor.release.value = 0.16;
    compressor.connect(master).connect(context.destination);

    const engine = context.createOscillator();
    engine.setPeriodicWave(createV8Wave(context));
    engine.frequency.value = 900 / 120;
    const engineFilter = context.createBiquadFilter();
    engineFilter.type = "lowpass";
    engineFilter.Q.value = 0.7;
    const engineGain = context.createGain();
    engineGain.gain.value = 0.19;
    engine.connect(engineFilter).connect(engineGain).connect(compressor);
    engine.start();

    const noiseBuffer = createNoiseBuffer(context);
    const noise = context.createBufferSource();
    noise.buffer = noiseBuffer;
    noise.loop = true;
    const intakeFilter = context.createBiquadFilter();
    intakeFilter.type = "bandpass";
    intakeFilter.Q.value = 0.65;
    const intakeGain = context.createGain();
    intakeGain.gain.value = 0.012;
    noise.connect(intakeFilter).connect(intakeGain).connect(compressor);
    const turboFilter = context.createBiquadFilter();
    turboFilter.type = "highpass";
    turboFilter.frequency.value = 1900;
    const turboNoiseGain = context.createGain();
    turboNoiseGain.gain.value = 0.002;
    noise.connect(turboFilter).connect(turboNoiseGain).connect(compressor);
    noise.start();

    const turbo = context.createOscillator();
    turbo.type = "triangle";
    const turboGain = context.createGain();
    turboGain.gain.value = 0.001;
    turbo.connect(turboGain).connect(compressor);
    turbo.start();
    return { context, master, compressor, engine, engineFilter, engineGain, intakeFilter, intakeGain, turbo, turboGain, turboNoiseGain, noiseBuffer };
  }
}
