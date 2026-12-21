#!/usr/bin/env node
/**
 * dsh-browser-verify — 一条命令跑完 dsh-browser-playwright-codex 的快照取名/折叠与
 * click/hover 两种定位模式的回归。改任何取名规则或工具说明后必须跑通它。
 *
 * 跑法（包内即自包含，无需 _deps）:
 *   node scripts/dsh-browser-verify.mjs [--live]
 *   --live  额外在 news.baidu.com 上采样真实页面的统计（会联网）
 * 退出码 0 = 全绿；1 = 有失败项。
 *
 * 期望值不写死在这里：工具面从 src/contract.ts 推导，所以新增或调整工具时
 * 只有 contract.ts 需要改，这份脚本不会因为"数字过期"而假报警。
 *
 * 读 lib/，但**必须先 build**：npm run verify 会先跑 npm run build，直接
 * node scripts/... 跑则会撞上最后一组检查（lib/ 不旧于 src/）。
 * npm 安装形态没有 src/（files 里不含它）：最后一组自动**跳过并说明**，不算失败，
 * 所以从 npm 装上之后这条命令照样能跑通 —— README 的「装到即可跑」必须是真的。
 *
 * 为什么不像测试那样用 tsx 直读 src/：tsx（esbuild keepNames）会把传给
 * page.evaluate 的函数包成 __name(...)，而页面里没有这个符号 ——
 * "ReferenceError: __name is not defined"，悬停/文字定位这类页面侧函数会全部
 * 失效。lib/ 是编译产物，没有这层包裹，也正好是宿主真正加载的东西。
 */
