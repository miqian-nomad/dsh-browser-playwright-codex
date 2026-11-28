/**
 * preflight-suite — 「这次测试到底跑完了没有」，只此一份实现。
 *
 * 为什么单独成模块（2026-11-12，MOSS 复核 0.8.1 时抓到的"假绿"通道）：
 *   旧 preflight 只解析 `ℹ fail N`，而摘要那行里的 `fail 0` 是**写死的字符串**；
 *   `ℹ cancelled` 和 `ℹ todo` 一次都没读。于是"被取消 7 条、fail 0"这种局面会**判绿** ——
 *   `node --test` 自己也不把它当失败。CHANGELOG 里 0.7.9 那节记录过真实案例：0.7.8 的 7 条
 *   被打成 cancelledByParent，对外说的"278 通过"里实际只跑了 271 条。
 *
 * 抽出来之后：preflight 用它、守卫测试也用它（喂合成的汇总文本，不需要真跑一遍测试）。
 * 判定原则是"**读不到就不算绿**"：任何一个计数缺失，都当硬错误，而不是当 0。
 */

/** 摘要里必须读到的计数。少一个就说明这个 Node 的输出版本变了，或测试命令没跑起来。 */
const REQUIRED = ['tests', 'pass', 'fail', 'cancelled', 'skipped', 'todo']

/**
 * 从 `node --test` 的输出里读汇总计数。
 *
 * 只认行首的摘要行：`ℹ <name> <n>`（默认 reporter）或 `# <name> <n>`（TAP reporter）。
 * 同一种 Node 大版本也可能因为管道/`--test-reporter` 不同切换前缀——2026-11 的外部评审在
 * Node 22.23.2 上就遇到 TAP 前缀，旧实现只认 `ℹ`，于是"读不到计数"被当成没跑起来（假红）。
 *
 * **只读最后一段连续的摘要块，而且这块必须同时有 `tests`、`pass`、`fail`**（真的汇总一定都有）。
 * 理由是取数方式本身能被骗：
 *   - 旧实现逐行取**第一个**匹配。TAP 下测试自己的 `console.log('tests 999')` 会渲染成
 *     `# tests 999`，只要它出现在真实汇总之前，就会被当成计数 —— "跑了 999 条"这种假数字
 *     也能判绿。
 *   - 简单改成"取每行最后一个匹配"只堵住前半：如果输出里**只有**伪造行、没有真实汇总，
 *     照样会把伪造值当数。要求整块同时有 tests + pass + fail，单条或两行的伪造行凑不出一个块，
 *     于是"读不到"就是读不到，判红。
 *
 * @param {string} output - `node --test` 的完整 stdout+stderr。
 * @returns {{ counts: Record<string, number>, missing: string[], cancelledByParent: number | null }}
 */
export function parseSuiteSummary(output) {
  /** 行首标记：`ℹ`（默认 reporter）或 `#`（TAP reporter）。 */
  const PREFIX = '(?:\\u2139|#)'
  /** 块内任意一行：`<前缀> <名字> <值>`；值允许小数（`duration_ms 49683.0003`）。 */
  const BLOCK_LINE = new RegExp('^\\s*' + PREFIX + '\\s*[A-Za-z_][A-Za-z0-9_]*\\s+\\S+\\s*$')
  /** 计数行：值必须是整数，否则只是同块里的其它摘要行（duration_ms 之类）。 */
  const COUNT_LINE = new RegExp('^\\s*' + PREFIX + '\\s*([A-Za-z_][A-Za-z0-9_]*)\\s+(\\d+)\\s*$')

  /** @type {Array<Map<string, number>>} */
  const blocks = []
  /** @type {Map<string, number> | null} */
  let current = null
  for (const line of output.split(/\r?\n/)) {
    if (BLOCK_LINE.test(line)) {
      if (current === null) current = new Map()
      const m = COUNT_LINE.exec(line)
      if (m !== null) current.set(m[1] ?? '', Number(m[2]))
      continue
    }
    if (current !== null) {
      blocks.push(current)
      current = null
    }
  }
  if (current !== null) blocks.push(current)

  /**
   * 真的汇总块一定同时有 `tests`、`pass`、`fail` 三个数（任何 reporter 都会打这三行）。
   * 单条或两行的伪造凑不出来，于是"只有伪造、没有真汇总"就落到"读不到"上。
   */
  const block = blocks.reverse().find((b) => b.has('tests') && b.has('pass') && b.has('fail'))

  /** @type {Record<string, number>} */
  const counts = {}
  for (const name of REQUIRED) {
    const value = block?.get(name)
    if (value !== undefined) counts[name] = value
  }
  const parent = block?.get('cancelledByParent')
  const missing = REQUIRED.filter((name) => counts[name] === undefined)
  return { counts, missing, cancelledByParent: parent === undefined ? null : parent }
}

