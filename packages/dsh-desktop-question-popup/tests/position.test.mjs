import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  PositionStore,
  PopupWindow,
  choosePopupRect,
  clampRectToWorkArea,
  computePopupRect,
  normalizeAnchor,
  normalizeRect
} from '../lib/window.js'

const AREA = { x: 0, y: 0, width: 1707, height: 912 }
const SECOND_SCREEN = { x: 1707, y: 0, width: 1920, height: 1080 }

function withTempDir(callback) {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-position-test-'))
  try {
    return callback(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

test('normalizeAnchor and normalizeRect reject non-finite members', () => {
  assert.deepEqual(normalizeAnchor({ x: 10.4, y: 20.6 }), { x: 10, y: 21 })
  assert.equal(normalizeAnchor({ x: '10', y: 20 }), undefined)
  assert.equal(normalizeAnchor(null), undefined)
  assert.deepEqual(normalizeRect({ x: 1, y: 2, width: 3, height: 4 }), { x: 1, y: 2, width: 3, height: 4 })
  assert.equal(normalizeRect({ x: 1, y: 2, width: 3 }), undefined)
  assert.equal(normalizeRect(undefined), undefined)
})

test('clampRectToWorkArea keeps an inside rect unchanged', () => {
  assert.deepEqual(clampRectToWorkArea({ x: 300, y: 200, width: 460, height: 320 }, AREA), {
    x: 300,
    y: 200,
    width: 460,
    height: 320
  })
})

test('clampRectToWorkArea pulls every edge back inside the work area', () => {
  assert.equal(clampRectToWorkArea({ x: -500, y: 200, width: 460, height: 320 }, AREA).x, 0)
  assert.equal(clampRectToWorkArea({ x: 300, y: -500, width: 460, height: 320 }, AREA).y, 0)
  assert.equal(clampRectToWorkArea({ x: 5000, y: 200, width: 460, height: 320 }, AREA).x, 1707 - 460)
  assert.equal(clampRectToWorkArea({ x: 300, y: 5000, width: 460, height: 320 }, AREA).y, 912 - 320)
})

test('clampRectToWorkArea honours a custom margin and a shifted work area', () => {
  const clamped = clampRectToWorkArea({ x: -100, y: -100, width: 460, height: 320 }, SECOND_SCREEN, { margin: 12 })
  assert.equal(clamped.x, SECOND_SCREEN.x + 12)
  assert.equal(clamped.y, SECOND_SCREEN.y + 12)
  const far = clampRectToWorkArea({ x: 99999, y: 99999, width: 460, height: 320 }, SECOND_SCREEN, { margin: 12 })
  assert.equal(far.x, SECOND_SCREEN.x + SECOND_SCREEN.width - 460 - 12)
  assert.equal(far.y, SECOND_SCREEN.y + SECOND_SCREEN.height - 320 - 12)
})

test('clampRectToWorkArea shrinks a rect larger than the area', () => {
  const small = { x: 0, y: 0, width: 800, height: 600 }
  const clamped = clampRectToWorkArea({ x: 0, y: 0, width: 2000, height: 2000 }, small)
  assert.equal(clamped.width, 800)
  assert.equal(clamped.height, 600)
  assert.equal(clamped.x, 0)
  assert.equal(clamped.y, 0)
})

test('without a drag or an anchor the popup goes to the bottom-right corner', () => {
  const decision = choosePopupRect(AREA, { width: 460, height: 320, margin: 12 })
  assert.deepEqual(decision, {
    rect: computePopupRect(AREA, { width: 460, height: 320, margin: 12 }),
    anchor: undefined,
    moved: false
  })
  assert.equal(decision.rect.x, 1707 - 460 - 12)
  assert.equal(decision.rect.y, 912 - 320 - 12)
})

test('a visible rect further than the tolerance from the last placed rect counts as a drag', () => {
  const decision = choosePopupRect(AREA, {
    width: 460,
    height: 420,
    margin: 12,
    tolerance: 2,
    lastPlacedRect: { x: 1235, y: 580, width: 460, height: 320 },
    liveRect: { x: 300, y: 200, width: 460, height: 320 },
    visible: true
  })
  assert.equal(decision.moved, true)
  assert.deepEqual(decision.anchor, { x: 300, y: 200 })
  assert.deepEqual(decision.rect, { x: 300, y: 200, width: 460, height: 420 })
})

test('a movement at or below the tolerance is not a drag', () => {
  const decision = choosePopupRect(AREA, {
    width: 460,
    height: 320,
    margin: 12,
    tolerance: 2,
    lastPlacedRect: { x: 1235, y: 580, width: 460, height: 320 },
    liveRect: { x: 1237, y: 582, width: 460, height: 320 },
    visible: true
  })
  assert.equal(decision.moved, false)
  assert.equal(decision.anchor, undefined)
  assert.deepEqual(decision.rect, computePopupRect(AREA, { width: 460, height: 320, margin: 12 }))
})

test('a hidden window rect never counts as a drag', () => {
  const decision = choosePopupRect(AREA, {
    width: 460,
    height: 320,
    margin: 12,
    lastPlacedRect: { x: 1235, y: 580, width: 460, height: 320 },
    liveRect: { x: -21333, y: -21333, width: 158, height: 26 },
    visible: false
  })
  assert.equal(decision.moved, false)
  assert.equal(decision.anchor, undefined)
})

test('a remembered anchor keeps x/y and only changes the height', () => {
  const decision = choosePopupRect(AREA, { width: 460, height: 500, anchor: { x: 300, y: 200 } })
  assert.equal(decision.moved, false)
  assert.deepEqual(decision.anchor, { x: 300, y: 200 })
  assert.deepEqual(decision.rect, { x: 300, y: 200, width: 460, height: 500 })
})

test('a remembered anchor outside the work area is clamped back inside', () => {
  const decision = choosePopupRect(AREA, { width: 460, height: 320, anchor: { x: -500, y: -500 } })
  assert.deepEqual(decision.anchor, { x: 0, y: 0 })
  assert.equal(decision.rect.x, 0)
  assert.equal(decision.rect.y, 0)
})

test('a work area with a non-zero offset anchors placement and clamping inside it', () => {
  const bottomRight = choosePopupRect(SECOND_SCREEN, { width: 460, height: 320, margin: 12 })
  assert.deepEqual(bottomRight.rect, computePopupRect(SECOND_SCREEN, { width: 460, height: 320, margin: 12 }))
  assert.equal(bottomRight.rect.x, SECOND_SCREEN.x + SECOND_SCREEN.width - 460 - 12)
  assert.equal(bottomRight.rect.y, SECOND_SCREEN.y + SECOND_SCREEN.height - 320 - 12)

  const remembered = choosePopupRect(SECOND_SCREEN, { width: 460, height: 320, anchor: { x: SECOND_SCREEN.x + 50, y: 60 } })
  assert.deepEqual(remembered.anchor, { x: SECOND_SCREEN.x + 50, y: 60 })
  assert.equal(remembered.rect.x, SECOND_SCREEN.x + 50)
  assert.equal(remembered.rect.y, 60)

  // An anchor from the primary screen must be pulled into the secondary screen.
  const foreign = choosePopupRect(SECOND_SCREEN, { width: 460, height: 320, anchor: { x: 100, y: 100 } })
  assert.deepEqual(foreign.anchor, { x: SECOND_SCREEN.x, y: 100 })
})

test('a screen left of the primary one clamps negative anchors to its own origin', () => {
  const leftScreen = { x: -1920, y: 0, width: 1920, height: 1080 }
  const decision = choosePopupRect(leftScreen, { width: 460, height: 320, anchor: { x: -3000, y: -400 } })
  assert.deepEqual(decision.anchor, { x: leftScreen.x, y: leftScreen.y })
  const bottomRight = choosePopupRect(leftScreen, { width: 460, height: 320, margin: 12 })
  assert.equal(bottomRight.rect.x, leftScreen.x + leftScreen.width - 460 - 12)
  assert.equal(bottomRight.rect.y, leftScreen.y + leftScreen.height - 320 - 12)
})

test('a drag that lands outside the secondary screen is clamped to its visible area', () => {
  const decision = choosePopupRect(SECOND_SCREEN, {
    width: 460,
    height: 320,
    tolerance: 2,
    lastPlacedRect: { x: SECOND_SCREEN.x + 50, y: 60, width: 460, height: 320 },
    liveRect: { x: 99999, y: 99999, width: 460, height: 320 },
    visible: true
  })
  assert.equal(decision.moved, true)
  assert.deepEqual(decision.anchor, {
    x: SECOND_SCREEN.x + SECOND_SCREEN.width - 460,
    y: SECOND_SCREEN.y + SECOND_SCREEN.height - 320
  })
})

test('position store round-trips an anchor through its JSON file', () => {
  withTempDir((dir) => {
    const filePath = join(dir, 'nested', 'window-position.json')
    const store = new PositionStore({ filePath })
    assert.equal(store.save({ x: 300.4, y: 199.6 }, AREA), true)
    assert.equal(existsSync(filePath), true)
    assert.deepEqual(JSON.parse(readFileSync(filePath, 'utf8')), { x: 300, y: 200 })
    assert.deepEqual(store.load(AREA), { x: 300, y: 200 })
  })
})

test('position store discards invalid or off-work-area files', () => {
  withTempDir((dir) => {
    const filePath = join(dir, 'window-position.json')
    const store = new PositionStore({ filePath })
    writeFileSync(filePath, 'not-json', 'utf8')
    assert.equal(store.load(AREA), undefined)
    writeFileSync(filePath, JSON.stringify({ x: 'left', y: 10 }), 'utf8')
    assert.equal(store.load(AREA), undefined)
    writeFileSync(filePath, JSON.stringify({ x: 9000, y: 9000 }), 'utf8')
    assert.equal(store.load(AREA), undefined)
    writeFileSync(filePath, JSON.stringify({ x: 300, y: 200 }), 'utf8')
    assert.deepEqual(store.load(AREA), { x: 300, y: 200 })
  })
})

test('a disabled position store neither reads nor writes', () => {
  withTempDir((dir) => {
    const filePath = join(dir, 'window-position.json')
    writeFileSync(filePath, JSON.stringify({ x: 300, y: 200 }), 'utf8')
    const store = new PositionStore({ filePath, enabled: false })
    assert.equal(store.load(AREA), undefined)
    assert.equal(store.save({ x: 10, y: 10 }, AREA), false)
    assert.deepEqual(JSON.parse(readFileSync(filePath, 'utf8')), { x: 300, y: 200 })
  })
})

/**
 * A PopupWindow with a scripted helper: the fake desktop tracks visibility and
 * the rect, so placement decisions can be asserted without spawning processes.
 */
function fakeWindow(options = {}) {
  const calls = []
  const state = { visible: false, topmost: false, rect: { x: 0, y: 0, width: 460, height: 260 } }
  const win = new PopupWindow({
    edgePath: 'C:\\nonexistent\\msedge.exe',
    shellPath: 'powershell.exe',
    helperPath: 'C:\\nonexistent\\win-helper.ps1',
    userDataDir: 'C:\\tmp\\dsh-position-test',
    width: 460,
    minHeight: 240,
    maxHeight: 620,
    margin: 12,
    rememberPosition: options.rememberPosition,
    positionPath: options.positionPath,
    logger: () => {}
  })
  win.hwnd = 123
  win.workArea = AREA
  win.helper = {
    async call(op, args = {}) {
      calls.push({ op, args })
      if (op === 'status') return { exists: true, visible: state.visible, topmost: state.topmost, rect: state.rect }
      if (op === 'show') {
        state.visible = true
        state.rect = { x: args.x, y: args.y, width: args.width, height: args.height }
        return { exists: true, visible: true, topmost: false, rect: state.rect }
      }
      if (op === 'topmost') {
        state.topmost = true
        return { exists: true, visible: state.visible, topmost: true, rect: state.rect }
      }
      if (op === 'place') {
        state.rect = { x: args.x, y: args.y, width: args.width, height: args.height }
        return { exists: true, visible: state.visible, topmost: true, rect: state.rect }
      }
      throw new Error(`unexpected helper op ${op}`)
    }
  }
  return { win, calls, state }
}

test('first show places the window in the bottom-right corner', async () => {
  withTempDir(async (dir) => {
    const { win, state } = fakeWindow({ positionPath: join(dir, 'position.json') })
    await win.show(320)
    assert.deepEqual(state.rect, computePopupRect(AREA, { width: 460, height: 320, margin: 12 }))
  })
})

test('a user drag survives a page height change inside the same question', async () => {
  withTempDir(async (dir) => {
    const positionPath = join(dir, 'position.json')
    const { win, state } = fakeWindow({ positionPath })
    await win.show(320)
    state.rect = { x: 300, y: 200, width: 460, height: 320 }
    await win.resize(420)
    assert.deepEqual(state.rect, { x: 300, y: 200, width: 460, height: 420 })
    assert.deepEqual(JSON.parse(readFileSync(positionPath, 'utf8')), { x: 300, y: 200 })
  })
})

test('the watchdog records a drag and the next question opens at the remembered position', async () => {
  withTempDir(async (dir) => {
    const positionPath = join(dir, 'position.json')
    const { win, state } = fakeWindow({ positionPath })
    await win.show(320)
    state.rect = { x: 300, y: 200, width: 460, height: 320 }
    await win.syncGeometry()
    assert.deepEqual(win.anchor, { x: 300, y: 200 })
    await win.hide()
    state.visible = false
    state.rect = { x: -21333, y: -21333, width: 158, height: 26 }
    await win.show(300)
    assert.equal(state.rect.x, 300)
    assert.equal(state.rect.y, 200)
    assert.equal(state.rect.height, 300)
  })
})

test('a window dragged outside the work area is pulled back in', async () => {
  withTempDir(async (dir) => {
    const { win, state } = fakeWindow({ positionPath: join(dir, 'position.json') })
    await win.show(320)
    state.rect = { x: -2000, y: -500, width: 460, height: 320 }
    await win.syncGeometry()
    assert.equal(state.rect.x, 0)
    assert.equal(state.rect.y, 0)
    assert.deepEqual(win.anchor, { x: 0, y: 0 })
  })
})

test('rememberPosition false does not persist and clears the anchor on hide', async () => {
  withTempDir(async (dir) => {
    const positionPath = join(dir, 'position.json')
    writeFileSync(positionPath, JSON.stringify({ x: 100, y: 100 }), 'utf8')
    const { win, state } = fakeWindow({ rememberPosition: false, positionPath })
    await win.show(320)
    assert.equal(state.rect.x, computePopupRect(AREA, { width: 460, height: 320, margin: 12 }).x)
    state.rect = { x: 300, y: 200, width: 460, height: 320 }
    await win.syncGeometry()
    assert.deepEqual(win.anchor, { x: 300, y: 200 })
    await win.hide()
    assert.equal(win.anchor, undefined)
    assert.deepEqual(JSON.parse(readFileSync(positionPath, 'utf8')), { x: 100, y: 100 })
  })
})

test('repeated status reads that match lastPlacedRect are never recorded as a drag', async () => {
  withTempDir(async (dir) => {
    const positionPath = join(dir, 'position.json')
    const { win, calls } = fakeWindow({ positionPath })
    await win.show(320)
    const placed = { ...win.rect }
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const status = await win.syncGeometry()
      assert.equal(status.visible, true)
      assert.deepEqual(win.rect, placed)
      assert.equal(win.anchor, undefined, 'a window that did not move must not create an anchor')
    }
    assert.equal(calls.filter((call) => call.op === 'place').length, 0, 'no repositioning without a drag')
    assert.equal(existsSync(positionPath), false, 'no position file is written without a drag')
  })
})
