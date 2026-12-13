# Printly Pay — local review only

## Source and integration method
- Attachment reconstructed as UTF-8 in `/tmp/Printly-Pay-Agent`, all 13 assembly-map SHA-256 values verified. Read kit README and repository README; ran kit preflight from repo root.
- Preflight correctly rejected HEAD `ab59d5b` (README-only initial commit). Application source is already present as untracked workspace files; no reset, fetch, checkout, force, branch switch, commit or push performed.
- Neither HEAD-specific patch was applied to the repository. Reviewed agent variant in a disposable `/tmp` candidate against copies of current files: its hunks matched current source without conflicts. Ported the reviewed file results individually, retaining current checkout changes. `integration.patch` is a review diff against those pre-edit workspace files, not against the README-only Git tree. Do not use `git diff HEAD` as the integration-only diff.
- Kept public practice source outside repository. No dependency manifest, lockfile, middleware, Next config, native app, auto-print implementation or numbered migration changed. Optional SQL exists only in `supabase/printly_pay_opt_in/`; none executed against any hosted database.

## Included
- PG Dashboard navigation in admin, owner desktop and owner mobile More; old subscription screens remain, `?pg=1` selects dashboard only.
- Existing same-domain Supabase sign-in and fixed internal next URLs. Full admin and owner data use existing records; server-scoped owner access; subscription delegates are separate, require verified approval and the disabled optional billing gate.
- No cross-domain sessions, no second ledger. Current receiver and display brand are distinct. Totals are recent records, not balances or settlement proof.
- Shared name editing source is full-admin-only, versioned/audited and disabled until separately approved SQL and flag activation. No simulated persistent global name edit presented as live functionality.
- Printly orange accent, responsive cards, accessible search/filter/pagination and minimum 44px PG nav links.
- Optional alternate checkout, billing grants, phone/device and Gmail source retained behind off-by-default gates, not activated. This review is dashboard-only.

## Verification actually run here
- 328 focused Vitest tests / 45 files passed. Includes server roles/owner scoping, revocation, deep links, filters/paging, existing subscription and payment recovery, owner rates, Razorpay test, rewards, auto-print and in-memory SQL tests. Six additional Node gateway tests passed.
- TypeScript passed with flags unset; production Next build passed with dashboard flags on, branding off, canonical localhost. No real secrets/environment file, database dump or live session used.
- Six Chromium screenshots: owner/full admin/delegate at 360px and 1440px; zero horizontal overflow and zero browser JS errors. Screenshots render the actual Dashboard component in a standalone local harness with fictional fetch results. They do NOT certify a real signed-in browser session or hosted database. Those remain pre-release requirements.
- Original kit check script invoked with `npx --no-install` substituted for unavailable pnpm executable; test list and assertions unchanged. An initial test run accidentally discovered disposable copied tests; removed copies from discovery, then all 328 passed cleanly.
- Production build succeeded before standalone screenshots. Optional SQL tests run only in PGlite memory; no hosted SQL changes.

## Local preview
The running static review server shows fictional data only. `?portal=shop`, `?portal=admin`, `?portal=billing` changes the harness example, never application permissions. No payment action, sign-in or backend is connected in this harness. Screenshots are in this folder. Real PG screens require `NEXT_PUBLIC_PRINTLY_PAY_DASHBOARD=1` and `PRINTLY_PAY_DASHBOARD_ENABLED=1` in an explicitly approved local fixture environment; defaults remain off. Keep branding, billing, checkout, devices and Gmail flags off.

## Rollback / approval boundary
Nothing pushed, deployed or changed in live Supabase. Current local source is the deliverable. To undo, restore only the paths in integration.patch to their pre-review contents and remove its newly added files; preserve unrelated workspace work. Existing-file backups are outside repo at `/tmp/printly-pay-before-review` for this session. Keep the patch for durable review.
For a future approved release: isolate changes on the then-current production baseline, verify real non-production auth/roles and mobile navigation, then separately approve rollout. Disable dashboard server flag and rebuild with public flag off to hide PG and retain old subscription screens. No SQL rollback needed for this review; never drop historical data or run optional SQL/grants as part of code deployment.
