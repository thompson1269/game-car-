# Japan open world

Apex Drive has an original 1,280 × 1,280 meter region with a city, rice fields, coastline and mountain passes. Its road graph draws on the variety of the Japanese setting described in the [Forza Horizon 6 map reveal](https://forza.net/en-GB/news/forza-horizon-6-full-map-reveal). The geography, names, roads and procedural scenery are original to this project.

## Playing

Select Japan Free Roam from the main menu. The minimap opens the world map with a click or the M key. Select a road to calculate a route. Guidance recalculates when the car moves more than 40 meters away from the route. The map also lets you choose clear, rainy, snowy or automatic weather.

The world has a 20-minute day cycle. Weather changes road roughness and visibility. Free roam uses the selected car and its manual gearbox. Traffic follows the road graph and uses lightweight vehicles and distance-limited audio.

## World data

The versioned manifest lives in src/world/japan.json. Coordinates use meters, with positive X east, positive Z south and Y up. Roads share junction nodes and use sampled centripetal splines. The terrain and driving simulation use the same height function and road profiles.

The renderer keeps a low-detail surface for all 25 tiles. A worker builds high-detail tiles near the car, and the streamer retires them after three seconds outside the nearby region. Instanced scenery and shared materials reduce draw calls. Performance mode reduces the high-detail radius, hides grass and lowers traffic to six cars. Balanced mode uses twelve traffic cars and shadows.

## Editing

Run npm run editor and open the local editor. Select a road or point in the plan view, then use the inspector to change its position, elevation, class, width or lane count. Add nodes and connect them with the tools. Split a road at its midpoint to create a junction. The preview camera drives along the selected road.

Undo and redo support Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y. Import and download use the versioned JSON format. To publish edits, replace src/world/japan.json with the download, run npm run validate:world and npm test, then build with npm run build. The editor is excluded from the production entry point.

## Rendering and assets

The renderer initializes WebGPU when available and retries with WebGL 2 if needed. The query parameters documented in the README can force the WebGL paths. All scenery uses standard Three.js materials, including wet road roughness and emissive signs.

The runtime asset and attribution list is in public/world/assets.json. Existing car, tree and audio credits remain in the README. The world is a compact browser game region. It does not reproduce the proprietary Forza map or its assets.

The asset preparation script in scripts/prepare-world-asset.mjs creates content-hashed Meshopt GLBs and a credit manifest. It can also produce KTX2 textures when the Khronos toktx tool is installed. The WebP variant remains available as a fallback. See assets/source/README.md for the command.

## Verification

The automated tests check deterministic tile generation, shared tile edges, road contact, graph connectivity, grade limits, road crossings, navigation, steering and swept collisions. The validation command also reports tight curves. Performance depends on the graphics device and browser. The 60 FPS target requires measurement on the intended hardware.

Add ?stats=1 to the game URL to show frame-time percentiles, CPU submission time, draw calls, triangles, estimated memory and the latest tile load time.
