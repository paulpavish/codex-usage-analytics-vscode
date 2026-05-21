# Codex Usage Analytics

Local-only VS Code companion extension for Codex usage telemetry.

This extension reads local Codex session files from `~/.codex/sessions/**/*.jsonl` on the same host where the Codex VS Code extension runs. It does not patch the `openai.chatgpt` extension or call undocumented in-memory APIs.

## What it shows

- Current thread total tokens
- Last turn token usage
- Latest 5-hour rate-limit snapshot when Codex emits `rate_limits.primary`
- Latest 7-day rate-limit snapshot when Codex emits `rate_limits.secondary`
- Latest exact credits snapshot when Codex has logged one
- Plan type and limit source such as `codex` or `premium`
- Local lifetime token total across scanned session files

## Commands

- `Codex Usage: Open Dashboard`
- `Codex Usage: Refresh`

## Settings

- `codexUsage.refreshIntervalSeconds`
- `codexUsage.showStatusBar`
- `codexUsage.maxSessionFiles`

## Local install

```bash
npm install
npm run build
npm run package:vsix
```

Then install the generated `.vsix` into the same VS Code or remote host where Codex is writing `~/.codex`.

## Notes

- The dashboard prefers the newest session file for current-thread token totals.
- Rate limits come from the newest session that emitted a non-null `rate_limits` payload.
- Credits are shown from the newest exact credits payload Codex has logged. If none exist, the UI shows `Unavailable`.
- If the newest session has `rate_limits: null`, the dashboard keeps showing its tokens and labels the limit cards as coming from the last available account snapshot.
