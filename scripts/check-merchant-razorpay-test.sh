#!/usr/bin/env bash
# Local fixtures only. Does not install SQL, call the provider or deploy.
set -euo pipefail
npx --no-install tsc --noEmit --incremental false
node --test src/lib/razorpay-test-client.test.mjs src/lib/razorpay-test-verification.test.mjs
npx --no-install vitest run --maxWorkers=1 --minWorkers=1 --exclude '.arena/**' \
 src/lib/razorpay-merchant/ src/components/RazorpayTestSettings.test.tsx \
 'src/app/api/orders/[id]/razorpay-test/' 'src/app/api/shop/subscription/razorpay-test/' \
 'src/app/api/razorpay-test/' 'src/app/api/orders/[id]/pay/' \
 'src/app/api/shop/subscription/route.test.ts' 'src/app/api/admin/subscriptions/route.test.ts' \
 'src/app/shop/(billing)/subscription/page.test.tsx' \
 'src/app/admin/(console)/subscriptions/page.test.tsx' \
 'src/app/shop/(workspace)/settings/duplex-rates.test.tsx' \
 'src/app/s/[slug]/order/duplex-checkout.test.tsx' \
 src/lib/razorpay-test-activation-db.test.ts src/lib/razorpay-test-customer-db.test.ts \
 src/lib/razorpay-test-orders-db.test.ts src/lib/auto-print-foundation-db.test.ts \
 src/lib/owner-rewards-db.test.ts src/lib/subscriptions-db.test.ts \
 src/middleware.test.ts src/middleware.isolated-test.test.ts
