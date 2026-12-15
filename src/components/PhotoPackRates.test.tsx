// @vitest-environment jsdom
import { afterEach, it, expect, vi } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { PhotoPackRates } from "./PhotoPackRates";
afterEach(cleanup);
it("lets the owner add a per-photo rate without changing ordinary print rates", () => {
  const add = vi.fn();
  render(
    <PhotoPackRates
      rows={[]}
      onAdd={add}
      onRemove={() => {}}
      disabled={false}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Add photo option" }));
  expect(add).toHaveBeenCalledWith({
    service: "print",
    paper_size: "A4",
    color: "color",
    sides: "single",
    paper_gsm: 200,
    option: "photo:v2:passport:1:photo",
    unit: "job",
    price_paise: 1000,
  });
});
it("offers full-photo prices without locking customer quantity", () => {
  const add = vi.fn();
  render(
    <PhotoPackRates
      rows={[]}
      onAdd={add}
      onRemove={() => {}}
      disabled={false}
    />,
  );
  fireEvent.change(screen.getByLabelText(/Photo size/), {
    target: { value: "full" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Add photo option" }));
  expect(add).toHaveBeenCalledWith(
    expect.objectContaining({ option: "photo:v2:full:1:photo" }),
  );
});