import http from 'node:http'
import { existsSync, readdirSync, statSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { PlaywrightProvider } from '../lib/provider.js'
import { Config as ConfigSchema } from '../lib/config.js'
import { renderSnapshot } from '../lib/snapshot-render.js'
import { getEffectiveEngine, publishGates, setSnapshotEngine } from '../lib/runtime-state.js'

// 验收必须只看代码，不看这台机器上用户的选择。
// 设置页的「页面识别方式」存在 ~/.dsh/dsh-browser-playwright.state.json，运行时状态层
// 允许用 DSH_BROWSER_STATE_FILE 把它指向别处（src/runtime-state.ts 里为测试留的开关）。
// 指向一个不存在的文件 = engine 回到配置默认值 legacy，本脚本的期望值就是按它写的。
// 不隔离的话：用户把开关拨到「智能模式」，这份验收就会假失败（2026-10-01 实测）。
// 注意 [1]–[7] 因此都跑在兼容模式下；智能模式由 [8] 显式切过去跑（隔离状态文件里切，
// 不碰用户的真实选择）。
process.env.DSH_BROWSER_STATE_FILE = path.join(os.tmpdir(), 'dsh-browser-verify-state-isolated.json')

let pass = 0
let skipped = 0
const failures = []
function check(name, ok, detail) {
  if (ok) {
    pass += 1
    console.log('  ok   ' + name)
  } else {
    failures.push(name)
    console.log('  FAIL ' + name + (detail ? ' :: ' + detail : ''))
  }
}
function has(tree, fragment) {
  return tree.indexOf(fragment) !== -1
}
function lineAfter(tree, fragment) {
  const lines = tree.split('\n')
  const i = lines.findIndex((l) => l.includes(fragment))
  return i >= 0 ? lines[i + 1] || '' : '(not found)'
}

const HTML = `<!doctype html><html><head><meta charset="utf-8"><title>v</title></head><body>
<h1>verify</h1>
<a href="/1"><span>折叠链接</span></a>
<a href="/2"><div><span>多层折叠</span></div></a>
<a href="/3"><h3>标题链接</h3></a>
<button value="v">按钮文字</button>
<input type="button" value="输入按钮">
<select><option>甲</option><option selected>乙</option></select>
<a href="/4"><img src="x.png" alt="图标链接"></a>
<a href="/5"><img src="x.png" alt="图标"><span>图文链接</span></a>
<a href="/6">尾<span>前</span></a>
<button><span>多段</span><span>按钮</span></button>
<a href="/7"><span aria-hidden="true">装饰</span><span>真名</span></a>
<table><tr><td>单元格</td></tr></table>
<button id="reveal">显示详情</button>
<button id="closebtn" aria-label="关闭弹层"><span>×</span></button>
<div id="detail" style="display:none">详情 <a href="/d">详情链接</a></div>
<span id="settings">设置</span>
<div id="panel" style="display:none"><a href="/a">菜单甲</a><a href="/b">菜单乙</a></div>
<div id="contentsWrap" style="display:contents"><a href="/dc">内容链接</a></div>
<span class="dup">重复项</span><span class="dup">重复项</span>
<button id="del">删除记录</button><div id="row">记录存在</div>
<button id="ask">弹提示</button>
<script>
document.getElementById('settings').addEventListener('mouseenter', () => { document.getElementById('panel').style.display = 'block'; });
document.getElementById('settings').addEventListener('mouseleave', () => { document.getElementById('panel').style.display = 'none'; });
document.getElementById('reveal').addEventListener('click', () => {
  document.getElementById('detail').style.display = 'block';
  document.getElementById('reveal').textContent = '详情已显示';
});
document.getElementById('closebtn').addEventListener('click', () => { document.title = 'closed'; });
document.getElementById('del').addEventListener('click', () => {
  if (window.confirm('确定删除这条记录吗？')) { document.getElementById('row').style.display = 'none'; }
});
document.getElementById('ask').addEventListener('click', () => { window.alert('操作成功'); });
</script></body></html>`

// [8] 用的页面：故意在输入框与按钮之前排两个「可交互但不可见」的元素。
// 这正是旧版智能模式会整体错位的形态：DOM 侧按文档顺序给每一个可交互元素编号
// （含隐藏的），aria 树里只有可见节点，于是后面每个 ref 都错位一格 ——
// 实测 2026-10-02 在 dsh-plugin.market 上就是这样把「输入框」指成了一个 0×0 的隐藏链接。
const ARIA_HTML = `<!doctype html><html><head><meta charset="utf-8"><title>v</title></head><body>
<h1>aria</h1>
<button id="evil" style="display:none" onclick="document.title='HIDDEN-WRONG'">隐藏按钮</button>
<a href="#x" hidden>隐藏链接</a>
<span id="settings2">设置</span>
<label for="field">昵称</label>
<input id="field" placeholder="在这里输入">
<button id="ok">ARIA 提交</button>
<p id="res">(未点)</p>
<script>
document.getElementById('ok').addEventListener('click', () => {
  document.getElementById('res').textContent = 'ARIA-CLICK-OK';
});
</script></body></html>`

const server = http.createServer((req, res) => {
  res.setHeader('content-type', 'text/html; charset=utf-8')
  res.end(req.url && req.url.startsWith('/aria') ? ARIA_HTML : HTML)
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const URL_ = 'http://127.0.0.1:' + server.address().port + '/'
const ARIA_URL_ = URL_ + 'aria'
const provider = new PlaywrightProvider(
  ConfigSchema({ launch: { headless: true, persistent: false, navigationTimeoutMs: 20000 }, idleTimeoutMs: 0 }),
)
const session = await provider.acquire('verify')

// ---------------------------------------------------------------------------
// [0] 门禁在代码层也成立（2026-10-26 之前的漏洞：开关只在工具层挡）
// ---------------------------------------------------------------------------
// 本脚本不经过工具层，直接调 session —— 正是当初绕过门禁的那条路。默认（没发布门禁）
// 必须拒绝；确认之后再把门禁打开，好让后面的用例能读页面状态。
console.log('[0] 门禁：没开门禁时代码层也拒绝')
let evaluateGate = ''
try {
  await session.evaluate('1 + 1')
} catch (e) {
  evaluateGate = e.code
}
check('evaluate 未开门禁时报 EVALUATE_DISABLED', evaluateGate === 'EVALUATE_DISABLED', evaluateGate)
let cdpGate = ''
try {
  await session.cdp('DOM.getDocument', { depth: 1 })
} catch (e) {
  cdpGate = e.code
}
check('cdp 未开门禁时报 CDP_DISABLED', cdpGate === 'CDP_DISABLED', cdpGate)
publishGates({ allowEvaluate: true, allowCdp: true, diagnostics: true })
let cdpDenied = ''
try {
  // 门禁打开也仍然要过白名单：Runtime.evaluate 是任意页面 JS，永远不在名单里。
  await session.cdp('Runtime.evaluate', { expression: 'document.cookie', returnByValue: true })
} catch (e) {
  cdpDenied = e.code
}
check('开门禁后 Runtime.evaluate 仍报 CDP_DENIED', cdpDenied === 'CDP_DENIED', cdpDenied)

console.log('[1] 快照取名与折叠')
const s0 = await session.navigate(URL_, 'load')
const tree = renderSnapshot(s0)
check(
  '折叠直接子节点 (a>span)',
  has(tree, 'link "折叠链接" [ref=') && !lineAfter(tree, 'link "折叠链接"').includes('折叠链接'),
)
check('折叠多层包裹 (a>div>span)', has(tree, 'link "多层折叠" [ref=') && !has(tree, 'generic "多层折叠"'))
check('标题链接折叠 (有意取舍)', has(tree, 'link "标题链接" [ref=') && !has(tree, 'heading "标题链接"'))
check('<button> 取文字不取 value', has(tree, 'button "按钮文字" [ref=') && !has(tree, 'button "v" [ref='))
check('<input type=button> 取 value', has(tree, 'button "输入按钮" [ref='))
check('<select> 显示当前选项', has(tree, 'combobox "乙" [ref=') && has(tree, 'option "甲" [ref='))
check('纯图标链接折叠 img', has(tree, 'link "图标链接" [ref=') && !has(tree, 'img "图标链接"'))
check('图文链接保留 img', has(tree, 'link "图文链接" [ref=') && has(tree, 'img "图标"'))
check('自身+子孙文字合并', has(tree, 'link "尾 前" [ref='))
check('多段文字折叠干净', has(tree, 'button "多段 按钮" [ref=') && !has(tree, 'generic "多段"'))
check('aria-hidden 子文字被跳过', has(tree, 'link "真名" [ref=') && !has(tree, '装饰'))
check('表格行不从单元格取名', has(tree, 'row [ref=') && has(tree, 'cell "单元格"'))
check('display:contents 容器继续下钻（0×0 不得剪掉子树）', has(tree, 'link "内容链接" [ref='))

console.log('[2] 悬停：ref 模式 / text 模式 / 错误路径')
const settingsRef = (function find(ns) {
  for (const n of ns) {
    if (n.ref && n.name === '设置') return n.ref
    const h = find(n.children || [])
    if (h) return h
  }
})(s0.nodes)
check('「设置」确实没有 ref', settingsRef === undefined)
const h1 = await session.hoverText('设置')
check('text 模式悬停成功且指出目标', has(h1.landingNote || '', '设置') && /\+\d+/.test(h1.landingNote || ''))
function treeHas(nodes, name) {
  return (nodes || []).some((n) => n.name === name || treeHas(n.children, name))
}
check('悬停揭示出菜单项', treeHas(h1.nodes, '菜单甲'))
const h2 = await session.hoverText('重复项')
check('同名时提示 FIRST of N', has(h2.landingNote || '', 'FIRST of 2'))
let hoverErr = ''
try {
  await session.hoverText('不存在的标签')
} catch (e) {
  hoverErr = e.code
}
check('找不到时报 HOVER_TARGET_NOT_FOUND', hoverErr === 'HOVER_TARGET_NOT_FOUND')

console.log('[3] 点击：ref 模式 / text 模式 / 错误路径')
const revealRef = (function find(ns) {
  for (const n of ns) {
    if (n.ref && n.name === '显示详情') return n.ref
    const h = find(n.children || [])
    if (h) return h
  }
})(s0.nodes)
const c1 = await session.clickText('显示详情')
check('text 模式点击让页面真的变', (c1.totalRefs || 0) > (s0.totalRefs || 0) && has(renderSnapshot(c1), '详情已显示'))
const c2 = await session.click(revealRef)
check('ref 模式仍可用', has(renderSnapshot(c2), '[ref='))
const c3 = await session.clickText('重复项')
check('同名点击提示 FIRST of 2', has(c3.landingNote || '', 'FIRST of 2'))
let clickErr = ''
try {
  await session.clickText('不存在的按钮')
} catch (e) {
  clickErr = e.code
}
check('找不到时报 CLICK_TARGET_NOT_FOUND', clickErr === 'CLICK_TARGET_NOT_FOUND')
let ariaNote = ''
let ariaHit = false
try {
  ariaNote = (await session.clickText('关闭弹层')).landingNote || ''
  ariaHit = true
} catch (e) {
  ariaNote = 'ERR ' + String(e.message || e)
}
const ariaEffect = await session.evaluate('document.title')
check(
  'text 模式能按 aria-label 命中（且真的点到了）',
  ariaHit && ariaEffect === 'closed',
  ariaNote.slice(0, 90) + ' | title=' + ariaEffect,
)

const leftover = await session.evaluate("document.querySelectorAll('[data-dsh-label-target]').length")
check('页面无 label 残留', leftover === 0)

console.log('[4] 原生弹窗：挂起 + 独立工具回应')
const findRef = (ns, name) => {
  for (const n of ns) {
    if (n.ref && n.name === name) return n.ref
    const h = findRef(n.children || [], name)
    if (h) return h
  }
  return undefined
}
const rowDisplay = () => session.evaluate("getComputedStyle(document.getElementById('row')).display")

// a) 没有待处理弹窗时，回应必须被拒
let noDlgErr = ''
try {
  await session.resolveDialog(true)
} catch (e) {
  noDlgErr = e.code || String(e.message).slice(0, 40)
}
check('没有待处理弹窗时拒绝回应（NO_DIALOG）', noDlgErr === 'NO_DIALOG', noDlgErr)

// b) 触发弹窗：动作不卡死，弹窗如实上报为待处理，且还没人决定
const sDel = await session.snapshot({})
const delRef = findRef(sDel.nodes, '删除记录')
const t0 = Date.now()
const pendSnap = await session.click(delRef)
const elapsed = Date.now() - t0
const pendNote = pendSnap.dialogNote || ''
check('触发弹窗的动作不卡死（<3s）', elapsed < 3000, elapsed + 'ms')
check(
  '弹窗如实上报为待处理',
  /confirm/i.test(pendNote) && /PENDING/i.test(pendNote) && pendNote.includes('确定删除这条记录吗'),
  pendNote.slice(0, 120),
)
// 注意：弹窗挂起期间页面被阻塞，这里**不能**去碰页面（rowDisplay 会卡死）。
// "还没人决定"改在取消之后验证：记录仍在即证明期间没有发生任何接受。

// c) 挂起期间取快照必须立刻返回（不能去碰被阻塞的页面）
const tBlock = Date.now()
const blockedSnap = await session.snapshot({})
const t1ms = Date.now() - tBlock
check('挂起期间快照立刻返回（<2s）', t1ms < 2000, t1ms + 'ms')
check(
  '挂起期间的快照也提示待处理',
  /PENDING/i.test(blockedSnap.dialogNote || ''),
  (blockedSnap.dialogNote || '').slice(0, 90),
)

// d) 取消 → 页面解锁，动作未执行
const disSnap = await session.resolveDialog(false)
check('取消后写明 DISMISSED', /DISMISSED/.test(disSnap.landingNote || ''), (disSnap.landingNote || '').slice(0, 110))
check('取消后记录还在', (await rowDisplay()) !== 'none')
const afterDismiss = await session.snapshot({})
check('取消后页面解锁（快照可用）', (afterDismiss.totalRefs || 0) > 0)

// F1~F4：红队发现的三类「卡死 / 绕过守门」，逐条固化成用例
const withTimeout = (p, ms, tag) =>
  Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('TIMEOUT ' + tag)), ms))])
