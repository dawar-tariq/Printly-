"use client";
import { useEffect, useState } from "react";
import { OrderAcceptedAnimation } from "@/components/OrderAcceptedAnimation";
import { PhotoPrintEditor } from "@/components/PhotoPrintEditor";
import { PhotoPackRates } from "@/components/PhotoPackRates";
import { customPhotoOption, photoRates } from "@/lib/photo-packs";
import type { RateRow } from "@/lib/pricing";
const presets: RateRow[] = [
  {
    service: "print",
    paper_size: "A4",
    color: "color",
    sides: "single",
    paper_gsm: 200,
    option: customPhotoOption("passport", 1, "photo"),
    unit: "job",
    price_paise: 1000,
  },
  {
    service: "print",
    paper_size: "A4",
    color: "bw",
    sides: "single",
    paper_gsm: 80,
    option: customPhotoOption("passport", 1, "normal"),
    unit: "job",
    price_paise: 500,
  },
  {
    service: "print",
    paper_size: "A4",
    color: "color",
    sides: "single",
    paper_gsm: 200,
    option: customPhotoOption("full", 1, "photo"),
    unit: "job",
    price_paise: 4000,
  },
];
export default function PhotoDemo() {
  const [celebration, setCelebration] = useState("");
  useEffect(
    () => () => {
      if (celebration) URL.revokeObjectURL(celebration);
    },
    [celebration],
  );
  const [rows, setRows] = useState(presets),
    [tab, setTab] = useState<"customer" | "owner">("customer");
  return (
    <main className="mx-auto min-h-screen max-w-xl px-4 py-8">
      <p className="mb-3 rounded-xl bg-amber-50 p-3 text-xs font-bold text-amber-900">
        TEST PREVIEW · Sample prices. Background removal uses Poof and sends your photo for processing with your permission. No order or payment. Use a sample portrait, not a private customer photo.
      </p>
      <div className="mb-4 flex gap-3">
        <button
          className="btn min-h-11 border px-4"
          onClick={() => setTab("customer")}
        >
          Customer editor
        </button>
        <button
          className="btn min-h-11 border px-4"
          onClick={() => setTab("owner")}
        >
          Owner prices
        </button>
      </div>
      {celebration && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-white/95 px-4 py-8">
          <p className="text-center text-xs font-bold text-orange-800">
            DEMO ANIMATION · No real order was placed
          </p>
          <OrderAcceptedAnimation
            imageUrl={celebration}
            onDone={() => setCelebration("")}
          />
        </div>
      )}
      {tab === "customer" ? (
        <PhotoPrintEditor
          demoPoof
          rates={photoRates(rows)}
          onFinish={async (files) => {
            const file = files[0].file;
            for (const entry of files.slice(1)) {
              const u = URL.createObjectURL(entry.file);
              const link = document.createElement("a");
              link.href = u;
              link.download = entry.file.name;
              link.click();
              window.setTimeout(() => URL.revokeObjectURL(u), 60000);
            }
            const url = URL.createObjectURL(file);
            const a = document.createElement("a");
            a.href = url;
            a.download = file.name;
            a.click();
            setCelebration(url);
          }}
        />
      ) : (
        <PhotoPackRates
          rows={rows}
          disabled={false}
          onAdd={(r) => setRows((rs) => [...rs, r])}
          onRemove={(i) => setRows((rs) => rs.filter((_, j) => i !== j))}
        />
      )}
    </main>
  );
}
