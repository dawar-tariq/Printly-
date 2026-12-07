"use client";
import type { CropMargins } from "./document-shared";
import { photoLayout, type PhotoKind, type PhotoPaper } from "./photo-packs";
export function canvas(width: number, height: number) {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  return c;
}
export type Coat = {
  style: "none" | "navy" | "black";
  x: number;
  y: number;
  scale: number;
};
export function renderPortrait(
  source: HTMLCanvasElement,
  mask: HTMLCanvasElement,
  crop: CropMargins,
  kind: PhotoKind,
  background: string,
  coat: Coat,
  bw: boolean,
) {
  const out = canvas(
      kind === "passport" ? 420 : 1200,
      kind === "passport" ? 540 : 1800,
    ),
    ctx = out.getContext("2d")!;
  const cut = canvas(source.width, source.height),
    cx = cut.getContext("2d")!;
  cx.drawImage(source, 0, 0);
  cx.globalCompositeOperation = "destination-in";
  cx.drawImage(mask, 0, 0);
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, out.width, out.height);
  const x = (source.width * crop.left) / 100,
    y = (source.height * crop.top) / 100,
    w = (source.width * (100 - crop.left - crop.right)) / 100,
    h = (source.height * (100 - crop.top - crop.bottom)) / 100;
  if (w <= 0 || h <= 0) throw Error("Select a crop area");
  const scale = Math.max(out.width / w, out.height / h),
    sw = out.width / scale,
    sh = out.height / scale;
  ctx.drawImage(
    cut,
    x + (w - sw) / 2,
    y + (h - sh) / 2,
    sw,
    sh,
    0,
    0,
    out.width,
    out.height,
  );
  if (coat.style !== "none") {
    ctx.save();
    ctx.translate(out.width * (0.5 + coat.x), out.height * coat.y);
    ctx.scale((out.width * coat.scale) / 400, (out.width * coat.scale) / 400);
    // Original vector coat overlay: open neck, white shirt, lapels, tie and shoulders.
    ctx.fillStyle = coat.style === "navy" ? "#17263e" : "#252525";
    ctx.beginPath();
    ctx.moveTo(-200, 420);
    ctx.lineTo(-190, 95);
    ctx.quadraticCurveTo(-170, 50, -75, 25);
    ctx.lineTo(-43, 0);
    ctx.lineTo(0, 118);
    ctx.lineTo(43, 0);
    ctx.lineTo(75, 25);
    ctx.quadraticCurveTo(170, 50, 190, 95);
    ctx.lineTo(200, 420);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#f9fafb";
    ctx.beginPath();
    ctx.moveTo(-43, 0);
    ctx.lineTo(0, 118);
    ctx.lineTo(43, 0);
    ctx.lineTo(24, 5);
    ctx.lineTo(0, 32);
    ctx.lineTo(-24, 5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#525a68";
    for (const sign of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(sign * 43, 0);
      ctx.lineTo(sign * 77, 34);
      ctx.lineTo(sign * 57, 62);
      ctx.lineTo(sign * 77, 73);
      ctx.lineTo(0, 145);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = "#843333";
    ctx.beginPath();
    ctx.moveTo(0, 31);
    ctx.lineTo(10, 43);
    ctx.lineTo(5, 57);
    ctx.lineTo(13, 102);
    ctx.lineTo(0, 117);
    ctx.lineTo(-13, 102);
    ctx.lineTo(-5, 57);
    ctx.lineTo(-10, 43);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  if (bw) {
    const pixels = ctx.getImageData(0, 0, out.width, out.height);
    for (let i = 0; i < pixels.data.length; i += 4) {
      const v = Math.round(
        0.2126 * pixels.data[i] +
          0.7152 * pixels.data[i + 1] +
          0.0722 * pixels.data[i + 2],
      );
      pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = v;
    }
    ctx.putImageData(pixels, 0, 0);
  }
  return out;
}
export function renderPhotoSheet(
  portrait: HTMLCanvasElement,
  kind: PhotoKind,
  count: number,
  paper: PhotoPaper,
  dpi = 300,
) {
  const layout = photoLayout(kind, count, paper),
    px = (mm: number) => Math.round((mm * dpi) / 25.4);
  const sheet = canvas(px(layout.width), px(layout.height)),
    ctx = sheet.getContext("2d")!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  for (const p of layout.photos)
    ctx.drawImage(portrait, px(p.x), px(p.y), px(p.width), px(p.height));
  return sheet;
}
/** Add PNG physical-resolution metadata (300 DPI), preserving image bytes. */
export async function photoSheetBlob(sheet: HTMLCanvasElement): Promise<Blob> {
  const blob = await new Promise<Blob>((resolve, reject) =>
    sheet.toBlob(
      (b) => (b ? resolve(b) : reject(Error("Could not export photo sheet"))),
      "image/png",
    ),
  );
  const bytes = new Uint8Array(await blob.arrayBuffer()),
    chunk = new Uint8Array(21),
    view = new DataView(chunk.buffer);
  view.setUint32(0, 9);
  chunk.set([112, 72, 89, 115], 4);
  view.setUint32(8, 11811);
  view.setUint32(12, 11811);
  chunk[16] = 1;
  let crc = 0xffffffff;
  for (const b of chunk.subarray(4, 17)) {
    crc ^= b;
    for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  view.setUint32(17, (crc ^ 0xffffffff) >>> 0);
  return new Blob([bytes.subarray(0, 33), chunk, bytes.subarray(33)], {
    type: "image/png",
  });
}
