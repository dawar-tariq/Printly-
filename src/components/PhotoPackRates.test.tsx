// @vitest-environment jsdom
import { afterEach, it, expect, vi } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { PhotoPackRates } from "./PhotoPackRates";
afterEach(cleanup);
it("lets the owner add a five-photo pack without changing ordinary print rates", () => {
  const add = vi.fn();
  render(
    <PhotoPackRates
      rows={[]}
      onAdd={add}
      onRemove={() => {}}
      disabled={false}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Add photo pack" }));
  expect(add).toHaveBeenCalledWith({
    service: "print",
    paper_size: "A4",
    color: "color",
    sides: "single",
    paper_gsm: 200,
    option: "photo:v1:passport:5:photo",
    unit: "job",
    price_paise: 5000,
  });
});
it("rejects an oversized full-photo pack visibly", () => {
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
  fireEvent.click(screen.getByRole("button", { name: "Add photo pack" }));
  expect(add).not.toHaveBeenCalled();
  expect(screen.getByRole("alert").textContent).toContain("does not fit");
});
