# Merchant-owned Razorpay — isolated TEST release

Implemented in source. For the current QA installation, deployment and activation evidence, see
[`review/merchant-razorpay-test/ACTIVATION-STATUS.md`](../../review/merchant-razorpay-test/ACTIVATION-STATUS.md).
Production is not installed or enabled by this feature.
These are optional scripts, deliberately outside automatic numbered migrations.
Do not execute on the production database. Existing migrations 0039–0052 and
legacy UPI/cash flows are unchanged.

## Behavior

- Owner settings store the shop's own Razorpay **test** credentials; only that
  account creates and verifies its customer payment orders.
- Full-admin subscription settings store the separate platform **test** account.
  A shop cannot change or receive the platform credentials.
- Customer checkout labels become **Pay now / Pay by cash** only when the server
  enables merchant QA checkout. Cash retains its original collection workflow;
  it is never marked paid by Razorpay.
- Missing credentials disable online checkout. There is no global-key fallback
  for an already-bound merchant payment, even after disabling the feature.
- Verified captured payment uses the existing finalizers: customer order becomes
  queued/confirmed; a subscription is activated/extended exactly once.
- Existing 0051/0052 triggers enqueue eligible print jobs. Physical printing
  requires shop auto-print opt-in and an online, authorized compatible device.
  Unsupported media/finishing and uncertain physical claims remain for review.

## Isolated installation (operator checklist; do not blindly rerun on QA)

1. Independently confirm the **isolated QA** database/site/project:
   `https://rahfmpsdbwbktlobntkm.supabase.co`,
   `https://printly-native-test.vercel.app`,
   `prj_wP9dOsgFjQjhHGYcAiC5qGA7bQD1`.
   The existing isolated deployment gate, environment labels and dedicated test
   Supabase keys must all pass. No real customers, payment details or live keys.
2. With checkout flags OFF, review/install existing QA migrations through 0052,
   then this directory's scripts **once**, in order:
   `test_credentials.sql`, `checkout.sql`, `base_functions.sql`.
   PL/pgSQL wrappers in checkout.sql resolve the merchant base functions at call
   time: install all three scripts before enabling either API. Do not rerun
   partially installed scripts blindly; each checkout/base script is transactional.
3. Supply a new, independent, random 32-byte server-only encryption key encoded
   as 64 hex characters in `PRINTLY_GATEWAY_ENCRYPTION_KEY`. Back it up securely.
   Never reuse Supabase/Razorpay keys, commit it, expose it as NEXT_PUBLIC, or log it.
4. Set `PRINTLY_MERCHANT_RAZORPAY_TEST_SETTINGS=1` and
   `NEXT_PUBLIC_MERCHANT_RAZORPAY_TEST_SETTINGS=1` in the isolated project only.
   The existing server/public isolated-test flags must also be 1. Leave checkout
   OFF while accounts and webhooks are configured.
5. Each owner saves their own **test** Key ID/Secret and a strong webhook signing
   secret; a full admin separately saves the platform test credentials. The UI
   returns a version-specific webhook URL, never either secret. In the SAME
   Razorpay test account, configure that URL for `payment.captured` and
   `order.paid` using the chosen signing secret. Use automatic payment capture.
6. Set a separate random server-only `PRINTLY_MERCHANT_RECONCILE_SECRET`
   (at least 32 characters). Configure a **test-only** scheduler, every minute,
   to POST `/api/razorpay-test/reconcile` with that value as the Bearer token.
   The optional `recovery_scheduler.sql` installs a private QA pg_cron/pg_net
   dispatcher using the matching Vault token; it does not modify vercel.json.
   The worker retries the durable webhook inbox and fairly checks up to five
   ready reservations per run, including payments whose webhook never arrived.
   Do not enable for testers without validating this scheduler.
