import type { RateRow } from "./pricing";
export const PHOTO_SIZES = {
  passport: { label: "Passport · 35 × 45 mm", width: 35, height: 45 },
  full: { label: "Full photo · 4 × 6 inches", width: 101.6, height: 152.4 },
} as const;
export const PHOTO_PAPERS = {
  A4: [210, 297],
  A3: [297, 420],
  A5: [148, 210],
  Legal: [215.9, 355.6],
} as const;
export type PhotoKind = keyof typeof PHOTO_SIZES;
export type PhotoPaper = keyof typeof PHOTO_PAPERS;
export type PhotoPack = {
  kind: PhotoKind;
  count: number;
  stock: "normal" | "photo";
};
export const PHOTO_PREFIX = "photo:v1:";
export function photoOption(pack: PhotoPack) {
  return `${PHOTO_PREFIX}${pack.kind}:${pack.count}:${pack.stock}`;
}
export function parsePhotoOption(option: unknown): PhotoPack | null {
  if (typeof option !== "string") return null;
  const m = /^photo:v[12]:(passport|full):([1-9][0-9]?):(normal|photo)$/.exec(
    option,
  );
  return m
    ? {
        kind: m[1] as PhotoKind,
        count: Number(m[2]),
        stock: m[3] as PhotoPack["stock"],
      }
    : null;
}
/** Millimetre geometry shared by owner validation, preview and printable output. No stretching. */
export function photoLayout(kind: PhotoKind, count: number, paper: PhotoPaper) {
  if (
    !PHOTO_SIZES[kind] ||
    !PHOTO_PAPERS[paper] ||
    !Number.isInteger(count) ||
    count < 1 ||
    count > 99
  )
    throw Error("Invalid photo layout");
  const [width, height] = PHOTO_PAPERS[paper],
    photo = PHOTO_SIZES[kind],
    margin = 5,
    gap = 3;
  const columns = Math.floor((width - 2 * margin + gap) / (photo.width + gap));
  const rows = Math.floor((height - 2 * margin + gap) / (photo.height + gap));
  if (count > columns * rows)
    throw Error(
      `This pack does not fit one ${paper} sheet. Choose a smaller pack or a larger sheet.`,
    );
  return {
    width,
    height,
    columns,
    rows: Math.ceil(count / columns),
    capacity: columns * rows,
    photos: Array.from({ length: count }, (_, i) => ({
      x: margin + (i % columns) * (photo.width + gap),
      y: margin + Math.floor(i / columns) * (photo.height + gap),
      width: photo.width,
      height: photo.height,
    })),
  };
}
export function photoRateError(row: RateRow): string | null {
  if (!row.option?.startsWith("photo:")) return null;
  const pack = parsePhotoOption(row.option);
  if (
    !pack ||
    row.service !== "print" ||
    row.unit !== "job" ||
    row.sides !== "single" ||
    !row.paper_size ||
    !(row.paper_size in PHOTO_PAPERS) ||
    !["bw", "color"].includes(row.color ?? "") ||
    !row.paper_gsm
  )
    return "Photo packs need a valid size, paper stock, quantity, single-sided print, GSM, colour and per-pack price.";
  try {
    if (isCustomPhoto(row.option) && pack.count !== 1)
      return "Save a per-photo rate with quantity 1. Customers choose the quantity themselves.";
    photoLayout(pack.kind, pack.count, row.paper_size as PhotoPaper);
  } catch (e) {
    return (e as Error).message;
  }
  return null;
}
export function photoRates(card: RateRow[]) {
  return card.filter((r) => isCustomPhoto(r.option) && !photoRateError(r));
}
export function photoPackLabel(row: {
  option?: string | null;
  paper_size?: string | null;
  color?: string | null;
}) {
  const p = parsePhotoOption(row.option);
  return p
    ? `${p.count} × ${PHOTO_SIZES[p.kind].label} · ${p.stock === "photo" ? "Photo paper" : "Normal paper"} · ${row.paper_size} · ${row.color === "bw" ? "B&W" : "Colour"}`
    : "Invalid photo pack";
}

/** v2 owner rate is one photo; the item option records the exact count on its sheet. */
export function customPhotoOption(
  kind: PhotoKind,
  count: number,
  stock: PhotoPack["stock"],
) {
  return `photo:v2:${kind}:${count}:${stock}`;
}
export function photoSheetCounts(
  kind: PhotoKind,
  count: number,
  paper: PhotoPaper,
) {
  if (!Number.isInteger(count) || count < 1 || count > 99)
    throw Error("Enter a whole number from 1 to 99.");
  const capacity = photoLayout(kind, 1, paper).capacity;
  const sheets = Math.ceil(count / capacity);
  if (sheets > 10)
    throw Error(
      `This size needs more than 10 sheets. Please split into orders of up to ${Math.min(99, capacity * 10)} photos.`,
    );
  return Array.from({ length: sheets }, (_, i) =>
    Math.min(capacity, count - i * capacity),
  );
}
export function isCustomPhoto(option: unknown) {
  return (
    typeof option === "string" &&
    option.startsWith("photo:v2:") &&
    !!parsePhotoOption(option)
  );
}
