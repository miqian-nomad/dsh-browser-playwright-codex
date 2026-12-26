import { test, before, after } from 'node:test'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { createServer, type Server } from 'node:http'
import { readFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { PlaywrightProvider } from '../src/provider.ts'
import type { PlaywrightConfig } from '../src/config.ts'
import { BrowserError } from '../src/errors.ts'
import type { BrowserNode } from '../src/types.ts'
import { getLoginSites, publishGates } from '../src/runtime-state.ts'

// 期望值按 legacy（兼容模式）的树写；隔离掉设置页的真实用户状态，避免假失败。
process.env.DSH_BROWSER_STATE_FILE = path.join(os.tmpdir(), 'dsh-browser-tests-state-provider.json')

const config: PlaywrightConfig = {
  launch: {
    channel: 'chrome',
    headless: true,
    persistent: false,
    profileDir: path.join(os.tmpdir(), 'dsh-browser-provider-profile'),
    viewport: { width: 1280, height: 800 },
    // 2026-10-06: was 2500. A cold windows-latest runner blew through it loading the *local*
    // fixture page (page.goto: Timeout 2500ms exceeded) and failed four tests that have nothing
    // to do with timeouts. No test asserts navigation-timeout behaviour, and the journeys below
    // carry their own deadlines, so this budget only needs to be realistic, not tight.
    navigationTimeoutMs: 15_000,
    ignoreHTTPSErrors: false,
  },
  idleTimeoutMs: 0,
  maxSessions: 4,
  snapshot: { engine: 'legacy', diff: false, maxNodes: 500, maxNameLength: 120, maxTextLength: 300 },
}

let server: Server
let base: string
let provider: PlaywrightProvider

before(async () => {
  // This file drives session.evaluate directly, which the session itself now
  // refuses unless a deployment turned the switch on (see
  // tests/gates-enforcement.test.ts for the other side of that). Publishing the
  // gates here is the same thing cordis.patch.yml does with allowEvaluate: true.
  publishGates({ allowEvaluate: true, allowCdp: true, diagnostics: true })
  server = createServer(async (req, res) => {
    if (req.url === '/a') {
      res.writeHead(200, { 'content-type': 'text/html' })
      res.end('<html><head><title>Page A</title></head><body><h1>Page A</h1><button>On A</button></body></html>')
      return
    }
    const body = await readFile(new URL('./fixtures/page.html', import.meta.url), 'utf8')
    res.writeHead(200, { 'content-type': 'text/html' })
    res.end(body)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  assert.ok(address !== null && typeof address === 'object')
  base = 'http://127.0.0.1:' + String(address.port)
  provider = new PlaywrightProvider(config)
})

after(async () => {
  await provider.dispose()
  await new Promise<void>((resolve, reject) => server.close((err) => (err === undefined ? resolve() : reject(err))))
})

test('snapshot captures roles, names, and refs and hides invisible nodes', async () => {
  const s = await provider.acquire('t-snapshot')
  const snap = await s.navigate(base + '/page.html', 'load')
  assert.equal(snap.title, 'Fixture Store')
  assert.ok(snap.totalRefs >= 5)
  const text = JSON.stringify(snap)
  assert.match(text, /heading/)
  assert.match(text, /Fixture Store/)
  assert.doesNotMatch(text, /invisible secret/)
  assert.ok(snap.nodes.some((node) => node.role === 'heading' && node.name === 'Fixture Store'))
})

test('click by ref updates the page and the next snapshot', async () => {
  const s = await provider.acquire('t-click')
  await s.navigate(base + '/page.html', 'load')
  const snap1 = await s.snapshot()
  const button = findRef(snap1.nodes, (node) => node.role === 'button' && node.name === 'Count clicks')
  assert.ok(button !== undefined, 'count button ref missing')
  const snap2 = await s.click(button)
  assert.match(JSON.stringify(snap2), /clicks: 1/)
})

test('fill, then click submit, carries the typed value', async () => {
  const s = await provider.acquire('t-fill')
  await s.navigate(base + '/page.html', 'load')
  const input = findRef((await s.snapshot()).nodes, (node) => node.role === 'textbox')
  assert.ok(input !== undefined)
  await s.fill(input, 'hello dsh')
  const submit = findRef((await s.snapshot()).nodes, (node) => node.role === 'button' && node.name === 'Go')
  assert.ok(submit !== undefined)
  const snap = await s.click(submit)
  assert.match(JSON.stringify(snap), /submitted: hello dsh/)
})

test('select fill picks the option label', async () => {
  const s = await provider.acquire('t-select')
  await s.navigate(base + '/page.html', 'load')
  const combo = findRef((await s.snapshot()).nodes, (node) => node.role === 'combobox')
  assert.ok(combo !== undefined)
  await s.fill(combo, 'Chinese')
  const snap = await s.snapshot({ interactiveOnly: true })
  assert.match(JSON.stringify(snap), /"selected":true/)
  assert.match(JSON.stringify(snap), /Chinese/)
})

test('checkbox click toggles the checked flag', async () => {
  const s = await provider.acquire('t-checkbox')
  await s.navigate(base + '/page.html', 'load')
  const box = findRef((await s.snapshot()).nodes, (node) => node.role === 'checkbox')
  assert.ok(box !== undefined)
  const after = await s.click(box)
  assert.match(JSON.stringify(after), /"checked":true/)
})

test('history back returns to the previous page', async () => {
  const s = await provider.acquire('t-history')
  await s.navigate(base + '/page.html', 'load')
  await s.navigate(base + '/a', 'load')
  assert.equal((await s.snapshot()).title, 'Page A')
  const back = await s.back()
  assert.equal(back.title, 'Fixture Store')
})

test('screenshot returns PNG bytes', async () => {
  const s = await provider.acquire('t-shot')
  await s.navigate(base + '/page.html', 'load')
  const shot = await s.screenshot({})
  assert.equal(shot.mime, 'image/png')
  assert.ok(shot.bytes.length > 100)
  assert.equal(shot.bytes[0], 0x89)
  assert.equal(shot.bytes[1], 0x50)
})

test('tabs: open, list, switch, close', async () => {
  const s = await provider.acquire('t-tabs')
  await s.navigate(base + '/page.html', 'load')
  await s.openTab(base + '/a', 'load')
  const tabs = await s.tabs()
  assert.equal(tabs.length, 2)
  assert.equal(tabs[1]?.title, 'Page A')
  const switched = await s.switchTab(0)
  assert.equal(switched.title, 'Fixture Store')
  await s.closeTab(1)
  assert.equal((await s.tabs()).length, 1)
})

test('pageData collects text, links, and inputs', async () => {
  const s = await provider.acquire('t-data')
  await s.navigate(base + '/page.html', 'load')
  const data = await s.pageData()
  const d = data as { text: string; links: { text: string }[]; inputs: { name: string }[] }
  assert.match(d.text, /Fixture Store/)
  assert.ok(d.links.some((link) => link.text === 'Page A'))
  assert.ok(d.inputs.some((input) => input.name === 'q'))
})

test('evaluate runs one expression and returns JSON', async () => {
  const s = await provider.acquire('t-eval')
  await s.navigate(base + '/page.html', 'load')
  assert.equal(await s.evaluate('document.title'), 'Fixture Store')
  assert.equal(await s.evaluate('document.querySelectorAll("li").length'), 3)
})

test('wait resolves within the bound', async () => {
  const s = await provider.acquire('t-wait')
  await s.navigate(base + '/page.html', 'load')
  const started = Date.now()
  await s.wait(60)
  assert.ok(Date.now() - started >= 50)
})

test('navigation policy rejects non-http URLs', async () => {
  const s = await provider.acquire('t-policy')
  await assert.rejects(
    s.navigate('file:///etc/hosts', 'load'),
    (err: unknown) => err instanceof BrowserError && err.code === 'URL_NOT_ALLOWED',
  )
})

test('invalid refs fail fast with REF_NOT_FOUND', async () => {
  const s = await provider.acquire('t-ref')
  await s.navigate(base + '/page.html', 'load')
  await assert.rejects(s.click('x42'), (err: unknown) => err instanceof BrowserError && err.code === 'REF_NOT_FOUND')
})

test('sessions are isolated per owner and disposal forgets the context', async () => {
  const a = await provider.acquire('t-iso-a')
  await a.navigate(base + '/page.html', 'load')
  const b = await provider.acquire('t-iso-b')
  assert.equal((await b.snapshot()).url, 'about:blank')
  await a.close()
  await assert.rejects(a.snapshot(), (err: unknown) => err instanceof BrowserError && err.code === 'SESSION_CLOSED')
  // A fresh acquire starts a new blank session.
  const a2 = await provider.acquire('t-iso-a')
  assert.equal((await a2.snapshot()).url, 'about:blank')
  await a2.close()
})

/** Depth-first search for the first node matching the predicate, returning its ref. */
function findRef(nodes: readonly BrowserNode[], match: (node: BrowserNode) => boolean): string | undefined {
  for (const node of nodes) {
    if (match(node) && node.ref !== undefined) return node.ref
    const found = findRef(node.children, match)
    if (found !== undefined) return found
  }
  return undefined
}

test('the click geometry pipeline itself delivers the click, not the fallback', async () => {
  // Regression (found 2026-10-05 while chasing Windows CI flakiness): every page-side
  // probe here is serialized into the browser, and a transpiler that keeps function
  // names — tsx/esbuild, through its `__name` helper — rewrote the probes' inner named
  // arrows into calls to a helper that only exists in the module scope. Every probe
  // therefore threw ReferenceError in the page, the error was swallowed, and every
  // click silently degraded to Playwright's actionability click with a 3s cap. That
  // cap is what the slower Windows runner exceeded, surfacing the geometry path's
  // (misleading) error instead. The landing note names which path ran, so this asserts
  // the pipeline itself rather than "a click happened".
  const s = await provider.acquire('t-geometry')
  await s.navigate(base + '/page.html', 'load')
  const button = findRef((await s.snapshot()).nodes, (node) => node.role === 'button' && node.name === 'Count clicks')
  assert.ok(button !== undefined, 'count button ref missing')
  const snap = await s.click(button)
  assert.match(
    String((snap as { landingNote?: string }).landingNote),
    /click delivered at/,
    'the geometry path must deliver the click; got: ' + String((snap as { landingNote?: string }).landingNote),
  )
  assert.doesNotMatch(
    String((snap as { landingNote?: string }).landingNote),
    /actionability click delivered/,
    'the click must not fall back to Playwright actionability; got: ' +
      String((snap as { landingNote?: string }).landingNote),
  )
  assert.match(JSON.stringify(snap), /clicks: 1/)
})

test('click by visible label reaches the element through the page-side probe', async () => {
  // The label probe is serialized into the page as well, so it obeys the same
  // self-containment rule as the geometry probe above — and until this test existed
  // nothing exercised it at all: a broken label probe only surfaced as
  // CLICK_TARGET_NOT_FOUND for a label that plainly exists on the page.
  const s = await provider.acquire('t-label')
  await s.navigate(base + '/page.html', 'load')
  const snap = await s.clickText('Count clicks')
  assert.match(
    String((snap as { landingNote?: string }).landingNote),
    /Count clicks/,
    'the landing note should name the clicked label; got: ' + String((snap as { landingNote?: string }).landingNote),
  )
  assert.match(JSON.stringify(snap), /clicks: 1/)
})

test('window mode: the user switch wins over the configured default', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-window-mode-'))
  const file = path.join(dir, 'state.json')
  const previous = process.env.DSH_BROWSER_STATE_FILE
  process.env.DSH_BROWSER_STATE_FILE = file
  try {
    fs.writeFileSync(file, JSON.stringify({ enabled: true, headless: false }))
    const headfulConfig = new PlaywrightProvider({ ...config, launch: { ...config.launch, headless: true } })
    assert.equal(headfulConfig.desiredHeadless(), false, 'the switch overrides launch.headless: true')

    fs.writeFileSync(file, JSON.stringify({ enabled: true }))
    assert.equal(headfulConfig.desiredHeadless(), true, 'no user choice: the configured default applies')
  } finally {
    if (previous === undefined) delete process.env.DSH_BROWSER_STATE_FILE
    else process.env.DSH_BROWSER_STATE_FILE = previous
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('快照路径也要认出"值像令牌"的 cookie（否则快照视图会少报登录）', async () => {
  // 2026-10-16 用真实导出文件核对时发现：provider 的快照路径直接把导出文件的行丢给
  // summarizeLoginSites，而导出文件里只有原始 value、没有 tokenLike —— 于是"值像令牌"这条信号
  // 永远为假，同一个文件在快照路径下报 12 个登录、在线路径报 86 个。
  /** Temp dirs created by tests in this file (they used to leak into %TEMP%). */
  const createdTempDirs: string[] = []
  after(() => {
    for (const dir of createdTempDirs) fs.rmSync(dir, { recursive: true, force: true })
  })

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-provider-state-'))
  createdTempDirs.push(dir)
  const stateFile = path.join(dir, 'dsh-storage-state.json')
  fs.writeFileSync(
    stateFile,
    JSON.stringify({
      cookies: [
        {
          name: 'sid',
          value: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.dBjftJeZ4CVPmB92K27uhbUJU1p1r_wW1gFWFOEjXk',
          domain: '.example.com',
          path: '/',
          expires: Math.floor(Date.now() / 1000) + 86400,
          httpOnly: true,
        },
      ],
      origins: [],
    }),
  )
  const provider = new PlaywrightProvider({
    ...config,
    launch: { ...config.launch, persistent: true, profileDir: dir },
  })
  const published = getLoginSites()
  assert.ok(published !== undefined, 'provider 构造时就该发布一份（来自导出文件）')
  const site = published.sites.find((s) => s.domain === 'example.com')
  assert.ok(site !== undefined)
  assert.equal(site.tokenLike, 1, '快照路径必须从 value 算出 tokenLike')
  assert.equal(site.likely, true, 'httpOnly + 令牌形状 → 推测登录')
  provider.dispose?.()
})

test('快照里的 localStorage origins 不能当「访问过的域」：别把真正的登录域筛没了', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-provider-origins-'))
  try {
    const stateFile = path.join(dir, 'dsh-storage-state.json')
    const expires = Math.floor(Date.now() / 1000) + 86400
    const token = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.dBjftJeZ4CVPmB92K27uhbUJU1p1r_wW1gFWFOEjXk'
    fs.writeFileSync(
      stateFile,
      JSON.stringify({
        cookies: [
          { name: 'sid', value: token, domain: '.example.com', path: '/', expires, httpOnly: true },
          { name: 'sid', value: token, domain: '.other.example', path: '/', expires, httpOnly: true },
        ],
        // 只写过一个 localStorage origin，但 cookie 里有两个登录域。
        origins: [{ origin: 'http://one.example', localStorage: [] }],
      }),
    )
    const p = new PlaywrightProvider({ ...config, launch: { ...config.launch, persistent: true, profileDir: dir } })
    const published = getLoginSites()
    assert.ok(published !== undefined, 'provider 构造时从导出文件发布一份')
    assert.equal(published.attribution, 'unfiltered', 'localStorage origins 不是访问历史，不能声称第一方过滤')
    assert.deepEqual(
      published.sites.map((s) => s.domain).sort(),
      ['example.com', 'other.example'],
      '不能因为 origins 里只有 one.example，就把两个登录域当第三方筛掉',
    )
    p.dispose?.()
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
