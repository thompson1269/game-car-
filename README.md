# APEX / DRIVE

A desktop browser arcade racer with two circuits and selectable Toyota GR GT and Honda Civic cars.

## Run it

Run npm install, then npm run dev. Open the local URL printed by Vite. Use a desktop browser with WebGL support.

## Controls

- W / Up: accelerate
- S / Down: brake, then reverse
- A / Left and D / Right: steer
- Space: handbrake
- Q / E: shift up / down
- R: reset to the road
- Esc: pause or resume

Choose Night District for the city circuit or Pine Ridge for the backroads. Each race is three laps against three computer cars. The graphics menu offers Balanced and Performance settings.

Choose your car in the main menu. The GR GT retains its 450 km/h top speed and seven gears. The Civic has a 225 km/h top speed, half the acceleration and six gears. The grid contains two GR GTs and one Civic. Your car selection is saved in the browser.

Run `npm test` to check the car profiles and manual shifting.

The races play two original instrumental themes. Night District features piano and guitar, while Pine Ridge features fingerpicked guitar and piano. Music starts with the race, pauses with the game, and can be muted or adjusted in the menu and pause screen. Music settings are saved separately from engine sound.

The instrument recordings are from [Meta Open Sound](https://github.com/facebookincubator/Meta-open-sound). The piano and nylon guitar samples are released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The license is included in `public/audio/CC0-LICENSE.txt`.

The Toyota GR GT USDZ is from Sketchfab. Its embedded metadata credits JUSTGAME and lists CC BY 4.0.

[Honda Civic by ItsDiyor](https://sketchfab.com/3d-models/honda-civic-81317a396a1947d48fa17d1c1cb20108) is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The showroom was removed, and textures and geometry were optimized for browser use. The supplied sedan retains its original styling and uses Type R-inspired game tuning. To regenerate the model from the supplied ZIP, run `node scripts/prepare-civic.mjs path/to/honda-civic.zip`.

The Civic startup sound uses a trimmed excerpt of [Honda Engine Start and Rev by thepodcastdoctor](https://freesound.org/people/thepodcastdoctor/sounds/487553/), released under [CC0](https://creativecommons.org/publicdomain/zero/1.0/). It is a 2012 Civic recording. The Type R-inspired running engine sound is synthesized.

The Pine Ridge tree is [Low Poly Tree - Game-Ready by spring](https://sketchfab.com/3d-models/low-poly-tree-game-ready-free-download-430f1d7b0d2748888a67539c18626eb9) on Sketchfab. It is used under [Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/).
