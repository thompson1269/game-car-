# APEX / DRIVE

A desktop browser arcade racer with a Japanese-inspired open world, three circuits and selectable Toyota GR GT and Honda Civic cars.

## Run it

Run npm install, then npm run dev. Open the local URL printed by Vite. The game tries WebGPU and falls back to WebGL 2. Use ?renderer=webgl to test WebGL 2 or ?renderer=legacy for the original WebGL renderer.

Choose **Japan Free Roam** to drive through Hoshikawa City, Mizuno Farmlands, Shiosai Coast and Kitsune Mountain Pass. Press **M** for the map, then click a road to set a GPS destination. The map also offers weather controls. Night District, Pine Ridge and Moonrise Valley are available as separate races.

## Controls

- W / Up: accelerate
- S / Down: brake, then reverse
- A / Left and D / Right: steer
- Space: handbrake
- Q / E: shift up / down
- R: reset to the road
- Esc: pause or resume
- M: open or close the free-roam map
- Drag the view to orbit and use the mouse wheel to change camera distance in free roam
- A standard gamepad supports triggers, the left stick, shoulder shifts, handbrake and pause

Night District and Pine Ridge are three laps. Moonrise Valley is a two-lap sunset circuit. Each race has three computer cars. The graphics menu offers Balanced and Performance settings.

Choose your car in the main menu. The GR GT retains its 450 km/h top speed and seven gears. The Civic has a 225 km/h top speed, half the acceleration and six gears. The grid contains two GR GTs and one Civic. Your car selection is saved in the browser.

## World editor

Run npm run editor to open the local road editor. Select or drag junctions and control points, connect nodes, adjust elevations and road widths, and use Drive preview to inspect a road. Undo, redo, JSON import and download are available.

To apply an edited world, replace src/world/japan.json with the downloaded JSON, then run npm run validate:world and npm run build. The editor stays outside the production game bundle. See [world notes](docs/world.md) for details.

Run `npm test` to check the car profiles and manual shifting.

The races play original instrumental themes. Night District features piano and guitar, Pine Ridge features fingerpicked guitar and piano, and Moonrise Valley has a slower piano-led theme. Music starts with the race, pauses with the game, and can be muted or adjusted in the menu and pause screen. Music settings are saved separately from engine sound.

The instrument recordings are from [Meta Open Sound](https://github.com/facebookincubator/Meta-open-sound). The piano and nylon guitar samples are released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The license is included in `public/audio/CC0-LICENSE.txt`.

The Toyota GR GT USDZ is from Sketchfab. Its embedded metadata credits JUSTGAME and lists CC BY 4.0.

[Honda Civic by ItsDiyor](https://sketchfab.com/3d-models/honda-civic-81317a396a1947d48fa17d1c1cb20108) is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The showroom was removed, and textures and geometry were optimized for browser use. The supplied sedan retains its original styling and uses Type R-inspired game tuning. To regenerate the model from the supplied ZIP, run `node scripts/prepare-civic.mjs path/to/honda-civic.zip`.

The Civic startup sound uses a trimmed excerpt of [Honda Engine Start and Rev by thepodcastdoctor](https://freesound.org/people/thepodcastdoctor/sounds/487553/), released under [CC0](https://creativecommons.org/publicdomain/zero/1.0/). It is a 2012 Civic recording. The Type R-inspired running engine sound is synthesized.

The Pine Ridge tree is [Low Poly Tree - Game-Ready by spring](https://sketchfab.com/3d-models/low-poly-tree-game-ready-free-download-430f1d7b0d2748888a67539c18626eb9) on Sketchfab. It is used under [Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/).

The open-world vegetation uses selected meshes from [Low Poly Nature Pack by Mister Cheese](https://sketchfab.com/3d-models/low-poly-nature-pack-1000-game-assets-26f3a37829f74e4a964e35aa4a2d1195), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Runtime changes include scaling, instancing and simplified tree detail levels. Asset credits are also in [the asset manifest](public/world/assets.json).

The city uses the supplied SoHo building block in the open world and Night District. The supplied skyline ZIP contains an OBJ inside a nested RAR; `npm run prepare:city -- path/to/building.zip path/to/low-poly-night-city-building-skyline.zip path/to/road.glb path/to/tokyo_scene_gameready.glb path/to/Japanese_street_at_night.usdz` prepares these city assets. The command uses the Windows `tar` tool to read the RAR and Meshopt/WebP optimization for the GLB models. Runtime loaders resolve optimized model filenames from the generated manifests.

Night District uses the supplied skyline and [Japanese street at night by AFX / CGMotion](https://sketchfab.com/3d-models/japanese-street-at-night-fb1bdcd71a5544d699379d2d13dd1171), under its [model license](https://affexion-license.web.app/license_en.pdf). The supplied [Road by mamont nikita](https://sketchfab.com/3d-models/road-1c5c2dc9995c437882eb7da6d25156ba) (CC BY 4.0) and [Tokyo Scene by abhayexe](https://sketchfab.com/3d-models/tokyo-scene-gameready-69f46107fc754935b12042625d80f43e) (Sketchfab Standard license) are prepared and included in the asset archive but omitted from the live race render; together they add more than 1.1 million triangles. The existing race road remains the drivable surface. The building and skyline archives did not include creator or license details; those source notes are recorded as supplied in `public/world/assets.json`.
