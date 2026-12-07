"use client";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { DragCrop } from "./DragCrop";
import type { CropMargins } from "@/lib/document-shared";
import {
  parsePhotoOption,
  photoLayout,
  photoPackLabel,
  type PhotoPaper,
} from "@/lib/photo-packs";
import type { RateRow } from "@/lib/pricing";
import {
  canvas,
  renderPortrait,
  renderPhotoSheet,
  photoSheetBlob,
  type Coat,
} from "@/lib/photo-render-client";
import { eraseConnectedBackground } from "@/lib/photo-mask";
import { portraitMask } from "@/lib/photo-background-client";

export function PhotoPrintEditor({
  rates,
  onFinish,
  disabled = false,
}: {
  rates: RateRow[];
  onFinish: (file: File, rate: RateRow) => Promise<void>;
  disabled?: boolean;
}) {
  const [rateIndex, setRateIndex] = useState(0),
    [source, setSource] = useState<HTMLCanvasElement | null>(null),
    [version, setVersion] = useState(0),
    [sourceUrl, setSourceUrl] = useState(""),
    [portraitUrl, setPortraitUrl] = useState(""),
    [sheetUrl, setSheetUrl] = useState("");
  const mask = useRef<HTMLCanvasElement | null>(null),
    sheet = useRef<HTMLCanvasElement | null>(null),
    preview = useRef<HTMLCanvasElement | null>(null),
    undo = useRef<ImageData[]>([]),
    busyRef = useRef(false),
    generation = useRef(0);
  const [crop, setCrop] = useState<CropMargins>({
      left: 0,
      right: 0,
      top: 0,
      bottom: 0,
    }),
    [background, setBackground] = useState("#ffffff"),
    [coat, setCoat] = useState<Coat>({
      style: "none",
      x: 0,
      y: 0.57,
      scale: 1,
    });
  const [tool, setTool] = useState<
      "crop" | "erase" | "restore" | "select" | "coat"
    >("crop"),
    [brush, setBrush] = useState(35),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [confirmed, setConfirmed] = useState(false),
    [lowResolution, setLowResolution] = useState(false);
  const gesture = useRef<{
    id: number;
    x: number;
    y: number;
    coat: Coat;
    lastX: number;
    lastY: number;
  } | null>(null);
  const rate = rates[rateIndex] ?? rates[0],
    pack = parsePhotoOption(rate?.option);
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  useEffect(() => {
    setConfirmed(false);
    if (!source || !mask.current || !rate || !pack) return;
    try {
      const p = renderPortrait(
        source,
        mask.current,
        crop,
        pack.kind,
        background,
        coat,
        rate.color === "bw",
      );
      const s = renderPhotoSheet(
        p,
        pack.kind,
        pack.count,
        rate.paper_size as PhotoPaper,
      );
      sheet.current = s;
      setPortraitUrl(p.toDataURL());
      setSheetUrl(s.toDataURL("image/jpeg", 0.65));
      const selectedW = (source.width * (100 - crop.left - crop.right)) / 100,
        selectedH = (source.height * (100 - crop.top - crop.bottom)) / 100;
      setLowResolution(selectedW < p.width * 0.7 || selectedH < p.height * 0.7);
      const c = preview.current;
      if (c) {
        c.width = source.width;
        c.height = source.height;
        const ctx = c.getContext("2d")!;
        ctx.clearRect(0, 0, c.width, c.height);
        ctx.drawImage(source, 0, 0);
        ctx.globalCompositeOperation = "destination-in";
        ctx.drawImage(mask.current, 0, 0);
        ctx.globalCompositeOperation = "source-over";
      }
    } catch (e) {
      setError((e as Error).message);
    }
  }, [source, version, crop, background, coat, rate, tool]); // eslint-disable-line react-hooks/exhaustive-deps
  async function open(file: File) {
    if (busyRef.current) return;
    if (
      !["image/jpeg", "image/png"].includes(file.type) ||
      file.size > 25 * 1024 * 1024
    ) {
      setError("Choose a JPG or PNG photo under 25 MB.");
      return;
    }
    const gen = ++generation.current;
    busyRef.current = true;
    setBusy(true);
    setError("");
    let url = "";
    try {
      url = URL.createObjectURL(file);
      const img = new Image();
      img.src = url;
      await img.decode();
      if (gen !== generation.current) return;
      if (img.naturalWidth * img.naturalHeight > 40000000)
        throw Error("Photo is too large. Choose a photo under 40 megapixels.");
      const scale = Math.min(1, 1800 / Math.max(img.width, img.height));
      const s = canvas(
        Math.max(1, Math.round(img.width * scale)),
        Math.max(1, Math.round(img.height * scale)),
      );
      s.getContext("2d")!.drawImage(img, 0, 0, s.width, s.height);
      const m = canvas(s.width, s.height);
      m.getContext("2d")!.fillStyle = "white";
      m.getContext("2d")!.fillRect(0, 0, m.width, m.height);
      mask.current = m;
      undo.current = [];
      setSource(s);
      setSourceUrl(s.toDataURL());
      setCrop({ left: 0, right: 0, top: 0, bottom: 0 });
      setCoat({ style: "none", x: 0, y: 0.57, scale: 1 });
      setTool("crop");
      setVersion((v) => v + 1);
    } catch (e) {
      if (gen === generation.current) setError((e as Error).message);
    } finally {
      if (url) URL.revokeObjectURL(url);
      busyRef.current = false;
      if (gen === generation.current) setBusy(false);
    }
  }
  function checkpoint() {
    const m = mask.current!;
    undo.current.push(
      m.getContext("2d")!.getImageData(0, 0, m.width, m.height),
    );
    if (undo.current.length > 4) undo.current.shift();
  }
  async function removeBackground() {
    if (!source || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    const gen = generation.current;
    try {
      const result = await portraitMask(source);
      if (gen !== generation.current) return;
      checkpoint();
      mask.current = result;
      setVersion((v) => v + 1);
      setTool("restore");
    } catch (e) {
      if (gen === generation.current)
        setError(
          `${(e as Error).message}. Manual erase/restore is still available.`,
        );
    } finally {
      busyRef.current = false;
      if (gen === generation.current) setBusy(false);
    }
  }
  function point(e: PointerEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) / r.width,
      y: (e.clientY - r.top) / r.height,
    };
  }
  function paint(x: number, y: number, fromX = x, fromY = y) {
    if (!mask.current) return;
    const m = mask.current,
      ctx = m.getContext("2d")!;
    ctx.globalCompositeOperation =
      tool === "erase" ? "destination-out" : "source-over";
    ctx.strokeStyle = "white";
    ctx.fillStyle = "white";
    ctx.lineWidth = brush;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(fromX * m.width, fromY * m.height);
    ctx.lineTo(x * m.width, y * m.height);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x * m.width, y * m.height, brush / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = "source-over";
    setVersion((v) => v + 1);
  }
  function down(e: PointerEvent<HTMLDivElement>) {
    if (
      tool === "crop" ||
      busy ||
      disabled ||
      !source ||
      !mask.current ||
      gesture.current ||
      e.button !== 0
    )
      return;
    e.preventDefault();
    const p = point(e);
    e.currentTarget.setPointerCapture(e.pointerId);
    gesture.current = {
      id: e.pointerId,
      x: p.x,
      y: p.y,
      lastX: p.x,
      lastY: p.y,
      coat: { ...coat },
    };
    if (tool === "coat") return;
    checkpoint();
    if (tool === "select") {
      const ctx = mask.current.getContext("2d")!,
        pixels = ctx.getImageData(0, 0, source.width, source.height);
      eraseConnectedBackground(
        source.getContext("2d")!.getImageData(0, 0, source.width, source.height)
          .data,
        pixels.data,
        source.width,
        source.height,
        p.x * source.width,
        p.y * source.height,
      );
      ctx.putImageData(pixels, 0, 0);
      setVersion((v) => v + 1);
    } else paint(p.x, p.y);
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId || busy) return;
    const p = point(e);
    if (tool === "coat")
      setCoat({
        ...g.coat,
        x: Math.max(-0.6, Math.min(0.6, g.coat.x + p.x - g.x)),
        y: Math.max(0, Math.min(1, g.coat.y + p.y - g.y)),
      });
    else if (tool !== "select") paint(p.x, p.y, g.lastX, g.lastY);
    g.lastX = p.x;
    g.lastY = p.y;
  }
  const locked = busy || disabled;
  if (!rate || !pack)
    return <p>No photo packs are available from this shop.</p>;
  const layout = photoLayout(
    pack.kind,
    pack.count,
    rate.paper_size as PhotoPaper,
  );
  return (
    <section className="space-y-4 rounded-3xl border border-orange-100 bg-white p-4 shadow-sm">
      <div>
        <h1 className="text-2xl font-extrabold">Photo printing studio</h1>
        <p className="mt-2 text-sm text-neutral-600">
          Choose a shop pack, upload a portrait, then edit and check the exact
          print sheet.
        </p>
      </div>
      <label className="block text-sm font-bold">
        Photo size, copies & paper
        <select
          aria-label="Photo pack"
          disabled={locked}
          className="input mt-2 w-full"
          value={rateIndex}
          onChange={(e) => {
            setRateIndex(Number(e.target.value));
            setError("");
          }}
        >
          {rates.map((r, i) => (
            <option key={i} value={i}>
              {photoPackLabel(r)} · ₹{(r.price_paise / 100).toFixed(2)} / pack
            </option>
          ))}
        </select>
      </label>
      <p className="text-xs text-neutral-500">
        Pack includes {pack.count} individual photo{pack.count === 1 ? "" : "s"}{" "}
        on one {rate.paper_size} sheet, {rate.paper_gsm} GSM. Taxes/rush, if
        applicable, are shown at checkout.
      </p>
      <label className="block rounded-2xl border-2 border-dashed border-orange-200 p-4 text-sm font-bold">
        {source ? "Replace photo" : "Upload a photo"}
        <input
          aria-label="Upload portrait"
          className="mt-2 block w-full text-xs"
          disabled={locked}
          type="file"
          accept="image/jpeg,image/png"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void open(f);
            e.target.value = "";
          }}
        />
      </label>
      {error && (
        <p
          role="alert"
          className="rounded-xl bg-red-50 p-3 text-sm text-red-800"
        >
          {error}
        </p>
      )}
      {busy && (
        <p role="status" className="text-sm text-orange-700">
          Processing… Background removal runs on this device; the first use
          downloads the local model.
        </p>
      )}
      {source && (
        <>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-primary min-h-11 px-3 text-xs"
              disabled={locked}
              onClick={() => void removeBackground()}
            >
              Remove background automatically
            </button>
            {(["crop", "select", "erase", "restore", "coat"] as const).map(
              (t) => (
                <button
                  type="button"
                  key={t}
                  disabled={locked || (t === "coat" && coat.style === "none")}
                  aria-pressed={tool === t}
                  className={`min-h-11 rounded-xl border px-3 text-xs font-bold ${tool === t ? "border-orange-600 bg-orange-50" : "border-neutral-200"}`}
                  onClick={() => setTool(t)}
                >
                  {
                    {
                      crop: "Crop photo",
                      select: "Tap background to remove",
                      erase: "Erase area",
                      restore: "Restore area",
                      coat: "Move coat",
                    }[t]
                  }
                </button>
              ),
            )}
          </div>
          <p className="text-xs text-neutral-500">
            {tool === "crop"
              ? "Drag the crop corners directly on your photo. The final portrait preview below shows the exact aspect ratio."
              : tool === "select"
                ? "Tap a connected background colour to remove it. Undo if it selects part of the person."
                : tool === "coat"
                  ? "Drag the coat on the portrait preview to line it up with the neck."
                  : "Paint directly on the photo to erase or restore an area. Use Undo to correct a stroke."}
          </p>
          {(tool === "erase" || tool === "restore") && (
            <label className="text-xs">
              Brush size
              <select
                aria-label="Brush size"
                className="input ml-2"
                value={brush}
                onChange={(e) => setBrush(Number(e.target.value))}
              >
                {[12, 35, 70, 120].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
          )}
          {tool !== "coat" && (
            <div
              className="relative mx-auto max-w-sm overflow-hidden rounded-xl border"
              style={{
                aspectRatio: `${source.width}/${source.height}`,
                background:
                  "repeating-conic-gradient(#eee 0% 25%,white 0% 50%) 0 / 18px 18px",
              }}
              onPointerDown={down}
              onPointerMove={move}
              onPointerUp={() => {
                gesture.current = null;
              }}
              onPointerCancel={() => {
                gesture.current = null;
              }}
              onLostPointerCapture={() => {
                gesture.current = null;
              }}
            >
              <img
                src={sourceUrl}
                alt="Original portrait for editing"
                className="pointer-events-none block w-full"
                style={{ opacity: tool === "crop" ? 1 : 0 }}
              />
              <canvas
                ref={preview}
                className="pointer-events-none absolute inset-0 h-full w-full"
                style={{ display: tool === "crop" ? "none" : "block" }}
              />
              {tool === "crop" && (
                <DragCrop margins={crop} onChange={setCrop} disabled={locked} />
              )}
              {tool !== "crop" && (
                <span
                  aria-hidden="true"
                  className="absolute inset-0"
                  style={{ touchAction: "none" }}
                />
              )}
            </div>
          )}
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              className="min-h-11 text-xs font-bold underline"
              disabled={locked || !undo.current.length}
              onClick={() => {
                mask
                  .current!.getContext("2d")!
                  .putImageData(undo.current.pop()!, 0, 0);
                setVersion((v) => v + 1);
              }}
            >
              Undo background edit
            </button>
            <button
              type="button"
              className="min-h-11 text-xs font-bold underline"
              disabled={locked}
              onClick={() => {
                checkpoint();
                const m = mask.current!;
                m.getContext("2d")!.clearRect(0, 0, m.width, m.height);
                m.getContext("2d")!.fillStyle = "white";
                m.getContext("2d")!.fillRect(0, 0, m.width, m.height);
                setVersion((v) => v + 1);
              }}
            >
              Restore original background
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs font-bold">
              Background
              <select
                className="input mt-1 w-full"
                disabled={locked}
                value={background}
                onChange={(e) => setBackground(e.target.value)}
              >
                <option value="#ffffff">White</option>
                <option value="#82b8e7">Blue</option>
                <option value="#d83b3b">Red</option>
                <option value="#000000">Black</option>
              </select>
            </label>
            <label className="text-xs font-bold">
              Clothing overlay
              <select
                className="input mt-1 w-full"
                disabled={locked}
                value={coat.style}
                onChange={(e) => {
                  setCoat({ ...coat, style: e.target.value as Coat["style"] });
                  setTool(e.target.value === "none" ? "crop" : "coat");
                }}
              >
                <option value="none">Keep original clothes</option>
                <option value="navy">Navy coat & tie</option>
                <option value="black">Black coat & tie</option>
              </select>
            </label>
          </div>
          {coat.style !== "none" && (
            <div className="flex items-center gap-3 text-xs">
              <button
                type="button"
                disabled={locked}
                className="btn min-h-11 border px-3"
                onClick={() =>
                  setCoat({ ...coat, scale: Math.max(0.4, coat.scale - 0.05) })
                }
              >
                Smaller coat
              </button>
              <button
                type="button"
                disabled={locked}
                className="btn min-h-11 border px-3"
                onClick={() =>
                  setCoat({ ...coat, scale: Math.min(2, coat.scale + 0.05) })
                }
              >
                Larger coat
              </button>
              <button
                type="button"
                disabled={locked}
                className="min-h-11 underline"
                onClick={() => setCoat({ ...coat, x: 0, y: 0.57, scale: 1 })}
              >
                Reset coat
              </button>
            </div>
          )}
          <div>
            <h2 className="mb-2 text-sm font-bold">
              Finished portrait ·{" "}
              {rate.color === "bw" ? "Black & white" : "Colour"}
            </h2>
            <div
              className="relative mx-auto w-44 touch-none overflow-hidden rounded border"
              onPointerDown={tool === "coat" ? down : undefined}
              onPointerMove={tool === "coat" ? move : undefined}
              onPointerUp={() => {
                gesture.current = null;
              }}
              onPointerCancel={() => {
                gesture.current = null;
              }}
            >
              <img
                src={portraitUrl || undefined}
                alt="Exact edited portrait"
                className="pointer-events-none w-full"
              />
            </div>
          </div>
          {lowResolution && (
            <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
              This crop may look soft when printed. Upload a sharper photo or
              crop less tightly.
            </p>
          )}
          <div>
            <h2 className="text-sm font-bold">
              Print-sheet preview · exactly {pack.count} photos
            </h2>
            <p className="my-2 text-xs text-neutral-500">
              {rate.paper_size} · {layout.width} × {layout.height} mm · up to{" "}
              {layout.columns} photos per row · {layout.rows} row
              {layout.rows === 1 ? "" : "s"} · 5 mm margins / 3 mm gaps
            </p>
            <img
              src={sheetUrl || undefined}
              alt={`Finished ${rate.paper_size} sheet with exactly ${pack.count} photos in ${layout.rows} rows`}
              className="w-full border bg-white shadow"
            />
          </div>
          <p className="text-xs text-neutral-500">
            Photo-paper/B&W options are decided by the shop. Choose another pack
            above to change them. Background and clothing changes may not be
            accepted for official documents—check the issuing authority’s
            requirements.
          </p>
          <label className="flex gap-2 text-xs leading-relaxed">
            <input
              type="checkbox"
              disabled={locked}
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            I checked the crop, background, coat alignment and photo count. Send
            this finished sheet to the shop, not my original upload.
          </label>
          <button
            type="button"
            className="btn btn-primary min-h-12 w-full"
            disabled={locked || !confirmed}
            onClick={async () => {
              if (!sheet.current || busyRef.current) return;
              busyRef.current = true;
              setBusy(true);
              setError("");
              try {
                const b = await photoSheetBlob(sheet.current);
                if (b.size > 25 * 1024 * 1024)
                  throw Error(
                    "Print sheet is too large. Try a smaller paper size.",
                  );
                await onFinish(
                  new File(
                    [b],
                    `Photo-pack-${pack.count}-${pack.kind}-${pack.stock}-${rate.paper_size}-300dpi.png`,
                    { type: "image/png" },
                  ),
                  rate,
                );
              } catch (e) {
                setError((e as Error).message);
              } finally {
                busyRef.current = false;
                setBusy(false);
              }
            }}
          >
            Use this print sheet →
          </button>
        </>
      )}
      <p className="text-[11px] text-neutral-500">
        Editing stays on your device. Only the finished sheet is uploaded when
        you continue. Portrait segmentation by MediaPipe (Apache 2.0); not a
        guarantee of official passport-photo compliance.
      </p>
    </section>
  );
}