7. Enable `PRINTLY_MERCHANT_RAZORPAY_TEST_CHECKOUT=1` only after configuration and
   signing/capture checks. Rebuild/redeploy only the isolated test project.
   Environment defaults remain OFF. No global Razorpay environment pair is
   needed for merchant checkout. Do not use an old global-account pending request
   in the new merchant flow; reconcile those under the original QA configuration.
8. Run the manual test matrix below with fictional orders before inviting testers.

## Security and recovery

AES-256-GCM uses a random nonce, separate master key and scope-bound AAD.
Credentials and payment bindings are immutable historical versions, service-only
with RLS/no browser grants. Only metadata/key suffix/webhook URL is returned to
the authorized owner/full admin. Scope, totals and reservation state come from
the database, never from checkout/browser/webhook amounts. Pricing, quote-token,
subscription, shop-open, draft capability, role and printer-claim checks remain.
API settings mutations enforce exact same-origin and rate limits; merchant
checkout verification/recovery is also rate limited. Middleware retains CSRF
checks. Signed webhook/worker endpoints remain reachable during maintenance,
but still require their own signature/Bearer authentication and exact QA gate.

A valid signature is NOT settlement proof: authenticated provider retrieval
must match the bound account, stored order, payment ID, positive exact amount,
INR, captured status/flag and **zero refunded amount**. Authorization-only,
failed, tampered, mismatched or refunded payments cannot initiate fulfillment.
Later refunds/chargebacks are not automatically reversed or refunded by this
feature and need a separate operational policy; no financial success is inferred
from browser redirects or webhooks alone.

Webhook raw bytes are capped and HMAC checked with constant-time comparison
before parsing. The durable inbox binds event ID to raw SHA-256 body hash and
credential version. Duplicate/reordered deliveries use existing idempotent
finalizers; failed attempts remain pending, with 503 inviting provider retries.
No full webhook body, contact data, API key or signing secret is stored in the
inbox. Worker batches are bounded and provider calls time out. Recovery never
creates a replacement provider order or automatically retries an unknown create.
An uncertain external order creation/bind still fails closed for reconciliation:
this rare case is intentionally NOT “seamless retry” at the risk of double payment.

Retain old test webhook URLs, credential versions and the encryption master key
until every associated payment is reconciled. Key rotation does not move pending
payments to a new account. Do not revoke old API credentials while pending captures
need verification. Changing the master key requires a separate re-encryption plan.

## Manual tester matrix (not executed against a real provider here)

- Shop A and B use distinct test accounts; each sees only its own settings/orders.
  Staff, customers, subscription delegates and signed-out users cannot save keys.
- Customer Pay now: exact server price, successful captured payment, one queued
  order/event/eligible print job; valid online test printer gets one claim.
- Subscription Pay now: funds belong to platform test account, one term extension.
  No UPI recipient is required for either new merchant flow. Free offers still work.
- Pay by cash: original unpaid/cash collection flow, no gateway fulfillment.
- Invalid/live keys, wrong scope/amount/currency/payment/order, forged checkout or
  webhook signatures, authorization-only, partial/full refund: no new fulfillment.
- Duplicate/concurrent/reordered webhook + browser verify + scheduler: one token,
  reward/activation/print claim according to existing database guards.
- Close browser after capture; suppress callback and then webhook separately:
  signed webhook or authenticated recovery worker eventually settles the payment.
- Rotate credentials with a ready payment: old payment verifies with old version.
  Disabling merchant mode must not route it through global keys.
- Interrupted provider creation, timeout, printer offline or uncertain physical
  claim: do not ask the customer to pay again or reprint automatically.
- During maintenance, signed callbacks still settle and unauthorized calls fail.

## Rollback / production

Turn off **new** test checkouts only after reconciling existing reservations;
turning the checkout flag off also pauses webhook and worker processing. Keep
historical records, keys and scripts: do not drop/rewrite them to clear pending
payments. Do not deploy this QA branch, SQL or test flags to the actual website.
Production real-money settlement remains a separate explicit rollout/review.
