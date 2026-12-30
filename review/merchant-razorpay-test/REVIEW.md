# Merchant-owned Razorpay isolated QA implementation

## Status

Implemented locally on the existing session branch. No push, hosted deployment,
real gateway request, schema installation or live change performed. Defaults OFF.
Installation and manual QA matrix: `supabase/razorpay_merchant_opt_in/README.md`.

## Changes

- Full-admin/platform and owner/shop test credential settings; service-only,
  encrypted, versioned secrets. Browser gets masked status and webhook URL only.
- Atomic account/version binding with customer checkout and subscription gateway
  reservation. Rotation cannot reroute an existing payment to a new account.
- Separate merchant checkout copies preserve existing draft pricing/version,
  subscriptions and offer logic without requiring a UPI recipient. Original
  numbered migrations and original checkout/offer RPCs are not modified.
- Server-side captured-payment checks, signed/raw-body webhook handling, durable
  deduplicated inbox and authenticated fair recovery worker. Missing webhooks do
  not require an open browser when the QA scheduler is configured.
- Reuse of existing idempotent payment finalizers and authorized auto-print flow.
- Pay now / Pay by cash labels and missing-account availability in QA UI only.
- No global-key fallback for a bound payment when merchant mode is disabled.
- Strictly reject refunded/missing-refund-status payments before fulfillment.
- Signed callbacks/internal recovery remain reachable during maintenance without
  disabling existing CSRF, isolation, signature, role or token checks.

## Validation performed locally

- `bash scripts/check-merchant-razorpay-test.sh`: TypeScript passed; **186 Vitest
  tests in 25 files passed**, plus **6 Node payment-client/verification tests**.
  See `check.log`. Includes settings permissions, encryption/AAD, key validation,
  tampering, event duplication/conflicts, retry state, worker authentication,
  cross-account routing, immutable versions, existing reservations, UI labels,
  pricing, free/paid subscription regressions, recovery, rewards and auto-print.
- Actual optional SQL installed into disposable PostgreSQL-compatible PGlite,
  alongside existing migrations/fixtures: customer payment produces one queued
  order/event/eligible auto-print job; subscription finalization extends once;
  no UPI recipient needed; browser ACLs and manual-report bypass denied.
- Broader pre-existing Pay regression suite: **331 tests/45 files passed** plus
  6 Node tests, before the final worker/rate-limit/test refinements. This suite
  overlaps the focused tests; totals must not be added together.
- Final `NEXT_PUBLIC_MERCHANT_RAZORPAY_TEST_SETTINGS=1 npm run build`: passed;
  server merchant checkout and isolated-deployment flags OFF. See `build.log`.
- Incomplete isolated-deployment build configuration was rejected by the existing
  fail-closed deployment gate. No attempt to weaken/bypass that gate was made.
- Source `git diff --check`: passed; unrelated PDF cmaps were not changed by this
  feature and remain outside its scope.

## Still requires isolated environment acceptance

Provider/webhook credential setup, QA-only SQL installation, a secret-authenticated
scheduler, real Razorpay **test-mode** capture/retry/rotation exercises, and an
online authorized physical printer. These cannot be inferred from unit/database
fixtures or a successful build. Browser component tests use fictional responses;
no signed-in hosted E2E or physical print is claimed. PGlite tests do not prove
multi-backend lock scheduling; run the documented concurrent-delivery matrix.

Unknown provider order creation, unsupported printer jobs, refunds/chargebacks,
revoked credentials and physical-print uncertainty fail closed or require an
operational policy; they are not silently treated as successful payment/printing.
Production real-money rollout remains separately gated and unauthorized here.
