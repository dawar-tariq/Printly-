// @vitest-environment jsdom
import React from "react";
import { afterEach, it, expect, vi } from "vitest";
import {
  cleanup,
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react";
import type { RateRow } from "@/lib/pricing";
const state = vi.hoisted(() => ({ uploaded: vi.fn() }));
vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: "photo-shop" }),
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/resumable-upload", () => ({
  createResumableTransfer: ({ file }: { file: File }) => ({
    start: async () => {
      state.uploaded(file);
    },
    abort: async () => {},
  }),
}));
vi.mock("@/components/PhotoPrintEditor", () => ({
  PhotoPrintEditor: ({
    rates,
    onFinish,
  }: {
    rates: RateRow[];
    onFinish: (file: File, rate: RateRow) => Promise<void>;
  }) => (
    <button
      onClick={() =>
        void onFinish(
          new File(
            ["finished-sheet"],
            "Photo-pack-5-passport-photo-A4-300dpi.png",
            { type: "image/png" },
          ),
          rates[0],
        )
      }
    >
      Use finished five-photo sheet
    </button>
  ),
}));
import OrderWizard from "./page";
afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
it("uploads only the finished sheet and saves one pack, never five document copies", async () => {
  const order = "11111111-1111-4111-8111-111111111111",
    fileId = "22222222-2222-4222-8222-222222222222";
  let items: unknown[] = [];
  const rate = {
    service: "print",
    paper_size: "A4",
    color: "color",
    sides: "single",
    paper_gsm: 200,
    option: "photo:v1:passport:5:photo",
    unit: "job",
    price_paise: 5000,
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init?: RequestInit) => {
      if (input.includes("/api/shops/"))
        return Response.json({
          shop: { name: "Photo shop", status: "active" },
          accepting_orders: true,
          services: [{ service: "print", enabled: true }],
          rateCard: [rate],
        });
      if (input === "/api/orders") return Response.json({ order_id: order });
      if (input.endsWith("/files"))
        return Response.json({
          file_id: fileId,
          path: `shop/${order}/${fileId}-sheet.png`,
          token: "test",
        });
      if (input.endsWith("/finalize"))
        return Response.json({ file_id: fileId, page_count: 1 });
      if (input.endsWith("/items")) {
        items = JSON.parse(String(init?.body)).items;
        return Response.json({ ok: true });
      }
      if (input.includes("/quote"))
        return Response.json({
          quote: {
            lines: [],
            subtotalPaise: 5000,
            rushFeePaise: 0,
            taxPaise: 0,
            totalPaise: 5000,
          },
          quote_token: "a".repeat(64),
        });
      throw Error(input);
    }),
  );
  vi.stubGlobal(
    "URL",
    Object.assign(URL, {
      createObjectURL: vi.fn(() => "blob:finished-sheet"),
      revokeObjectURL: vi.fn(),
    }),
  );
  render(<OrderWizard />);
  fireEvent.click(
    await screen.findByRole("button", { name: /Photo printing Passport/ }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  fireEvent.click(
    await screen.findByRole("button", {
      name: "Use finished five-photo sheet",
    }),
  );
  await screen.findByLabelText(/Your name/);
  await waitFor(() => expect(items).toHaveLength(1));
  expect(items[0]).toMatchObject({
    file_id: fileId,
    service: "print",
    option: rate.option,
    copies: 1,
    pages: 1,
    paper_size: "A4",
    paper_gsm: 200,
  });
  expect(state.uploaded).toHaveBeenCalledTimes(1);
  expect(state.uploaded.mock.calls[0][0].name).toContain("Photo-pack-5");
  expect(screen.queryByText("Sets to print")).toBeNull();
});
