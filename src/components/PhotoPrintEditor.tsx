"use client";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { DragCrop } from "./DragCrop";
import type { CropMargins } from "@/lib/document-shared";
import {
  parsePhotoOption,
  photoLayout,
  photoPackLabel,
  PHOTO_SIZES,
  photoSheetCounts,
  customPhotoOption,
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
  onFinish: (files: { file: File; rate: RateRow }[]) => Promise<void>;
  disabled?: boolean;
}) {
  const [stage, setStage] = useState<1 | 2 | 3>(1);
  const [quantity, setQuantity] = useState("1");
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState<"none" | "crop" | "manual" | "coat">(
    "none",
  );
  const [backgroundRemoved, setBackgroundRemoved] = useState(false);
  const portrait = useRef<HTMLCanvasElement | null>(null);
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
  const count = Number(quantity);
  let counts: number[] = [],
    quantityError = "";
  if (pack && rate)
    try {
      counts = photoSheetCounts(
        pack.kind,
        count,
        rate.paper_size as PhotoPaper,
      );
    } catch (e) {
      quantityError = (e as Error).message;
    }
  const shownPage = Math.min(page, Math.max(0, counts.length - 1));
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  useEffect(() => {
    setConfirmed(false);
    if (!source || !mask.current || !rate || !pack || quantityError) {
      sheet.current = null;
      return;
    }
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
      portrait.current = p;
      const s = renderPhotoSheet(
        p,
        pack.kind,
        counts[shownPage],
        rate.paper_size as PhotoPaper,
        96,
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
  }, [
    source,
    version,
    crop,
    background,
    coat,
    rate,
    tool,
    quantity,
    shownPage,
    stage,
    editing,
  ]); // eslint-disable-line react-hooks/exhaustive-deps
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
      setEditing("none");
      setBackgroundRemoved(false);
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
      setTool("crop");
      setEditing("none");
      setBackgroundRemoved(true);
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
    counts[shownPage] ?? 1,
    rate.paper_size as PhotoPaper,
  );
  const total = rate.price_paise * count;
  async function finish() {
    if (!portrait.current || quantityError || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      const output: { file: File; rate: RateRow }[] = [];
      for (let i = 0; i < counts.length; i++) {
        const c = renderPhotoSheet(
          portrait.current,
          pack!.kind,
          counts[i],
          rate.paper_size as PhotoPaper,
        );
        const blob = await photoSheetBlob(c);
        c.width = c.height = 1;
        if (blob.size > 25 * 1024 * 1024)
          throw Error("The sheet is too large. Choose smaller paper.");
        output.push({
          file: new File(
            [blob],
            `Photos-${counts[i]}-${pack!.kind}-${pack!.stock}-${rate.paper_size}-sheet-${i + 1}-300dpi.png`,
            { type: "image/png" },
          ),
          rate: {
            ...rate,
            option: customPhotoOption(pack!.kind, counts[i], pack!.stock),
          },
        });
      }
      await onFinish(output);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }
  function go(next: 1 | 2 | 3) {
    setEditing("none");
    setStage(next);
    setError("");
  }
  return (
    <section
      className="relative rounded-3xl border border-orange-100 bg-white p-4 shadow-sm"
      aria-label="Photo printing studio"
    >
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-xl font-extrabold">Print your photos</h1>
        <span className="text-xs text-neutral-500">{stage} of 3</span>
      </div>
      <nav
        aria-label="Photo order steps"
        className="mb-4 grid grid-cols-3 gap-2"
      >
        {(["Photo & copies", "Quick edits", "Preview"] as const).map(
          (title, i) => (
            <button
              type="button"
              key={title}
              disabled={locked || (i > 0 && (!source || !!quantityError))}
              aria-current={stage === i + 1 ? "step" : undefined}
              onClick={() => go((i + 1) as 1 | 2 | 3)}
              className={`min-h-11 rounded-xl px-2 text-xs font-bold ${stage === i + 1 ? "bg-orange-600 text-white" : "bg-neutral-100 text-neutral-500"}`}
            >
              {i + 1}. {title}
            </button>
          ),
        )}
      </nav>
      {(error || quantityError) && (
        <p
          role="alert"
          className="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-800"
        >
          {error || quantityError}
        </p>
      )}
      {busy && (
        <p role="status" className="mb-3 text-sm font-bold text-orange-700">
          {stage === 2 ? "Cleaning the background…" : "Preparing your photos…"}
        </p>
      )}
      {stage === 1 && (
        <div className="space-y-4">
          <label className="block cursor-pointer rounded-2xl border-2 border-dashed border-orange-200 bg-orange-50/50 p-4 text-center text-sm font-bold">
            {source ? (
              <>
                <img
                  src={portraitUrl || sourceUrl}
                  alt="Selected photo"
                  className="mx-auto mb-2 max-h-32 rounded-lg"
                />
                Change photo
              </>
            ) : (
              "＋ Choose your photo"
            )}
            <input
              aria-label="Upload portrait"
              className="sr-only"
              disabled={locked}
              type="file"
              accept="image/jpeg,image/png"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void open(file);
                e.target.value = "";
              }}
            />
          </label>
          <label className="block text-sm font-bold">
            Photo & paper
            <select
              aria-label="Photo and paper"
              disabled={locked}
              className="input mt-2 w-full"
              value={rateIndex}
              onChange={(e) => {
                setRateIndex(Number(e.target.value));
                setPage(0);
                setError("");
              }}
            >
              {rates.map((r, i) => {
                const p = parsePhotoOption(r.option)!;
                return (
                  <option key={i} value={i}>
                    {p.kind === "passport"
                      ? "Passport (35 × 45 mm)"
                      : "Full photo (4 × 6 in)"}{" "}
                    · {p.stock === "photo" ? "Photo paper" : "Normal paper"} ·{" "}
                    {r.color === "bw" ? "B&W" : "Colour"} · {r.paper_size} /{" "}
                    {r.paper_gsm} GSM
                  </option>
                );
              })}
            </select>
          </label>
          <div>
            <label htmlFor="photo-quantity" className="block text-sm font-bold">
              How many photos?
            </label>
            <div className="mt-2 flex items-center gap-3">
              <button
                type="button"
                aria-label="One fewer photo"
                disabled={locked || count <= 1}
                onClick={() => setQuantity(String(Math.max(1, count - 1)))}
                className="h-12 w-12 shrink-0 rounded-xl border text-2xl"
              >
                −
              </button>
              <input
                id="photo-quantity"
                aria-describedby="quantity-help"
                type="number"
                inputMode="numeric"
                min="1"
                max="99"
                value={quantity}
                disabled={locked}
                onChange={(e) => {
                  setQuantity(e.target.value);
                  setPage(0);
                }}
                className="input h-12 !w-24 min-w-0 text-center text-xl font-extrabold"
              />
              <button
                type="button"
                aria-label="One more photo"
                disabled={locked || count >= 99}
                onClick={() => setQuantity(String(Math.min(99, count + 1)))}
                className="h-12 w-12 shrink-0 rounded-xl border text-2xl"
              >
                +
              </button>
              <span className="text-xs text-neutral-500">
                ₹{(rate.price_paise / 100).toFixed(2)} each
              </span>
            </div>
            <p id="quantity-help" className="mt-2 text-xs text-neutral-500">
              Type any whole number from 1–99. No fixed packs. Larger quantities
              fill more sheets, not extra copies of the whole sheet.
            </p>
          </div>
        </div>
      )}
      {stage === 2 && (
        <div className="space-y-3">
          <p className="text-xs text-neutral-500">
            Happy with your photo? Skip editing and continue.
          </p>
          {editing === "crop" || editing === "manual" ? (
            <div
              className="relative mx-auto max-w-[260px] overflow-hidden rounded-xl border bg-neutral-100"
              style={{
                aspectRatio: `${source?.width}/${source?.height}`,
                width: `min(260px, calc(40vh * ${(source?.width ?? 1) / (source?.height ?? 1)}))`,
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
                alt="Photo editing area"
                className="pointer-events-none w-full"
                style={{ opacity: editing === "crop" ? 1 : 0 }}
              />
              <canvas
                ref={preview}
                className="pointer-events-none absolute inset-0 h-full w-full"
                style={{ display: editing === "manual" ? "block" : "none" }}
              />
              {editing === "crop" ? (
                <DragCrop margins={crop} onChange={setCrop} disabled={locked} />
              ) : (
                <span
                  aria-hidden="true"
                  className="absolute inset-0"
                  style={{ touchAction: "none" }}
                />
              )}
            </div>
          ) : (
            <div
              className="relative mx-auto w-44 touch-none overflow-hidden rounded-xl border bg-neutral-50"
              onPointerDown={editing === "coat" ? down : undefined}
              onPointerMove={editing === "coat" ? move : undefined}
              onPointerUp={() => {
                gesture.current = null;
              }}
              onPointerCancel={() => {
                gesture.current = null;
              }}
            >
              <img
                src={portraitUrl || undefined}
                alt="Your finished portrait"
                className="pointer-events-none max-h-[36vh] w-full object-contain"
              />
            </div>
          )}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              disabled={locked}
              className="min-h-12 rounded-xl bg-orange-600 px-2 text-xs font-bold text-white"
              onClick={() => void removeBackground()}
            >
              {backgroundRemoved
                ? "Clean background again"
                : "Remove background"}
            </button>
            <button
              type="button"
              disabled={locked}
              className="min-h-12 rounded-xl border text-xs font-bold"
              onClick={() => {
                setEditing(editing === "crop" ? "none" : "crop");
                setTool("crop");
              }}
            >
              Crop
            </button>
            <button
              type="button"
              disabled={locked}
              className="min-h-12 rounded-xl border text-xs font-bold"
              onClick={() => {
                setEditing(editing === "coat" ? "none" : "coat");
                setTool("coat");
              }}
            >
              Clothes
            </button>
          </div>
          {editing === "crop" && (
            <p className="text-xs text-neutral-500">
              Drag the photo corners.{" "}
              <button
                type="button"
                className="min-h-11 px-2 font-bold text-orange-700"
                onClick={() => setEditing("none")}
              >
                Done cropping ✓
              </button>
            </p>
          )}
          {backgroundRemoved && (
            <div className="flex items-center justify-center gap-3">
              <span className="text-xs">Background</span>
              {[
                ["#ffffff", "White"],
                ["#82b8e7", "Blue"],
                ["#d83b3b", "Red"],
                ["#000000", "Black"],
              ].map(([value, label]) => (
                <button
                  type="button"
                  key={value}
                  aria-label={`${label} background`}
                  aria-pressed={background === value}
                  disabled={locked}
                  onClick={() => setBackground(value)}
                  className={`h-10 w-10 rounded-full border-2 ${background === value ? "ring-2 ring-orange-500 ring-offset-2" : ""}`}
                  style={{ backgroundColor: value }}
                />
              ))}
            </div>
          )}
          {editing === "coat" && (
            <div className="space-y-2 rounded-xl bg-neutral-50 p-3">
              <div className="flex gap-2">
                {(["none", "navy", "black"] as const).map((style) => (
                  <button
                    type="button"
                    key={style}
                    disabled={locked}
                    aria-pressed={coat.style === style}
                    className="min-h-11 flex-1 rounded-xl border px-2 text-xs font-bold"
                    onClick={() => setCoat({ ...coat, style })}
                  >
                    {style === "none"
                      ? "Original"
                      : style === "navy"
                        ? "Navy coat"
                        : "Black coat"}
                  </button>
                ))}
              </div>
              {coat.style !== "none" && (
                <>
                  <p className="text-xs text-neutral-500">
                    Drag the coat to the neck. Use − / ＋ to adjust its size.
                  </p>
                  <div className="flex justify-center gap-4">
                    <button
                      type="button"
                      aria-label="Smaller coat"
                      disabled={locked}
                      className="h-11 w-11 rounded-xl border"
                      onClick={() =>
                        setCoat({
                          ...coat,
                          scale: Math.max(0.4, coat.scale - 0.05),
                        })
                      }
                    >
                      −
                    </button>
                    <button
                      type="button"
                      aria-label="Larger coat"
                      disabled={locked}
                      className="h-11 w-11 rounded-xl border"
                      onClick={() =>
                        setCoat({
                          ...coat,
                          scale: Math.min(2, coat.scale + 0.05),
                        })
                      }
                    >
                      +
                    </button>
                    <button
                      type="button"
                      disabled={locked}
                      className="text-xs font-bold"
                      onClick={() => setEditing("none")}
                    >
                      Done ✓
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
          <details
            onToggle={(e) => {
              if (!e.currentTarget.open && editing === "manual")
                setEditing("none");
            }}
          >
            <summary className="cursor-pointer py-3 text-center text-xs text-neutral-500">
              Fine-tune edges (optional)
            </summary>
            <div className="space-y-2 rounded-xl bg-neutral-50 p-3">
              <p className="text-xs text-neutral-500">
                Only if needed: select an area to erase, or paint missing edges
                back.
              </p>
              <div className="flex flex-wrap gap-2">
                {(["select", "erase", "restore"] as const).map((t) => (
                  <button
                    type="button"
                    key={t}
                    disabled={locked}
                    aria-pressed={editing === "manual" && tool === t}
                    className="min-h-11 rounded-lg border px-3 text-xs"
                    onClick={() => {
                      setTool(t);
                      setEditing("manual");
                    }}
                  >
                    {t === "select"
                      ? "Tap to erase"
                      : t === "erase"
                        ? "Erase brush"
                        : "Restore brush"}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={locked || !undo.current.length}
                  className="min-h-11 px-2 text-xs underline"
                  onClick={() => {
                    mask
                      .current!.getContext("2d")!
                      .putImageData(undo.current.pop()!, 0, 0);
                    setVersion((v) => v + 1);
                  }}
                >
                  Undo
                </button>
                <button
                  type="button"
                  disabled={locked}
                  className="min-h-11 px-2 text-xs underline"
                  onClick={() => {
                    checkpoint();
                    const m = mask.current!;
                    m.getContext("2d")!.clearRect(0, 0, m.width, m.height);
                    m.getContext("2d")!.fillStyle = "white";
                    m.getContext("2d")!.fillRect(0, 0, m.width, m.height);
                    setBackgroundRemoved(false);
                    setVersion((v) => v + 1);
                  }}
                >
                  Original background
                </button>
              </div>
              {editing === "manual" && (
                <label className="text-xs">
                  Brush size{" "}
                  <select
                    aria-label="Brush size"
                    disabled={locked}
                    value={brush}
                    onChange={(e) => setBrush(Number(e.target.value))}
                    className="input"
                  >
                    {[12, 35, 70, 120].map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          </details>
          {lowResolution && (
            <p className="text-xs text-amber-800">
              This photo may print a little soft. A sharper photo will look
              better.
            </p>
          )}
        </div>
      )}
      {stage === 3 && (
        <div className="space-y-3">
          <h2 className="text-center text-lg font-extrabold">
            Exactly {count} photos · {counts.length} sheet
            {counts.length === 1 ? "" : "s"}
          </h2>
          <img
            src={sheetUrl || undefined}
            alt={`Sheet ${shownPage + 1} with exactly ${counts[shownPage]} photos`}
            className="mx-auto max-h-[42vh] border object-contain shadow-sm"
          />
          {counts.length > 1 && (
            <div className="flex items-center justify-center gap-4">
              <button
                type="button"
                aria-label="Previous sheet"
                disabled={locked || shownPage === 0}
                className="h-11 w-11 rounded-xl border"
                onClick={() => setPage(shownPage - 1)}
              >
                ←
              </button>
              <span className="text-xs">
                Sheet {shownPage + 1} / {counts.length}
              </span>
              <button
                type="button"
                aria-label="Next sheet"
                disabled={locked || shownPage >= counts.length - 1}
                className="h-11 w-11 rounded-xl border"
                onClick={() => setPage(shownPage + 1)}
              >
                →
              </button>
            </div>
          )}
          <p className="text-center text-xs text-neutral-500">
            {PHOTO_SIZES[pack.kind].label} ·{" "}
            {pack.stock === "photo" ? "Photo paper" : "Normal paper"} ·{" "}
            {rate.paper_size} · {rate.color === "bw" ? "B&W" : "Colour"}
          </p>
          <p className="text-center text-xs text-neutral-500">
            Only these {count} photos will be printed. Empty space stays empty.
          </p>
          <label className="flex items-start gap-2 rounded-xl bg-orange-50 p-3 text-xs">
            <input
              type="checkbox"
              disabled={locked}
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            This preview looks right. Use these edited photos.
          </label>
        </div>
      )}
      <footer className="sticky bottom-0 z-10 -mx-4 -mb-4 mt-4 rounded-b-3xl border-t bg-white/95 p-4 backdrop-blur">
        <div className="mb-3 flex items-center justify-between text-sm">
          <span>
            {quantityError
              ? "Choose quantity"
              : `${count} photo${count === 1 ? "" : "s"} · ${counts.length} sheet${counts.length === 1 ? "" : "s"}`}
          </span>
          <strong>
            {quantityError ? "—" : `₹${(total / 100).toFixed(2)}`}
            <span className="ml-1 text-[10px] font-normal text-neutral-500">
              + applicable tax
            </span>
          </strong>
        </div>
        <div className="flex gap-2">
          {stage > 1 && (
            <button
              type="button"
              disabled={locked}
              className="min-h-12 rounded-xl border px-4 text-sm font-bold"
              onClick={() => go((stage - 1) as 1 | 2)}
            >
              Back
            </button>
          )}
          <button
            type="button"
            disabled={
              locked ||
              !source ||
              !!quantityError ||
              (stage === 3 && !confirmed)
            }
            className="btn btn-primary min-h-12 flex-1"
            onClick={() =>
              stage === 3 ? void finish() : go((stage + 1) as 2 | 3)
            }
          >
            {busy
              ? "Please wait…"
              : stage === 1
                ? "Continue →"
                : stage === 2
                  ? "See print preview →"
                  : "Use these photos →"}
          </button>
        </div>
      </footer>
      <p className="mt-7 text-center text-[10px] text-neutral-400">
        Edits stay on this device until you continue. Check official photo
        requirements before using backgrounds or clothes edits.
      </p>
    </section>
  );
}
