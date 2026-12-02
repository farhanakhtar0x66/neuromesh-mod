# neuromesh-mod

**94 lines of zero-dependency TypeScript that make Claude Code cheaper to run.** Distilled from the [neuromesh](https://github.com/farhanakhtar0x66/neuromesh) SWE-bench-Live routing study.

![neuromesh-mod on Haiku: seq 1 300 cut to 81 lines, the call-8 toast, and /escalate](assets/demo.gif)

## Why call 8

Offline cap sweep on SWE-bench-Live: escalate from a cheaper model to Opus if it hasn't edited a file by tool call *N*.

| Escalation cap | Resolved | Quota vs. solo Opus |
| --- | --- | --- |
| **Call 8** | **16.3** | 75.3% |
| Call 10 | 12.7 | 61.9% |

On held-out tests, that one-line rule (18.3 resolved at 68% quota) beat a local 0.8B routing model (16.7 at 104%). Full data: [docs/30-progress-gate.md](https://github.com/farhanakhtar0x66/neuromesh/blob/neuromesh-research/docs/30-progress-gate.md).

## What it does

- **Bash output compressor.** Bash calls that pass and print more than 120 lines are cut to the first and last 40 lines plus an omitted-line count. Lines that look like errors are always kept. Calls that fail (non-zero exit) are never touched.
- **Call-8 progress gate.** If the 8th tool call of a prompt turn arrives with no `Edit`/`Write` on a non-Opus model, a toast suggests escalating. `/escalate` prints a facts-only list of the turn's tool calls for a clean handoff.
- **Live status.** The status line shows `⚙ calls · ✎ edits · ⇣ KB saved`.

## Install

```
/plugin install neuromesh-mod --marketplace farhanakhtar0x66/neuromesh-mod
```

## Develop

```
claude plugin validate .
claude plugin test .
```