let ct1 = null
try {
  ct1 = await withTimeout(session.clickText('删除记录'), 6000, 'clickText')
} catch (e) {
  ct1 = { dialogNote: 'ERR ' + String(e.message || e).slice(0, 40) }
}
check('F1 clickText 自己触发弹窗时不卡死', !/TIMEOUT/.test(ct1.dialogNote || ''), (ct1.dialogNote || '').slice(0, 90))
await session.resolveDialog(false).catch(() => {})

const sF = await session.snapshot({})
await session.click(findRef(sF.nodes, '删除记录'))
let swRes = ''
try {
  await withTimeout(session.switchTab(0), 5000, 'switchTab')
  swRes = 'no-throw'
} catch (e) {
  swRes = e.code || String(e.message).slice(0, 24)
}
check('F2 挂起时 switchTab 被拒而不是卡死', swRes === 'DIALOG_PENDING', swRes)
let otRes = ''
try {
  await withTimeout(session.openTab(URL_, 'load'), 5000, 'openTab')
  otRes = 'no-throw'
} catch (e) {
  otRes = e.code || String(e.message).slice(0, 24)
}
check('F3 挂起时 openTab 被拒而不是卡死', otRes === 'DIALOG_PENDING', otRes)
let ctbRes = ''
try {
  await withTimeout(session.closeTab(0), 5000, 'closeTab')
  ctbRes = 'no-throw'
} catch (e) {
  ctbRes = e.code || String(e.message).slice(0, 24)
}
check('F4 挂起时 closeTab 被拒（不得隐式取消）', ctbRes === 'DIALOG_PENDING', ctbRes)
check('F4 之后弹窗仍然挂起（没被偷偷取消）', /PENDING/.test((await session.snapshot({})).dialogNote || ''))
await session.resolveDialog(false)

