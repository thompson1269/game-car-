import { createServer } from "vite";
const server = await createServer({
  appType: "custom", configFile: false, optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, ws: false }, logLevel: "error",
});
try {
  const { defaultManifest, validateManifest } = await server.ssrLoadModule("/src/world/manifest.ts");
  const { worldModel } = await server.ssrLoadModule("/src/world/world.ts");
  const { validateRoads } = await server.ssrLoadModule("/src/world/validation.ts");
  if (!validateManifest(defaultManifest)) throw new Error("Invalid world manifest.");
  const warnings = validateRoads(worldModel);
  for (const w of warnings) console.log(w.edgeId + " · " + w.message);
  console.log(worldModel.nodes.size + " nodes · " + worldModel.roads.length + " roads · " + warnings.length + " warnings");
  if (warnings.length) process.exitCode = 1;
} finally {
  await server.close();
}
