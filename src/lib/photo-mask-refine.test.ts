import { it, expect } from "vitest";
import { refinePortraitAlpha } from "./photo-mask-refine";
it("cleans low-confidence halos but keeps confident subjects and soft edges", () => {
  const image = new Uint8ClampedArray([
      0, 0, 0, 255, 120, 120, 120, 255, 255, 255, 255, 255,
    ]),
    mask = new Uint8ClampedArray([
      255, 255, 255, 4, 255, 255, 255, 128, 255, 255, 255, 255,
    ]);
  const result = refinePortraitAlpha(image, mask, 3, 1);
  expect(result[3]).toBe(0);
  expect(result[7]).toBeGreaterThan(0);
  expect(result[7]).toBeLessThan(255);
  expect(result[11]).toBe(255);
  expect(mask[3]).toBe(4);
});
it("rejects mismatched image and mask dimensions", () => {
  expect(() =>
    refinePortraitAlpha(
      new Uint8ClampedArray(4),
      new Uint8ClampedArray(8),
      1,
      1,
    ),
  ).toThrow();
});
