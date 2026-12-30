/** Connected colour selection: changes the mask, never destructively edits the source. */
export function eraseConnectedBackground(
  rgba: Uint8ClampedArray,
  mask: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
  tolerance = 38,
) {
  if (width * height * 4 !== rgba.length || mask.length !== rgba.length)
    throw Error("Invalid mask dimensions");
  x = Math.max(0, Math.min(width - 1, Math.floor(x)));
  y = Math.max(0, Math.min(height - 1, Math.floor(y)));
  const first = y * width + x,
    seed = first * 4,
    seen = new Uint8Array(width * height),
    stack = new Int32Array(width * height);
  let head = 0,
    tail = 1;
  stack[0] = first;
  seen[first] = 1;
  while (head < tail) {
    const p = stack[head++],
      i = p * 4;
    if (
      Math.max(
        Math.abs(rgba[i] - rgba[seed]),
        Math.abs(rgba[i + 1] - rgba[seed + 1]),
        Math.abs(rgba[i + 2] - rgba[seed + 2]),
      ) > tolerance
    )
      continue;
    mask[i + 3] = 0;
    for (const next of [
      p % width ? p - 1 : -1,
      p % width < width - 1 ? p + 1 : -1,
      p >= width ? p - width : -1,
      p < width * (height - 1) ? p + width : -1,
    ])
      if (next >= 0 && !seen[next]) {
        seen[next] = 1;
        stack[tail++] = next;
      }
  }
  return mask;
}
