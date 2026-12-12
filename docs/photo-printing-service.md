# Photo printing service — development / QA

## Current revision: simplified flow and custom quantities

Replaces the first fixed-pack editor after user feedback. Three short screens: **Photo & copies → Quick edits → Preview**. Customers may skip editing or jump directly to Preview. A sticky quantity/price/continue bar remains visible. Remove background is one button; replacement background colours appear after it runs. Crop and clothes are optional panels; manual selection/erase/restore and Undo are collapsed under “Fine-tune edges”. Direct image cropping is preserved.

Customers type a whole number **1–99**, rather than choosing a fixed five-photo pack. Shared physical geometry fills sheets at 35×45 mm (passport) or 4×6 inches (full), with 5 mm margins and 3 mm gaps. A4 has 30 passport slots: 7 makes one sheet with 7; 31 makes two sheets with 30 and 1. Preview has previous/next sheet controls. Empty slots remain empty; portrait sizes are never silently shrunk. Existing upload safeguards cap an order at 10 sheet files, so quantities requiring more than 10 sheets ask customers to split the order (e.g. full-size A4 photos: max 10 per order). This is a safety bound, not a fixed-pack quantity.

## Owner pricing / compatibility

Settings → Rate card → Photo printing sets **price per photo**, separately by photo size, paper stock, sheet size, colour and GSM. Print must also be enabled. Save rates normally. No prices are installed automatically in real shops.

Owner templates use `photo:v2:<passport|full>:1:<normal|photo>`, service `print`, unit `job`. The **item** option carries the number actually on that sheet, e.g. `photo:v2:passport:7:photo`. Pricing resolves the exact owner's v2 quantity-1 template and multiplies the authoritative per-photo price by the actual count. Pages/copies remain **1/1 per sheet** so printers do not output seven copies of a seven-photo sheet. No wildcard, stock, colour or GSM fallback is allowed. Multi-sheet uploads each have their own item and exact count. Existing checkout version locks, signed draft capabilities and rate-card snapshot comparisons remain unchanged. No database migration required.

The prior `photo:v1` fixed-pack prices remain unchanged for compatibility with existing drafts/orders and are shown to owners as legacy. They are NOT reinterpreted as per-photo prices, nor offered in the new custom-quantity editor. Owners must explicitly save new per-photo prices. Demo-only sample rates were updated to per-photo examples.

## Background removal / privacy

MediaPipe portrait segmentation still runs locally using self-hosted Apache 2.0 model/WASM assets. Added an image-guided edge refinement step that reduces low-confidence fringes while preserving soft alpha around hair/edges. It uses the original pixels to avoid indiscriminate blur across strong colour edges. This is refinement of the existing model, **not** a claim of a new model or perfect segmentation. Fine hair, complex clothes and unusual backgrounds can still need optional manual corrections. No photo is sent to an external AI provider.

Original photo, mask and edits remain in browser memory. Only final composited sheets upload when the customer confirms. Source EXIF/GPS is not copied by the canvas output. Original and temporary URLs are cleaned up; reload before checkout does not retain the personal photo. Coat overlays are adjustable original vector artwork, not generative clothing replacement. Official photo requirements may prohibit edits; the UI warns about this.

## Printable output / animation

Each final PNG is a 300-DPI sheet with physical pHYs resolution metadata. A4: 2480×3508. Preview uses the same geometry/portrait at 96 DPI to reduce mobile memory, while export renders sequentially at 300 DPI. Each file includes only its actual count. Owner details explain matching stock/paper and 100%/actual-size printing; driver scaling must still be checked physically.

The acceptance-image capability still requires the original browser's signed capability and a paid, confirmed queued/printing order, never just the public tracking URL. One ordinary image is unchanged. For multiple images it permits a first-sheet preview only when every file is bound to a custom photo item in that same order; mixed/unrelated document sets remain blocked. The animation shows the first finished sheet; it does not simulate every sheet. Tracking and printing still use all uploaded final sheets. Signed URL lifetime remains 30 seconds, no-store.

## Demo / validation

