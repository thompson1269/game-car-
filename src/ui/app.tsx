import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { useState } from "react";
import { useUiState } from "./state";
import { GraphicsMenu } from "./graphics-menu";

function MusicControls() {
  return <div className="music-controls" role="group" aria-label="Music settings">
    <button className="music-toggle" data-music-toggle type="button" aria-label="Music" aria-pressed="true">Music on</button>
    <label className="music-volume"><span>VOLUME</span>
      <input data-music-volume type="range" min="0" max="100" defaultValue="30" aria-label="Music volume" />
      <output data-music-value>30%</output>
    </label>
    <span className="music-status" data-music-status hidden>Music unavailable</span>
  </div>;
}
function QualityPicker({ onOpen }: { onOpen: () => void }) {
  return <button className="graphics-open" type="button" onClick={onOpen} aria-haspopup="dialog">
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
      <path d="M3 6h18M3 12h18M3 18h18M8 3v6m8 0v6M9 15v6" />
    </svg><span>GRAPHICS</span><b>↗</b>
  </button>;
}
function Menu({ openGraphics }: { openGraphics: () => void }) {
  const ui = useUiState();
  return <main id="menu" className={"menu-screen" + (ui.screen !== "menu" ? " leaving" : "")}>
    <header className="topbar">
      <a className="wordmark" href="#" aria-label="Apex home">
        <span className="wordmark-icon">A</span><span>APEX<span className="wordmark-slash">/</span>DRIVE</span>
      </a>
      <div className="topbar-actions"><div className="edition">SINGLE PLAYER <i /> 2026</div><QualityPicker onOpen={openGraphics} /></div>
    </header>
    <section className="hero-copy">
      <p className="eyebrow"><span /> JAPAN OPEN WORLD</p>
      <h1>Find your<br /><em>line.</em></h1>
      <p className="hero-description">Explore a connected Japanese city, rice fields, coastline and mountain passes.</p>
    </section>
    <section className="race-picker" aria-label="Choose a race">
      <div className="section-label"><span>01</span> SELECT YOUR CAR</div>
      <div className="car-options" role="group" aria-label="Choose your car">
        {([["gr-gt", "Toyota GR GT", "450 KM/H · 7 GEARS"], ["civic", "Honda Civic", "225 KM/H · 6 GEARS"]] as const).map(([id, name, detail]) =>
          <button key={id} className={"car-card" + (ui.car === id ? " selected" : "")} data-car={id} type="button"
            aria-pressed={ui.car === id} disabled={!ui.ready || id === "civic" && !ui.civicAvailable}>
            <strong>{name}</strong><span>{detail}</span>
          </button>)}
      </div>
      <p id="car-status" className="car-status" aria-live="polite" hidden={!ui.carStatus}>{ui.carStatus}</p>
      <div className="section-label race-section-label"><span>02</span> EXPLORE</div>
      <button id="roam-button" className="roam-card" type="button" disabled={!ui.ready}>
        <span><strong>Japan Free Roam</strong><small>City · Coast · Farmlands · Mountains</small></span><b aria-hidden="true">→</b>
      </button>
      <div className="section-label race-section-label"><span>03</span> SELECT YOUR RACE</div>
      <div className="race-options">
        {([["city", "01 / CIRCUIT", "Night District", "A fast city loop, lit after dark.", "URBAN"],
          ["backroads", "02 / CIRCUIT", "Pine Ridge", "A winding run through the hills.", "COUNTRY"],
          ["moonrise", "03 / CIRCUIT", "Moonrise Valley", "A forest circuit at sunset.", "SUNSET"]] as const).map(([id, index, title, copy, category]) =>
          <button key={id} className={"race-card" + (ui.track === id ? " selected" : "")} data-track={id} type="button">
            <span className="race-card-index">{index}</span><span className="race-card-title">{title}</span>
            <span className="race-card-copy">{copy}</span><span className="race-card-bottom"><span>{category}</span><b>↗</b></span>
          </button>)}
      </div>
      <div className="race-actions">
        <button id="start-button" className="start-button" type="button" disabled={!ui.ready}><span>START RACE</span><b>→</b></button>
      </div>
      <MusicControls />
    </section>
    <footer className="menu-footer">
      <div className="controls-hint">
        <span className="keycap wide">W / ↑</span><span>ACCELERATE</span><span className="hint-divider" />
        <span className="keycap">A / D</span><span>STEER</span><span className="hint-divider" />
        <span className="keycap wide">SPACE</span><span>HANDBRAKE</span><span className="hint-divider" />
        <span className="keycap">Q</span><span>SHIFT UP</span><span className="keycap">E</span><span>SHIFT DOWN</span>
      </div>
      <span className="model-credit">
        <span>TOYOTA GR GT <i>·</i> MODEL BY JUSTGAME</span>
        <span>PINE TREE BY SPRING <i>·</i> SKETCHFAB <i>·</i> CC BY 4.0</span>
        <span><a href="https://sketchfab.com/3d-models/low-poly-nature-pack-1000-game-assets-26f3a37829f74e4a964e35aa4a2d1195" target="_blank" rel="noopener">NATURE PACK BY MISTER CHEESE</a>
          {" · "}<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a></span>
        <span><a href="https://sketchfab.com/3d-models/honda-civic-81317a396a1947d48fa17d1c1cb20108" target="_blank" rel="noopener">HONDA CIVIC BY ITSDIYOR</a>
          {" · "}<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a></span>
        <span>SOHO CITY BLOCK + NIGHT SKYLINE <i>·</i> SUPPLIED PACKS</span>
        <span><a href="https://sketchfab.com/3d-models/road-1c5c2dc9995c437882eb7da6d25156ba" target="_blank" rel="noopener">ROAD BY MAMONT NIKITA</a>
          {" · "}<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>{" · "}
          <a href="https://sketchfab.com/3d-models/tokyo-scene-gameready-69f46107fc754935b12042625d80f43e" target="_blank" rel="noopener">TOKYO BY ABHAYEXE</a></span>
        <span><a href="https://sketchfab.com/3d-models/japanese-street-at-night-fb1bdcd71a5544d699379d2d13dd1171" target="_blank" rel="noopener">JAPANESE STREET BY AFX / CGMOTION</a></span>
      </span>
    </footer>
  </main>;
}
function Hud() {
  const ui = useUiState();
  const classes = ["hud", ui.screen === "menu" || ui.screen === "finish" ? "hidden" : "", ui.freeRoam ? "free-roam" : ""].filter(Boolean).join(" ");
  return <section id="hud" className={classes} aria-live="polite">
    <div className="hud-topline">
      <div className="race-label"><span className="hud-dot" /><span id="hud-track">NIGHT DISTRICT</span></div>
      <div className="race-time"><span>TIME</span><strong id="hud-time">00:00.00</strong></div>
      <div className="hud-actions">
        <button id="sound-button" className="pause-button sound-button" type="button" aria-label="Mute engine sound" aria-pressed="false" title="Mute engine sound">
          <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 9h4l5-4v14l-5-4H3z" /><path className="sound-waves" d="M15 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12" />
            <path className="sound-slash" d="M15 9l6 6m0-6-6 6" />
          </svg>
        </button>
        <button id="pause-button" className="pause-button" type="button" aria-label="Pause game">Ⅱ</button>
      </div>
    </div>
    <button id="roam-map-button" className="roam-map-button" type="button" aria-label="Open world map">
      <canvas id="roam-minimap" width="180" height="180" aria-hidden="true" />
      <span><strong id="roam-region">Hoshikawa City</strong><small>M · WORLD MAP</small></span>
    </button>
    <div className="hud-bottom">
      <div className="race-progress">
        <div className="progress-top"><span id="hud-lap">LAP 1 / 3</span><span id="hud-position">1ST / 4</span></div>
        <div className="progress-track"><span id="progress-fill" /></div>
        <div id="hud-message" className="hud-message">GET READY</div>
      </div>
      <div className="speed-cluster">
        <div id="rev-hud" className="rev-hud" role="img" aria-label="Engine RPM gauge">
          <div className="rev-header"><span>REV / MIN</span><span>GEAR <b id="hud-gear">1</b></span></div>
          <svg className="rev-dial" viewBox="0 0 144 80" aria-hidden="true">
            <defs><linearGradient id="rev-gradient" x1="0" x2="1" y1="0" y2="0">
              <stop offset="0%" stopColor="#b9f26a" /><stop offset="72%" stopColor="#f5d66c" /><stop offset="100%" stopColor="#ff625d" />
            </linearGradient></defs>
            <path className="rev-track" d="M 11 70 A 61 61 0 0 1 133 70" />
            <path id="hud-rpm-arc" className="rev-arc" d="M 11 70 A 61 61 0 0 1 133 70" />
            <line id="hud-rpm-needle" className="rev-needle" x1="72" y1="70" x2="72" y2="27" />
            <circle className="rev-hub" cx="72" cy="70" r="4" />
          </svg>
          <div className="rev-footer"><strong id="hud-rpm">900</strong><span>RPM</span>
            <div className="rev-shift-lights" aria-hidden="true">{Array.from({ length: 6 }, (_, i) => <i key={i} className="rev-shift-light" />)}</div>
          </div>
        </div>
        <div className="speed-block"><strong id="hud-speed">000</strong><span>KM/H</span></div>
      </div>
    </div>
  </section>;
}
function Overlays({ openGraphics }: { openGraphics: () => void }) {
  const ui = useUiState();
  const modal = (screen: string) => "modal-screen" + (ui.screen !== screen ? " hidden" : "");
  return <>
    <div id="map-screen" className={modal("map") + " map-screen"} role="dialog" aria-modal="true" aria-labelledby="map-title">
      <div className="map-panel">
        <div className="map-heading">
          <div><p className="eyebrow"><span /> APEX ATLAS</p><h2 id="map-title">Japan map</h2></div>
          <button id="close-map" className="pause-button" type="button" aria-label="Close world map">×</button>
        </div>
        <canvas id="world-map-canvas" width="640" height="640" tabIndex={0} aria-label="World map. Click a road or use arrow keys and Enter to set a destination." />
        <div className="map-footer">
          <div><strong id="map-route-info" aria-live="polite">Select a road to set a destination.</strong><small>Click a road or use arrow keys and Enter.</small></div>
          <button id="clear-route" className="secondary-button" type="button">CLEAR ROUTE</button>
        </div>
        <label className="map-weather">WEATHER
          <select id="weather-select" defaultValue="auto"><option value="auto">Automatic</option><option value="clear">Clear</option><option value="rain">Rain</option><option value="snow">Snow</option></select>
        </label>
      </div>
    </div>
    <div id="pause-screen" className={modal("paused")}>
      <div className="modal-panel">
        <p className="eyebrow"><span /> {ui.freeRoam ? "FREE ROAM PAUSED" : "RACE PAUSED"}</p>
        <h2>Catch your<br /><em>breath.</em></h2>
        <div className="modal-actions">
          <button id="resume-button" className="start-button" type="button"><span>RESUME</span><b>→</b></button>
          <button id="restart-button" className="secondary-button" type="button">{ui.freeRoam ? "RESTART FREE ROAM" : "RESTART RACE"}</button>
          <button id="menu-button" className="secondary-button" type="button">MAIN MENU</button>
        </div>
        <QualityPicker onOpen={openGraphics} /><MusicControls />
      </div>
    </div>
    <div id="finish-screen" className={modal("finish")}>
      <div className="modal-panel finish-panel">
        <p className="eyebrow"><span /> CHECKERED FLAG</p><h2 id="finish-title">Race<br /><em>complete.</em></h2>
        <div className="finish-stats">
          <div><span>POSITION</span><strong id="finish-position">1ST</strong></div>
          <div><span>TIME</span><strong id="finish-time">00:00.00</strong></div>
        </div>
        <div className="modal-actions">
          <button id="again-button" className="start-button" type="button"><span>RACE AGAIN</span><b>→</b></button>
          <button id="change-race-button" className="secondary-button" type="button">CHOOSE ANOTHER RACE</button>
        </div>
      </div>
    </div>
  </>;
}
function App() {
  const [graphicsOpen, setGraphicsOpen] = useState(false);
  const openGraphics = () => setGraphicsOpen(true);
  return <><Menu openGraphics={openGraphics} /><Hud /><Overlays openGraphics={openGraphics} />
    {graphicsOpen && <GraphicsMenu onClose={() => setGraphicsOpen(false)} />}</>;
}
export function mountUi(): void {
  const root = createRoot(document.getElementById("ui-root")!);
  flushSync(() => root.render(<App />));
}
