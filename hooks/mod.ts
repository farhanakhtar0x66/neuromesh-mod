import type { EngineInterface, Register } from 'claude-code'

export const MAX_LINES = 120
const KEEP = 40
const GATE_AT = 8
const ERROR_LINE = /\b(error|fail(ed|ure)?|exception|traceback|panic|fatal)\b/i
const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit'])

/** Head + tail + omitted count; error lines from the middle are always kept. */
export function compress(out: string): string {
  const lines = out.split('\n')
  if (lines.length <= MAX_LINES) return out
  const middle = lines.slice(KEEP, -KEEP)
  const errors = middle.filter(l => ERROR_LINE.test(l))
  const omitted = middle.length - errors.length
  return [
    ...lines.slice(0, KEEP),
    `… [neuromesh: ${omitted} lines omitted] …`,
    ...errors,
    ...lines.slice(-KEEP),
  ].join('\n')
}

const bytes = (s: string) => new TextEncoder().encode(s).length

type Counters = { calls: number; edits: number; saved: number }

function refresh($: EngineInterface, c: Counters): void {
  $.ui.status(`⚙ ${c.calls} calls · ✎ ${c.edits} edits · ⇣ ${(c.saved / 1024).toFixed(1)}KB saved`)
}

export const register: Register = on => {
  const c: Counters = { calls: 0, edits: 0, saved: 0 }
  let gated = false
  let facts: string[] = []

  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'escalate',
      description: 'Facts-only summary of this turn for a clean handoff to a stronger model',
    })
    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    if (!e.command) {
      c.calls = c.edits = 0
      gated = false
      facts = []
      refresh($, c)
    }
    return next(e)
  }).catch(($, e, next) => next(e)) // fail open

  on('tool.call', async ($, e, next) => {
    c.calls++
    if (EDIT_TOOLS.has(e.tool)) c.edits++
    const ran = await next(e)
    const what = e.tool === 'Bash' ? e.command : e.tool === 'Read' || e.tool === 'Edit' || e.tool === 'Write' ? e.file_path : ''
    const status = ran.deny !== undefined ? 'denied' : ran.isError ? 'error' : 'ok'
    facts.push(`${c.calls}. ${e.tool}${what ? ` ${String(what).slice(0, 100)}` : ''} → ${status}`)

    if (c.calls === GATE_AT && c.edits === 0 && !gated) {
      gated = true
      const model = await $.session.model()
      if (!/opus/i.test(model)) {
        $.ui.toast(`${GATE_AT} calls, no edits on ${model}. Consider /escalate to hand off.`)
      }
    }
    refresh($, c)
    return ran
  }).catch(($, e, next) => next(e))

  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    const ran = await next(e)
    if (ran.deny !== undefined || ran.isError || !ran.result) return ran
    const stdout = ran.result.stdout
    const short = compress(stdout)
    if (short === stdout) return ran
    c.saved += bytes(stdout) - bytes(short)
    refresh($, c)
    // Drop `ref`/`text` so core re-maps the rewritten result for the model.
    return { result: { ...ran.result, stdout: short }, context: ran.context, isReadOnly: ran.isReadOnly }
  }).catch(($, e, next) => next(e))

  on('command.run', { command: 'escalate' }, async () => {
    const lines = [
      `Handoff summary (facts only): ${c.calls} tool calls, ${c.edits} edits this turn.`,
      ...(facts.length ? facts : ['No tool calls yet this turn.']),
      'Next: switch with /model opus and continue from these findings.',
    ]
    return { text: lines.join('\n') }
  })
}