// e) 再弹一次 → 接受 → 动作真的执行
const sDel2 = await session.snapshot({})
await session.click(findRef(sDel2.nodes, '删除记录'))
const accSnap = await session.resolveDialog(true)
check('接受后写明 ACCEPTED', /ACCEPTED/.test(accSnap.landingNote || ''), (accSnap.landingNote || '').slice(0, 110))
check('接受后动作真的执行了（记录被删）', (await rowDisplay()) === 'none')

// f) alert 同样挂起、同样要独立回应
const sAsk = await session.snapshot({})
await session.click(findRef(sAsk.nodes, '弹提示'))
const askSnap = await session.snapshot({})
check(
  'alert 同样挂起上报',
  /alert/i.test(askSnap.dialogNote || '') && /PENDING/i.test(askSnap.dialogNote || ''),
  (askSnap.dialogNote || '').slice(0, 90),
)
await session.resolveDialog(true)
check('alert 回应后页面解锁', ((await session.snapshot({})).totalRefs || 0) > 0)

// F7：畸形信号不得遗弃 promise（旧实现会 unhandledRejection 崩宿主 / 卡死）
const sSig = await session.snapshot({})
let sig7 = 'ok'
try {
  await withTimeout(session.click(findRef(sSig.nodes, '删除记录'), true), 6000, 'bogusSignal')
} catch (e) {
  sig7 = 'ERR ' + String(e.message).slice(0, 30)
}
check('F7 畸形信号不卡死也不崩', sig7 === 'ok', sig7)
await session.resolveDialog(false).catch(() => {})

