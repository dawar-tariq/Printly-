# Photo printing service — development / QA

## Scope selected by the user
Common dimensions (35×45 mm passport portraits and 4×6 inch full photos), local portrait segmentation/manual corrections, adjustable preloaded coat overlays, and shop-configured fixed packs with separate normal/photo paper prices. No paid external AI processor or photo transmission to Google. Background/model assets are served locally; MediaPipe Apache 2.0 notices preserved. Coat artwork is original Canvas vector artwork, not generative clothing replacement.

## Service and owner configuration
Settings → Rate card → Photo printing / fixed packs. Add count, photo type, stock, sheet size, colour mode, GSM and pack price. Save rates. Print must also be enabled. A valid saved pack enables the separate customer Photo printing tile; removing all packs disables it. No free/default real-shop photo prices are installed.

Internally, one finished photo sheet is a `print` line with reserved option `photo:v1:<passport|full>:<count>:<normal|photo>`, unit `job`, copies=1 and pages=1. No enum/database migration is needed. Existing signed upload, file validation, draft mutation locks, authoritative rate card, quote tokens, checkout and tracking privacy boundaries remain in use. Exact matching deliberately prevents fallback to ordinary or wildcard document rates. Shop-scoped existing rate-card RPC remains responsible for atomic saves.

Packs in this first version must fit **one** selected sheet at actual photo dimensions, with 5 mm margins and 3 mm gaps. Oversized packs are rejected, not shrunk or silently split. A4 accepts five 35×45 mm photos in one row; six wrap to a second row. A full 4×6-inch portrait fits once on A4 with these margins; a larger pack needs a larger sheet. No arbitrary photo dimensions, borderless media or multi-sheet packs yet.

## Customer editing / output
Select service, choose pack, upload JPG/PNG, crop directly on the image, automatically remove background or tap connected background colour, erase/restore with a touch brush, undo, select replacement background, adjust coat position/scale and inspect the actual portrait and sheet. Colour/B&W is selected through the owner's available packs. Users confirm the result before upload. Back from checkout keeps editing state while the current page remains open; reloading before checkout does not persist personal photos locally.

Only the final composited 300-DPI PNG sheet is uploaded. The original never goes to storage. Sheet canvas geometry drives preview and export. `pHYs` PNG metadata records 300 DPI; pixels match selected paper size (A4: 2480×3508). Five-photo output contains five repeated portraits; B&W output is actually grayscale, not a CSS preview filter. Copies/pages stay 1/1 to avoid accidental five-sheet printing. Shop order details explain the stock and print-at-100% instruction. Printer drivers can still resize images: physical output must be checked on the matching paper with scaling disabled. This is not a claim of unattended physical printer testing.

The existing signed acceptance-image route sees the same single final PNG, so the celebration uses the final sheet rather than the original portrait. Its scoped browser capability, 30-second URL lifetime and no-store behavior are unchanged.

## Demo and test evidence
`/demo/photo-printing`: safe studio plus editable in-memory sample owner packs. No order/payment/server upload. Export downloads the finished sheet and displays the existing printer animation with that sheet.

Local Chromium mobile-viewport test used scikit-image's NASA astronaut sample (v0.22.0) solely under `.arena/`. Confirmed local segmentation really executes in WASM/WebGL, background becomes transparent, a blue replacement and coat render into the exported five-photo sheet, and a B&W pack produces grayscale output. No external requests were observed in the demo (maintenance status was stubbed open for the no-database browser test). Sharp independently verified 2480×3508 PNGs at 300 DPI, five identical nonempty portrait blocks in a row, and zero coloured pixels in the B&W blocks. Screenshots/outputs remain scratch artifacts, not customer data in Git.

Tests cover geometry, connected selection, 300-DPI export, fixed-pack quote math, rejection of altered copies/pages/GSM, invalid/duplicate owner rates, service visibility and wizard upload/items integration. Existing upload cancellation/resume, duplex pricing/checkout and owner settings regressions are also run. Dedicated local demo bypasses missing database maintenance state only under NODE_ENV=development; production and APIs keep normal maintenance protections.

## Limits / rollout
Not yet released to the actual customer website. Requires QA review, phone testing (including Safari/low-memory phones), owner saved-pack round trip, photo order acceptance/animation end-to-end, and a physical print measurement before production enablement. Segmentation can need manual correction around hair/edges. Overlays must be manually aligned; they do not erase protruding original clothing. Edited photos may be prohibited for some official applications; the UI warns that presets are not passport-compliance guarantees.

## QA release

Feature commit `7543d0f956ccb8347ee7fb493756f1372b89e8dd`; isolated QA deployment `dpl_8M3yh8yLRppRs7TZdCETDcUZt4Av` confirmed READY / PROMOTED to https://printly-native-test.vercel.app. Demo https://printly-native-test.vercel.app/demo/photo-printing fetched successfully with studio and sample packs. Use synthetic/sample photos as the QA-site notice instructs. 80 feature/regression tests plus 19 tracking/owner-detail regression tests passed, TypeScript passed and a clean Next build passed. Local Chromium tested the real WASM remover and exported sheets; QA mobile WASM playback/editing and real owner-save/order round-trip remain to be checked. Production remains the approved printer-sound release `c6c5fd15c2d477506f492e8b0080d32864f413b0`; never deploy the full development HEAD.
