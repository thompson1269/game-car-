/// <reference types="vite/client" />
import { createMusicScore, type Instrument, type MusicEvent, type MusicScore, type MusicTrack } from "./music-score";

type MusicStatus = "idle" | "loading" | "ready" | "unavailable";

interface MusicGraph {
  context: AudioContext;
  output: GainNode;
  room: ConvolverNode;
}

interface Voice {
  source: AudioBufferSourceNode;
  start: number;
}

const sampleNotes: Record<Instrument, readonly [string, number][]> = {
  piano: [["D3", 50], ["Fs3", 54], ["A3", 57], ["D4", 62], ["Fs4", 66], ["A4", 69], ["D5", 74]],
  guitar: [["E2", 40], ["A2", 45], ["D3", 50], ["Fs3", 54], ["A3", 57], ["D4", 62], ["Fs4", 66], ["A4", 69]],
};

function createRoom(context: AudioContext): ConvolverNode {
  const room = context.createConvolver();
  const length = Math.floor(context.sampleRate * 1.35);
  const impulse = context.createBuffer(2, length, context.sampleRate);
  let seed = 517;
  for (let channel = 0; channel < 2; channel += 1) {
    const data = impulse.getChannelData(channel);
    for (let i = Math.floor(context.sampleRate * 0.018); i < length; i += 1) {
      seed = (seed * 16807) % 2147483647;
      const time = i / context.sampleRate;
      data[i] = (seed / 1073741824 - 1) * Math.exp(-time * 5.8);
    }
  }
  room.buffer = impulse;
  return room;
}

export class MusicPlayer {
  private graph: MusicGraph | null = null;
  private samples: Map<string, AudioBuffer> | null = null;
  private sampleRequest: Promise<Map<string, AudioBuffer>> | null = null;
  private readonly scores: Record<MusicTrack, MusicScore> = {
    city: createMusicScore("city"),
    backroads: createMusicScore("backroads"),
    moonrise: createMusicScore("moonrise"),
  };
  private readonly voices = new Set<Voice>();
  private track: MusicTrack | null = null;
  private active = false;
  private generation = 0;
  private position = 0;
  private origin: number | null = null;
  private nextEvent = 0;
  private nextCycle = 0;
  private timer: number | undefined;
  private volume = 30;
  private muted = false;
  private status: MusicStatus = "idle";
  onStatusChange?: (status: MusicStatus) => void;

  constructor() {
    try {
      const storedVolume = localStorage.getItem("apex-music-volume");
      if (storedVolume !== null) {
        const value = Number(storedVolume);
        if (Number.isFinite(value) && value >= 0 && value <= 100) this.volume = Math.round(value);
      }
      this.muted = localStorage.getItem("apex-music-muted") === "true";
    } catch {
      // Music settings still work when storage is unavailable.
    }
    if (typeof AudioContext === "undefined") this.status = "unavailable";
  }

  get settings(): { volume: number; muted: boolean; status: MusicStatus } {
    return { volume: this.volume, muted: this.muted, status: this.status };
  }

  setVolume(value: number): void {
    if (!Number.isFinite(value)) return;
    this.volume = Math.max(0, Math.min(100, Math.round(value)));
    this.saveSettings();
    this.updateLevel();
  }

  toggleMute(): void {
    this.muted = !this.muted;
    this.saveSettings();
    this.updateLevel();
  }

  start(track: MusicTrack, context: AudioContext | null): void {
    this.stop();
    this.track = track;
    this.active = true;
    this.prepare(context);
  }

  resume(context: AudioContext | null): void {
    if (!this.track || this.active) return;
    this.active = true;
    this.prepare(context);
  }

  pause(): void {
    this.active = false;
    this.generation += 1;
    window.clearInterval(this.timer);
    this.timer = undefined;
    if (this.graph && this.track && this.origin !== null) {
      const score = this.scores[this.track];
      const elapsed = Math.max(0, (this.graph.context.currentTime - this.origin) * score.bpm / 60);
      this.position = elapsed % score.beats;
    }
    this.origin = null;
    this.updateLevel();
    if (this.graph) {
      const now = this.graph.context.currentTime;
      for (const voice of this.voices) {
        try {
          voice.source.stop(voice.start > now ? now : now + 0.12);
        } catch {
          // The voice may already have ended.
        }
      }
    }
  }

  stop(): void {
    this.pause();
    this.track = null;
    this.position = 0;
  }

  private saveSettings(): void {
    try {
      localStorage.setItem("apex-music-volume", String(this.volume));
      localStorage.setItem("apex-music-muted", String(this.muted));
    } catch {
      // Keep the current settings in memory.
    }
  }

  private setStatus(status: MusicStatus): void {
    if (this.status === status) return;
    this.status = status;
    this.onStatusChange?.(status);
  }

