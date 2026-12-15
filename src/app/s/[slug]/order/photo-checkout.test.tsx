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
const state = vi.hoisted(() => ({ uploaded: vi.fn(), counts: [5] }));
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
    onFinish: (files: { file: File; rate: RateRow }[]) => Promise<void>;
  }) => (
    <button
      onClick={() =>
        void onFinish(
          state.counts.map((count, i) => ({
            file: new File(
              ["finished-sheet"],
              `Photos-${count}-passport-photo-A4-sheet-${i + 1}-300dpi.png`,
              { type: "image/png" },
            ),
            rate: { ...rates[0], option: `photo:v2:passport:${count}:photo` },
          })),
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
it.each([{ counts: [5] }, { counts: [30, 1] }])(
  "uploads every finished sheet without multiplying copies: $counts",
  async ({ counts }) => {
    state.counts = counts;
    state.uploaded.mockClear();
    let uploadIndex = 0;
    const order = "11111111-1111-4111-8111-111111111111",
      fileId = "22222222-2222-4222-8222-222222222222";
    let items: unknown[] = [];
    const rate = {
      service: "print",
      paper_size: "A4",
      color: "color",
      sides: "single",
      paper_gsm: 200,
      option: "photo:v2:passport:1:photo",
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
        if (input.endsWith("/files")) {
          uploadIndex++;
          return Response.json({
            file_id:
              uploadIndex === 1
                ? fileId
                : "33333333-3333-4333-8333-333333333333",
            path: `shop/${order}/${fileId}-sheet.png`,
            token: "test",
          });
        }
        if (input.endsWith("/finalize"))
          return Response.json({
            file_id:
              uploadIndex === 1
                ? fileId
                : "33333333-3333-4333-8333-333333333333",
            page_count: 1,
          });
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
    await waitFor(() => expect(items).toHaveLength(counts.length));
    expect(items[0]).toMatchObject({
      file_id: fileId,
      service: "print",
      option: `photo:v2:passport:${counts[0]}:photo`,
      copies: 1,
      pages: 1,
      paper_size: "A4",
      paper_gsm: 200,
    });
    expect(state.uploaded).toHaveBeenCalledTimes(counts.length);
    expect(state.uploaded.mock.calls[0][0].name).toContain(
      `Photos-${counts[0]}`,
    );
    expect(
      items.every((item: any) => item.copies === 1 && item.pages === 1),
    ).toBe(true);
    expect(screen.queryByText("Sets to print")).toBeNull();
  },
);