`/demo/photo-printing`: sample owner prices and local customer editor, no order/payment/server photo upload. Confirming downloads the final sheets and celebrates with the first final sheet.

Local Chromium mobile viewport tests used only the public NASA astronaut sample from scikit-image v0.22.0 under `.arena/`. Tested the real WASM background remover plus new edge refinement, changed background, set 7 photos, exported 7, changed to 31, navigated to the second-sheet preview (1 photo), and exported two files (30+1). No browser JS errors or external requests observed. Manual tools remain hidden by default. Sharp independently verified 300-DPI 2480×3508 outputs and exactly 7, 30 and 1 filled photo slots respectively. Original full-colour/B&W rendering remains shared and covered by existing render tests.

Tests cover custom counts 1–99, pagination/count sums, per-photo billing, rejection of legacy-price conversion, invalid quantities, copies/pages safeguards, one/multiple-sheet wizard upload, owner rate controls and capability-scoped multi-sheet preview. Existing ordinary/duplex pricing, cancellation/resume, checkout recovery and owner-rate tests are also run.

## Rollout boundary

Previous fixed-pack feature `7543d0f956ccb8347ee7fb493756f1372b89e8dd` was QA-only (`dpl_8M3yh8yLRppRs7TZdCETDcUZt4Av`). The custom-quantity revision replaces that QA preview, not the actual customer website. Production remains printer-sound release `c6c5fd15c2d477506f492e8b0080d32864f413b0`. Never deploy full development HEAD. Still requires user phone review, real owner-save/order/payment round trip on QA, Safari/low-memory device tests and physical size measurement before production release.

Validation for custom-quantity feature commit `07a3bb8c350381732535e88bae12b2b8beb211af`: 88 targeted feature/checkout/upload/owner-rate/privacy tests plus 19 tracking/owner-detail regressions passed; TypeScript and clean Next build passed. Mobile-viewport Chromium workflow repeated after final UI changes with no JS errors. No real customer photos/payments or physical printers were used. QA deployment requested: `dpl_AQbGHJLDLVJVsjYwoBssWsp53rVm` (isolated project only).

## Poof integration (user-requested replacement)

Customer order editor now calls a capability-protected server endpoint `/api/orders/[id]/photo-background`. `POOF_API_KEY` is server-only; configured encrypted in the isolated QA Vercel project, never in repository files or client variables. Draft must still be editable; requests use existing distributed processing rate limiting, 4 MB input cap, decoded image pixel cap, EXIF-stripping PNG normalization, fixed upstream host, 45 s timeout and capped/decoded PNG output. Provider failures/quota exhaustion do not silently spend additional calls or fall back to another external service. Manual erase/restore remains available. Poof itself enforces account allowance; this does not reserve monthly credits per customer. No automatic retries. A confirmation explicitly explains the photo is sent to Poof. Other edits remain local until final sheet confirmation. Public no-order demo retains local removal, clearly labelled in its footer; it does not expose an unauthenticated quota-consuming endpoint.

Clothes UI removed pending a suitable provider. Existing coat renderer is retained only for backwards compatibility; no customer control enables it. No clothing provider integrated. External photo processing changes the former all-local removal privacy assumptions; official privacy policy must be reviewed before customer production rollout.

Poof documents `POST https://api.poof.bg/v1/remove`, `x-api-key`, multipart `file`, and binary output at https://poof.bg and https://docs.poof.bg/. Advertised free plan is 100 credits/month and 4 requests/minute. Live upstream access is unavailable from this sandbox's outbound host allowlist; provider success is mocked, not a claimed live integration test. Key validity and real portrait quality still require QA testing. Do not deploy this development branch wholesale to production.

### No-order Poof demo

At the user's explicit request the `/demo/photo-printing` editor now also uses Poof. A separate `/api/demo/photo-background` endpoint shares the exact normalized upload/response implementation with the order endpoint, but requires the isolated QA project, test-mode flag, canonical QA hostname, same-origin POST and distributed processing rate limit. Disabled on customer production and other hosts. No draft/order or stored photo is created. Consent still precedes every provider call. Banner now states that Poof receives the photo, and requests sample rather than private customer portraits. Demo requests consume the same account credits as orders; no automatic retries or silent local fallback. Four demo gate tests plus four order endpoint tests and two checkout tests passed; Next production build passed. Live Poof processing still needs verification from the deployed QA site.

