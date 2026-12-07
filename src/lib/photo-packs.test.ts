import { describe, it, expect } from "vitest";
import {
  photoLayout,
  photoOption,
  parsePhotoOption,
  photoRateError,
  photoRates,
} from "./photo-packs";
import { computeQuote, type RateRow } from "./pricing";
import { rateCardPutInput } from "./contracts";
const rate: RateRow = {
  service: "print",
  paper_size: "A4",
  color: "color",
  sides: "single",
  paper_gsm: 200,
  option: photoOption({ kind: "passport", count: 5, stock: "photo" }),
  unit: "job",
  price_paise: 5000,
};
describe("photo pack layout and billing", () => {
  it("puts exactly five 35×45 mm photos in one A4 row without inventing copies", () => {
    const l = photoLayout("passport", 5, "A4");
    expect(l.photos).toHaveLength(5);
    expect(l.columns).toBe(5);
    expect(l.rows).toBe(1);
    expect(new Set(l.photos.map((p) => p.y)).size).toBe(1);
    expect(l.photos[4]).toEqual({ x: 157, y: 5, width: 35, height: 45 });
  });
  it("wraps onto a second row without scaling the photos", () => {
    const l = photoLayout("passport", 6, "A4");
    expect(l.rows).toBe(2);
    expect(l.photos[5]).toEqual({ x: 5, y: 53, width: 35, height: 45 });
  });
  it("uses physical 4×6 inch dimensions for a full photo", () => {
    expect(
      photoLayout("full", 1, "A4").photos.every(
        (p) => p.width === 101.6 && p.height === 152.4,
      ),
    ).toBe(true);
  });
  it("rejects packs that cannot fit instead of silently shrinking or overfilling", () => {
    expect(() => photoLayout("full", 5, "A4")).toThrow(/does not fit/);
    expect(() => photoLayout("passport", 0, "A4")).toThrow();
    expect(() => photoLayout("passport", 1.5, "A4")).toThrow();
  });
  it("round trips a pack option within the existing storage limit", () => {
    expect(rate.option!.length).toBeLessThanOrEqual(40);
    expect(parsePhotoOption(rate.option)).toEqual({
      kind: "passport",
      count: 5,
      stock: "photo",
    });
    expect(parsePhotoOption("photo:v1:passport:0:photo")).toBeNull();
  });
  it("charges once for the five-photo pack, not five document copies", () => {
    const q = computeQuote([{ ...rate, copies: 1, pages: 1 }], [rate], {
      gstBps: 0,
    });
    expect(q.totalPaise).toBe(5000);
    expect(q.lines[0].qty).toBe(1);
    expect(q.lines[0].description).toContain("5 × Passport");
  });
  it("never relaxes photo stock, gsm or colour to a cheaper document rate", () => {
    expect(() =>
      computeQuote([{ ...rate, paper_gsm: 80, copies: 1, pages: 1 }], [rate]),
    ).toThrow(/unavailable/);
    expect(() =>
      computeQuote([{ ...rate, copies: 5, pages: 1 }], [rate]),
    ).toThrow(/Do not multiply/);
    expect(() =>
      computeQuote([{ ...rate, copies: 1, pages: 5 }], [rate]),
    ).toThrow();
  });
  it("rejects malformed or duplicate pack rates at the server boundary", () => {
    expect(rateCardPutInput.safeParse({ rows: [rate] }).success).toBe(true);
    expect(rateCardPutInput.safeParse({ rows: [rate, rate] }).success).toBe(
      false,
    );
    expect(photoRateError({ ...rate, unit: "page" })).toBeTruthy();
    expect(photoRates([{ ...rate, unit: "page" }])).toEqual([]);
    expect(
      rateCardPutInput.safeParse({
        rows: [{ ...rate, option: "photo:v1:full:99:photo" }],
      }).success,
    ).toBe(false);
  });
});

import { customPhotoOption, photoSheetCounts } from "./photo-packs";
it("supports each custom count and fills sheets without inventing photos", () => {
  for (let n = 1; n <= 99; n++) {
    const counts = photoSheetCounts("passport", n, "A4");
    expect(counts.reduce((a, b) => a + b, 0)).toBe(n);
    expect(counts.every((c) => c > 0 && c <= 30)).toBe(true);
  }
  expect(photoSheetCounts("passport", 31, "A4")).toEqual([30, 1]);
});
it("prices a custom count from the owner per-photo price, not an old pack price", () => {
  const r = {
    ...rate,
    option: customPhotoOption("passport", 1, "photo"),
    price_paise: 1200,
  };
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, 30]) {
    const q = computeQuote(
      [
        {
          ...r,
          option: customPhotoOption("passport", n, "photo"),
          pages: 1,
          copies: 1,
        },
      ],
      [r],
      { gstBps: 0 },
    );
    expect(q.totalPaise).toBe(1200 * n);
    expect(q.lines[0].qty).toBe(n);
  }
});
it("does not reinterpret an existing fixed-pack price as a per-photo price", () => {
  expect(() =>
    computeQuote(
      [
        {
          ...rate,
          option: customPhotoOption("passport", 7, "photo"),
          copies: 1,
          pages: 1,
        },
      ],
      [rate],
    ),
  ).toThrow(/unavailable/);
});
it("bounds invalid quantities and rejects a per-photo rate stored with a fixed count", () => {
  for (const n of [0, -1, 1.5, 100, NaN])
    expect(() => photoSheetCounts("passport", n, "A4")).toThrow();
  expect(
    photoRateError({
      ...rate,
      option: customPhotoOption("passport", 5, "photo"),
    }),
  ).toContain("quantity 1");
});
