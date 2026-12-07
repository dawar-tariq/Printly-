"use client";
import { useState } from "react";
import type { RateRow } from "@/lib/pricing";
import {
  PHOTO_SIZES,
  photoOption,
  photoPackLabel,
  photoRateError,
  type PhotoKind,
  type PhotoPaper,
} from "@/lib/photo-packs";
export function PhotoPackRates({
  rows,
  onAdd,
  onRemove,
  disabled,
}: {
  rows: RateRow[];
  onAdd: (row: RateRow) => void;
  onRemove: (index: number) => void;
  disabled: boolean;
}) {
  const [kind, setKind] = useState<PhotoKind>("passport"),
    [count, setCount] = useState(5),
    [stock, setStock] = useState<"photo" | "normal">("photo"),
    [paper, setPaper] = useState<PhotoPaper>("A4"),
    [color, setColor] = useState<"bw" | "color">("color"),
    [gsm, setGsm] = useState(200),
    [price, setPrice] = useState("50"),
    [error, setError] = useState("");
  return (
    <div className="my-5 space-y-3 rounded-2xl border border-orange-200 bg-orange-50/50 p-4">
      <h3 className="font-extrabold">Photo printing · fixed packs</h3>
      <p className="text-xs text-neutral-600">
        Add a pack to offer the Photo printing service. Enable Print in shop
        services too. One pack is one sheet containing the selected number of
        individual photos. Only configured packs are offered; remove all packs
        to disable this service. Normal/photo paper and B&W/colour each need
        their own pack. Save rates below after changes.
      </p>
      <div className="grid grid-cols-2 gap-3 text-xs">
        <label>
          Photo size
          <select
            className="input mt-1 w-full"
            disabled={disabled}
            value={kind}
            onChange={(e) => setKind(e.target.value as PhotoKind)}
          >
            {Object.entries(PHOTO_SIZES).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Photos in pack
          <input
            className="input mt-1 w-full"
            disabled={disabled}
            type="number"
            min="1"
            max="99"
            value={count}
            onChange={(e) => setCount(Number(e.target.value))}
          />
        </label>
        <label>
          Paper stock
          <select
            className="input mt-1 w-full"
            disabled={disabled}
            value={stock}
            onChange={(e) => setStock(e.target.value as "photo" | "normal")}
          >
            <option value="normal">Normal paper</option>
            <option value="photo">Photo paper</option>
          </select>
        </label>
        <label>
          Sheet size
          <select
            className="input mt-1 w-full"
            disabled={disabled}
            value={paper}
            onChange={(e) => setPaper(e.target.value as PhotoPaper)}
          >
            {["A4", "A3", "A5", "Legal"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label>
          Colour
          <select
            className="input mt-1 w-full"
            disabled={disabled}
            value={color}
            onChange={(e) => setColor(e.target.value as "bw" | "color")}
          >
            <option value="color">Colour</option>
            <option value="bw">Black & white</option>
          </select>
        </label>
        <label>
          Paper GSM
          <input
            className="input mt-1 w-full"
            disabled={disabled}
            type="number"
            min="40"
            max="300"
            value={gsm}
            onChange={(e) => setGsm(Number(e.target.value))}
          />
        </label>
        <label>
          Pack price (₹)
          <input
            className="input mt-1 w-full"
            disabled={disabled}
            type="number"
            min="0.01"
            max="10000"
            step="0.01"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
          />
        </label>
      </div>
      {error && (
        <p role="alert" className="text-xs text-red-700">
          {error}
        </p>
      )}
      <button
        type="button"
        disabled={disabled}
        className="btn btn-primary min-h-11 px-4 text-xs"
        onClick={() => {
          const row: RateRow = {
            service: "print",
            paper_size: paper,
            color,
            sides: "single",
            paper_gsm: gsm,
            option: photoOption({ kind, count, stock }),
            unit: "job",
            price_paise: Math.round(Number(price) * 100),
          };
          const err = photoRateError(row);
          if (
            err ||
            !Number.isInteger(gsm) ||
            gsm < 40 ||
            gsm > 300 ||
            !Number.isFinite(row.price_paise) ||
            row.price_paise < 1 ||
            row.price_paise > 1000000
          ) {
            setError(
              err ?? "Enter valid GSM and a price between ₹0.01 and ₹10,000.",
            );
            return;
          }
          if (
            rows.some(
              (r) =>
                r.option === row.option &&
                r.paper_size === row.paper_size &&
                r.color === row.color &&
                r.paper_gsm === row.paper_gsm,
            )
          ) {
            setError(
              "This pack already exists. Remove it first to replace its price.",
            );
            return;
          }
          onAdd(row);
          setError("");
        }}
      >
        Add photo pack
      </button>
      <ul className="space-y-2">
        {rows.map((r, i) =>
          r.option?.startsWith("photo:") ? (
            <li
              key={i}
              className="flex items-center justify-between gap-3 rounded-xl bg-white p-3 text-xs"
            >
              <span>
                {photoPackLabel(r)} · {r.paper_gsm} GSM
                <br />
                <strong>₹{(r.price_paise / 100).toFixed(2)} per pack</strong>
                {photoRateError(r) && (
                  <span className="block text-red-700">
                    {photoRateError(r)}
                  </span>
                )}
              </span>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onRemove(i)}
                className="min-h-11 px-2 font-bold text-red-700"
              >
                Remove pack
              </button>
            </li>
          ) : null,
        )}
      </ul>
      <p className="text-[11px] text-neutral-500">
        Packs must fit one sheet at full dimensions. No automatic shrinking or
        extra blank slots. Print the supplied 300-DPI sheet on the matching
        paper size without adding document copies.
      </p>
    </div>
  );
}
