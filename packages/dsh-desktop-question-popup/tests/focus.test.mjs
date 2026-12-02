import assert from 'node:assert/strict'
import test from 'node:test'
import { PopupSession } from '../lib/session.js'
import { PopupWindow, matchesFocusProcess, normalizeFocusProcesses } from '../lib/window.js'

function fakeActive({ focused = false } = {}) {
  const calls = { hide: 0, hideForFocus: 0, restore: 0, restoreHeight: undefined, resize: 0, reassert: 0, showArgs: [], events: [], focusProbes: 0 }
  let focus = focused
  const win = {
    visible: true,
    topmost: true,
    rect: { x: 300, y: 200, width: 460, height: 320 },
    height: 320,
    async show(height) {
      calls.showArgs.push(height)
      win.visible = true
      win.height = height
    },
    async hide() {
      calls.hide += 1
      win.visible = false
    },
    async hideForFocus() {
      calls.hideForFocus += 1
      win.visible = false
    },
    async restoreFromFocus(height) {
      calls.restore += 1
      calls.restoreHeight = height
      win.visible = true
      win.height = height
    },
    async resize(height) {
      calls.resize += 1
      win.height = height
    },
    async status() {
      return { exists: true, visible: win.visible, topmost: win.topmost, rect: win.rect }
    },
    async syncGeometry() {
      return { exists: true, visible: win.visible, topmost: win.topmost, rect: win.rect }
    },
    async reassertTopmost() {
      calls.reassert += 1
      return true
    },
    async isDshFocused() {
      calls.focusProbes += 1
      if (typeof focus === 'function') return focus()
      return focus
    }
  }
  const server = {
    hasPage: true,
    begin() {},
    sendEvent(name, data) {
      calls.events.push({ name, data })
    },
    end() {}
  }
  return { active: { server, win }, calls, setFocus(value) { focus = value } }
}

function makeSession(active, options = {}) {
  const request = {
    wait: { callId: 'c1', timed: true },
    questions: [{ id: 'q1', question: 'Q', options: [{ label: 'A' }] }]
  }
  const session = new PopupSession({ ctx: undefined, active, request, nextSeq: () => 1, log: () => {}, ...options })
  // Skip the 700 ms first-height wait in tests.
  session.height = 320
  return session
}

async function settleState(promise) {
  return Promise.race([
    promise.then(() => 'settled'),
    new Promise((resolve) => { const timer = setTimeout(() => resolve('pending'), 30); if (typeof timer.unref === 'function') timer.unref() })
  ])
}

test('matchesFocusProcess ignores case and an .exe suffix', () => {
  assert.equal(matchesFocusProcess('DeepSeek Harness', ['DeepSeek Harness']), true)
  assert.equal(matchesFocusProcess('deepseek harness', ['DeepSeek Harness']), true)
  assert.equal(matchesFocusProcess('DeepSeek Harness.exe', ['DeepSeek Harness']), true)
  assert.equal(matchesFocusProcess('msedge', ['DeepSeek Harness']), false)
  assert.equal(matchesFocusProcess('', ['DeepSeek Harness']), false)
  assert.equal(matchesFocusProcess(undefined, ['DeepSeek Harness']), false)
  assert.equal(matchesFocusProcess('DeepSeek Harness', ['deepseek harness', 'foo']), true)
  assert.equal(matchesFocusProcess('msedge', []), false)
})

test('normalizeFocusProcesses trims, de-duplicates and falls back to DSH', () => {
  assert.deepEqual(normalizeFocusProcesses(['DeepSeek Harness', ' deepseek harness ', '', 'Dev']), ['DeepSeek Harness', 'Dev'])
  assert.deepEqual(normalizeFocusProcesses([]), ['DeepSeek Harness'])
  assert.deepEqual(normalizeFocusProcesses(undefined), ['DeepSeek Harness'])
  assert.deepEqual(normalizeFocusProcesses([1, null, 'x']), ['x'])
})

test('a question that starts while DSH is focused is never shown, and appears when focus leaves', async () => {
  const { active, calls, setFocus } = fakeActive({ focused: true })
  const session = makeSession(active)
  // The real page reports its rendered height while `show()` waits for it.
  session.height = undefined
  const showing = session.show()
  await new Promise((resolve) => setTimeout(resolve, 40))
  session.applyHeight(320)
  await showing
  assert.equal(calls.showArgs.length, 0, 'the popup must not flash while DSH has focus')
  assert.equal(session.focusHidden, true)
  assert.deepEqual(calls.events.at(-1), { name: 'hidden', data: { reason: 'dsh-focused', visible: false } })
  assert.equal(await settleState(session.answer), 'pending')
  assert.equal(await settleState(session.dismissed), 'pending')

  setFocus(false)
  await session.poll()
  assert.equal(calls.restore, 1)
  assert.equal(calls.restoreHeight, 320)
  assert.equal(session.focusHidden, false)
  assert.deepEqual(calls.events.at(-1).name, 'shown')
  assert.equal(calls.events.at(-1).data.reason, 'dsh-unfocused')
  assert.equal(await settleState(session.answer), 'pending')
  await session.close()
})

test('a visible popup hides when DSH gains focus and restores when focus leaves, never settling', async () => {
  const { active, calls, setFocus } = fakeActive({ focused: false })
  const session = makeSession(active)
  await session.show()
  assert.deepEqual(calls.showArgs, [320])
  assert.equal(session.focusHidden, false)

  setFocus(true)
  await session.poll()
  assert.equal(calls.hideForFocus, 1)
  assert.equal(calls.hide, 0, 'focus hide must not use the teardown hide path')
  assert.equal(session.focusHidden, true)
  assert.deepEqual(calls.events.at(-1), { name: 'hidden', data: { reason: 'dsh-focused', visible: false } })
  assert.equal(await settleState(session.answer), 'pending')
  assert.equal(await settleState(session.dismissed), 'pending')

  setFocus(false)
  await session.poll()
  assert.equal(calls.restore, 1)
  assert.equal(session.focusHidden, false)
  assert.equal(await settleState(session.answer), 'pending')
  await session.close()
})

