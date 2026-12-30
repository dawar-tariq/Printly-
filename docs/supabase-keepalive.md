# Daily Supabase availability request

`.github/workflows/supabase-keepalive.yml` requests the production public demo-shop API once daily at 05:17 UTC (10:47 IST), with manual dispatch available. That API reads Supabase; the static homepage does not reliably exercise the database. Response bodies are discarded, no orders/files/payments are created and no credentials or service-role key are required. Failure marks the workflow failed; retries are bounded. A deleted/unavailable public demo shop requires updating the fixed endpoint.

GitHub schedules execute **only after this workflow exists on the repository default branch**. Pushing it on the Arena working branch does not activate the recurring schedule. Merge/copy this workflow alone onto the default branch; do not deploy or merge unrelated development wholesale. GitHub may delay scheduled runs or disable scheduled workflows after 60 days without activity in a public repository. Check Actions for failures/disabled schedules.

This is a best-effort availability check, not an uptime guarantee or an official exemption from Supabase free-project pausing rules. A paused project may require manual restoration; requests do not guarantee waking it. Use a suitable paid plan if guaranteed non-pausing operation is required. No SQL scheduler, database permissions or production deployment is needed for this workflow.
