/**
 * `scripts/coverage.mjs` 的"读不到就说读不到"守卫（2026-11-28，第二轮评审）。
 *
 * 这条测试守的是一个**真实存在过的坏结果**：脚本只兜了"子进程没起来"，报告解析为空时照样
 * 往下走，于是打印出「src/ 模块总数 47，本次被测试加载 0」加一整排 0 覆盖 —— 把"我读不懂
 * 这个输出"说成"你一条都没覆盖"，比不报更坏（读的人会去补根本不缺的测试）。
 *
 * 为什么用静态守卫而不是真跑一遍：跑整套覆盖率要 40 秒上下，而且要在测试里去喂一份假报告
 * 就得给脚本开一个外部注入点 —— 那种注入点正是 preflight 那边刚被判过死刑的东西
 * （见 preflight-suite.test.ts 的 "has no bypass"）。所以这里守脚本的形状与顺序。
 * @module dsh-browser-playwright-codex/tests/coverage-report
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const script = readFileSync(new URL('../scripts/coverage.mjs', import.meta.url), 'utf8')

test('coverage refuses to print an all-zero table when nothing was parsed', () => {
  const guard = script.indexOf('reported.size === 0')
  assert.ok(guard > 0, 'coverage.mjs must guard the "ran but parsed nothing" case')

  // 顺序守卫：先退出，再谈打印。守卫如果排在打印之后，等于报完假 0 才想起来。
  const table = script.indexOf('0 覆盖（从来没有被任何测试加载）')
  assert.ok(table > guard, 'the guard must run before the "uncovered" table is printed')

  const between = script.slice(guard, table)
  assert.match(between, /process\.exit\(2\)/, 'the guard must exit 2 (unreadable is not "no coverage")')
  assert.match(between, /console\.error/, 'the guard must say why, on stderr')
})

test('the guard tells "report shape changed" apart from "no report at all"', () => {
  // 两种情况原因不同、修法不同，报同一句话等于没说。
  assert.ok(script.includes('start of coverage report'), 'must look for the coverage report header')
  assert.match(script, /解析器跟不上/, 'must name the parser-drift case')
  assert.match(script, /连覆盖率报告都没有/, 'must name the missing-report case')
})

test('the documented exit codes match the code', () => {
  // 头注释原来写着"退出码恒为 0"，加了 2 之后那句话就是假的 —— 文档跟着代码走。
  assert.ok(!/退出码恒为 0/.test(script), 'the "always exits 0" claim must be gone')
  assert.match(script, /2 = /, 'the header must document exit 2')
})
