import { useEffect, useRef, useSyncExternalStore } from "react";
import {
  getGraphics, graphicsPresets, selectGraphicsPreset, subscribeGraphics, updateGraphics,
  type GraphicsQuality,
} from "../render/graphics-settings";

const qualities: [GraphicsQuality, string, string][] = [
  ["cinematic", "Cinematic", "Highest detail"],
  ["balanced", "Balanced", "Everyday driving"],
  ["performance", "Performance", "Higher FPS"],
];
const subscribeStatus = (listener: () => void) => {
  window.addEventListener("apex-lighting-status", listener);
  return () => window.removeEventListener("apex-lighting-status", listener);
};
const getStatus = () => document.documentElement.dataset.lighting ?? "loading";

export function GraphicsMenu({ onClose }: { onClose: () => void }) {
  const settings = useSyncExternalStore(subscribeGraphics, getGraphics);
  const status = useSyncExternalStore(subscribeStatus, getStatus);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => { if (element?.open) element.close(); };
  }, []);
  return <dialog ref={dialog} data-graphics-dialog className="graphics-dialog" aria-labelledby="graphics-title"
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="graphics-panel">
      <header className="graphics-heading">
        <div><p className="eyebrow"><span /> DISPLAY SETTINGS</p><h2 id="graphics-title">Graphics</h2></div>
        <button className="pause-button" type="button" onClick={onClose} aria-label="Close graphics settings">×</button>
      </header>
      <p className="graphics-intro">Adjust the lighting and image quality while you play.</p>
      <div className="graphics-section-title">QUALITY PRESET</div>
      <div className="graphics-presets" role="group" aria-label="Graphics quality preset">
        {qualities.map(([id, name, description]) => <button key={id} type="button"
          aria-pressed={Object.entries(graphicsPresets[id]).every(([key, value]) => settings[key as keyof typeof settings] === value)}
          onClick={() => selectGraphicsPreset(id)}>
          <strong>{name}</strong><small>{description}</small>
        </button>)}
      </div>
      <div className="graphics-section-title">LIGHTING &amp; EFFECTS</div>
      <div className="graphics-options">
        <label className="graphics-option">
          <span><strong>RTX-style lighting</strong><small>Screen-space lighting effects</small></span>
          <input type="checkbox" role="switch" checked={settings.rtx} onChange={e => updateGraphics({ rtx: e.target.checked })} />
        </label>
        <label className="graphics-option">
          <span><strong>Shadows</strong><small>Sun and object shadows</small></span>
          <input type="checkbox" role="switch" checked={settings.shadows} onChange={e => updateGraphics({ shadows: e.target.checked })} />
        </label>
        <label className="graphics-option">
          <span><strong>Reflections</strong><small>Reflective surfaces</small></span>
          <input type="checkbox" role="switch" checked={settings.reflections} disabled={!settings.rtx}
            onChange={e => updateGraphics({ reflections: e.target.checked })} />
        </label>
        <label className="graphics-option">
          <span><strong>Bloom</strong><small>Glow around bright lights</small></span>
          <input type="checkbox" role="switch" checked={settings.bloom} disabled={!settings.rtx}
            onChange={e => updateGraphics({ bloom: e.target.checked })} />
        </label>
        <label className="graphics-ambient">
          <span><strong>Ambient lighting</strong><output>{Math.round(settings.ambient * 100)}%</output></span>
          <input type="range" min="50" max="180" step="5" value={Math.round(settings.ambient * 100)}
            onChange={e => updateGraphics({ ambient: Number(e.target.value) / 100 })} />
        </label>
      </div>
      <p className="graphics-note">RTX-style uses screen-space effects. Hardware ray tracing is unavailable in this game. <span>
        {status === "active" ? "Effects active" : status === "unavailable" ? "Effects unavailable on this renderer" : status === "loading" ? "Loading effects" : "Effects off"}
        {" · "}{document.documentElement.dataset.renderer ?? ""}</span></p>
      <button className="start-button graphics-done" type="button" onClick={onClose}><span>DONE</span><b>→</b></button>
    </div>
  </dialog>;
}
