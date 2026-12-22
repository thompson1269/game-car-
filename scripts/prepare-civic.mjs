import { readFile, writeFile } from "node:fs/promises";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTTextureWebP } from "@gltf-transform/extensions";
import { dedup, flatten, join, meshopt, prune } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";
import { unzipSync } from "three/addons/libs/fflate.module.js";

const input = process.argv[2];
if (!input) throw new Error("Usage: node scripts/prepare-civic.mjs <honda-civic.zip>");
const archive = new Uint8Array(await readFile(input));
const files = unzipSync(archive, { filter: (file) => file.name.toLowerCase().endsWith(".glb") });
const models = Object.values(files);
if (models.length !== 1) throw new Error("Expected exactly one GLB in the archive.");

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  "meshopt.encoder": MeshoptEncoder,
  "meshopt.decoder": MeshoptDecoder,
});
const document = await io.readBinary(models[0]);
const removeTree = (node) => {
  for (const child of [...node.listChildren()]) removeTree(child);
  node.dispose();
};
const studio = document.getRoot().listNodes().find((node) => node.getName() === "Scene_1");
if (!studio) throw new Error("Showroom group not found. Check the supplied model.");
removeTree(studio);
for (const node of [...document.getRoot().listNodes()]) {
  if (node.getName() === "Scene_plane_map_c") removeTree(node);
}

await document.transform(dedup(), prune(), flatten(), join(), prune());
// Keep the original paint and geometry. Cap texture dimensions to reduce GPU memory.
sharp.concurrency(2);
sharp.cache(false);
for (const texture of document.getRoot().listTextures()) {
  const image = texture.getImage();
  if (!image) continue;
  const encoded = await sharp(image)
    .resize({ width: 2048, height: 2048, fit: "inside", withoutEnlargement: true })
    .webp({ lossless: true, effort: 4 })
    .toBuffer();
  texture.setImage(new Uint8Array(encoded)).setMimeType("image/webp").setURI("");
}
document.createExtension(EXTTextureWebP).setRequired(true);
await document.transform(dedup(), prune(), meshopt({
  encoder: MeshoptEncoder,
  level: "medium",
  quantizePosition: 16,
  quantizeNormal: 16,
  quantizeTexcoord: 16,
}));
const output = await io.writeBinary(document);
await writeFile("public/models/Honda_Civic.glb", output);
console.log(`Wrote public/models/Honda_Civic.glb (${(output.byteLength / 1024 / 1024).toFixed(1)} MB)`);
