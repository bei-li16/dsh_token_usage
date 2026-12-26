# Usage statistics

## Explore the dashboard

Open **Usage statistics** in the sidebar. The eight overview cards share a single row when space allows. As the panel narrows or values grow, the layout switches to four, two or one card per row to keep labels and values readable.

Choose today, 7, 30 or 90 days to update the trend, model shares and tool distribution together. Today uses hourly buckets. Select a legend item to hide or show its line. The heatmap defaults to 52 weeks ending today.

Expand the session list to search by name or ID and sort by usage or recent activity. Each row contains that session’s own lifetime usage. The tool list follows the selected date range and includes calls, failure rate and mean duration.

Hover over an abbreviated value for the full number. Click or use the keyboard on a copy control to copy it. Retry a failed refresh without losing the last successful reading. A visible conversation refreshes every two seconds, backing off to eight seconds when stable. Polling pauses while hidden and resumes on return. Collection continues independently.

## Read a conversation

Select **Usage** in a conversation. The top totals include the conversation and all its delegated descendants. Each child row shows its own usage and is already included in the total. Inherited events in a fork are skipped. Side conversations and rewinds are accounted for separately.

- **Current context** covers the selected conversation only. The occupancy indicator uses the last reported prompt size and model window when available, falling back to a character estimate. Compaction and pruning change the current mix without removing past charges.
- **Usage breakdown** covers readable logs in the tree, including summarization and paid failed attempts. The center shows reported usage. Categories marked ≈ are estimates based on text, tools and images. Their sum can differ from the billed total.
- **Detail coverage** depends on retention. The conversation’s model rows, tool details and headline response rates use retained SQLite records. Child rates are computed from readable logs. A partial-data warning indicates that some logs could not be analyzed.

## Metric definitions

| Metric | Calculation |
| --- | --- |
| Total tokens | Uncached input + output + cache reads + cache writes. Reasoning is displayed separately and counted once within output. A total-only report is preserved without inventing a split |
| Cache hit rate | Cache reads divided by uncached input plus cache reads and writes. A missing denominator is shown as — |
| Requests and failures | Each attempt, including a retry or compaction call, is a request. Only failed attempts increment failures. Interrupted or cancelled calls are distinct. Missing usage is never replaced with an estimated charge |
| Time attribution | Local time at request start, even across midnight. Turn markers use the end event. Tool calls and results are paired by call ID |
| First-token latency | Mean delay to the first meaningful text, reasoning or tool delta for completed calls with timing data |
| Decode speed | Sum of output tokens divided by the corresponding decode seconds over completed calls with valid timing. Missing measurements appear as — |

## Storage and recovery

SQLite retains 30 local days of request and tool detail by default, including today. Daily rollups, the session index and deduplication records persist. The first upgrade imports surviving SQLite anchors into compressed storage. Re-enabling the plugin reconciles gaps from persisted logs.

On the first check of an older ledger, the plugin reconciles totals against permanent records and scans available session logs once for calls missed before earlier checkpoints. Figures may change during this pass. Later starts cross-check the indexes and recalculate on a mismatch. If the permanent records cannot account for existing usage, the plugin preserves the totals and logs a warning.

With SQLite unavailable, KV retains totals and hourly charts fall back to days. Restore disk space or permissions and reload the plugin to synchronize. An upgrade with inaccessible legacy anchors preserves historical totals and reports ambiguous entries until the original database is available. If KV cannot open, writable SQLite can stage pending records for recovery.

Back up the database and storage domains together and preserve your session logs. Normal upgrades require no reset. A manual rebuild replaces the ledger with data from surviving logs and cannot restore usage unique to deleted logs. See the [README](../README.md) for installation, paths and settings.
