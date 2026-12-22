export type GraphicsQuality = "cinematic" | "balanced" | "performance";

export interface GraphicsSettings {
  quality: GraphicsQuality;
  rtx: boolean;
  shadows: boolean;
  ambient: number;
  reflections: boolean;
  bloom: boolean;
}

export const graphicsPresets: Record<GraphicsQuality, GraphicsSettings> = {
  cinematic: { quality: "cinematic", rtx: true, shadows: true, ambient: 1.15, reflections: true, bloom: true },
  balanced: { quality: "balanced", rtx: true, shadows: true, ambient: 1, reflections: false, bloom: true },
  performance: { quality: "performance", rtx: false, shadows: true, ambient: 1, reflections: false, bloom: false },
};

const storageKey = "apex-graphics-v1";

function readSettings(): GraphicsSettings {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? "null") as Partial<GraphicsSettings> | null;
    if (!saved || !["cinematic", "balanced", "performance"].includes(saved.quality ?? "")) return { ...graphicsPresets.cinematic };
    const preset = graphicsPresets[saved.quality!];
    return {
      quality: preset.quality,
      rtx: typeof saved.rtx === "boolean" ? saved.rtx : preset.rtx,
      shadows: typeof saved.shadows === "boolean" ? saved.shadows : preset.shadows,
      ambient: typeof saved.ambient === "number" && Number.isFinite(saved.ambient)
        ? Math.min(1.8, Math.max(0.5, saved.ambient)) : preset.ambient,
      reflections: typeof saved.reflections === "boolean" ? saved.reflections : preset.reflections,
      bloom: typeof saved.bloom === "boolean" ? saved.bloom : preset.bloom,
    };
  } catch { return { ...graphicsPresets.cinematic }; }
}

let settings = readSettings();
const listeners = new Set<() => void>();
export const getGraphics = (): GraphicsSettings => settings;
export function subscribeGraphics(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function updateGraphics(changes: Partial<GraphicsSettings>): void {
  settings = { ...settings, ...changes };
  try { localStorage.setItem(storageKey, JSON.stringify(settings)); } catch { /* Storage may be unavailable. */ }
  for (const listener of listeners) listener();
}
export function selectGraphicsPreset(quality: GraphicsQuality): void {
  updateGraphics({ ...graphicsPresets[quality] });
}
