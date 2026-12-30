# Native winter update 2.1.6 / code 12

Source candidate committed at 775eeb7b274a848aa1284d3312299735ad6c9b69.
The installed public release observed before preparation was native-v2.1.5.

## Implemented
- Native Compose snowfall across the app, with touch-responsive drift.
- A local remembered Snow on/off switch; no remote seasonal toggle is claimed.
- Brushable sign-in card rim that fills back in; credential fields remain clear.
- Foreground lifecycle-bound animation, limited particle count, Android's
  disabled-animation setting respected at composition startup.
- Admin Notifications & updates / App updates has a clearly labeled source
  candidate and a Prepare winter release action. It fills version and notes
  only, not guessed URLs, hashes or rollout state. Nothing is saved/published by
  that preparation action. Existing verified release history stays authoritative.

## Build / signing status
- Native demo and QA build/check workflow started:
  https://github.com/dawar-tariq/Printly-/actions/runs/52832993928
  Last observed in progress; compilation not yet confirmed.
- Protected signed review:
  https://github.com/dawar-tariq/Printly-/actions/runs/52832993918
  verify-protection succeeded; signed-native-review is waiting on the
  printly-owner-signing environment's required reviewer approval.
- No environment protection changed or approval submitted by the agent.
- The existing workflow produces an unpublished review draft, NOT a public
  rollout. No APK is yet verified for this version; no public update policy or
  notification was changed. No app/web production deployment occurred.

## Validation
TypeScript passed; all 12 admin notification/release component tests passed,
including no-POST/no-invented-digest release preparation. Review request matches
candidate Gradle version. Android compilation/tests delegated to CI because
this workspace has no Java/Android SDK.

## Next required steps
Approve the protected review job in GitHub, let compilation and signing pass,
verify APK package/version/certificate and perform an actual signed upgrade on a
review device. Publish only the verified APK; then save its real public URL and
hash in admin, mark published, set current and optionally notify eligible users.
Android always asks users to confirm installation. Deploy admin UI separately
with review of other branch changes; this document does not claim deployed UI.

## Approval follow-up

The operator approved the first protected run. Native compilation, signing,
package/certificate verification and encrypted artifact upload succeeded. The
recorded APK digest for that first build was
4a6c8ef48ab3cd957b73cfa6636e49e55ed4ce63a5ba8ffe540939fed79fced3.
This is evidence only, not a published-release digest for future rebuilt bytes.

Draft creation failed because create-native-draft-review.sh still pinned 2.1.5 /
code 11. QA checks likewise still pinned the previous version. Commit ffaf30d
updates these explicit expectations and the synthetic draft tests to 2.1.6 /
code 12 and requests protected review r2. Five local safeguard tests passed.
The initial run cannot be called a successful rollout. Fresh signing approval
may be required for the corrected commit; no protection was bypassed. Public
2.1.5 and the admin current-release feed remain unchanged.

## Corrected protected build succeeded

The operator approved review r2. Run 52834638023 completed successfully,
including sign/package/version verification, encrypted artifact upload, and
creation/download/reverification of the unpublished draft APK.

- Draft release ID: 504495853; tag native-v2.1.6; draft=true, prerelease=true.
- Draft URL: https://github.com/dawar-tariq/Printly-/releases/tag/untagged-ac5a5018b9729ed960b9
- Asset: Printly-for-Shops-2.1.6.apk, 13,249,629 bytes.
- SHA-256: da30477278f41b362cae412ea4e17cd008bc77c16ceaf39fc41679107af79037
- Reviewed source: ffaf30d73b45d757fc231151f94b213932d72fcb.
- Broader demo/QA workflow 52834638093 was still running at this checkpoint.

No device upgrade or interactive-device smoke test has been claimed. Public
release remains 2.1.5. Do not activate a draft/untagged asset URL in admin.
Production website, current app-release metadata and notification campaigns
were not changed. Required next gate: actual signed upgrade/device test, then
publish verified bytes and activate the validated public URL via admin.

## Public rollout request: blocked by confirmed small-screen defect

Before publication, full CI 52834638093 was checked: unit/build/package work
passed, but offline DemoFlowTest failed. The snow switch overlapped onboarding
Skip (visible in the emulator semantics tree); tapping Skip toggled snow instead
of reaching login. Do not publish the existing 2.1.6 APK.

