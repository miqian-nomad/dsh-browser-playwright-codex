import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { projectToolSchema } from '@deepseek-ai/dsh-tools'
import BrowserRuntime from '../src/service.ts'
import { PlaywrightProvider } from '../src/provider.ts'
import type { PlaywrightConfig } from '../src/config.ts'
import * as browserTool from '../src/tool.ts'
import type { ToolConfig } from '../src/tool.ts'
import { registeredToolNames, toolNames, type ToolSurfaceConfig } from '../src/contract.ts'
import { mountToolHarness } from './helpers/tool-harness.ts'

// 隔离设置页的真实用户状态：这套用例的期望值按 legacy（兼容模式）的树写。
process.env.DSH_BROWSER_STATE_FILE = path.join(os.tmpdir(), 'dsh-browser-tests-state-tool-schema.json')

const pwConfig: PlaywrightConfig = {
  launch: {
    channel: 'chrome',
    headless: true,
    persistent: false,
    profileDir: 'unused-schema-profile',
    viewport: { width: 1280, height: 800 },
    navigationTimeoutMs: 5000,
    ignoreHTTPSErrors: false,
  },
  idleTimeoutMs: 0,
  maxSessions: 2,
  snapshot: { engine: 'legacy', diff: false, maxNodes: 200, maxNameLength: 120, maxTextLength: 300 },
}

/** The shipped defaults: evaluate and cdp off, extract unconfigured. */
const defaultSurface: ToolSurfaceConfig = {
  allowEvaluate: false,
  allowCdp: false,
  extractConfigured: false,
  diagnostics: false,
  registerDisabledTools: false,
}

const toolConfig: ToolConfig = {
  toolPrefix: 'browser_',
  allowEvaluate: false,
  allowCdp: false,
  diagnostics: false,
  registerDisabledTools: false,
  maxWaitMs: 60000,
  interactiveOnlyDefault: false,
}

/** Assemble one context with the tool family applied and return the wire names. */
async function assemble(config: ToolConfig): Promise<{ root: Context; names: string[] }> {
  const root = new Context()
  await mountToolHarness(root)
  await root.plugin(BrowserRuntime)
  root.browser.registerProvider(new PlaywrightProvider(pwConfig))
  browserTool.apply(root, config)
  const names = wireSchemas(root)
    .map((schema) => schema.name)
    .filter((name) => name.startsWith(config.toolPrefix))
    .sort()
  return { root, names }
}

/** Project the live definitions the way the model-facing wire sees them. */
function wireSchemas(root: Context) {
  return root.tools.getAll().map((tool) => projectToolSchema(tool, true))
}

test('the registered surface matches the contract exactly, in both directions', async () => {
  const { names } = await assemble(toolConfig)
  const expected = registeredToolNames('browser_', defaultSurface).sort()
  // deepEqual, not "contains": a tool the code registers but contract.ts does
  // not list (or vice versa) must fail here, because the tool list is both the
  // model-visible API and the resident prompt cost.
  assert.deepEqual(names, expected)
  // Guard against a contract that has quietly shrunk: every suffix stays known.
  assert.ok(expected.every((name) => toolNames('browser_').includes(name)))
})

test('a disabled capability is not shipped: gated tools stay out of the prompt', async () => {
  const { names } = await assemble(toolConfig)
  for (const gated of ['browser_evaluate', 'browser_cdp', 'browser_extract']) {
    assert.ok(!names.includes(gated), `${gated} must not register while its capability is off`)
  }
  // The always-on surface is unchanged: the batch that costs prompt tokens is
  // bounded by contract.ts, which is what measure-prompt-cost.mjs verifies.
  assert.ok(names.includes('browser_navigate'))
  assert.ok(names.includes('browser_dialog'))
})

test('enabling a capability brings its tool back', async () => {
  const { names } = await assemble({ ...toolConfig, allowEvaluate: true, allowCdp: true })
  assert.ok(names.includes('browser_evaluate'))
  assert.ok(names.includes('browser_cdp'))
  assert.ok(!names.includes('browser_extract'), 'extract needs provider and model, not a boolean')
})