// F6：persistent 模式下多个会话共享同一页，别人的挂起弹窗不得被接管
const fakePage = {}
provider.pendingDialogs.set(fakePage, { dialog: null, type: 'confirm', message: 'x', owner: 'owner-A' })
check('F6 别的 owner 拿不到别人的挂起弹窗', provider.takePendingDialog(fakePage, 'owner-B') === undefined)
check('F6 本人 owner 可以拿到', (provider.takePendingDialog(fakePage, 'owner-A') || {}).owner === 'owner-A')
provider.pendingDialogs.delete(fakePage)

console.log('[5] 工具面：新增 browser_dialog，删除 acceptDialog')
const toolMod = await import('../lib/tool.js')
const contractMod = await import('../lib/contract.js')
const reg = []
const toolConfig = toolMod.Config({})
// The plugin checks its own surface against contract.ts at load time, so the
// fake registry has to answer getAll() the way the real 0.3 registry does.
toolMod.apply(
  {
    browser: { acquire: async () => ({}) },
    get: () => undefined,
    tools: { register: (t) => reg.push(t), getAll: () => reg },
  },
  toolConfig,
)
const expectedTools = contractMod.registeredToolNames(toolConfig.toolPrefix, {
  allowEvaluate: toolConfig.allowEvaluate,
  allowCdp: toolConfig.allowCdp,
  extractConfigured: toolConfig.extract?.provider !== undefined && toolConfig.extract?.model !== undefined,
  registerDisabledTools: toolConfig.registerDisabledTools,
})
const byName = (n) => reg.find((t) => t.name === n)
// apply() 会把有效门禁刷成这份配置里的值（这里出厂默认是关），而下面的用例直接调
// session 而不是走工具层，所以再打开一次。
publishGates({ allowEvaluate: true, allowCdp: true, diagnostics: true })
check('存在 browser_dialog', byName('browser_dialog') !== undefined)
check(
  'browser_dialog 有 accept 参数',
  !!byName('browser_dialog') && !!(byName('browser_dialog').parameters.properties || {}).accept,
)
check(
  'browser_click 不再有 acceptDialog',
  !!byName('browser_click') && !('acceptDialog' in (byName('browser_click').parameters.properties || {})),
)
check(
  '工具面与 contract 一致（' + expectedTools.length + ' 个）',
  reg.length === expectedTools.length && expectedTools.every((n) => byName(n) !== undefined),
  'count=' + reg.length + ' expected=' + expectedTools.length,
)