/**
 * 判定一次测试运行是否真的"跑完且全过"。
 *
 * 硬错误的情形（任何一条都足以让 preflight 红）：
 *   1. 计数读不全 —— 读不到就不算绿（旧实现在这里会静默当 0）；
 *   2. `fail > 0`；
 *   3. `cancelled > 0` —— 被取消的测试没有结论，不能算进"通过"；
 *   4. `todo > 0` —— 待办不是通过；
 *   5. 出现了 `cancelledByParent` 且大于 0 —— 那是老 Node 的静默丢弃通道；
 *   6. 恒等式对不上：`tests ≠ pass + fail + cancelled + skipped + todo`；
 *   7. 命令非零退出（即使计数看起来干净）。
 *
 * @param {string} output - `node --test` 的输出。
 * @param {number} [exitCode] - 子进程退出码；非 0 一律当硬错误。
 * @returns {{ problems: string[], okLine: string }}
 */
export function checkSuiteSummary(output, exitCode = 0) {
  const { counts, missing, cancelledByParent } = parseSuiteSummary(output)
  const problems = []

  if (missing.length > 0) {
    problems.push('测试汇总读不到计数：' + missing.join(', ') + '（读不到就不算绿；是不是 `node --test` 没跑起来）')
    return { problems, okLine: '' }
  }

  const t = /** @type {Record<string, number>} */ (counts)
  const total = (t.pass ?? 0) + (t.fail ?? 0) + (t.cancelled ?? 0) + (t.skipped ?? 0) + (t.todo ?? 0)
  if (t.tests !== total) {
    problems.push(
      '测试计数对不上：tests=' +
        t.tests +
        '，但 pass+fail+cancelled+skipped+todo=' +
        total +
        '（差额 ' +
        (t.tests - total) +
        ' 条没有结论）',
    )
  }
  if ((t.fail ?? 0) > 0) problems.push('测试有失败：' + t.fail + ' 条')
  if ((t.cancelled ?? 0) > 0) {
    problems.push('测试被取消：' + t.cancelled + ' 条（被取消的用例没有结论，不许算进通过 —— fail 0 也照样红）')
  }
  if ((t.todo ?? 0) > 0) problems.push('测试标了 todo：' + t.todo + ' 条（todo 不是通过）')
  if (cancelledByParent !== null && cancelledByParent > 0) {
    problems.push('出现 cancelledByParent ' + cancelledByParent + ' 条（老 Node 的静默丢弃通道：它们不出现在 fail 里）')
  }
  if (exitCode !== 0) problems.push('测试命令非零退出（exit ' + exitCode + '），即使汇总数字看着干净')

  const okLine =
    '测试：' +
    t.tests +
    ' / pass ' +
    t.pass +
    ' / fail ' +
    t.fail +
    ' / cancelled ' +
    t.cancelled +
    ' / skipped ' +
    t.skipped +
    ' / todo ' +
    t.todo
  return { problems, okLine }
}