test('registerDisabledTools restores the full discoverable surface', async () => {
  const { names } = await assemble({ ...toolConfig, registerDisabledTools: true })
  assert.deepEqual(names, toolNames('browser_').sort())
})

test('spot-check the wire projection of one schema', async () => {
  const { root } = await assemble(toolConfig)
  const navigate = wireSchemas(root).find((schema) => schema.name === 'browser_navigate')
  assert.ok(navigate !== undefined)
  assert.match(navigate.description, /navigate/i)
  const params = navigate.parameters as { properties: Record<string, unknown>; required: string[] }
  assert.deepEqual(params.required, ['url'])
  assert.ok('waitFor' in params.properties)
})

test('browser_fill takes its value under either spelling, and says so in the schema', async () => {
  const { root } = await assemble(toolConfig)
  const fill = wireSchemas(root).find((schema) => schema.name === 'browser_fill')
  assert.ok(fill !== undefined)
  const params = fill.parameters as {
    properties: Record<string, { description?: string }>
    required: string[]
  }
  // `ref` is the only hard requirement: the value may arrive as `text` or as its alias `value`.
  assert.deepEqual(params.required, ['ref'])
  assert.ok('text' in params.properties, 'text must stay in the schema')
  assert.ok('value' in params.properties, 'the alias must be declared, not just tolerated')
  // The parameter DSL is a flat property map with per-property requiredness only, so "exactly one of
  // text/value" cannot be expressed — which makes these two descriptions the only place a model can
  // learn the rule. Pin them, or the alias silently becomes undiscoverable again.
  assert.match(params.properties.value.description ?? '', /alias of `text`/i)
  assert.match(params.properties.text.description ?? '', /browser_click/i)
})

test('tool names respect the configured prefix', async () => {
  const { root } = await assemble({ ...toolConfig, toolPrefix: 'web_' })
  assert.ok(wireSchemas(root).some((schema) => schema.name === 'web_click'))
})

test('invalid tool prefixes fail plugin load', async () => {
  const root = new Context()
  await mountToolHarness(root)
  await root.plugin(BrowserRuntime)
  root.browser.registerProvider(new PlaywrightProvider(pwConfig))
  assert.throws(() => browserTool.apply(root, { ...toolConfig, toolPrefix: 'Bad-Prefix!' }), /toolPrefix/)
})

test('README parameter signatures match the live schemas', async () => {
  // The README's signature list is GENERATED from the tool surface, never hand-written — a model
  // reading the docs and a model reading the schema must see the same parameter names and the same
  // requiredness. This pins both directions: a tool missing from the list fails, and a parameter
  // whose name or required flag drifted fails. 2026-10-16: review A1/B2 found the docs had no
  // signatures at all, so a caller had to guess (and `browser_fill`'s `value` guess failed).
  const { root } = await assemble({ ...toolConfig, allowEvaluate: true, allowCdp: true, registerDisabledTools: true })
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8')
  const declared = new Map<string, { name: string; required: boolean }[]>()
  for (const line of readme.split('\n')) {
    const row = /^- `(browser_[a-z_]+)` — (.*)$/.exec(line.trim())
    if (row === null) continue
    const signature = row[2].replace(/ _\(gated: registered only when enabled\)_$/, '')
    const params =
      signature === '_none_'
        ? []
        : signature.split(',').map((part) => {
            const one = /^`([^`]+)`([*?])$/.exec(part.trim())
            assert.ok(one !== null, 'unparseable parameter in the README signature list: ' + part)
            return { name: (one as RegExpExecArray)[1], required: (one as RegExpExecArray)[2] === '*' }
          })
    declared.set(row[1], params)
  }
  const live = wireSchemas(root)
  assert.deepEqual(
    [...declared.keys()].sort(),
    live.map((schema) => schema.name).sort(),
    'the README signature list must name exactly the registered tools',
  )
  for (const schema of live) {
    const params = schema.parameters as { properties?: Record<string, unknown>; required?: string[] }
    const required = new Set(params.required ?? [])
    const expected = Object.keys(params.properties ?? {}).map((name) => ({
      name,
      required: required.has(name),
    }))
    assert.deepEqual(
      declared.get(schema.name),
      expected,
      schema.name + ': the README signature drifted from its schema',
    )
  }
})
