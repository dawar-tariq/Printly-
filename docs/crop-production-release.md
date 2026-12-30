# Approved direct-crop production release

User approved the test-site crop UI and requested production deployment.

- Production release commit: `18b4148790d60230ce6f44d8e2591ab4d81d0fba`.
- Baseline: `79c08b5323407a657b2035d7c65a30efce6168d7` (previous production).
- Vercel: `dpl_8JhcPTrri8GYGXxsURpyxc9DfSma`, confirmed READY / PROMOTED, alias `printly0.vercel.app`.
- Only six files differ from baseline: DocumentCanvas, DocumentEditor, DragCrop and its test, drag-crop geometry and its test. No database, payment, automatic-print, programme, email, middleware or demo-page changes are in this release.
- The release snapshot and subsequent restoration of the development tree were both committed on the existing session branch. Development HEAD is NOT a production-safe release target; always compare against this production release before deploying future changes.
- Four targeted suites / 14 tests passed against an extracted production snapshot; Next production build passed. Production homepage fetch succeeded after promotion. Interactive production crop/save was not browser-tested by the agent; the user approved the matching UI on the test site.
- Rollback target: previous production deployment `dpl_4SYwiMMtA9VyaTa39tdGdakyDxQ8`.