test('unknown focus state is fail-open: the visible popup stays visible', async () => {
  const { active, calls } = fakeActive({ focused: false })
  const session = makeSession(active)
  await session.show()
  const before = calls.events.length
  const { setFocus } = (() => {
    active.win.isDshFocused = async () => undefined
    return { setFocus() {} }
  })()
  setFocus()
  await session.poll()
  await session.poll()
  assert.equal(calls.hideForFocus, 0)
  assert.equal(calls.hide, 0)
  assert.equal(calls.events.length, before)
  await session.close()
})

test('a throwing focus probe is fail-open and never hides the popup', async () => {
  const { active, calls } = fakeActive({ focused: false })
  const session = makeSession(active)
  await session.show()
  active.win.isDshFocused = async () => {
    throw new Error('helper gone')
  }
  await session.poll()
  assert.equal(calls.hideForFocus, 0)
  assert.equal(calls.hide, 0)
  assert.equal(session.focusHidden, false)
  await session.close()
})

test('hideWhenDshFocused=false never probes focus', async () => {
  const { active, calls, setFocus } = fakeActive({ focused: true })
  setFocus(true)
  const session = makeSession(active, { hideWhenDshFocused: false })
  await session.show()
  await session.poll()
  assert.equal(calls.focusProbes, 0)
  assert.equal(calls.hideForFocus, 0)
  assert.equal(calls.showArgs.length, 1, 'the popup shows normally when the feature is disabled')
  await session.close()
})

test('the popup itself (or any non-DSH window) in the foreground keeps it visible', async () => {
  const { active, calls } = fakeActive({ focused: true })
  active.win.isDshFocused = async () => false
  const session = makeSession(active)
  await session.show()
  await session.poll()
  assert.equal(calls.hideForFocus, 0)
  assert.equal(session.focusHidden, false)
  await session.close()
})

test('teardown and close reset the focus state', async () => {
  const { active, calls, setFocus } = fakeActive({ focused: true })
  const session = makeSession(active)
  await session.show()
  await session.poll()
  assert.equal(session.focusHidden, true)
  await session.teardown('answered')
  assert.equal(session.focusHidden, false)
  assert.equal(calls.events.at(-1).name, 'hidden')
  await session.close()
})

test('isDshFocused reads the helper process name, logs once on failure', async () => {
  const win = new PopupWindow({ edgePath: 'C:\\nonexistent\\msedge.exe', shellPath: 'powershell.exe', helperPath: 'C:\\nonexistent\\win-helper.ps1', userDataDir: 'C:\\tmp\\dsh-focus-test', logger: () => {} })
  win.hwnd = 123
  win.helper = { async call(op) { if (op !== 'foreground') throw new Error(`unexpected op ${op}`); return { processName: 'DeepSeek Harness' } } }
  assert.equal(await win.isDshFocused(), true)
  win.helper = { async call() { return { processName: 'msedge' } } }
  assert.equal(await win.isDshFocused(), false)
  win.helper = { async call() { return { processName: '' } } }
  assert.equal(await win.isDshFocused(), undefined)

  const logs = []
  win.logger = (line) => logs.push(line)
  win.focusProbeFailedLogged = false
  win.helper = { async call() { throw new Error('helper crashed') } }
  assert.equal(await win.isDshFocused(), undefined)
  assert.equal(await win.isDshFocused(), undefined)
  assert.equal(logs.filter((line) => line.includes('foreground probe failed')).length, 1, 'probe failure is logged once')
})

test('hideForFocus keeps the position and restoreFromFocus places it there again', async () => {
  const calls = []
  const win = new PopupWindow({
    edgePath: 'C:\\nonexistent\\msedge.exe',
    shellPath: 'powershell.exe',
    helperPath: 'C:\\nonexistent\\win-helper.ps1',
    userDataDir: 'C:\\tmp\\dsh-focus-test',
    width: 460,
    margin: 12,
    logger: () => {}
  })
  win.hwnd = 123
  win.workArea = { x: 0, y: 0, width: 1707, height: 912 }
  win.anchor = { x: 300, y: 200 }
  win.height = 400
  win.helper = {
    async call(op, args = {}) {
      calls.push({ op, args })
      if (op === 'status') return { exists: true, visible: false, topmost: false, rect: { x: 300, y: 200, width: 460, height: 400 } }
      if (op === 'show') return { exists: true, visible: true, topmost: false, rect: { x: args.x, y: args.y, width: args.width, height: args.height } }
      if (op === 'topmost') return { exists: true, visible: true, topmost: true, rect: { x: 300, y: 200, width: 460, height: 400 } }
      if (op === 'hide') return { exists: true, visible: false, topmost: false, rect: { x: 300, y: 200, width: 460, height: 400 } }
      throw new Error(`unexpected op ${op}`)
    }
  }
  await win.hideForFocus()
  assert.deepEqual(win.anchor, { x: 300, y: 200 }, 'focus hide must not forget the drag anchor')
  await win.restoreFromFocus(400)
  const show = calls.find((call) => call.op === 'show')
  assert.deepEqual({ x: show.args.x, y: show.args.y, width: show.args.width, height: show.args.height }, { x: 300, y: 200, width: 460, height: 400 })
  assert.equal(win.visible, true)
  assert.equal(win.topmost, true)
})
