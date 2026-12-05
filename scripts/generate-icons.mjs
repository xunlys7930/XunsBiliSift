import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { deflateSync } from "node:zlib";

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc ^= buffer[i];
    for (let j = 0; j < 8; j += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBytes = Buffer.from(type, "ascii");
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  const crcVal = crc32(Buffer.concat([typeBytes, data]));
  crcBuf.writeUInt32BE(crcVal, 0);
  return Buffer.concat([len, typeBytes, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * stride] = 0;
    rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  }

  const compressed = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", compressed),
    makeChunk("IEND", Buffer.alloc(0))
  ]);
}

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function sdRoundedBox(px, py, bx, by, r) {
  const qx = Math.abs(px) - bx + r;
  const qy = Math.abs(py) - by + r;
  const out = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inside = Math.min(Math.max(qx, qy), 0);
  return out + inside - r;
}

function sdTriangle(px, py, ax, ay, bx, by, cx, cy) {
  const e0x = bx - ax, e0y = by - ay;
  const e1x = cx - bx, e1y = cy - by;
  const e2x = ax - cx, e2y = ay - cy;

  const v0x = px - ax, v0y = py - ay;
  const v1x = px - bx, v1y = py - by;
  const v2x = px - cx, v2y = py - cy;

  const t0 = clamp((v0x * e0x + v0y * e0y) / (e0x * e0x + e0y * e0y), 0, 1);
  const t1 = clamp((v1x * e1x + v1y * e1y) / (e1x * e1x + e1y * e1y), 0, 1);
  const t2 = clamp((v2x * e2x + v2y * e2y) / (e2x * e2x + e2y * e2y), 0, 1);

  const pq0x = v0x - e0x * t0, pq0y = v0y - e0y * t0;
  const pq1x = v1x - e1x * t1, pq1y = v1y - e1y * t1;
  const pq2x = v2x - e2x * t2, pq2y = v2y - e2y * t2;

  const s = Math.sign(e0x * e2y - e0y * e2x);
  const d0 = pq0x * pq0x + pq0y * pq0y;
  const d1 = pq1x * pq1x + pq1y * pq1y;
  const d2 = pq2x * pq2x + pq2y * pq2y;

  const s0 = s * (v0x * e0y - v0y * e0x);
  const s1 = s * (v1x * e1y - v1y * e1x);
  const s2 = s * (v2x * e2y - v2y * e2x);

  const minD = Math.min(d0, d1, d2);
  const minS = Math.min(s0, s1, s2);
  return -Math.sqrt(minD) * Math.sign(minS);
}

function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const aa = 1.6 / size;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = ((x + 0.5) / size) * 2 - 1;
      const v = ((y + 0.5) / size) * 2 - 1;

      const boxDist = sdRoundedBox(u, v, 0.88, 0.88, 0.42);
      const bgAlpha = 1 - smoothstep(-aa, aa, boxDist);

      if (bgAlpha <= 0) continue;

      const gradT = clamp((u + v + 1.6) / 3.2, 0, 1);
      let r = 255 * (1 - gradT) + 236 * gradT;
      let g = 144 * (1 - gradT) + 86 * gradT;
      let b = 178 * (1 - gradT) + 131 * gradT;

      const highlight = smoothstep(0.65, -0.75, v) * 0.16;
      r = Math.min(255, r + 255 * highlight);
      g = Math.min(255, g + 255 * highlight);
      b = Math.min(255, b + 255 * highlight);

      const dTri1 = sdTriangle(u, v, -0.44, -0.34, -0.44, 0.34, 0.04, 0.0);
      const dTri2 = sdTriangle(u, v, -0.02, -0.34, -0.02, 0.34, 0.46, 0.0);
      const dBar = sdRoundedBox(u - 0.49, v, 0.06, 0.32, 0.04);
      const glyphDist = Math.min(dTri1, dTri2, dBar);
      const glyphAlpha = 1 - smoothstep(-aa, aa, glyphDist);

      const outR = r * (1 - glyphAlpha) + 255 * glyphAlpha;
      const outG = g * (1 - glyphAlpha) + 255 * glyphAlpha;
      const outB = b * (1 - glyphAlpha) + 255 * glyphAlpha;

      const idx = (y * size + x) * 4;
      rgba[idx] = Math.round(clamp(outR, 0, 255));
      rgba[idx + 1] = Math.round(clamp(outG, 0, 255));
      rgba[idx + 2] = Math.round(clamp(outB, 0, 255));
      rgba[idx + 3] = Math.round(clamp(bgAlpha * 255, 0, 255));
    }
  }

  return encodePng(size, size, rgba);
}

async function main() {
  const iconsDir = path.join(process.cwd(), "src", "icons");
  await mkdir(iconsDir, { recursive: true });
  for (const size of [16, 48, 128]) {
    const png = renderIcon(size);
    await writeFile(path.join(iconsDir, `icon${size}.png`), png);
  }
  console.log("[icons] generated icon16.png, icon48.png, icon128.png");
}

main().catch((err) => {
  console.error("[icons] failed:", err);
  process.exit(1);
});
