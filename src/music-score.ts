export type MusicTrack = "city" | "backroads" | "moonrise";
export type Instrument = "piano" | "guitar";

export interface MusicEvent {
  beat: number;
  note: number;
  instrument: Instrument;
  length: number;
  velocity: number;
  pan: number;
}

export interface MusicScore {
  bpm: number;
  beats: number;
  events: MusicEvent[];
}

function pitch(name: string): number {
  const match = /^([A-G])(#?)(\d)$/.exec(name);
  if (!match) throw new Error(`Invalid note ${name}`);
  const semitones: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  return (Number(match[3]) + 1) * 12 + semitones[match[1]] + (match[2] ? 1 : 0);
}

function chord(bass: string, ...tones: string[]) {
  return { bass: pitch(bass), tones: tones.map(pitch) };
}

const chords = {
  Bm7: chord("B2", "D3", "F#3", "A3", "D4"),
  Gmaj7: chord("G2", "B2", "D3", "F#3", "B3"),
  Dadd9: chord("D3", "F#3", "A3", "D4", "E4"),
  Aadd9: chord("A2", "C#3", "E3", "A3", "B3"),
  Em7: chord("E2", "G2", "B2", "D3", "G3"),
  Fsm7: chord("F#2", "A2", "C#3", "E3", "A3"),
  Asus4: chord("A2", "D3", "E3", "A3", "E4"),
  Dmaj7: chord("D3", "F#3", "A3", "C#4", "F#4"),
  Acs: chord("C#3", "E3", "A3", "C#4", "E4"),
  Gadd9: chord("G2", "B2", "D3", "G3", "A3"),
  Dfs: chord("F#2", "A2", "D3", "F#3", "A3"),
  A6: chord("A2", "C#3", "E3", "F#3", "A3"),
};

type ChordName = keyof typeof chords;

const themes: Record<MusicTrack, { bpm: number; progression: ChordName[]; melody: string[] }> = {
  city: {
    bpm: 76,
    progression: [
      "Bm7", "Gmaj7", "Dadd9", "Aadd9", "Em7", "Gmaj7", "Fsm7", "Bm7",
      "Bm7", "Gmaj7", "Dadd9", "Aadd9", "Em7", "Gmaj7", "Asus4", "Aadd9",
    ],
    melody: [
      "F#4 A4 F#4", "D4 F#4 A4", "F#4 E4 D4", "E4 C#4",
      "G4 F#4 E4", "D4 G4 A4", "A4 G#4 F#4", "F#4 D4 B3",
      "D4 F#4 A4", "B4 A4 F#4", "E4 F#4 A4", "B4 A4 E4",
      "G4 E4 D4", "B3 D4 G4", "A4 E4 D4", "C#4 E4",
    ],
  },
  backroads: {
    bpm: 70,
    progression: [
      "Dmaj7", "Acs", "Bm7", "Gadd9", "Dfs", "Em7", "Gadd9", "A6",
      "Dmaj7", "Acs", "Bm7", "Gadd9", "Em7", "Gadd9", "A6", "Dadd9",
    ],
    melody: [
      "F#4 A4 F#4", "E4 C#4 E4", "D4 F#4 A4", "G4 D4 B3",
      "A3 D4 F#4", "G4 F#4 E4", "D4 G4 A4", "E4 C#4",
      "F#4 A4 B4", "A4 E4 C#4", "D4 F#4 B4", "A4 G4 D4",
      "E4 G4 B4", "A4 G4 D4", "C#4 E4 F#4", "E4 D4",
    ],
  },
  moonrise: {
    bpm: 68,
    progression: [
      "Dmaj7", "Bm7", "Gmaj7", "Aadd9", "Em7", "Fsm7", "Gmaj7", "Aadd9",
      "Dmaj7", "Bm7", "Gmaj7", "Aadd9", "Em7", "Fsm7", "Asus4", "Dadd9",
    ],
    melody: [
      "D4 F#4 A4", "F#4 D4 B3", "G4 B4 D4", "E4 A4 C#4",
      "G4 E4 D4", "F#4 A4 C#4", "B4 D4 G4", "A4 E4 C#4",
      "F#4 A4 D4", "D4 B3 F#4", "G4 D4 B4", "C#4 E4 A4",
      "E4 G4 B4", "A4 C#4 F#4", "E4 D4 A4", "F#4 D4",
    ],
  },
};

// Each bar is composed in beats so the player can resume and loop without drift.
export function createMusicScore(track: MusicTrack): MusicScore {
  const theme = themes[track];
  const events: MusicEvent[] = [];
  const add = (beat: number, instrument: Instrument, note: number, length: number, velocity: number, pan: number) => {
    events.push({ beat, instrument, note, length, velocity, pan });
  };

  theme.progression.forEach((name, bar) => {
    const current = chords[name];
    const start = bar * 4;
    const melody = theme.melody[bar].split(" ").map(pitch);
    const melodyTimes = melody.length === 3 ? [0.08, 1.55, 3.02] : [0.55, 2.25];

    if (track === "city") {
      add(start, "guitar", current.bass, 1.65, 0.44, -0.35);
      add(start + 2.35, "guitar", current.bass, 1.2, 0.32, -0.35);
      [0, 1, 2, 1, 3, 2].forEach((tone, i) => {
        const times = [0.36, 0.86, 1.35, 1.9, 2.85, 3.48];
        add(start + times[i], "guitar", current.tones[tone], 0.78, 0.29 - (i % 2) * 0.035, -0.35);
      });
      melody.forEach((note, i) => add(start + melodyTimes[i], "piano", note, i === 2 ? 1.05 : 1.3, 0.63 - (bar % 4 === 3 ? 0.06 : 0), 0.14));
    } else if (track === "moonrise") {
      // Moonrise: softer, dreamy atmosphere with piano lead
      add(start, "guitar", current.bass, 1.8, 0.38, -0.25);
      add(start + 2.1, "guitar", current.bass, 1.3, 0.28, -0.25);
      [1, 2, 3].forEach((tone, i) => {
        add(start + [0.65, 2.55, 3.45][i], "guitar", current.tones[tone], 0.72, 0.21, -0.25);
      });
      melody.forEach((note, i) => add(start + melodyTimes[i], "piano", note, i === 2 ? 1.15 : 1.4, 0.68, 0.18));
      [0.2, 2.3].forEach((time, i) => {
        const pianoRange = (note: number) => note < 50 ? note + 12 : note;
        add(start + time, "piano", pianoRange(current.tones[i === 0 ? 1 : 0]), 1.5, 0.26, 0.38);
        add(start + time + 0.03, "piano", pianoRange(current.tones[i === 0 ? 3 : 2]), 1.45, 0.22, 0.38);
      });
    } else {
      add(start, "guitar", current.bass, 1.7, 0.52, -0.2);
      add(start + 2, "guitar", current.bass, 1.4, 0.37, -0.2);
      [1, 2, 3].forEach((tone, i) => {
        add(start + [0.72, 2.65, 3.55][i], "guitar", current.tones[tone], 0.65, 0.23, -0.2);
      });
      melody.forEach((note, i) => add(start + melodyTimes[i], "guitar", note, i === 2 ? 1 : 1.2, 0.57, -0.12));
      [0.17, 2.2].forEach((time, i) => {
        const pianoRange = (note: number) => note < 50 ? note + 12 : note;
        add(start + time, "piano", pianoRange(current.tones[i === 0 ? 1 : 0]), 1.45, 0.23, 0.35);
        add(start + time + 0.025, "piano", pianoRange(current.tones[i === 0 ? 3 : 2]), 1.4, 0.19, 0.35);
      });
    }
  });

  events.sort((a, b) => a.beat - b.beat);
  return { bpm: theme.bpm, beats: theme.progression.length * 4, events };
}
