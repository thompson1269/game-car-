import { spawnSync } from "node:child_process";
import { copyFile, mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { unzipSync } from "three/addons/libs/fflate.module.js";

const [buildingZip, skylineZip, roadGlb, tokyoGlb, japaneseStreetUsdz, outputArg = "public/models/city"] = process.argv.slice(2);
if (!buildingZip || !skylineZip) {
  throw new Error("Usage: node scripts/prepare-city-assets.mjs building.zip skyline.zip [road.glb] [tokyo.glb] [Japanese_street_at_night.usdz] [output-directory]");
}

const outputDirectory = resolve(outputArg);
await mkdir(outputDirectory, { recursive: true });
const tempRoot = await mkdtemp(join(tmpdir(), "apex-city-assets-"));
const containedTempPath = path => {
  const base = resolve(tmpdir()) + sep;
  const candidate = resolve(path);
  if (!candidate.startsWith(base) || !candidate.includes("apex-city-assets-")) {
    throw new Error("Refusing to clean an unexpected temporary path.");
  }
  return candidate;
};

async function zipEntries(path) {
  return unzipSync(new Uint8Array(await readFile(path)));
}

function findEntry(entries, pattern) {
  const match = Object.entries(entries).find(([name]) => pattern.test(name));
  if (!match) throw new Error(`Archive is missing an entry matching ${pattern}.`);
  return match[1];
}

async function findFile(root, extension) {
  for (const item of await readdir(root, { withFileTypes: true })) {
    const path = join(root, item.name);
    if (item.isDirectory()) {
      const result = await findFile(path, extension);
      if (result) return result;
    } else if (item.name.toLowerCase().endsWith(extension)) return path;
  }
  return null;
}

function optimizeGlb(source, ratio, name, error = 0.008) {
  if (!source) return;
  const result = spawnSync(process.execPath, [converter, resolve(source), outputDirectory, `--ratio=${ratio}`, `--error=${error}`, `--name=${name}`], { stdio: "inherit" });
  if (result.status !== 0) throw new Error(`Failed to optimize ${source}.`);
}

const buildingEntries = await zipEntries(buildingZip);
const buildingSource = findEntry(buildingEntries, /(?:^|\/)source\/[^/]+\.glb$/i);
const buildingInput = join(tempRoot, "city-building.glb");
await writeFile(buildingInput, buildingSource);
const converter = resolve(dirname(fileURLToPath(import.meta.url)), "prepare-world-asset.mjs");
optimizeGlb(buildingInput, 0.72, "city-building");

const skylineEntries = await zipEntries(skylineZip);
const rarBytes = findEntry(skylineEntries, /\.rar$/i);
const rarPath = join(tempRoot, "night-skyline.rar");
const rarDirectory = join(tempRoot, "skyline-source");
await mkdir(rarDirectory, { recursive: true });
await writeFile(rarPath, rarBytes);
const archiveTool = process.platform === "win32" ? "tar.exe" : "tar";
const extract = spawnSync(archiveTool, ["-xf", rarPath, "-C", rarDirectory], { encoding: "utf8" });
if (extract.status !== 0) throw new Error(`Unable to extract the skyline RAR: ${extract.stderr || extract.error || "unknown error"}`);

const objPath = await findFile(rarDirectory, ".obj");
if (!objPath) throw new Error("The skyline RAR did not contain an OBJ model.");
const objText = (await readFile(objPath, "utf8")).replace(/^mtllib.*$/m, "mtllib night-skyline.mtl");
await writeFile(join(outputDirectory, "night-skyline.obj"), objText);

const textureMap = [
  ["Diffuse.png", "Diffuse.webp"],
  ["Emmsive.png", "Emmsive.webp"],
  ["Roughness.png", "Roughness.webp"],
  ["Normal.png", "Normal.webp"],
];
sharp.concurrency(2);
sharp.cache(false);
for (const [sourceName, outputName] of textureMap) {
  const source = findEntry(skylineEntries, new RegExp(`(?:^|/)${sourceName}$`, "i"));
  const image = await sharp(source).resize({ width: 2048, height: 2048, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 88, effort: 4 }).toBuffer();
  await writeFile(join(outputDirectory, outputName), image);
}

await writeFile(join(outputDirectory, "night-skyline.mtl"), [
  "newmtl Background_Night_Buildings",
  "Ka 0.3 0.3 0.3",
  "Kd 1.0 1.0 1.0",
  "Ks 0.25 0.25 0.25",
  "Ns 48.0",
  "illum 2",
  "map_Kd Diffuse.webp",
  "map_Ns Roughness.webp",
  "map_Ke Emmsive.webp",
  "map_Bump -bm 0.35 Normal.webp",
  "",
].join("\n"));
await writeFile(join(outputDirectory, "night-skyline.manifest.json"), JSON.stringify({
  sourceArchive: "low-poly-night-city-building-skyline.zip",
  model: "night-skyline.obj",
  generatedTextures: textureMap.map(([, name]) => name),
  preparation: "Nested RAR extracted; source PNG textures resized to 2048px and converted to WebP.",
}, null, 2) + "\n");

optimizeGlb(roadGlb, 0.28, "city-road", 0.06);
optimizeGlb(tokyoGlb, 0.16, "tokyo-city", 0.06);
if (japaneseStreetUsdz) await copyFile(resolve(japaneseStreetUsdz), join(outputDirectory, "japanese-night-street.usdz"));

const verifiedTempPath = containedTempPath(tempRoot);
await rm(verifiedTempPath, { recursive: true, force: true });
console.log(`Prepared city building and skyline assets in ${outputDirectory}`);
