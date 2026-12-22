import * as THREE from "three";

// Linear HDR light sources give the car paint, glass and wet roads distinct highlights.
export function createLightingEnvironment(style: "city" | "day" | "sunset"): THREE.DataTexture {
  const width = 256, height = 128;
  const data = new Uint16Array(width * height * 4);
  const palette = style === "city"
    ? [0x182844, 0x263c62, 0x111b30, 0x101521]
    : style === "sunset" ? [0xd697b7, 0xffbd9e, 0xa77190, 0x493746]
      : [0x629ec9, 0xd1e5e8, 0x92aa78, 0x344835];
  const [top, horizon, lower, ground] = palette.map(c => new THREE.Color(c));
  const sun = new THREE.Vector3(-0.48, style === "sunset" ? 0.17 : 0.56, 0.68).normalize();
  const tint = new THREE.Color(style === "sunset" ? 0xffb28c : 0xffe6bf);
  const blue = new THREE.Color(0x49bfff), violet = new THREE.Color(0xb46cff), amber = new THREE.Color(0xffb766);
  const color = new THREE.Color(), dir = new THREE.Vector3();
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const latitude = ((y + 0.5) / height - 0.5) * Math.PI;
    const longitude = ((x + 0.5) / width - 0.5) * Math.PI * 2;
    dir.set(Math.cos(latitude) * Math.cos(longitude), Math.sin(latitude), Math.cos(latitude) * Math.sin(longitude));
    if (dir.y >= 0) color.copy(horizon).lerp(top, Math.min(1, dir.y * 1.65));
    else color.copy(horizon).lerp(lower, Math.min(1, -dir.y * 5)).lerp(ground, Math.max(0, (-dir.y - 0.2) / 0.8));
    let r = color.r, g = color.g, b = color.b;
    if (style === "city") {
      const strip = Math.max(0, 1 - Math.abs(dir.y - 0.035) * 18);
      const windows = Math.pow(Math.max(0, Math.cos(longitude * 41) * Math.cos(longitude * 13)), 3);
      const light = longitude > 1.2 ? blue : longitude < -0.8 ? violet : amber;
      const intensity = strip * windows * 6;
      r += light.r * intensity; g += light.g * intensity; b += light.b * intensity;
    } else {
      const alignment = Math.max(0, dir.dot(sun));
      const intensity = Math.pow(alignment, 240) * 12 + Math.pow(alignment, 18) * 0.8;
      r += tint.r * intensity; g += tint.g * intensity; b += tint.b * intensity;
    }
    const i = (y * width + x) * 4;
    data[i] = THREE.DataUtils.toHalfFloat(r); data[i + 1] = THREE.DataUtils.toHalfFloat(g);
    data[i + 2] = THREE.DataUtils.toHalfFloat(b); data[i + 3] = THREE.DataUtils.toHalfFloat(1);
  }
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.LinearSRGBColorSpace;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
