import { expect, test } from 'claude-code/testing'
import { compress, MAX_LINES } from './mod'

const lines = (n: number, f = (i: number) => `line ${i}`) =>
  Array.from({ length: n }, (_, i) => f(i)).join('\n')

test('compress: short output untouched, long output cut with error lines kept', async () => {
  expect(compress(lines(MAX_LINES))).toBe(lines(MAX_LINES))
  const out = compress(lines(300, i => (i === 150 ? 'ERROR: boom' : `line ${i}`)))
  expect(out.split('\n').length).toBe(40 + 1 + 1 + 40)
  expect(out).toContain('219 lines omitted')
  expect(out).toContain('ERROR: boom')
  expect(out).toContain('line 299')
})

function engine(on: any, model: string, stdout: string, isError = false) {
  const seen = { toasts: [] as string[], status: [] as (string | undefined)[] }
  on('command.register', () => ({ value: { command: 'escalate' } }))
  on('session.model', () => ({ value: model }))
  on('ui.toast', (_: unknown, e: { text: string }) => (seen.toasts.push(e.text), { value: undefined }))
  on('ui.status', (_: unknown, e: { text?: string }) => (seen.status.push(e.text), { value: undefined }))
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('prompt.submit', (_: unknown, e: unknown) => e)
  on('tool.call', () =>
    isError ? { isError: true, result: stdout, text: stdout } : { result: { stdout, stderr: '', interrupted: false } },
  )
  return seen
}

test('passing noisy Bash output is compressed and counted in the status', async ($, on) => {
  const seen = engine(on, 'sonnet', lines(500))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ok: any = await $.tool.call({ tool: 'Bash', command: 'npm test' })
  expect(ok.result.stdout).toContain('lines omitted')
  expect(seen.status.at(-1)).toMatch(/1 calls · ✎ 0 edits · ⇣ [1-9][\d.]*KB saved/)
})

test('errored Bash output is never truncated', async ($, on) => {
  engine(on, 'sonnet', lines(500), true)
  const bad: any = await $.tool.call({ tool: 'Bash', command: 'false' })
  expect(bad.isError).toBe(true)
  expect(bad.result).toBe(lines(500))
})

test('call 8 with no edits on a non-Opus model toasts; /escalate lists facts', async ($, on) => {
  const seen = engine(on, 'claude-sonnet-5-5', 'ok')
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.prompt.submit({ text: 'investigate', wait: false, origin: { kind: 'composer' } })
  for (let i = 0; i < 8; i++) await $.tool.call({ tool: 'Read', file_path: `/f${i}` })
  expect(seen.toasts.length).toBe(1)
  expect(seen.toasts[0]).toContain('/escalate')
  const r: any = await $.command.run({ command: 'escalate', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } })
  expect(r.text).toContain('8 tool calls, 0 edits')
  expect(r.text).toContain('8. Read /f7 → ok')
})

test('no toast on Opus', async ($, on) => {
  const seen = engine(on, 'claude-opus-5-5', 'ok')
  for (let i = 0; i < 8; i++) await $.tool.call({ tool: 'Read', file_path: '/f' })
  expect(seen.toasts.length).toBe(0)
})

test('no toast when an edit happened before call 8', async ($, on) => {
  const seen = engine(on, 'claude-sonnet-5-5', 'ok')
  await $.tool.call({ tool: 'Edit', file_path: '/a', old_string: 'a', new_string: 'b' })
  for (let i = 0; i < 7; i++) await $.tool.call({ tool: 'Read', file_path: '/f' })
  expect(seen.toasts.length).toBe(0)
  expect(seen.status.at(-1)).toMatch(/8 calls · ✎ 1 edits/)
})
