import { expect, it } from "vitest";
import { eraseConnectedBackground } from "./photo-mask";
it("selects a connected background, preserving a separated matching colour and the person", () => {
  const pixels = new Uint8ClampedArray([
    255, 255, 255, 255, 0, 0, 0, 255, 255, 255, 255, 255,
  ]);
  const mask = new Uint8ClampedArray(12).fill(255);
  eraseConnectedBackground(pixels, mask, 3, 1, 0, 0);
  expect([mask[3], mask[7], mask[11]]).toEqual([0, 255, 255]);
  expect(pixels[3]).toBe(255);
});
it("flood fills connected areas without overflowing at row edges", () => {
  const p = new Uint8ClampedArray(4 * 6).fill(255),
    m = new Uint8ClampedArray(p);
  eraseConnectedBackground(p, m, 3, 2, 0, 0);
  expect([m[3], m[7], m[11], m[15], m[19], m[23]]).toEqual([0, 0, 0, 0, 0, 0]);
});
