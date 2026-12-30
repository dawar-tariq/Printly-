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
