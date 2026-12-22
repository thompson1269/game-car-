# Source assets

Keep original licensed downloads here or in a separate local asset library. Runtime assets belong in public. Record the creator, source URL, license and modifications when preparing a file.

Run node scripts/prepare-world-asset.mjs input.glb public/world/generated to produce a content-hashed Meshopt GLB and a manifest. An optional credits JSON can be supplied with --credits=path.

The --ktx2 option also produces a KTX2 variant when the Khronos toktx command is installed. The WebP variant remains available as a fallback. The script copies the Three.js Basis transcoder into public/basis when it creates KTX2 output.