const t1 = await session.tabs()
check(
  'tabs 每项带 active 且只有一个 true',
  t1.every((t) => typeof t.active === 'boolean') && t1.filter((t) => t.active).length === 1,
)
const activeBefore = (t1.find((t) => t.active) || {}).index
await session.openTab(URL_ + '?second', 'load')
const t2 = await session.tabs()
const activeNow = (t2.find((t) => t.active) || {}).index
check(
  '新开的标签页成为 active',
  t2.length === t1.length + 1 && activeNow === t2.length - 1 && activeNow !== activeBefore,
)

if (process.argv.includes('--live')) {
  console.log('[7] 真实页面采样 (news.baidu.com)')
  try {
    const live = await session.navigate('https://news.baidu.com/', 'load')
    const t = renderSnapshot(await session.snapshot({}))
    const unnamed = t
      .split('\n')
      .filter((l) =>
        /^- (link|button|menuitem|tab|combobox|textbox|checkbox|radio|switch|option|slider|spinbutton) \[ref=/.test(
          l.trim(),
        ),
      ).length
    console.log('  info refs=' + live.totalRefs + ' chars=' + t.length + ' unnamedActionable=' + unnamed)
    check('真实页可快照', live.totalRefs > 0)
  } catch (e) {
    console.log('  info 联网采样失败: ' + String(e.message || e).slice(0, 120))
  }
}

console.log('[6] CDP：绑定调用真的能发出命令')
// 这条用例是回归闸门：CDPSession.send 是原型方法，一旦被解绑成裸函数，
// 整条 CDP 链路会以 "Cannot read properties of undefined (reading '_channel')" 失败。
const cdpReply = await session
  .cdp('DOM.getDocument', { depth: 1 }, undefined)
  .then((reply) => (reply === null || typeof reply !== 'object' ? null : reply.root))
  .catch(() => null)
check('session.cdp 允许的方法可用（绑定调用）', cdpReply !== null && cdpReply.nodeName === '#document')

// ---------------------------------------------------------------------------
// [8] 智能模式（aria 引擎）端到端：ref 必须指回它命名的那个元素
// ---------------------------------------------------------------------------
// 上面 [1]–[7] 全跑在兼容模式下（隔离状态文件 + engine 默认 legacy）。这一段把开关
// 切到 aria，检查的是 2026-10-02 修掉的那个真 bug：ref 可能「名字对一个元素、解析到
// 另一个元素」。运行时状态层每次取快照都重读开关，所以这里切完立刻生效；
// 状态文件是隔离的临时文件，不碰用户真实的选择。
console.log('[8] 智能模式（aria 引擎）端到端')
setSnapshotEngine('aria')
check('运行时开关可切到 aria', getEffectiveEngine() === 'aria', getEffectiveEngine())

const ariaSnap = await session.navigate(ARIA_URL_, 'load')
const ariaTree = renderSnapshot(ariaSnap)
// engineNote 只在「读不出来、退回兼容模式」时出现：它缺席 + 树里有 textbox，
// 才说明这一步真的走了智能模式，而不是悄悄回退（回退现在会明说，见 snapshotValue）。
check(
  '智能模式读得出来（未回退，且明说规则未触发）',
  ariaSnap.engineNote === undefined && has(ariaTree, 'textbox'),
  ariaSnap.engineNote ?? ariaTree.slice(0, 160),
)
const ariaBtnLine = ariaTree.split('\n').find((l) => l.includes('button "ARIA 提交"'))
const ariaBtnRef = ariaBtnLine === undefined ? null : ((ariaBtnLine.match(/ref=([^\]\s]+)/) ?? [])[1] ?? null)
check('树里能找到「ARIA 提交」的 ref', ariaBtnRef !== null, ariaBtnLine ?? '(no line)')
if (ariaBtnRef !== null) {
  const afterClick = renderSnapshot(await session.click(ariaBtnRef, undefined))
  check('按 ref 点击命中它命名的那个元素', has(afterClick, 'ARIA-CLICK-OK'), afterClick.slice(0, 200))
  // 排在它前面的隐藏按钮如果被「按位置」错配走这个 ref，就会触发它的处理函数。
  check('没有把点击落到排在前面的隐藏元素上', !has(afterClick, 'HIDDEN-WRONG'))
}
setSnapshotEngine('legacy')

