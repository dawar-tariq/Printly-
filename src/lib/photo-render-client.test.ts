import { it, expect } from "vitest";
import sharp from "sharp";
import { photoSheetBlob } from "./photo-render-client";
it("exports a PNG with genuine 300-DPI physical-resolution metadata", async () => {
  const png = await sharp({
    create: { width: 20, height: 30, channels: 3, background: "white" },
  })
    .png()
    .toBuffer();
  const fake = {
    toBlob: (cb: (blob: Blob) => void) =>
      cb(new Blob([new Uint8Array(png)], { type: "image/png" })),
  } as unknown as HTMLCanvasElement;
  const out = await photoSheetBlob(fake);
  const data = Buffer.from(await out.arrayBuffer());
  expect((await sharp(data).metadata()).density).toBe(300);
  expect((await sharp(data).metadata()).width).toBe(20);
});