  private prepare(context: AudioContext | null): void {
    const generation = ++this.generation;
    if (!context) {
      this.setStatus("unavailable");
      return;
    }
    try {
      if (!this.graph) {
        const output = context.createGain();
        output.gain.value = 0;
        output.connect(context.destination);
        const room = createRoom(context);
        const wet = context.createGain();
        wet.gain.value = 0.15;
        room.connect(wet).connect(output);
        this.graph = { context, output, room };
      }
      if (!this.sampleRequest) {
        this.setStatus("loading");
        this.sampleRequest = this.loadSamples(context);
      }
      const request = this.sampleRequest;
      void request.then((samples) => {
        this.samples = samples;
        this.setStatus("ready");
        if (this.active && this.generation === generation) this.begin();
      }).catch((error: unknown) => {
        if (this.sampleRequest === request) this.sampleRequest = null;
        this.setStatus("unavailable");
        console.warn("Background music could not load.", error);
      });
    } catch (error) {
      this.setStatus("unavailable");
      console.warn("Background music could not start.", error);
    }
  }

  private async loadSamples(context: AudioContext): Promise<Map<string, AudioBuffer>> {
    const entries = (Object.keys(sampleNotes) as Instrument[]).flatMap((instrument) =>
      sampleNotes[instrument].map(([name, midi]) => ({ instrument, name, midi })),
    );
    const decoded = await Promise.all(entries.map(async ({ instrument, name, midi }) => {
      const url = `${import.meta.env.BASE_URL}audio/${instrument}-${name}.ogg`;
      const response = await fetch(url);
      if (!response.ok) throw new Error(`Music sample failed to load: ${response.status}`);
      const buffer = await context.decodeAudioData(await response.arrayBuffer());
      return [`${instrument}:${midi}`, buffer] as const;
    }));
    return new Map(decoded);
  }

  private begin(): void {
    if (!this.graph || !this.track || this.origin !== null) return;
    const score = this.scores[this.track];
    const secondsPerBeat = 60 / score.bpm;
    this.origin = this.graph.context.currentTime + 0.06 - this.position * secondsPerBeat;
    this.nextCycle = 0;
    this.nextEvent = score.events.findIndex((event) => event.beat >= this.position - 0.000001);
    if (this.nextEvent < 0) {
      this.nextEvent = 0;
      this.nextCycle = 1;
    }
    this.updateLevel();
    this.tick();
    this.timer = window.setInterval(() => this.tick(), 25);
  }

  private tick(): void {
    if (!this.active || !this.graph || !this.track || this.origin === null) return;
    const { context } = this.graph;
    const score = this.scores[this.track];
    const secondsPerBeat = 60 / score.bpm;
    const now = context.currentTime;
    // Seek forward if the browser delayed the timer for a long time.
    const elapsedBeats = Math.max(0, (now - this.origin) / secondsPerBeat);
    if (elapsedBeats - (this.nextCycle * score.beats + score.events[this.nextEvent].beat) > 2) {
      this.nextCycle = Math.floor(elapsedBeats / score.beats);
      const beat = elapsedBeats % score.beats;
      this.nextEvent = score.events.findIndex((event) => event.beat >= beat);
      if (this.nextEvent < 0) {
        this.nextEvent = 0;
        this.nextCycle += 1;
      }
    }
    while (true) {
      const event = score.events[this.nextEvent];
      const time = this.origin + (this.nextCycle * score.beats + event.beat) * secondsPerBeat;
      if (time >= now + 0.15) break;
      if (time >= now && !this.muted && this.volume > 0) this.playNote(event, time, secondsPerBeat);
      this.nextEvent += 1;
      if (this.nextEvent === score.events.length) {
        this.nextEvent = 0;
        this.nextCycle += 1;
      }
    }
  }

  private playNote(event: MusicEvent, time: number, secondsPerBeat: number): void {
    if (!this.graph || !this.samples) return;
    const { context, output, room } = this.graph;
    const candidates = sampleNotes[event.instrument];
    const base = candidates.reduce((best, candidate) =>
      Math.abs(candidate[1] - event.note) < Math.abs(best[1] - event.note) ? candidate : best,
    )[1];
    const buffer = this.samples.get(`${event.instrument}:${base}`);
    if (!buffer) return;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = 2 ** ((event.note - base) / 12);
    const gain = context.createGain();
    const pan = context.createStereoPanner();
    pan.pan.value = event.pan;
    const end = time + event.length * secondsPerBeat;
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(event.velocity, time + 0.008);
    gain.gain.setValueAtTime(event.velocity, end);
    gain.gain.linearRampToValueAtTime(0, end + 0.2);
    source.connect(gain).connect(pan);
    pan.connect(output);
    pan.connect(room);
    const voice = { source, start: time };
    this.voices.add(voice);
    source.onended = () => {
      this.voices.delete(voice);
      source.disconnect();
      gain.disconnect();
      pan.disconnect();
    };
    source.start(time);
    source.stop(end + 0.21);
  }

  private updateLevel(): void {
    if (!this.graph) return;
    const { context, output } = this.graph;
    const now = context.currentTime;
    const level = this.active && this.origin !== null && !this.muted ? this.volume / 100 * 0.8 : 0;
    output.gain.cancelScheduledValues(now);
    output.gain.setTargetAtTime(level, now, 0.035);
  }
}
