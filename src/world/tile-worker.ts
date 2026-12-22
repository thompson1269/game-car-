import { generateTile } from "./tiles";

self.onmessage = (event: MessageEvent<{ x: number; z: number; generation: number }>) => {
  const { x, z, generation } = event.data;
  const tile = generateTile(x, z, "high");
  self.postMessage({ tile, generation }, { transfer: [tile.positions.buffer, tile.colors.buffer] });
};