await provider.dispose()
server.close()

// [7] lib/ 是宿主真正加载的产物：源码改完没 build，跑绿了也是白跑。
// npm 包里没有 src/（package.json 的 files 只收 lib/），安装形态下这一组无从比较：
// 跳过并说明原因，不记失败、不影响退出码 —— 否则装上 npm 包之后这条命令必崩，
// 与 README/CHANGELOG 的「装到即可跑」直接矛盾。
console.log('[7] lib/ 与 src/ 同步（宿主加载 lib/）')
if (!existsSync(new URL('../src', import.meta.url))) {
  skipped += 1
  console.log('  （跳过）没有 src/：这是 npm 安装形态')
} else {
  const stale = []
  for (const file of readdirSync(new URL('../src', import.meta.url))) {
    if (!file.endsWith('.ts') || file.endsWith('.d.ts')) continue
    const src = statSync(new URL('../src/' + file, import.meta.url)).mtimeMs
    const built = statSync(new URL('../lib/' + file.replace(/\.ts$/, '.js'), import.meta.url), {
      throwIfNoEntry: false,
    })
    if (built === undefined || built.mtimeMs < src) stale.push(file.replace(/\.ts$/, '.js'))
  }
  check('lib/ 不旧于 src/（旧了就先 npm run build）', stale.length === 0, stale.join(', '))
}

console.log('')
const skipNote = skipped > 0 ? '，跳过 ' + skipped + ' 项' : ''
console.log(
  failures.length === 0
    ? '全部通过 (' + pass + ' 项' + skipNote + ')'
    : '失败 ' + failures.length + ' 项 / 共 ' + (pass + failures.length) + ' 项: ' + failures.join(', '),
)
process.exit(failures.length === 0 ? 0 : 1)