### Background-removal animation

Feature `6dcdc01c96faa445c65d2321f3cf7130aaf00879`: while the actual removal promise is pending, the portrait blurs under a warm glass overlay, moving light sweep, rotating sparkle ring and three animated dots. Live text changes from “Removing background…” to “A little magic is happening…” after 2.5 seconds, and to an honest longer-wait message after 12 seconds. No fabricated percentage or success message before the provider completes. Controls stay locked; overlay clears in finally on success or error. Reduced-motion preference disables motion; live status is polite/atomic, decorative pieces hidden from assistive technology. The loader timers clean up on unmount.

98 tests across 19 suites, TypeScript and Next production build passed. Mobile Chromium with a deliberately delayed mocked provider response verified consent cancellation sends nothing, acceptance sends once, animation and disabled controls are visible while pending, status clears on completion, no local segmentation model loads and Clothes remains absent. Screenshot `.arena/photo-magic-loading.png` is local QA evidence, not a real Poof quality test. QA deployment `dpl_6woc3TBoZetQmcFQybMEzigbLArk`; customer production unchanged.

## User-authorized customer production release

User explicitly requested deployment to the actual website. Isolated release `509e73b26f654ba9d91e9d276e5e471d731d51ae` is based on approved production `c6c5fd15c2d477506f492e8b0080d32864f413b0`, with only the photo feature applied. It does not ship Windows/native auto-print, affiliate/referral or QA Razorpay development. Production checkout's non-Razorpay flow remains unchanged. Privacy notice now discloses optional Poof processing, consent, local edits and official-photo caution. `POOF_API_KEY` configured encrypted on actual production project; not in files/client. No migrations run or shop rates changed. Shop owners must explicitly save per-photo rates for Photo printing to appear; Print must be enabled. Demo Poof endpoint stays QA-only (production demo is not an open quota proxy).

Release-tree validation: TypeScript, clean Next build, 72 photo/pricing/owner/animation/endpoint tests, 53 upload/checkout/tracking/payment regressions and 8 duplex-checkout tests passed (sets overlap). Local evidence is under ignored `.arena/photo-production/`. No real order or payment created, no live Poof quality check or physical printer test claimed. Production deployment requested as `dpl_7hzeQtFfX7fvJWRqjMoEaL6US4tK`. Development tree restored on same session branch via `d2adb6cfcb93c37884b56297144e0cc5f0f56c94`; never deploy that restored development commit as production. Rollback is the prior sound release above.

Customer photo release `509e73b26f654ba9d91e9d276e5e471d731d51ae` deployment `dpl_7hzeQtFfX7fvJWRqjMoEaL6US4tK` reached READY/PROMOTED on printly0.vercel.app; live privacy page confirmed Poof disclosure.

Follow-up user request: completely remove “Photo printing available” notice from the customer shop landing page, not the actual order service. Development change `dcd87cf`; isolated production release `d47d19685f67b43378db25609fe1aa25fb199371` changes only that page (removes notice and unused import) from approved photo release. Production deployment `dpl_7MhoBwqpXLeEcoDh9f3B3Kpzqfjb` requested. Local production-tree Next build and 7 service-picker/photo-checkout tests passed. No rate or DB changes. Development restoration `5bf8be1` must not be deployed wholesale.

Checkout recovery visibility follow-up: full-width orange-outline / pale-orange button, 16 px bold label, minimum 56 px target and padded wrapping text replaces the tiny underlined forget-checkout link. Confirmation, disabled state and recovery behavior unchanged. Development `f993d2c`; production-only release `94d8dfc6f7d563c76aa33b5f8c13ee6b8d0e21ab` changes one className from production `d47d196`; restoration `6b87c2c` retains unrelated development outside production. Eight checkout regression tests passed. Production deployment requested: `dpl_Aj19zw6rxpfxgVWKKh7DYhRbpNL5`.
