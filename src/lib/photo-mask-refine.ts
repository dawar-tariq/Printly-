/** Refine uncertain segmentation edges using the original image as a guide.
 * Definite foreground stays intact; only low-confidence fringes are cleaned.
 * This is not a hard threshold: hair and antialiased edges retain transparency. */
export function refinePortraitAlpha(
  image: Uint8ClampedArray,
  mask: Uint8ClampedArray,
  width: number,
  height: number,
) {
  if (image.length !== width * height * 4 || mask.length !== image.length)
    throw Error("Invalid mask dimensions");
  const out = new Uint8ClampedArray(mask.length);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4,
        a = mask[i + 3] / 255;
      let value = a;
      if (a > 0.02 && a < 0.98) {
        let sum = a * 2,
          weight = 2;
        for (const [dx, dy] of [
          [-2, 0],
          [2, 0],
          [0, -2],
          [0, 2],
          [-1, -1],
          [1, 1],
          [-1, 1],
          [1, -1],
        ]) {
          const xx = x + dx,
            yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= width || yy >= height) continue;
          const j = (yy * width + xx) * 4,
            d =
              (Math.abs(image[i] - image[j]) +
                Math.abs(image[i + 1] - image[j + 1]) +
                Math.abs(image[i + 2] - image[j + 2])) /
              3;
          const w = 1 / (1 + (d / 18) ** 2);
          sum += (mask[j + 3] / 255) * w;
          weight += w;
        }
        value = sum / weight;
      }
      const t = Math.max(0, Math.min(1, (value - 0.035) / 0.93));
      out[i] = out[i + 1] = out[i + 2] = 255;
      out[i + 3] = Math.round(t * t * (3 - 2 * t) * 255);
    }
  return out;
}
