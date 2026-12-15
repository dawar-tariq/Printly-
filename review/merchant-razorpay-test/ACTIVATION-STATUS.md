# Isolated test payment activation

## Enabled in QA only

- Site: https://printly-native-test.vercel.app
- Vercel project: prj_wP9dOsgFjQjhHGYcAiC5qGA7bQD1
- Database: rahfmpsdbwbktlobntkm
- Deployment: dpl_G2jPUEHnZty9XGeVwfV9HvDrazpZ, verified READY / PROMOTED with test alias assigned.
- Source: 4e31f64544e778c36160e47306ee8716fdfcbab4.
- PRINTLY_MERCHANT_RAZORPAY_TEST_CHECKOUT=1; settings flags remain enabled. Isolation gates still require the exact QA project, site and database and test-prefixed keys.

Installed QA migrations in dependency order:
1. qa_auto_print_foundation_and_devices — original 0051/0052 behavior; all shops start auto-print disabled.
2. merchant_test_checkout_bindings — immutable scope/account versions, signed webhook inbox, bounded fair recovery.
3. merchant_test_base_functions — merchant-only checkout copies; original UPI functions untouched; captured-only subscription guard.
4. merchant_test_recovery_scheduler — pg_net, private dispatcher, once-per-minute pg_cron job.

Existing encryption key retained. A new independent cryptographically random recovery token is stored as a sensitive variable in the QA Vercel project and in QA Supabase Vault. No secret value is committed here. Scheduler calls the fixed QA endpoint, not production.

## Verified

- RLS enabled and anon/authenticated SELECT denied on merchant bindings/inbox/recovery state and printer settings/devices.
- Authenticated hosted recovery request returned HTTP 200 with processed=0, recovered=0, pending=0.
- Scheduler active with * * * * * schedule. One pre-promotion request returned 404 while checkout was still disabled on the previous deployment; post-promotion request returned 200.
- Scheduled recovery also returned HTTP 200; two cron runs recorded success.
- Unauthenticated recovery returned HTTP 403. Unsigned webhook against the saved credential version returned HTTP 400 (invalid signature), not a processing error. No binding, inbox entry or print job was created by these checks.
- Empty recovery batch returns [] and unknown payment context returns null.
- Local activation regression rerun: TypeScript, six Node tests, 190 Vitest tests across 25 files passed.
- Hosted build and promotion succeeded.

## Existing data preserved

Before activation: two saved shop credential versions; no platform credential version. Three historical customer gateway rows and one historical subscription row were paid. One legacy customer reservation was reserved with NO provider order ID. It remains unchanged and unbound; it cannot be recovered by the merchant worker or silently use new merchant credentials. No legacy reservation was deleted, rebound or falsely marked paid. No physical print was initiated.

## Still required before production

Test checkout availability is not provider certification. API credentials were not decrypted or independently exercised by this operator, and a genuine provider-signed delivery/captured payment has not yet been observed. Use the settings API access check, then a fresh fictional customer order under the shop that owns the saved keys. Do not retry the old legacy reservation as a new-account payment.

Admin subscription payments require the admin to save separate platform test credentials. Never copy a shop account into platform settings implicitly. The owner must configure the exact version-specific webhook URL and same signing secret in that Razorpay test account.

Finish the README manual matrix: captured-payment success, decline/cancel, callback/webhook loss, duplicate/concurrent delivery, account isolation, rotation, subscription activation, refunds rejected, offline printer and uncertain physical outcome. Physical printing additionally requires explicit shop opt-in and an online authorized device. Production project/database/environment/domain remain untouched. Production rollout needs a separate reviewed deployment and live-credential plan.

## Operational caution

Turning off the current checkout flag also stops webhook/worker processing; reconcile pending payments before rollback. Retain historical keys and version URLs. To stop only scheduled attempts, cron.unschedule('printly-merchant-test-recovery') is available to the operator; it does not change payment records.