The 2.1.6 draft was retained, unpublished, with a withdrawn/not-for-installation
warning. A corrected 2.1.7/code 13 candidate reserves real layout space for the
snow switch instead of overlaying navigation. An instrumented regression asserts
that the snow switch lies entirely above Skip before exercising onboarding.
Version pins, admin preparation and synthetic script tests updated together.
Five script safeguards and 12 admin tests passed. Android tests/signing must
rerun; a new protected approval may be required. Public release/current feed
unchanged. User requested public rollout, but publishing this known-defective
2.1.6 APK would not deliver a working update.

### 2.1.7 signing and compact-screen smoke follow-up

- Protected signing run `52838274488` succeeded for `3eb26b39d26d6933127837bd17ca8d4bf9ad24f2`. Draft release ID `504516858` contains `Printly-for-Shops-2.1.7.apk` (13,249,633 bytes), SHA-256 `34b6e75118dbf10c31f0da237047bd5fc2bb13321016e2adbe03ec0674853ec9`.
- Full run `52838274487` passed the onboarding-overlap regression but failed later at Subscription: the semantics node existed below the visible compact viewport and the test clicked it without scrolling. Test-only commit `610cc4a` scrolls before clicking. Production main-source tree remains identical (`75a12a93920b90001d9a20a4efa9cef4741da3cf`), so no replacement signed APK is requested.
- Replacement full check: `52840229066`, pending at this record. Do not publish before success.
- Production release-manager draft created through the connected database operator, with an audit entry: ID `a1b7e7a5-2c8b-4e4f-b429-4002d01c1f9b`, code 13, revision 0, unpublished and not current. This makes the candidate visible in the existing admin release list without changing the live feed. Current remains 2.1.5. No notification queued or sent.

### Public rollout completed

- Full native run `52840229066` completed successfully: compact-screen navigation, update policy, QA push-tap emulator coverage and Android 13+ first-open notification permission all passed. The signed app source is unchanged by the test-only scrolling correction.
- Published `native-v2.1.7` as a stable/latest public release (draft=false, prerelease=false), retaining the protected-build APK and verified digest above. Withdrawn 2.1.6 remains an unpublished draft.
- Production web deployment `dpl_EuUWrZ5XnyvoNDWWcRknmqXxGHFD`, source `800b3b1e94d170b526db05f756c6106f6645b92a`, reached READY/PROMOTED; custom-domain aliases were assigned. `PRINTLY_SEASONAL_SNOW=1`; both obsolete custom payment-dashboard flags are 0. Ordinary payments and Razorpay remain; no auto-print enablement, production database migration, or physical print was performed.
- Used the connected database operator to publish and activate release `a1b7e7a5-2c8b-4e4f-b429-4002d01c1f9b` in a guarded transaction. Checked candidate revision, digest, certificate, URL and release instant, preserved shared advisory locks/rate limit/source cancellation, and recorded operator audit entries with null actor (not an impersonated admin session). Current version is 2.1.7/code13, optional, minimum code1.
- Queued exactly one update-eligible campaign `831ad64d-42de-4d73-88be-2788ad222df5` through the existing production queue. Status was scheduled at last check; queuing is not evidence of FCM acceptance or phone display. No retry or manual worker invocation.
- Independently fetched `https://www.printly.duckdns.org/api/native/v1/app-release`: public endpoint returns available=true, versionCode13, versionName2.1.7, expected APK URL/digest and a Z-normalized timestamp. Landing page also responded publicly.
- Physical-device upgrade remains not independently tested; users must confirm Android installation. Web deployment is live without requiring this branch to be merged; PR remains open.

### Website snow visibility follow-up

User reported that website snow was not noticeable. Web-only source `e6d58b7d6e2ec9675e9c206fec116ed4d1676455` increases flakes from 32 to 56 (mobile cap 18 → 36), sizes 3–6px → 5–11px, adds icy-blue edge/shadow contrast and crystal shapes, and strengthens wind response (including initial touch-down). Pointer events remain passive and the decorative layer remains non-intercepting. Saved opt-out, reduced-motion and print exclusions are preserved. No app release/feed, payment, database or auto-print changes.

Eight snow/card tests and TypeScript checking passed; the wider snow/admin/update-route selection passed 28 tests. Production deployment `dpl_4zSQ4i4FHtnS9BWUbGAxDNsPJ3QU` reached READY/PROMOTED with the production custom-domain aliases assigned. Dependency audit run `52843756014` passed. Visual behavior on the user's actual device is not yet confirmed.

### Website toggle removal

At the user's request, web source `2846f5f6eec7993dd3d7995d6d580792e348d91d` removes the floating Snow on/off button and its styles, storage preference and change listeners. Website snowfall and login-card accumulation are now automatic when the deployment feature flag is enabled; an old browser opt-out cannot strand the effect off without a control to restore it. Device reduced-motion settings and print exclusions remain respected. Updated preview wording and regression tests. Android's existing switch and published APK are unchanged.

