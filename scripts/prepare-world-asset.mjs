import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { copyFile, mkdtemp, mkdir, readdir, readFile, rmdir, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTTextureWebP, KHRTextureBasisu } from "@gltf-transform/extensions";
import { dedup, flatten, join as joinPrimitives, meshopt, prune, simplify, weld } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";

const [input, output, ...flags] = process.argv.slice(2);
if (!input || !output) {
  throw new Error("Usage: node scripts/prepare-world-asset.mjs source.glb output-directory [--ktx2] [--credits=credits.json]");
}
const creditsPath = flags.find(f => f.startsWith("--credits="))?.slice(10);
const credits = creditsPath ? JSON.parse(await readFile(creditsPath, "utf8")) : {};
const outputName = flags.find(f => f.startsWith("--name="))?.slice(7) ?? basename(input, ".glb");
const wantKtx = flags.includes("--ktx2");
const ratioArg = flags.find(f => f.startsWith("--ratio="))?.slice(8);
const errorArg = flags.find(f => f.startsWith("--error="))?.slice(8);
const ratio = ratioArg === undefined ? 1 : Number(ratioArg);
const simplifyError = errorArg === undefined ? 0.008 : Number(errorArg);
if (!Number.isFinite(ratio) || ratio <= 0 || ratio > 1) throw new Error("--ratio must be between 0 (exclusive) and 1.");
if (!Number.isFinite(simplifyError) || simplifyError <= 0 || simplifyError > 1) throw new Error("--error must be between 0 (exclusive) and 1.");
const hasToktx = wantKtx && spawnSync("toktx", ["--version"], { shell: false }).status === 0;
if (wantKtx && !hasToktx) console.warn("toktx is unavailable. Writing a WebP fallback.");
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder,
});
const directory = resolve(output);
await mkdir(directory, { recursive: true });
const temp = await mkdtemp(join(tmpdir(), "apex-textures-"));
try {
  const variants = hasToktx ? ["webp", "ktx2"] : ["webp"];
  const files = [];
  for (const format of variants) {
    const document = await io.read(resolve(input));
    for (const texture of document.getRoot().listTextures()) {
      const image = texture.getImage();
      if (!image) continue;
      const png = await sharp(image).resize({ width: 2048, height: 2048, fit: "inside", withoutEnlargement: true }).png().toBuffer();
      let encoded;
      if (format === "webp") {
        encoded = await sharp(png).webp({ quality: 88, effort: 4 }).toBuffer();
      } else {
        const src = join(temp, "input.png"), dst = join(temp, "output.ktx2");
        await writeFile(src, png);
        const color = document.getRoot().listMaterials().some(m =>
          m.getBaseColorTexture() === texture || m.getEmissiveTexture() === texture);
        const result = spawnSync("toktx", ["--t2", "--encode", "etc1s", "--genmipmap",
          "--assign_oetf", color ? "srgb" : "linear", dst, src], { encoding: "utf8" });
        if (result.status !== 0) throw new Error(result.stderr || "KTX2 conversion failed.");
        encoded = await readFile(dst);
        await unlink(dst);
      }
      texture.setImage(new Uint8Array(encoded)).setMimeType(format === "webp" ? "image/webp" : "image/ktx2").setURI("");
    }
    if (format === "webp") document.createExtension(EXTTextureWebP).setRequired(true);
    else document.createExtension(KHRTextureBasisu).setRequired(true);
    await document.transform(dedup(), prune(), flatten(), joinPrimitives(), prune());
    if (ratio < 1) await document.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio, error: simplifyError }));
    await document.transform(dedup(), prune(), meshopt({
      encoder: MeshoptEncoder, level: "medium", quantizePosition: 16, quantizeNormal: 16, quantizeTexcoord: 16,
    }));
    const bytes = await io.writeBinary(document);
    const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 12);
    const ratioLabel = ratio < 1 ? "-lod" + Math.round(ratio * 100) : "";
    const name = outputName + ratioLabel + "-" + hash + "-" + format + ".glb";
    await writeFile(join(directory, name), bytes);
    files.push({ file: name, format, bytes: bytes.byteLength });
  }
  await writeFile(join(directory, outputName + ".manifest.json"),
    JSON.stringify({ source: basename(input), credits, files }, null, 2) + "\n");
  if (hasToktx) {
    const basis = resolve("public/basis");
    await mkdir(basis, { recursive: true });
    for (const file of ["basis_transcoder.js", "basis_transcoder.wasm"])
      await copyFile(resolve("node_modules/three/examples/jsm/libs/basis", file), join(basis, file));
  }
  console.log(files);
} finally {
  for (const name of await readdir(temp)) await unlink(join(temp, name));
  await rmdir(temp);
}
