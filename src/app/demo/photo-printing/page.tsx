"use client";
import { useEffect, useState } from "react";
import { OrderAcceptedAnimation } from "@/components/OrderAcceptedAnimation";
import { PhotoPrintEditor } from "@/components/PhotoPrintEditor";
import { PhotoPackRates } from "@/components/PhotoPackRates";
import { photoOption, photoRates } from "@/lib/photo-packs";
import type { RateRow } from "@/lib/pricing";
const presets: RateRow[] = [
  {
    service: "print",
    paper_size: "A4",
    color: "color",
    sides: "single",
    paper_gsm: 200,
    option: photoOption({ kind: "passport", count: 5, stock: "photo" }),
    unit: "job",
    price_paise: 5000,
  },
  {
    service: "print",
    paper_size: "A4",
    color: "bw",
    sides: "single",
    paper_gsm: 80,
    option: photoOption({ kind: "passport", count: 5, stock: "normal" }),
    unit: "job",
    price_paise: 2500,
  },
  {
    service: "print",
    paper_size: "A4",
    color: "color",
    sides: "single",
    paper_gsm: 200,
    option: photoOption({ kind: "full", count: 1, stock: "photo" }),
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
        PHOTO STUDIO DEMO · Sample prices only. No orders, payment or photo
        upload to the server. Downloaded sheet is your finished output.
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
          Owner pack settings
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
          rates={photoRates(rows)}
          onFinish={async (file) => {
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