Seven snowfall/card tests and TypeScript checking passed; the expanded login + snow selection passed 22 tests. Production deployment `dpl_BErgZqVwbySrxcN1AbtGGuaKtFUU` reached READY/PROMOTED with production custom-domain aliases assigned.

### Natural-snow refinement and native button removal (2.1.8 candidate)

User requested a more realistic effect on both platforms and removal of the app snow button. Native source now has automatic snowfall with no switch/header row or saved-toggle dependency, soft gradient flakes at 48 stable seeded positions, varied depth/size/opacity/speed, sinusoidal flutter and gently smoothed touch wind. Rechecks Android disabled animations on resume; frame updates remain lifecycle-paused. Credential-card drifts are lower and overlapping instead of bead-like. Added pure motion unit tests and changed compact-screen onboarding regression to assert no Snow on/off control and tappable Skip.

Web source removes outlined balls/star silhouettes in favour of soft irregular flakes, independent fall/flutter cycles, varied depth/speed/opacity and subdued wind; keeps light-background contrast, no button, reduced-motion/print exclusions and non-intercepting pointer behavior. Softened the login-card rim too.

New native candidate 2.1.8/code14, with request/workflow/draft safeguards/admin preparation pins aligned; existing public release/feed remains 2.1.7. Local checks: five draft/version safeguards, version guard, 20 focused web/admin tests, TypeScript and diff check passed. New Kotlin tests/Android build require CI (no local Android SDK). Do not claim native publication, signed upgrade or device aesthetic verification before those steps occur. Auto-print and payment configuration are unchanged.

- Natural-snow web deployment `dpl_2hB5oAeHRCuchKqvtmYh8eZ3Giza` is READY/PROMOTED with production custom-domain aliases assigned (source `9a81d215d979131cd614a433dcc6cff7b674c316`).
- Protected signing run `52846053806` completed successfully after environment approval. Verified unpublished prerelease draft `504559486` / `native-v2.1.8` contains `Printly-for-Shops-2.1.8.apk`, 13,266,017 bytes, SHA-256 `0cc72314c50ec534ed23401b38ac3b26db6b2def2af30355d9e26234627cc267`, asset ID `974266910`. Same production signing identity, package and non-debuggable safeguards passed, including hosted-byte verification.
- Full native run `52846053810` has passed demo/unit/isolated-QA checks (including new motion unit tests) and is still running the remaining signing/emulator checks at this record. No publication or production feed change for 2.1.8 yet; 2.1.7 remains public/current.

- Full run `52846053810` attempt 1 passed compact-screen demo navigation/no-snow-button assertions and QA update/push-tap emulator checks. The last API35 first-open test failed its independent offline prerequisite (`ConnectivityManager.activeNetwork` was 100, expected null), despite host radio/airplane preflight. This is not evidence of a notification UI failure and must not be reported as a pass. No offline guard was removed or relaxed.
- Retried the failed job once with `gh run rerun 52846053810 --failed`, preserving exact source and the verified signed APK; attempt 2 job `163601008264` is running. Monitor process `android-2-1-8-fresh-emulator-ret-5dc703ae`. Public/current app remains 2.1.7, native2.1.8 remains an unpublished draft; no feed mutation or new update notification performed for2.1.8. No additional signing approval is currently needed.

### 2.1.8 public at explicit operator request

User explicitly requested “Make it public now” after the offline-emulator limitation was disclosed. Published the verified `native-v2.1.8` draft as stable/latest with release notes explicitly stating the outstanding notification-permission validation. No claim that the retry passed or that a physical signed upgrade was tested. Full run `52846053810` attempt2 was still in progress at publication; signing `52846053806` and attempt1 navigation/no-button emulator checks passed.

Activated 2.1.8/code14 as an **optional** production update (minimum code1) through the connected database operator, with guarded current-release revision, advisory locks, rate limit, source cancellation and audit entries identifying the operator path without impersonating an admin. Release ID `7a1db30d-5f2a-4b18-99cc-c05f6c1def46`, revision2, published/current. Queued one update-eligible notice through the existing scheduler/queue; no manual worker call or automatic retry. Notification delivery/display is not confirmed.

Public endpoint `https://www.printly.duckdns.org/api/native/v1/app-release` independently returned versionCode14/versionName2.1.8 and the expected public APK URL/SHA-256. Website's natural-snow deployment remains live. Android installation still requires user confirmation; payments and auto-print unchanged.
