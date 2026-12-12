# Printly Windows print agent — development candidate

This is the first runnable **local QA** agent, not an installer or an activated cloud service. It watches an operator-owned folder and submits validated PDF jobs to a specifically configured Windows printer using a separately installed SumatraPDF executable. Windows-installed USB and network printers can be addressed by name. No default-printer fallback is requested.

**Not connected to Razorpay or the hosted queue yet.** Device enrollment, authenticated claim/download/acknowledgment endpoints, a Windows installer/service, operator recovery UI, capability discovery and hardware tests remain to be built. Do not use real customer files. Printing is disabled in the example configuration and execution requires a separate flag.

## Local test, when ready

Requirements: Windows, Python 3.11+, an installed printer/driver, and SumatraPDF from its official publisher. It is not bundled. Run as an ordinary Windows account, not Administrator. Use a private folder restricted to this account, not Downloads, OneDrive, a network share or a folder writable by other users. Inbox manifests are operator-controlled local test inputs, **not authenticated proof of payment**.

1. Copy `config.example.json` to a private `config.json`. Set the exact Windows printer name and SumatraPDF executable location. List only physically verified paper/color/duplex capabilities. Leave `enabled` false initially.
2. Prepare a synthetic PDF without personal information, then run:

```powershell
py prepare_test_job.py --root "$env:LOCALAPPDATA\PrintlyAgentQA" --config .\config.json --pdf .\synthetic-test.pdf
py printly_agent.py --root "$env:LOCALAPPDATA\PrintlyAgentQA" --config .\config.json
```

This validates only. It does not print or consume the job. When ready for physical testing, inspect the generated manifest, set `enabled` to true, and explicitly run:

```powershell
py printly_agent.py --root "$env:LOCALAPPDATA\PrintlyAgentQA" --config .\config.json --execute
# Add --watch for five-second local inbox polling.
```

Test with one page first. Exact scale (`noscale`), long-edge duplex, paper size, color and copies are requested via SumatraPDF; the physical driver and printer must honor them. Collation, printable margins, tray selection and driver behavior need verification. Do not enable unsupported options just to pass validation.

## Safety and recovery

- Dry-run by default; explicit shop/device configuration and execution opt-in.
- PDF-only, SHA-256 and size checks; canonical UUID paths; wrong-shop and unsupported-option rejection; no shell commands from manifest contents.
- PDF bytes are frozen into a private working copy before submission.
- A durable per-job marker is written **before** invoking the spooler. The same ID will not run again, even after a timeout, error or crash.
- `submitted` means the command returned success, not that paper was produced. `needs_review` means the outcome is uncertain; inspect the Windows spooler and physical output. Do not delete state files to force a retry. There is deliberately no automatic retry/reprint command yet.
- Keep the state directory across upgrades. Losing it loses local duplicate protection. Local storage and the Windows account must be protected; the agent does not encrypt the inbox. Working PDF copies are removed best-effort after dispatch; inbox files remain until the operator removes them. No content is logged.
- Local duplicate protection is per installation, not across multiple devices; the future server claim integration is required before using Windows and Android on the same shop.

## Development checks

```sh
python3 -m unittest discover -s apps/printly-print-agent -v
```

Tests use a fake spooler on Linux; they do not establish Windows driver compatibility or successful physical printing.
