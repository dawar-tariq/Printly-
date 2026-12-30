# Order acceptance animation

Candidate commit 49174bd adds the printer-sheet animation and success moment before live tracking. Play eligibility is a server tracking response with confirmed payment and queued/printing status. It does not prove that a printer was contacted or paper printed. Completed/cancelled/failed orders do not trigger it. Repeated polling does not replay it; a per-order sessionStorage marker avoids reload replay in the same browser tab, with an in-memory fallback if browser storage is unavailable. It can play once on an already-confirmed active order opened in a new tab/session. Cash-on-collection orders do not currently trigger it because there is no independent owner-acceptance event in this implementation.

The overlay lasts about 4.2 seconds, supports skipping to tracking, and respects reduced-motion preferences. A synthetic demo at `/demo/approval` offers photo and generic-document previews. The demo tracking display is illustrative; real tracking continues to poll while the celebration is on screen.

Actual image access is separate from public tracking: `/api/orders/[id]/acceptance-image` requires the original browser's signed HttpOnly draft capability, a confirmed active order and exactly one attached PNG/JPEG file. It returns a short-lived signed URL with no-store/no-referrer headers. Missing/expired capability, PDFs, multiple files and image errors use a generic document instead. Sharing a tracking URL does not share image access. No migration or uploaded-file processing change is needed.

Local component and API tests cover timers, skip, reduced motion, fallback, privacy checks and file-count/type restrictions. Production build passed after stopping the local dev server and clearing conflicting generated Next output. Physical mobile animation and a real owner-approval flow still require acceptance testing.

Test deployment requested as dpl_Aj5FbdDRv8E6p3osAJ175pgd5d8Y (49174bd); verify readiness before advertising as live. This feature has NOT been deployed to production. Production remains crop-only release 18b4148790d60230ce6f44d8e2591ab4d81d0fba. Use that release as the baseline for a future production-only animation snapshot, not development HEAD.

## Approved production rollout

The user approved the test preview and explicitly requested production deployment. Production release `e1240aaaff243f25dc89a96ed71c14dbde5ac6d5` is built on crop-only production baseline `18b4148790d60230ce6f44d8e2591ab4d81d0fba`. Exactly seven animation/tracking/API/test files differ; no demo, database, payment gateway, printing agent or other development feature was promoted. Both the release snapshot and subsequent development-tree restoration are commits on the current session branch; do not deploy development HEAD to production.

Vercel deployment `dpl_9ocGWAMswB2sj2gyXTH4i5HjNdSx` confirmed READY / PROMOTED, alias `printly0.vercel.app`. The extracted production snapshot passed 11 targeted suites / 41 tests and a Next production build. Actual production customer approval/image playback has not been browser-tested by the agent. Rollback target is crop-only deployment `dpl_8JhcPTrri8GYGXxsURpyxc9DfSma`. No production orders, payments or customer documents were created to verify this rollout.

## Customer printer sound

A locally generated, original 2.6-second printer-feed effect (`public/sounds/printer-feed.wav`, mono PCM) now accompanies the paper animation, at low playback volume (0.45). No remote audio requests or third-party recording/licensing dependencies. Stops at the success transition, skip, or unmount; does not loop. A mute/unmute control appears during playback. Blocked browser autoplay shows a manual play button only while the printer is animating. Reduced-motion mode does not autoplay audio. Device/browser silent-mode and autoplay restrictions still apply; sound is never needed for tracking.

Sound production snapshot: `c6c5fd15c2d477506f492e8b0080d32864f413b0`, based on customer-fixes release `28816689d6d57d5f3b05bd068365174b877ca9d5`; only component, component tests and sound asset changed. Exact snapshot: 23 animation/tracking tests and clean Next build passed. jsdom integration tests emit expected unimplemented media-play/pause warnings; dedicated audio tests mock media APIs and cover autoplay rejection, mute, skip and reduced-motion behavior. Actual mobile speaker playback has not been tested here. Development restoration `d45445d` remains isolated: never deploy development HEAD.

Printer sound deployment `dpl_AB5mEAzmMRZTCzcbAUBQ5CFES3yL` was confirmed READY / PROMOTED on printly0.vercel.app at release `c6c5fd15c2d477506f492e8b0080d32864f413b0`, and the user confirmed playback works. Subsequent photo-studio work is QA-only.
