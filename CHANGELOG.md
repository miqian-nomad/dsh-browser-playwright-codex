## 0.9.2 — 2026-12-21

一句话摘要：**适配 DSH 0.3.0-rc.4，修好升级后插件被拒载、浏览器工具注册失败的问题**；同时把开发、构建和测试依赖与新的工具根注册表接口对齐。

### Compatibility

- 需要 DSH `0.3.0-rc.4`：`engines.dsh` 为 `^0.3.0-rc.4`，peer 要求 `@deepseek-ai/cordis` `^4.2.1`、`@deepseek-ai/dsh-llm` `^0.3.0-rc.4`、`@deepseek-ai/dsh-tools` `^0.3.0-rc.4`，直接依赖 `@deepseek-ai/schemastery` `^3.20.1`。仍在使用 DSH 0.2.x 的部署留在 `0.9.1`。
- 同一部署里若同时启用另一个提供 `browser_*` 交互工具的后端，同名项可能被对方抢占（例如 `browser_tabs`）；一个会话只保留一个交互式浏览器后端。

### Fixed

- **工具注册恢复**：`ctx.tools.schemas()` 已在 DSH 0.3 移除，插件的加载期自检改用 `ctx.tools.getAll()`；源码与 `lib/tool.js` 由 `npm run build` 重新生成。
- **工具根注册表迁移**：测试装配由旧的 `dsh-tool-executor-native` 改为 DSH 0.3 的 `dsh-tool-registry-native`；工具 schema 的线上投影改用 `projectToolSchema()`，测试与验证、成本计量脚本同步更新。
- **开发依赖断链**：把 DSH 0.3 全套开发依赖和 TypeScript/tsx/prettier/playwright-core 独立安装到项目专用依赖目录，不再指向会被全局 npm 清理带走的路径；`npm ls --depth=0` 无缺失或版本冲突。
- **文档对齐**：README / PLUGIN-README 的兼容说明改为 DSH 0.3.0-rc.4 与当前依赖范围，并写明与 DS Bot 内置浏览器同名时的处理方式。

### Tests

- 新增共享测试装配，更新工具 schema、描述预算、场景链、表单值和隐私共 5 组测试到 DSH 0.3 的 `SystemPrompt + ToolsService + NativeToolRegistry`。
- 全套 **445 条 / 442 过 / 0 失败 / cancelled 0 / skipped 3 / todo 0**；3 条跳过的是需要外网的手动 live 用例，本次未跑 live。

### Verified

- `npm run build`、`npm run typecheck` 均为 0。
- `npm run prepublishOnly` 全过：全套测试、swarm 校验、60 项验收、preflight 0 硬错误。
- `npm run doctor`：DSH 0.3.0-rc.4 下所有运行时导出可用。
- 最终运行态实测：模型实际调用到本插件的 `browser_tabs`，返回就绪标签页；插件启动的 Chrome 使用 `playwright` profile，参数只有 `--test-type` 与 `--remote-debugging-pipe`，**没有 `--no-sandbox`**，窗口无警告信息栏。

## 0.9.1 — 2026-12-16

一句话摘要：**「已登录的站点」不再拿"访问过的域"做硬过滤**——以前用 localStorage origins / 当前标签页当"访问历史"筛第一方，实测导出里 1942 个 cookie / 530 个域、origins 只有 2 条，结果把绝大多数真实登录域都筛没了。现在改成列所有「按会话特征像登录」的域，并如实标注这只是按 cookie 特征推测。

### Fixed

- 快照路径（`src/provider.ts`）不再用 `storageState().origins` 当访问过的域：Playwright 的 origins 只包含写过 localStorage 的站点，不是浏览历史。快照一律以 `unfiltered` 出，候选不过滤。
- 实时路径（`src/tool.ts`）不再用「此刻还开着的标签页」当访问过的域：开着的页一变名单就跟着跳。只保留页面标题作展示，候选不过滤。
- 设置卡片与中文说明同步改写：写明"仅按 cookie 特征推测，可能混入广告 / 统计域，别把它当登录凭证"。

### Tests

- 新增 1 条：origins 里只写过一个域时，cookie 里的两个登录域都必须保留，且 `attribution` 必须是 `unfiltered`。

## 0.9.0 — 2026-11-14

一句话摘要：**一次调用跑一串步骤**——以前一套「打开 → 点登录 → 填表 → 等结果」要走七八次工具调用，每次都要模型想一遍、看一遍快照；现在多两个工具：`browser_run_script` 按步骤列表一次执行完，`browser_save_script` 把跑通过的流程存成命名脚本，下次一个调用就能复跑。**任一步失败就停在那一step**，把索引、动作、错误码和最后的页面状态交回来，让模型接着手工做——不是整条脚本报废。

为什么是"步骤列表"而不是"让模型临时拼代码"：成熟实现都这么分（Stagehand 缓存解析出的动作再确定性回放；browser-use 的 workflow-use 先录制再生成确定性工作流，失败回退给 agent；Playwright MCP 唯一能跑批量的入口直接叫 `browser_run_code_unsafe`，默认不当普通工具）。步骤列表能保住单步工具原有的校验——URL 白名单、ref 校验、密码字段拒填——而生成代码会把这些绕过去。

### Added

- **`browser_run_script`**：一次执行 `navigate` / `snapshot` / `click` / `fill` / `press` / `hover` / `scroll` / `back` / `forward` / `wait` 十种步骤，最多 40 步；可以传内联 `steps`，也可以传已存脚本的 `name`（两个同时给直接报错，不猜）。
- **`browser_save_script`**：把步骤存成命名脚本（`~/.dsh/browser-scripts/<name>.json`，一个脚本一个文件），同名默认拒绝覆盖，要覆盖得显式 `overwrite: true`。
- **补齐的五个动作**：`press`（回车提交表单、Esc 关浮层）、`hover`（悬停出菜单/预览）、`scroll`（整页或指定滚动区；不给 `amount` 默认 600px，上限 20000px）、`back` / `forward`（历史前进后退）。少了这几样，真实流程很容易在「回车提交」或「滚到底加载更多」这一步断掉，只能退回逐步调用。
- **`wait` 支持 `urlContains`**：等 URL 里出现某个片段，最多 15 秒。这是唯一能兜住「点了但没跳转」的等待条件——按文字等会被脚本自己刚填进去的字满足，从而假成功（2026-11-14 在 npmjs 真实站点上抓到过）。
- **失败自愈（只重试一次）**：按可见文字定位不到元素时，重新拍一次快照再找一遍，找到就继续；给 `ref` 的步骤**不重试**（ref 属于产出它的那份文档，重拍只会得到新 ref）。重拍后仍找不到才判失败。
- **重渲染自愈（只重试一次）**：按文字解析出的 ref 在动作前被页面换掉时（`REF_NOT_FOUND`），重新拍快照、重新定位、把这一步再执行一次，并在结果里注明 `re-pointed after the page re-rendered`。触发条件是「文字定位 + `REF_NOT_FOUND`」两条同时成立：`REF_NOT_FOUND` 证明那一下没执行过，重试不会点两次；其它失败（超时等）一律不重试。给 `ref` 的步骤同样不重试。这条是**云服务器 Linux 上第一次跑真实脚本时抓出来的**——维基百科顶栏搜索框一获得焦点就被换成新节点，`fill` 返回的 ref 到下一步 `press` 就失效了；同一套脚本在 Windows 上没暴露。
- **文字定位**：步骤里的元素可以写 `ref`，也可以写可见文字 `text`；文字在**动作执行前**按最新快照解析（先精确匹配，再唯一子串），页面重渲染把 ref 弄失效也不影响。同名多个元素时**拒绝猜**，直接报「有 N 个同名元素，请改用 ref」。
- **失败即停并交接**：运行结果带 `failedAt` / `failedAction` / `failure` / `failureCode` 和最后可用的快照；模型从那里接手工，不用重放整条脚本。
- **取消可中断**：调用方中断后不再继续跑后面的步骤。

### Changed

- **开场快照改成懒加载**：脚本第一步是 `navigate` 时不再先拍一次马上要被换掉的页面；只有真需要按文字定位时才拍。
- **脚本名与文件落盘**：名字只允许字母数字下划线短横（最长 64），落盘走「先写 `.tmp` 再 rename」，避免崩在中间留下半截脚本；读取时会**重新校验**步骤，手工改坏的文件当场报错而不是带病跑。
- **Chrome 顶部那条黄色警告条没了**：Playwright 默认给 Chromium 传 `--no-sandbox`，Chrome 就为它画出「您使用的是不受支持的命令行标记：--no-sandbox」横贯每个标签页。去掉这个参数**不够**——Chrome 会接着警告下一个参数（`--disable-blink-features`）——所以两件事一起做：显式开启渲染进程沙箱（`chromiumSandbox: true`）并加上 Chrome 自带的 `--test-type`。顺带是真安全改善：渲染进程沙箱从此真正生效，而不是一直关着。
- **沙箱被宿主拒绝时退回一次**：某些环境（没有桌面令牌的会话、受限容器、拦住 broker 的安全软件）不认沙箱，直接失败就等于「浏览器打不开」。现在会退回无沙箱再试一次，并在 provider 上记下 `sandboxFallback`——把「一条警告」升级成「硬故障」是不可接受的取舍。分类匹配刻意收窄，找不到可执行文件这类配置错误仍然立刻失败，不会白白多等一次 30 秒。

### Tests

- 新增 `tests/script-steps.test.ts`（14 条）：动作白名单、必填参数、`ref`/`text` 二选一、`wait` 只收一个条件、超长脚本、报错带步骤序号；新增动作的归一化形状（`press`/`hover`/`scroll`/`back`/`forward`）、`scroll` 默认值与上限、`describeStep` 逐条措辞。
- 新增 `tests/script-runner.test.ts`（16 条）：全跑完、文字定位命中、同名歧义拒绝、找不到就停、`ref` 直达、中途失败带索引与快照且后续步骤不执行、条件等待走 `waitForCondition`、中断即停、`urlContains` 正反两向、五个新动作落到 session、定位自愈（成功 / 只重试一次 / 不碰 ref / 对 fill·press·hover 同样生效）、**重渲染自愈（失效后重指、显式 ref 不重试、动作超时不重试）**。
- 新增 `tests/script-store.test.ts`（7 条）：存取往返、覆盖不留 `.tmp`、坏文件重校验、名字不许带路径、列表排序、目录不存在返回空。
- 新增 `tests/launch-flags.test.ts`（5 条）：`--test-type` 必在、我们自己不加 `--no-sandbox`、三条启动路径都要开沙箱（静态守卫）、沙箱退回兜底存在且记在 provider 上、错误分类不越界（找不到可执行文件不触发重试）。
- 全套现在 **434 条 / 431 过 / 0 失败 / cancelled 0 / skipped 3 / todo 0**。

### Verified

- `npm run build`、`npm run typecheck` 均为 0。
- `npm run cost` 复测：出厂 bundle 层仍是 **18 个工具**，全量注册仍是 **23 个**（工具数没变，只有描述变长）；字符与 token 请以 `npm run cost` 的当场输出为准，README / PLUGIN-README / 中文说明里的表格已同步，由 `docs-consistency` 测试钉住。
- **真实站点端到端（2026-11-14，非单测）**：
  - npmjs 搜索：`fill` → `click Search` → `wait urlContains="/search?q="`，4/4 落在 `/search?q=dsh-browser-playwright-codex`；同一条把等待条件改成永不出现时**停在第 4 步并报 `ACTION_TIMEOUT`**，不再假成功。
  - GitHub 仓库页 → 点 `Actions` → 等 `/actions`：3/3，落在 All Workflow Runs。
  - 百度首页（直连，不需要代理）：`fill` ref → **`press Enter` 提交** → `wait urlContains="wd="` → `scroll down 600` → `scroll up 400` → `back` → `forward`：**7/7**，result 页 URL 带 `rsv_dl=tb_enter` 证明是回车提交；随后 `hover` 两个导航链接 3/3。
  - httpbin 表单走已存脚本 `httpbin-form-submit` 复跑：5/5，落 `/post`，服务端回显 `custname` 与 `custtel` 对得上。
  - Chrome 顶部警告条：改前浏览器进程带 `--no-sandbox`、每页顶部一条黄色警告；改后进程 `--no-sandbox` 消失、带 `--test-type`，截图里只剩 npm 网站自己的通知条。
  - 失败即停的现场交接在真实站点上复现过：某步指向不存在的按钮时停在那一步，后续步骤未执行。
- **云服务器（Linux）端到端，2026-11-14**：在 Ubuntu 24.04 + Node 24 + Chrome 157 的云主机上，装好本包依赖后用 `PlaywrightProvider` 直接驱动真实 Chrome 跑脚本（不经过 DSH、不需要模型 key）：
  - 启动参数现场核对：`--no-sandbox` **没有**、`--test-type` **有**、`--disable-blink-features` 有，`sandboxFallback` 为 false —— 说明在这台 Linux 上沙箱本来就可用，兜底没有被触发（兜底本身由单元测试钉住）。
  - 维基百科：`navigate → fill "Search Wikipedia" → press Enter → wait urlContains "/wiki/DeepSeek" → scroll down 400`，**5/5**，其中 press 那步打出 `re-pointed after the page re-rendered`。
  - 反向用例：`wait urlContains "/never-here"` 在 15 秒后**如实超时失败**，没有假装成功。
  - 历史：`navigate → snapshot → scroll → back` **4/4**。
  - **这一趟抓到一个真 bug**：维基百科顶栏搜索框获得焦点即被替换，`fill` 返回快照里的 ref 到下一步 `press` 已失效，Windows 上没暴露、Linux 上必现。已按上面的「重渲染自愈」修好，并补了 3 条单元测试（失效后重指成功、显式 ref 不重试、动作超时不重试）。

## 0.8.3 — 2026-11-12

一句话摘要：**插件可以走代理了**——以前它启动的浏览器只能直连，凡是要代理的站点（维基、GitHub 网页、大量国外站）一律打不开。现在多一个 `launch.proxy` 配置项和设置页里的「代理」输入框；**默认留空 = 直连，行为与之前完全一样**。实测同一台机器：维基直连 31 秒超时，走代理 1 秒返回。

### Added

- **`launch.proxy`**：填 `http://host:port`、`https://host:port` 或 `socks5://host:port`，只写 `host:port` 会按 Playwright 的规则补成 `http://`。代理交给**浏览器启动参数**（`launchOptions.proxy`），整个浏览器走代理——不是在某个请求上加头。
- **设置页「代理」输入框**：放在「已登录的站点」正前方（这张卡的最后一块），不再散落在中间。占位提示 `http://host:port`，示例用保留域名 `http://proxy.example:8080`，**不写任何本机真实地址**；默认值为空。
- **强制绕过本机地址**：配置代理时自动带上 `bypass: localhost,127.0.0.1`。不加这个，插件自己的本地页面（verify、本地普查、任何本地服务）会被塞进代理而连不上。
- **地址写错当场报错，绝不静默回退直连**：缺 scheme 时按 `host:port` 补 http；端口必须 1–65535；带路径/查询/片段、未知 scheme 都拒绝，并给出「写成 `scheme://host:port`」这句人话。静默回退会把"代理没生效"伪装成"网站打不开"，比报错更难查。
- **不支持需要账号密码的代理**：带账号密码的地址在校验阶段就拒。两个理由——密码会明文落在用户的 `cordis.patch.yml` 里；而且 Chromium/Playwright 本身不支持 SOCKS5 认证（`Browser does not support socks5 proxy authentication`）。宁可少一个能力，不埋一个明文密码。

### Changed

- **保存代理只改一行**：`playwright.launch` 下的 `proxy:` 这一行，与三个能力闸门同一个模式（已知键、按行改）。其它键（`profileDir` / `channel` / `viewport` / `maxSessions` / `toolPrefix` / `maxWaitMs` 等）**逐字节不动**；清空 = 删掉那一行（留空=直连必须是干净的，不能留空值）；结构认不出就**拒绝写入**，绝不整块重渲染。
- **生效时机**：代理是浏览器启动参数，插件在加载时读配置，所以**改完要重启 DSH 才生效**；设置页保存成功后会直接提示这一点。

### Tests

- 新增 `tests/proxy.test.ts`（9 条）：空配置不带 proxy；填了带 server + bypass；`host:port` 短写补 http；端口缺失/非数字/0/65536；认证代理拒绝；未知 scheme 与带路径拒绝；启动路径静态守卫（防止只加配置没接上）；**代理不影响 `allowedDomains` 判定**。
- `tests/settings-card.test.ts` 新增 4 条：保存后 `launch.proxy` 出现且其它键完全不变（含 `profileDir`）；清空后那一行被删；非法地址 400 且文件不变；重复保存同一值幂等无重复键。
- 全套现在 **390 条 / 387 过 / 0 失败 / cancelled 0 / skipped 3 / todo 0**。

### Verified

- **走代理真跑 live 三条：3/3 通过**。`example.com` 两条照常；`wikipedia REST summary` 在直连时 31 秒 `NAVIGATION_TIMEOUT` 失败，配代理后 **1.0 秒通过**——这就是这次改动的直接证据（此前 0.8.2 发布时这条是 2/3）。
- verify 60 项全过、preflight 0 硬错误、打包 101 个文件（新增 `lib/proxy.js` / `lib/proxy.d.ts`）。
- 已知限制：设置页里没有"测试代理连通性"的按钮；填错端口但格式合法时，要到实际启动浏览器才会发现连不上。

## 0.8.2 — 2026-11-12

一句话摘要：**发版门禁不再会"假绿"，快照引擎第一次在真实网站上被量过**——preflight 过去只读 `ℹ fail`（而且"fail 0"是写死的字符串），被取消的用例看不出、也不报；设置页这个全仓最大的零测试模块补上了走真实 HTTP 的测试，顺手修掉"已有未标记装载行时写出第二行"的坏文件路径；智能模式（aria）的解析器与可交互集对齐后，130 个任务页的降级从 18 页降到 3 页。

### Fixed — 门禁与默认值

- **preflight 的假绿通道（最要紧）**：旧实现只解析 `ℹ fail N`，摘要里的 `fail 0` 是硬编码字符串，`cancelled` / `todo` 一次都没读。0.7.8 有 7 条用例被打成 `cancelledByParent`，对外仍说"278 通过"，实际只跑了 271 条。现在判读抽成 `scripts/preflight-suite.mjs`，读全部六个计数，并把下列情形都判成硬错误：`fail > 0`、`cancelled > 0`、`todo > 0`、恒等式 `tests ≠ pass + fail + cancelled + skipped + todo`、任一计数读不到、命令非零退出、出现 `cancelledByParent > 0`。**生产脚本里不允许任何外部注入测试结果的入口**（第一版加过、被复核否掉，并留了守卫测试防止再加回来）。
- **`swarm.enabled` 的默认方向反了**：`config.ts` 的 schema 是 `default(false)`，而 `swarm-intro.ts` 的三个入口写成 `?? true` —— 配置整体缺失时会播。改成 `?? false`，并补测试：`config` 为 `undefined` / `{}` / `{ swarm: {} }` 三种形状都不播，另有一条 `enabled: true` 的对照防止测试空转。
- **设置页写出重复装载行**：补丁层里已有未标记的 `- id: browser` 行时，旧实现会再追加一次模板，同一个 id 被挂两行（与 issue #4 同一类"保存写出坏文件"）。现在改为**收编**那一行（保留用户键、外面套标记、只改三个闸门）；若那一行属于别的包，**拒绝写入并报错**，文件一个字节不动。
- **SECURITY.md 与真实行为不符**：旧文写着"页面自己的 JS 仍能离开白名单"，实际名单装在浏览器 context 上、请求层就会拒。按真实行为重写，并保留两条诚实的限制（Chromium 自家网络栈里的跳转靠动作后校验最终 URL；已经停在不允许域名上的标签页仍打开、只是不驱动）。

### Fixed — 快照引擎（aria / smart 模式）

- **解析器读不懂"整行被引号包住"的节点**：Playwright 在名字含双引号时会写成 `- 'tab "Section #1" [ref=e5]'`（可能带尾冒号）。旧解析器把它算格式漂移，整页降级——MiniWoB 的标签页/折叠题共 8 页因此读不了。现在容忍外层引号 + 可选尾冒号，并加了"原来能读的行不许读坏"的守卫测试。
- **两套"可交互"定义对不齐**：DOM 铸造集与 aria 树的可交互集不一致，会触发对齐守卫、整页回退。对齐了这几处：`tr→row`、`td→cell`、`th→columnheader`、`li→listitem`、`table/list/p/h1-6/img` 的隐式角色；`<option>` 的可见性看它的 `<select>`；`role="presentation"/"none"` 在可聚焦链接上忽略（ARIA 规范，jQuery-UI 标签页就是这样）；`<input type=number>` → `spinbutton`。
- **实测**：MiniWoB++ 130 个任务页里，智能模式降级 **18 → 3**；`ref` 落不到 DOM 元素 **0 页 / 0 个**；130/130 有效、0 失败。真实网站 7 页 5 站（含 GitHub 仓库页、runoob 表格页、w3school 表单页、element-plus 组件页）全部 `unresolved = 0`，点击落点逐个核对。
- **代价与旋钮**：GitHub 仓库页从此前的"读不了、回退 legacy（81 refs / 8,517 字符）"变成"智能模式可读（134 refs / 20,780 字符）"——结构更全、也更贵。真正决定体积的是 `snapshot.maxNodes`（默认 500），不是 `interactiveOnly`：同一页 `interactiveOnly` 是 18,351 字符 / 239 refs，**只省 12% 且 ref 反而更多**（预算重新分配，不减少总量）。README 与 PLUGIN-README 已写明这个旋钮。

### Added — 测试与流程

- **设置卡端到端测试**（`tests/settings-card.test.ts`）：全仓最大的零测试模块（537 行）补上 10 条，走**真实 HTTP**（`node:http` 起服务、把设置卡注册的 handler 原样接上：方法/请求头/请求体/状态码都走真实栈）。钉住 issue #4（保存后 YAML 可重新解析、无重复键、只有一个装载行）、切开关不抹 `profileDir` 等用户配置、六个路由的 `x-dsh-plugin` 防伪头、被拒请求不动文件。其中"重复装载行"与"拒绝写入"两条做过变异验证（把修复改回去，测试立刻红）。
- **覆盖率**：`npm run coverage`（`scripts/coverage.mjs`）。用 Node 自带的 `--experimental-test-coverage`，不引入新依赖（本机 `@deepseek-ai/*` 是指向活运行时的软链接，不能 `npm install`）。自带报告只列被加载过的文件，脚本额外把 `src/**` 全清单求差集，**把 0 覆盖模块明着列出来**。首测：43 个模块、41 个被加载、2 个 0 覆盖（纯类型文件）。**不是门禁**。
- **跨仓库检查显式化**：配套件文档检查移出默认套件（`tests/cross-repo/`），默认套件的数字在任何机器上一致；没设 `DSH_TOGGLE_DIR` 时 preflight 明写**「未验证」**，不再以"跳过"冒充通过。
- **live 三条接进发版清单**：`docs/RELEASING.md` 新增发版清单，要求发版前手动跑 `DSH_BROWSER_LIVE=1 npm run test:live`，结论写进 Release；没跑就在 CHANGELOG 明写「本次未跑 live」。preflight 每次固定打一行「未验证：live 三条」，不再悄悄消失。
- **一次性发布文档挪位**：`RELEASE-0.7.0.md` / `MERGE-PROGRESS.md` 移到 `docs/releases/`（**不删**，里面有回退命令），preflight 把整个目录当历史豁免——根目录发版噪声从 5 处降到 3 处。

### live 三条：本次跑过，2/3 通过

按 `docs/RELEASING.md` 手动跑了一次 `DSH_BROWSER_LIVE=1 npm run test:live`（2026-11-12）：

- ✔ `example.com renders, snapshots, and screenshots`（1.3s）
- ✔ `example.com rejects disallowed schemes consistently`（0.03s）
- ✖ `wikipedia REST summary parses through evaluate` —— **本机网络到不了 wikipedia**：`page.goto` 在 30 秒后 `NAVIGATION_TIMEOUT`（这条不经过插件的新代码，属环境不可达）

所以本次 live **未全绿**，原因记录在此；它不在 `prepublishOnly` 里，不影响发布门禁。preflight 的「未验证：live 三条」行同样保留。

## 0.8.1 — 2026-11-11

一句话摘要：**快照第一次真正"看得见状态"**——填进去的值、勾选状态进快照也进页面指纹，正常的填字和勾选不再被误报成"疑似反爬墙"；密码 / 验证码 / 卡号即使有值也绝不进快照。顺带削掉真实站点快照里最贵的一类垃圾（跳转包裹 URL、同一 href 的重复打印），并让 `browser_evaluate` 返回非标量时给出能照着改的错误。**另外：进场动画重新随包分发——作者 Dhvanil Patel 于 2026-11-11 邮件书面许可打包与修改，默认仍然关闭。**

### Restored

- **`assets/swarm-rebuild.js` 回到 npm 包**：Dhvanil Patel 于 2026-11-11 邮件书面许可本项目**打包 + 修改**（原话 "you are welcome to bundle and modify it as needed"），`package.json#files` 重新列入 `assets/`（原始基线 `assets/swarm-rebuild.upstream.js` 仍只留在仓库）。**功能保持默认关闭**（`swarm.enabled: false`），在设置卡里打开才播。署名与许可切分见 `README.md` 的 Credits 与 `NOTICE.md` §3。
- **许可不是 MIT**：邮件许可只覆盖本项目随插件分发，没有附 MIT 许可文本，也不给第三方通用许可。第三方想复用得自己去问两位作者（Joel Califa / Dhvanil Patel）。

### Fixed

- **填字 / 勾选不再被误报成"疑似反爬墙"**：`snapshotFingerprint` 原来只比 url / title / refs / role=name，`checked` / `selected` / 值的变化都不算"页面变了"，正常的填字、勾选会触发 no-progress 兜底并劝用户去看窗口。现在 `scan` 收集这些状态、指纹纳入，填字和勾选算成真实变化。
- **快照显示输入框 / 文本域里的值**：`BrowserNode` / `ChallengeNode` 新增 `value`，模型填完能看见填了什么；`<textarea>`（角色是 `textarea`，不是 `textbox`）也覆盖；`<select>` 不打印 value（它的名字已经显示当前选项）；`<option>` 只在 value 属性与文本不同时才带。
- **`role="combobox"` 的输入框按标签判定**：排除 value 只针对真正的 `<select>`，不再按 role 排除——自动补全搜索框常带显式 `role="combobox"`，按 role 判会把它们的值也一起藏掉。
- **密码 / 一次性验证码 / 卡号绝不进快照**：读取 value 前先过 `isCredentialEl`（`type=password`，或 autocomplete 含 `current-password` / `new-password` / `one-time-code` / `cc-*`），与 `browser_fill` 的凭据判据一致。
- **`<option>` 的名字不再被整段 select 文本污染**：`closest('label')` 会把外层 label 的全部文字塞进每个 option，下拉里所有选项名字原来看起来一模一样。
- **no-progress 文案改成实话**：不再猜"反爬墙"、不再要求用户去看窗口，改成"这次动作没有带来可见变化；如果是提交 / 搜索 / 跳转，页面可能还在渲染，再拍一次快照确认"。

### Performance

- **跳转包裹 URL 不再打印 160 字符**：`/ck/a?`、`/url?q=`、`l.php?u=` 这类知名跳转端点渲染成 `-> (redirect wrapper)`。实测 Bing 搜索结果页每次快照省约 6,080 字符（约 1,520 token）。
- **同一快照内重复 href 只打印第一次**：第二次起渲染 `-> (same as e1)`，只去重显示、不合并 ref，点击行为完全不变。实测百度结果页 552 → 263 字节，ref 4 → 4 一个不少。

### Changed

- **`browser_evaluate` 返回非标量时归一化**：数组转 JSON 字符串，`undefined` / 函数转成说明文字并附改法；对象 / 字符串 / 数字 / 布尔 / null 原样返回。DSH 执行器那层的 `value is not lossless JSON` 不再让人靠猜。
- **新增测试**：`tests/normalize-evaluate.test.ts`、`tests/value-privacy.test.ts`、`tests/combobox-value.test.ts`，分别钉住归一化、凭据不泄漏（有牙齿：去掉守卫立刻红）、`role=combobox` 与 `<textarea>` 的 value 显示。

## 0.8.0 — 2026-11-10

一句话摘要：**动效资产被移出 npm 发布包，swarm 默认关掉**——这是主动选的合规路径，不是修 bug：那套资产的授权状态不允许再分发，与其在授权上纠缠，不如不让它随包出去。代码一行没删，本地开发者把资产放回 `assets/` 打开开关就还是完整功能；代价是 npm 用户升级后默认看不到这个效果。顺带把 0.7.9 那批修复一起封进来——npm 上的 `latest` 一直停在 0.7.8，`v0.7.9` 只是本地 tag，所以从 0.7.8 直接升上来的用户会一次拿到两个版本的全部内容。

### Breaking

- **`swarm.enabled` 默认值 `true` → `false`**：出厂不再播动效。资产不在包里的时候，默认开等于让每个新用户在"文件根本不存在"的状态下开箱即撞。
- **`assets/` 不再进入 npm 包**：`package.json` 的 `files` 移除了 `assets` 与 `!assets/swarm-rebuild.upstream.js`。仓库里两个文件都还在（`swarm-rebuild.upstream.js` 原始基线 + `swarm-rebuild.js` 补丁后产物），`npm run swarm:check` 的 SHA 校验照旧在本地生效，只是发布出去的 tarball 里没有了。
- **资产缺失现在静默降级，不是崩溃**：`swarmBootScript()` 读资产改成 `try/catch`，读不到就返回一段空注释脚本。这一点是本次改动的**安全底线**——它的两个调用点都长在 `await ctx.addInitScript({ content: swarmBootScript() })` 上，原来裸读会让资产缺失直接把上下文创建打断，浏览器连开都开不了，等于把"动效没了"放大成"插件挂了"。
- **`playSwarm` 的旧兜底继续有效**：`readScript()` 早就是 `catch → return`（资源缺失就当没这个功能），这次没有动它。

### 迁移

| 你的情况 | 升级后表现 | 要做的事 |
| --- | --- | --- |
| 只是装包用浏览器 | 动效不再出现，其余功能不变 | 无需操作 |
| 想要动效 | 默认关，开了也看不到（包里没资产） | 把 `assets/swarm-rebuild.js` 放进包根 `assets/`，再把设置卡里 swarm 的 `enabled` 打开 |
| 本地从仓库开发 | 资产就在仓库里，开关一打开即恢复 | 无 |

以下这批是 0.7.9 的内容：**已经写好、但从未在 npm 上发布过**（`latest` 一直是 0.7.8，`v0.7.9` 只有本地 tag），随本版首次交付。

一句话摘要：**0.7.9 的行为对了，话没跟上**——超时之后实际做的是"把那一页关掉"，报错文案却还在承诺"下一次调用会重开会话"；用户会莫名其妙发现标签页少了一个，而且页面上没提交的内容跟着没了，全程没人告诉他。顺手补上真正走完整链路的回归测试：0.7.9 那三条是单元级假绿，删掉 `capture()` 里那行关页调用照样全过。

### Fixed

- **超时文案和真实行为对齐**：`withDeadline()` 新增 `consequence` 参数，由调用方写明超时之后**真的发生了什么**。`capture()` 现在报的是：那一页已经关掉、填了没提交的内容丢失、如果那是唯一标签则从空白页开始。默认值也去掉了"下一次调用会重开会话"这句不再成立的承诺。
- **关页代价写进代码注释**：`discardStuckPage()` 明说 `runBeforeUnload:false` 意味着不弹确认、未提交内容直接丢弃——对真卡死的页这笔账划算，但必须让人知道（现在由报错文案负责告知）。

### Tests

- **新增 `tests/read-timeout-e2e.test.ts`（真端到端）**：真浏览器打开一页 → 主线程真死循环 → 读内容真超时 → 断言 ① 报错是 `ACTION_TIMEOUT` 且文案写明页被关、未提交内容丢失；② 那张卡死的页 `isClosed()`；③ 下一次 `acquire()` 拿到的不是同一页，且读得动（活页）。变异验证：把 `capture()` 里 `await this.discardStuckPage(page)` 注释掉，这条用例在"the wedged page must actually be closed"处红；恢复后绿（约 4.5 秒）。
- **诚实标注旧用例的覆盖面**：`tests/regressions.test.ts` 里那三条（两条直调私有方法塞假页、一条正则读源码）注释里写明只是单元级、`capture()` 不调它就失效，端到端证据在 `read-timeout-e2e.test.ts`。

### Known trade-offs（未在本次行为里改动，仅记录）

- **导航默认不等 `load`**：首屏全靠脚本渲染的页面，快照可能拍到还没长出来的空壳；后面有"等页面稳定"兜着，影响被削弱。
- **启动锁重试的正则放宽**：任何启动超时都会触发"清一次锁再重试"，卡住的原因与锁无关时（杀软拦截等）会白多等一个 30 秒窗口。

---

## 0.7.9 — 2026-11-10

一句话摘要：**0.7.8 的硬期限只治了"读内容"那一步，四周还留着四个口子** ——最要紧的是读内容超时之后，下一次调用拿回来的还是同一个卡死的页面，所以 0.7.8 承诺的"自动换一个干净的句柄"从来没有真的发生。本版补上这一处，另外三处是顺势加固：启动阶段原本一次超时都没传、配置锁的重试一直在等一个不会出现的错误形状、导航默认等 `load` 让长连接页面白等到超时。这四项里只有第一项对得上 issue #5 报的"自愈无效"，其余三项不是报告人提的，也不是原判定的缺口。发版自查时另外揪出一处 0.7.8 自己的毛病：期限定时器被 `unref`，进程里只剩它一个句柄时事件循环直接收工，那条 `ACTION_TIMEOUT` 永远发不出来——顺带让 7 条回归测试变成"未运行"，而报告仍是 `fail 0`（详见下面第二条）。

### Fixed

- **超时之后把卡死的页面原样发回来**：`invalidateOwner()` 只把条目从表里删掉，持久化模式下 `ensurePage()` 下一次又按索引把同一个页面交回去，于是"下一次调用重开会话"这句承诺落空，页面继续烂在原地。现在超时后由 `discardStuckPage()` 真正关闭那一页——带期限、尽力而为，关不掉也不拖住报错路径——下一个 `acquire()` 从活着的标签页开始。
- **期限定时器不该 `unref`**：0.7.8 写的 `timer.unref?.()` 会让"到点必须断"变成"到点看心情"——若这是进程里最后一个句柄，事件循环判定无事可做直接退出，调用方等不到超时、也等不到别的东西。同样因为这个，`tests/read-deadline.test.ts` 那 7 条在孤立运行时全部被打成 `cancelledByParent`（`Promise resolution is still pending but the event loop has already resolved`），而 `node --test` 只报 `fail 0`、不报错，看起来是一片绿。所以 0.7.8 记的"通过 278 / 跳过 3 / 失败 0"里，实际只有 271 条真的跑过。去掉 `unref` 后 7 条全部实跑通过。

### Changed

- **启动阶段补上限**：`launchPersistentContext` 原来没传 timeout，配置目录被占用、单例握手卡住、GPU 初始化挂死都会让 `acquire()` 无限等下去。现在传 `max(navigationTimeoutMs, 30s)`——`navigationTimeoutMs` 允许低到 1 秒，冷启动浏览器根本不够用，所以另设 30 秒地板。
- **锁重试认错了错误形状**：原逻辑只匹配锁文件名，而 Playwright 把同一种情况报成 `Timeout 30000ms exceeded`，等于这段重试从来没触发过。现在两种形状都认。
- **导航默认不再等 `load`**：`navigate` / `open_tab` 的默认 `waitUntil` 从 `load` 改成 `domcontentloaded`。长轮询、流式、下载类页面的 `load` 永远不来，导航超时全花在一个早就可用的页面上。
- **README / PLUGIN-README 的 token 表按新测量重抄**：11,283 / 15,886 字符。

### Tests

- 新增 3 条回归：卡死页只关一次、`close()` 不返回也不能再把错误路径挂住、两个默认值钉死。
- 全套 **305 条**：通过 302、跳过 3、失败 0，**302 + 3 = 305，一条没漏**。这次特意核对总数而不是只看 `fail 0`——0.7.8 就是在这个位置看走眼的。
- 复跑方式（本机 Node 22 需要显式打开类型剥离，否则 `npm test` 会以 `Unknown file extension ".ts"` 全崩）：`set NODE_OPTIONS=--experimental-strip-types && npm test`。

---

## 0.7.8 — 2026-11-10

一句话摘要：**工具调用不会再无限挂着** —— 打开网页之后"读页面内容"这一步一直没有超时上限，也不接取消信号，页面自己的脚本把浏览器主线程占住时，整个工具调用就停在那里等（GitHub issue #5 报的就是这个，实测能卡到分钟级）。现在读内容有硬期限、能按取消退出，超时后自动换一个干净的会话句柄。

### Fixed

- **读页面内容没有超时（issue #5）**：`page.evaluate` 与 `ariaSnapshot` 都没有 timeout 参数，页面脚本占住主线程时它们永远不返回。实测定位：打开网页（`goto`）只用 **13 毫秒**就返回了，卡住的是之后读内容那一步——同一个页面读内容 **8.5 秒不返回**，此时按取消（1.5 秒）也**完全不生效**。新增 `src/read-deadline.ts`：`withDeadline()` 给可能永不返回的调用加硬期限，到点抛 `ACTION_TIMEOUT`（消息里写明是哪一步、多少毫秒、下次会重开会话），按取消抛 `AbortError`；原调用晚到的失败被吞掉，不会变成未捕获异常把宿主带崩。另有软超时模式返回空值，供可降级的场景使用。
- **超时后不会一直烂在那里**：`session.capture()` 是所有快照/读内容的必经点，超时时作废当前会话句柄、下次调用自动重建。持久化模式共用同一个浏览器上下文，所以**页面和登录状态都不丢，也不需要杀进程**——页面自己恢复后浏览器照常可用。修后实测：读内容 1500ms 硬期限 → 1509ms 抛错；取消 400ms → 406ms 抛 `AbortError`。
- **"等页面稳定"这一步也会卡**：`session.waitForPageStable()` 同样是一次页内调用，改成软超时——卡住就当"页面没稳定"照常往下走，保持原有的尽力而为语义。
- **取消信号能传到读内容这一步**：新增 `session.setSignal()` / `signal()`，工具层在 `acquire()` 时把这次调用的取消信号挂到会话上，于是快照、导航以及所有动作后的读取都能被取消，不用改十几个动作函数的签名。
- **`navigationTimeoutMs` 补下限**：原来只校验"是个数字"，填 `0` 在 Playwright 里等于**永不超时**，正是这个 bug 的放大器。现在要求 ≥ 1000 毫秒，默认仍是 30 秒。
- **没有照抄报告人提的两个补丁**：他建议"启动加 20 秒超时""默认等 `domcontentloaded`"，实测证明都解决不了问题（`goto` 本来就 13 毫秒返回）。真正对得上的只有上面两条。

### Added

- **`tests/read-deadline.test.ts`（7 条）**：硬期限到点抛 `ACTION_TIMEOUT` 且消息含步骤名与毫秒数、到点前取消抛 `AbortError`（不被当成超时）、已 abort 的信号立即拒绝、正常返回不受影响、**原调用的迟到失败不会变成未捕获异常**、软超时返回空值不抛错、配置下限（`0` 与 `500` 被拒、`1000` 通过、默认 `30000`）。

### Tests

- 全套 274 → **281 条**（+7）：通过 278、跳过 3、失败 0。

## 0.7.7 — 2026-10-28

一句话摘要：**首页和 Releases 页能看见版本号了** —— README 顶部加四枚徽章（npm 版本 / 许可证 / 要求的 Node / 最新发布），并把漏掉的 v0.7.5、v0.7.6 补成 GitHub Releases；此前仓库只有 tag，Releases 页停在 v0.7.4。

### Added

- **README 顶部徽章行**：npm 版本、许可证、Node 要求、最新发布四个，数据都从 npm 与 GitHub 现取，不手写版本号。
- **GitHub Releases 补齐**：v0.7.5、v0.7.6、v0.7.7 三份，各自的说明取自本文件的对应章节。此前 `v0.7.5` / `v0.7.6` 只有 tag 没有 Release，所以主页看不到版本号。

### Changed

- 无代码改动。本次 `npm publish` 唯一目的是让 npm 页上的 README 与仓库首页一致（npm 展示的是发布那一刻的 README）。

## 0.7.6 — 2026-10-26

一句话摘要：**等待从"猜时长"变成"等条件"，升级时旧配置不再静默降级** —— `browser_wait` 现在能等元素出现、等文字出现、等网络安静，条件达成那一刻就返回；同时 0.7.0 遗留的旧加载行第一次被主动报出来（此前它会让部署悄悄跑回默认值，两个强能力等于关着）。

### Fixed

- **旧加载行静默降级（升级坑）**：0.7.0 把三行 loader 并成一行 `- id: browser`，旧行不再被读取，但**没有任何提示**——补丁层里还写着 `- id: browser-tool` 的部署会直接按包内默认值运行（`allowEvaluate` / `allowCdp` 默认关闭），用户以为开着其实关着。实测在一个真实的 0.7.4 部署上就是这个状态：工具面只有 16 个，`evaluate` / `cdp` 全不在，而 YAML 里明明写着 `allowEvaluate: true`。新增 `src/legacy-config.ts`：启动时只读扫描 home 层与各 profile 层的 `cordis.patch.yml`，发现旧行就在宿主日志里报出**文件名 + 行号 + 改法**；同一个 DSH home 只报一次，读不到就静默跳过（这条检查永远不会阻止插件加载）。判据只认每行的 `name`（包名），**不认 `- id:`**——id 只是本地标签，别人的插件也可能把行叫成 `browser-tool`，按 id 报警会冤枉人。退役包（`dsh-browser-toggle` / `dsh-browser-playwright`）单独标一类：它们自带旧设置卡，会反复把配置改回旧写法，所以提示里点名"先去掉那一行"。
- **报错文案还在教旧名字**：`EVALUATE_DISABLED` / `CDP_DISABLED` 的消息此前写"去 browser-tool 插件上打开 allowEvaluate"。那个插件 0.7.0 就没了，照着改还是改不到。现在指向真正的位置：`cordis.patch.yml` 里单行 `- id: browser` 的 `tool.allowEvaluate` / `tool.allowCdp`，并提示设置卡会自动重写这一行。
- **快照工具的描述让模型去用一个不存在的工具**：合并 click / hover 之后描述里仍写着 `browser_hover`，模型照着调只会得到"没有这个工具"。改成 `browser_click` + `mode:"hover"`。
- **设置卡写回的 YAML 里 `diagnostics` 键重复**：`renderBrowserBlock` 既按参数写一行、又硬写一行 `diagnostics: false`。解析方各自取第一条所以之前没炸，但重复键在严格 YAML 里是非法的。删掉多余那行。

### Added

- **`browser_wait` 支持条件等待**：`selector`（元素可见）、`text`（可见文字出现）、`networkIdle`（500ms 无请求），与旧的 `ms` 四选一。条件达成立刻返回，并回报"等了什么、花了多少毫秒"；超时报 `ACTION_TIMEOUT` 并提示先取快照看状态，而不是盲目重试。旧行为完整保留：`session.wait(ms)` 一个字没动，`browser_wait { ms }` 照常可用。
- **`src/wait-conditions.ts`**：校验与执行分离，所以参数错误在**启动浏览器之前**就被拒；会话层自己也会校验一遍，程序化调用绕不过去。`timeoutMs` 默认 15000，上限由部署的 `maxWaitMs` 收紧。
- **公开导出（只增不减）**：`normalizeWaitCondition`、`describeWait`、`DEFAULT_WAIT_TIMEOUT_MS`、类型 `WaitCondition` / `WaitOutcome`；方法 `PlaywrightSession.waitForCondition()`，以及 `BrowserSession` 接口里对应的声明。
- **`tests/legacy-config.test.ts`（10 条）**：旧三行布局逐行报出、合并后的单行布局与注释掉的旧行都算干净、改名但沿用旧 `name` 的行也能抓、**别人的插件把行叫 `browser-tool` 不报**、退役包单独归类、警告文本含文件名/行号/替换写法与判据说明、home 与 profile 层都扫、干净的部署一声不响且同一 home 只报一次、home 不存在不抛错。
- **`tests/wait-conditions.test.ts`（9 条）**：无条件/双条件被拒、`ms` 边界不变、默认 15s 与部署上限、超时文案指向快照、selector / text / networkIdle 三条执行路径各一条（用假页面，不需要真浏览器）。

### Changed

- **说明书瘦身**：新增 4 个参数的同时把常驻成本**净减**——16 工具 11,179 → **11,095** 字符（−84），全量注册 15,782 → 15,698（−84）；字符与 token 的对照见 README 的成本表。压缩的是重复与冗词：快照、填写、弹窗、导航、标签五处描述，加上点击工具的四个参数说明；点击工具那张"每条规则必须还在"的守卫表（30 条）一条没动。

### Tests

- 全套 255 → **274 条**（+19）：通过 271、跳过 3、失败 0。

## 0.7.5 — 2026-10-26

一句话摘要：**两条安全洞补上，同时唤醒不再多开浏览器** —— 白名单从"门口打一次勾"变成"装在浏览器的请求上"，`allowEvaluate` / `allowCdp` 从工具层下沉到会话层（绕过工具直接拿服务也拒），两个任务同时要浏览器时共用一次启动，默认持久化模式下「最多几个会话」也真的算数了。

### Fixed

- **白名单可被绕过（安全）**：入口检查只覆盖 `navigate` / 带 `href` 的点击 / 切标签 / 开标签，页面自己 `location.href='外站'`、meta refresh、`<form action="外站">` 提交、网页自开的弹窗全都绕得过去。实测把名单设成 `127.0.0.1` 后，页面脚本一跳就落在了 `localhost` 上。现在新增 `src/navigation-guard.ts`，把名单**装在这个浏览器 context 的请求上**：发往名单外主机的**导航**当场掐断并报 `URL_NOT_ALLOWED`，**数据请求**（`fetch` / `xhr` / `EventSource`）同样掐断；`script` / 图片 / CSS / 字体 / 媒体这类渲染资源放行，否则页面只会看起来是坏的。空名单（默认）完全不接管路由，所以默认行为一个字没变。
- **302 跳转是请求拦截看不见的那一跳**：Chromium 在它自己的网络栈里跟随重定向，`context.route()` 根本不会为那一跳触发（实测）。所以每个动作收尾时还会核对页面**最终落在哪个主机**——落在名单外就报 `URL_NOT_ALLOWED`，并把标签页重置成 `about:blank`，绝不留一个可以继续驱动的越界页面。
- **evaluate / CDP 的开关只在工具层挡（安全）**：此前只有 `tool.ts` 检查 `allowEvaluate` / `allowCdp`，任何拿到浏览器服务的代码（兄弟插件、脚本）都能直接调 `session.evaluate` 跑任意页面 JS，或用 `session.cdp` 发白名单外的 `Runtime.evaluate`（两条都实测跑通）。现在 `session.evaluate` / `session.cdp` 自己就拒（`EVALUATE_DISABLED` / `CDP_DISABLED`），CDP 还要再过一道白名单（`CDP_DENIED`）。**没发布过的门禁算关闭**——部署没说「可以」就是「不可以」。
- **两个任务同时唤醒会多开浏览器**：`ensureContext` / `ensureBrowser` 没有在途合并，两个会话同时醒来都看到"还没有 context"，于是各自 `launchPersistentContext` 同一个 profile。实测后果比"多开"更难看：第二个死在 Chrome 的单例锁上，恢复流程**把正在运行的那个浏览器的锁文件删了**，而调用方收到的错误是「你没装浏览器」——锁被删正是之后关不干净、残留进程的来路。现在并发调用共享同一次启动，并且在途启动结束就清空；恢复路径也不再动活浏览器的锁文件。
- **`maxSessions` 在默认（持久化）模式不生效**：这个上限只写在非持久化分支里，而默认就是持久化模式，所以形同虚设。现在它按**会话句柄**生效：最久没用、且当前没有操作在跑的句柄会被回收，共用窗口一动不动，那个 owner 下次拿到一个新句柄（同一批标签页，索引回到 0）。顺便修掉 `browser-lifecycle.ts` 一处复制粘贴多出来的重复赋值。
- **设置卡可能把关闭的门禁显示成开着**：`publishGates` 原来上报的是「工具是否注册」，而 `registerDisabledTools: true` 会故意把关着的工具也注册（好让模型能发现它并读到说明），于是卡片把关闭的能力显示为开启。现在上报的是能力值本身。

### Added

- **`src/navigation-guard.ts`**：名单的请求层实现，含"文档请求 / 数据请求 / 渲染资源"三分类与拒绝记录。
- **公开导出（只增不减）**：`isHostAllowed`、`installHostGuard`、`BlockedRequest`、`evaluateDisabled`、`cdpDisabled`。
- **`tests/host-guard.test.ts`（4 条，真浏览器）**：空名单不插手（默认行为不变）、302 越界被拒并报出主机名、页面自己跳转永远到不了名单外、`fetch` 到名单外**服务器一个请求都没收到**。
- **`tests/gates-enforcement.test.ts`（5 条，不需要浏览器）**：没发布门禁时 `evaluate` / `cdp` 都拒、开了 CDP 门禁 `Runtime.evaluate` 仍被白名单拒、门禁开关对会话层依旧权威、`getGates()` 报的是能力值。
- **`tests/concurrency.test.ts`（3 条，真浏览器）**：三个会话同时唤醒共用一个窗口、两个会话同时唤醒共用一个浏览器、持久化模式下 `maxSessions` 按 LRU 回收句柄且窗口不动。
- **随包验收新增 `[0]` 段（3 条）**：不经工具层直接调 `session.evaluate` / `session.cdp` 必须被拒；开了门禁后 `Runtime.evaluate` 仍报 `CDP_DENIED`。

### Changed

- **行为变化**：代码层调用 `evaluate` / `cdp` 现在也要过门禁，且未发布门禁 = 关闭。走工具层的老路径行为不变（工具层先给出同样口径的错误）。
- **`allowedDomains` 的语义收紧**：填了名单，就不再只是"插件不去"，而是"这个浏览器不去"。
- 三个测试文件（`provider` / `regressions` / `scenarios`，另加 `live-smoke`）显式发布门禁——它们本来就直接调 `session.evaluate`，等于把自己声明成"开了开关的部署"。

### Tests

- 全套 243 → **255 条**（+12）：通过 252、跳过 3、失败 0。
- `npm run verify` 57 → **60 项**：`[0]` 段三条是新增的门禁回归闸。

## 0.7.4 — 2026-10-23

一句话摘要：**设置卡可以切换有头 / 无头** —— 运行时开关，不用改 YAML、不用重启 DSH；切换在**下一次操作**时生效（先导出登录态，再按新模式重开窗口）。默认仍是有头。

### Added

- **「浏览器窗口」开关**：设置卡新增单选「显示浏览器窗口（有头）」/「后台运行（无头）」，选择存进 `~/.dsh/dsh-browser-playwright.state.json`（与页面识别方式同一套 runtime-state），重启后仍记住。改完在**下一次浏览器操作**时重开窗口生效——不会打断正在进行的调用；代价是标签页和未提交的表单会丢，登录状态会先导出、不会丢。
- **`POST /api/browser-playwright/window { headless }`**：校验布尔值，返回生效值与 `changed`；`GET /state` 同时返回 `headless` / `headlessUserChosen` / `headlessConfigured`，卡片据此显示「当前 / 你选的」。
- **界面明确写清无头的代价**：无头模式下「看得见、能随时接手」的前提不成立——验证码/二次验证只剩提示，没人能在窗口里替你点；只在无人值守且接受这个代价时用。

### Changed

- **provider 按「期望模式 vs 实际启动模式」懒重开**：`desiredHeadless()` 读运行时选择（无选择时回退 `launch.headless`）；每次 acquire 前比较 `launchedHeadless`，不一致就先 `dispose()`（导出登录态、关窗）再按新模式启动。已经在用的 owner 切换模式也会被重建，而不是「下次重启才生效」。
- **`launch.headless` 仍是配置默认**：配置里写什么就是没在卡片上选过时的默认值；两处启动路径（持久 context / legacy browser）都改为读解析后的值。

### Fixed

- **挑战页提示语随窗口模式变化**：无头模式下原提示仍说「浏览器窗口就在你桌面上，等人去点」——那个窗口不存在。现在无头时改为明确说「HEADLESS、没有窗口可完成验证；要么把窗口模式切回『显示浏览器窗口』让人处理，要么换一种方式」，并保留「不要盲目重试」的纪律。有头模式的措辞不变。

### Tests

- 运行时状态：窗口模式持久化、configured 默认只在没有用户选择时生效（2 条）。
- provider：`desiredHeadless()` 用户选择优先于 `launch.headless`（1 条，无浏览器启动）。
- 真机验收：有头启动 → 切无头（重开、会话句柄替换）→ 切回有头，状态文件落盘。

## 0.7.3 — 2026-10-20

一句话摘要：**设置卡新增「缓存与磁盘」** —— 把浏览器 profile 的纯缓存、%TEMP% 里的 dsh-* 残留、更新器残留、请求图缓存做成可预览、可逐项清理的面板；顺手修掉三处测试把临时目录泄进 %TEMP% 的根因。运行时代码零改动。

### Added

- **设置卡「缓存与磁盘」区块**：四类目标（浏览器缓存 / 临时残留 / 更新器残留 / 图片变体缓存）显示各自字节数与文件数，勾选后先「预演」看能释放多少，再「确认清理」；结果逐项报告释放量与跳过原因（占用中 / 权限 / 其它版本）。
- **`src/cache-clean.ts`**：纯 `node:fs` 模块，两个入口 `scan()` / `clean()`。安全边界写在代码里而不是提示词里：目标是**枚举 id**（`browser-cache` / `temp-residue` / `updater-residue` / `attachment-cache`），路径一律由 DSH_HOME 与已知系统位置推导，请求体里的字符串永远不拼进路径；浏览器 profile 只删 Chromium 的纯缓存目录（Cache / Code Cache / GPUCache / ShaderCache / GrShaderCache / DawnCache / DawnGraphiteCache / ScriptCache / `*_crx_cache`），Cookies、Local Storage、Service Worker、IndexedDB、Network、Preferences 一律不碰。
- **`GET /api/browser-playwright/disk/stat`** 与 **`POST /api/browser-playwright/disk/clean`**：沿用已有的 `x-dsh-plugin: browser-toggle` 防伪头（GET 与 POST 都验）、JSON 校验、枚举校验；失败逐条返回 `{ path, reason }`，不折成一个笼统错误。`~/.dsh/cache/attachments` 可清，`~/.dsh/attachments/v1/objects`（会话引用的原图）永不在清理范围内，只在统计里报大小。
- **`tests/cache-clean.test.ts`**：9 条 fixture 用例——白名单内删干净、Cookies 与 Local Storage 一个不动、`dryRun` 不落盘、新临时目录预演时标 `in-use`、只清当前版本的更新器文件、附件缓存清空而会话原图保留、目标 id 拒绝任意路径、路径推导、字节格式化。

### Fixed

- **三处测试泄漏 %TEMP%**：`runtime-state.test.ts`、`provider.test.ts`、`login-state.test.ts` 用 `mkdtempSync` 创建的 `dsh-browser-state-*` / `dsh-provider-state-*` / `dsh-login-state-*` 目录从来没删，跑一次测试就在临时目录里留一堆空壳；现在各自登记并在 `after()` 里删掉。
- **Windows 只读文件**：清理时先尝试普通删除，失败再 `chmod` 去掉只读位重试；**删成功之后才计入释放量**，不再出现"报了删除但一个没删"的假账。

## 0.7.2 — 2026-10-19

一句话摘要：**设置卡推倒重做** —— 用户要求按 DSH 设置页规范重新设计：首屏只留「主开关 + 三个分区摘要」，所有长说明收进折叠。0.7.1 因卡在 npm staged 状态作废（版本号让给这一版）。

### Changed

- **设置卡重做**：主开关一行；「页面读取方式」两个紧凑单选项 + 一个「两种模式到底差在哪」折叠；「工具权限」三个开关（任意 JS / 原始 CDP / 诊断工具）+ 一个「这些开关具体放行什么」折叠，标题行直接显示「N / 3 已开启」；「已登录的站点」默认收起，标题行只给「N 个域 · M 个 cookie」，展开后仍按公司分组折叠。名单每行只保留域名 + 说明 + cookie 数，逐个站点的四个 OWASP 信号不再塞在主视图里。
- 卡片文案统一为"人话"，不再出现 evaluate / cdp / 引擎 / legacy / aria 这些词。

# Changelog

Bilingual by intent: the version headings and the summary of each release are given in both
languages, the individual entries follow the language the surrounding code and docs use.

## 0.7.1 — 2026-10-19

一句话摘要：**只修文档与一处口径** —— 外部评分（8.9/10）点名的问题：CHANGELOG 的数字手写写错、对比表把五个闸门写成三个、有头模式的 viewport 仍然不生效却没标注。行为零变化。

### Added

- **设置卡新增第三个工具开关：诊断工具**（`browser_console_messages` / `browser_network_requests`）。与 `evaluate` / `cdp` 同一套机制：`POST /api/browser-playwright/gates` 现在接受 `diagnostics`，home 补丁块的整行 config 一并写入，`tool.ts` 把**实际生效值**（而不是猜的）发布给卡片；卡片上显示"当前：N 个开着"也把这一项算进去。
- **「已登录的站点」默认折叠**：标题行直接给出「N 个域 · M 个 cookie · 点击展开」，点开才渲染说明与名单（分组仍各自折叠）。设置页不再被这份名单占掉大半屏。

### Fixed

- **CHANGELOG 0.7.0 的数字按实测改正**：常驻是 **16 工具 / 11,179 字符**（此前手写成 11,005 字符，token 数也跟着漂），对比基线 18 工具 / 12,755 字符保持不变，字符降幅 **−1,576（−12.4%）**。这是连续第三个版本出现"主文档被守卫钉住、CHANGELOG 叙事手写漂移"——本轮起新增加一条守卫：**最新一节 CHANGELOG 不许出现手写的 `≈ N token/轮` 数字**，要写就写实测命令与结果表。
- **对比与优势.md 的闸门清单**："五个闸门"此前只列了 `evaluate` / `cdp` / `extract` 三个名字，补上 `console_messages` / `network_requests`，并把它与全量注册的字符差从旧的 2,853 更正为实测 4,603 字符（token 换算见 README 成本表）。

### Changed

- **有头模式的 `viewport` 标注**：`browser-lifecycle.ts:44` 用 `viewport: null` 跟随真实窗口，所以 `launch.viewport` 只在 `headless: true` 时生效；README 配置示例与 Known Limitations 现在明写这一点（此前"配了也不生效"没有任何提示，被外部评分连续四次点出）。

## 0.7.0 — 2026-10-19

一句话摘要：**两个插件合成一个** —— 设置卡片并入本包；加载行从三行收成一行（这是 `dsh-client-modules` 允许本包带 client 模块的前提），独立的 `dsh-browser-toggle` 退役。

### Breaking

- **一个包一行 loader**：`cordis.patch.yml` 现在只插 `- id: browser` / `name: 'dsh-browser-playwright-codex'`，三块配置收进嵌套的 `service` / `playwright` / `tool`。旧的 `browser-playwright`、`browser-tool` 行不再被读取；loader 整体替换 config，迁移时三节都要写全（设置卡会自动重写 home 补丁层里的那一块）。
- 版本跳到 0.7.0，因为配置形状变了。

### Added

- **设置卡随本包发布**：`dsh.client` + `./client` 导出，卡片仍在 `/api/browser-playwright/*` 上提供总开关、页面识别方式、两个强力工具闸门与已登录站点名单。
- **单 loader 行守卫**（tests/plugin-entry.test.ts）：`cordis.patch.yml` 不得再出现本包的子路径行，否则卡片会重新变成非法。

### Changed

- **两个诊断工具改为门控**：`browser_console_messages` / `browser_network_requests` 不再常驻 —— 新增 `tool.diagnostics: false`（默认关），开启后才注册。常驻成本 **18 工具 12,755 字符 ≈ 3,543 token/轮 → 16 工具 11,179 字符 ≈ 3,105 token/轮（−438，−12.4%）**；全量注册仍是 21 工具 15,782 字符 ≈ 4,384。
- **快照瘦身（运行时大头）**：无名无状态的 `generic` 包装层不再逐层输出（真实页面常把一个链接包在 7~8 层 div 里），显示用 `href` 去掉追踪参数（`utm_*` / `gclid` / `rsv_*` / `sa` 等）并截到 160 字符。百度结果页形状的样本：**6,169 → 2,557 字符（−58.6%）**，行数 108 → 24。refs 与点击行为不变 —— 省的是模型读到的东西。
- 闸门写入块改为**整行 config**（新标记 `# >>> dsh-browser:`），并兼容旧的 `dsh-browser-toggle` 标记就地替换 —— 避免同一个 id 被两段 patch 争抢。
- `scripts/shipped-gates.mjs` 按新行名读取出厂闸门；`scripts/build-client.mjs` 把 `client/client.js` 复制进 `lib/`。

## 0.6.6 — 2026-10-17

一句话摘要：**四份独立审查（文档漂移 / 代码对抗 / 发行打包 / 中性冷读）查出的问题集中修掉**——两条安全缺陷、几处"假成功/假失败"、随包自检的假承诺、发布门禁漏洞与一批文档漂移。

### Security

- **点击白名单可被祖先 `<a>` 绕过**：`browser_click` 的 `ref` / `text` / `precise` 三条路径只校验**被点元素自身**的 href，外层 `<a href="http://外站/">` 包住它时点击会导航到站外并返回成功。现在改为「自身 → 最近祖先 `<a href>`（穿 shadow host）」，与裸坐标路径同层，统一交给 URL 策略。两处独立审查各自用本地 fixture 复现过。
- **密码/验证码/卡号曾进入 prompt**：`browser_extract` 把 `pageData()` 拼进辅助模型的 prompt，而 `pageData()` 采集输入框**当前值**——登录页的明文密码会随请求发出去（实测 prompt 里出现 `hunter2`）。现在 `type=password` 与 `autocomplete` 为 `current-password` / `new-password` / `one-time-code` / `cc-number` / `cc-csc` / `cc-exp` 的字段一律置空值，**字段本身保留**（模型仍知道"这里有个码要填"）。

### Fixed

- **填表核对两头错**：上一版把回读改成严格相等后，页面自动改写格式的输入框（全大写、千分位 `1,000`）被误判成"没写进去"，而 `browser_fill` 的描述恰恰把 input-mask / currency 列为预期场景；更早的版本则相反，`ABCD→ZZZZ`、`John→Jane` 会被判成功。现在的归一化只放过"页面改写、不是我们写错"：NFKC + 去大小写 + 去掉非字母数字；`1000≡1,000`、`abc≡ABC` 通过，`ABCD↔ZZZZ`、`1234↔12345` 仍然失败。contenteditable 也不再假失败（改读 `textContent`/`innerText`）。
- **挑战页识别的两处回归**（本轮自查引入的）：给控件层加"页面得够空"的门控后，**正常登录页里嵌的真 reCAPTCHA / hCaptcha / Turnstile 完全不再识别**（登录页正是主要场景），已移除该门控；`CAPTCHA_ROLES` 曾删掉 `iframe`，导致名字就叫「验证码」的非厂商 iframe 不被识别，已恢复。
- **`[nothing here]` 提示三类误报**：静默页扫描深度 4 → 8 层（正文藏得深的正常页曾被判"几乎没有文字"，与同一结果树里的正文自相矛盾）；无标题的裸文档（`about:blank`、直接打开图片）不再提示；有挂起弹窗时不出这条（否则与 `[dialog]` 指令冲突）。
- **提示互斥**：已判定为拦截页时不再叠 `[http NNN]`；已识别为挑战时不再叠行为兜底提示。

### Added

- **测试 159 → 220**（+61）：挑战识别 50 条（含真实页面测得的门控数值与反例：讲 hCaptcha 的文章、`验证码说明` 帮助链接、`获取验证码` 按钮、百度搜索页标题）、真浏览器端到端 6 条（真实 `cf-mitigated` 头、无签名拦截面被行为兜底抓住、`interactiveOnly` 下 iframe 仍识别、单页应用改 URL 后旧响应头不复用、真实 404 显示状态码、真实访客门显示静默页提示）、安全回归 5 条（外链祖先点击被拒、密码/OTP 不进 prompt、contenteditable 成功、同长度不同值失败）、本机路径守卫。

### Changed

- **随包自检不再在 npm 安装形态崩溃**：`scripts/dsh-browser-verify.mjs` 的「`lib/` 与 `src/` 同步」一组在没有 `src/` 时**跳过**并打印说明，退出码 0 —— 安装形态显示「全部通过 (56 项，跳过 1 项)」，仓库形态仍是「(57 项)」。README / CHANGELOG 此前承诺的"装上即可跑"现在才真的成立。
- **依赖不再全是 `*`**：`@deepseek-ai/schemastery` 固定 `^3.18.4`，peer `cordis >=4.0.4`、`dsh-llm` / `dsh-tools >=0.2.0-rc.1`。修前空项目安装会解析到 `dsh-tools 0.0.1-rc.1`、`dsh-llm 0.0.1-rc.5`（远旧于测试基线）；修后解析到 `0.2.0-rc.2`。代价：不同版本元组的预发布版（如 `0.2.1-rc.*`）会收到 **peer 警告**（不是失败，pnpm 默认不严格）。
- **发布门禁补齐**：CI 增加 `npm run typecheck` 与 `npm run preflight`（与 `prepublishOnly` 对齐）；CI 与 publish 都新增「`npm run build` + `git diff --exit-code -- lib`」守卫——以前先 build 再比 mtime，`src` 改完忘重建也能全绿，而 `dsh plugin add github:…` 的安装路径会拿到旧 `lib/`。
- **文档漂移**：独立审查列出 13 条硬错误 / 11 条过期 / 8 条矛盾 / 8 条缺失，全部修掉——随包文档死链由 12 条清零（改 GitHub 绝对链接）、测试计数与成本数字按实际命令重取、`npm test:live` 与 `browser-plugin/dev.cordis.yml` 这类跑不通/不存在的引用纠正、URL 白名单不再声称覆盖 `hover`（实际不覆盖）、补写 `snapshot.engine` 说明，并在 `中文说明.md` 新增 **§4.14 挑战页识别**（四层判定与两条结果提示，明确"产出提示不是阻断，认不出来就停下来问人"）。许可表述收敛为：代码与说明文档 MIT，CC BY-NC-SA 仅限 `FOCUS-STEALING.md` / `MODE-TRADE-OFFS.md` 两篇分析长文。
- **`.gitignore` 补登录态**：`dsh-storage-state.json` / `browser-profiles/` / `profile/`。默认写在 `~/.dsh/browser-profiles/`（仓库外），但只要有人把 `launch.profileDir` 指进 checkout，那个文件里就是明文 cookie。

## 0.6.5 — 2026-10-16

一句话摘要：**挑战页识别不再靠一份关键词表** —— 判定改成「厂商自有的机器信号优先，认不出来就问一句『页面变了吗』」，所以新出现的验证方式也能被接住；顺带清掉漏网的 4 处本机路径，并把 npm 包里 12 个用不上的开发脚本收成 2 个。

### Changed

- **挑战页识别重做成分层判定**（新增 `src/challenge-signatures.ts`，重写 `src/challenge.ts`）。原来只有一份中英混杂的词表，而且词表里**根本没有「验证码」「安全验证」「拖动滑块」这些中文说法** —— 也就是说 README 承诺的「遇到验证码会停下来」，在中文站点上大半不成立：百度系的「安全验证」、滑块页的「拖动滑块完成拼图」一个都识别不到，插件会当作普通页面继续点。现在按**稳定性**排序，而不是按覆盖率：
  1. **主文档响应头** —— 厂商对外的公开 API：`cf-mitigated: challenge`（Cloudflare 官方文档就是教用户读这个头）、`x-amzn-waf-action: challenge`（AWS WAF）、`x-iinfo`（Imperva）、`x-datadome*`（DataDome）。为此在 `src/page-diagnostics.ts` 已有的 `page.on('response')` 里认出**主文档导航响应**，把 status 与头透传进快照（`BrowserSnapshot.response`）。只认**产生当前文档的那次响应**：单页应用改了 URL 却没有文档加载时，旧响应不再复用 —— 否则会在一个好好的页面上报出墙；退回低层是安全的失败方向。
  2. **厂商控件自己的无障碍名** —— reCAPTCHA / hCaptcha / Turnstile / Arkose / PerimeterX 的 iframe 标题就是他们自己的产品名；非 iframe 节点上的同名 token 必须**另有**「请你验证」字样才算数，而且那份旁证语汇**排除了它自己**（`reCAPTCHA` 里就含 `captcha`，不排除的话这条守卫是空的 —— 第一版就是这样，被测试当场抓出来）。
  3. **文案（最后手段）** —— 标题里的 `安全验证` / `Just a moment...`，或控件上的命令式文案（`请输入验证码`、`拖动滑块完成拼图`）；按「动词族」组合匹配而不是逐句枚举。**只有控件角色**（输入框 / 按钮 / 图片 / 滑块…）能凭「验证码」二字触发，`验证码说明` 这种帮助页链接不触发；`获取验证码` / `发送验证码` 这类正常登录控件也排除（另一个被测试抓出来的误判）。
  4. **行为兜底（不认识任何厂商）** —— 动作之后 URL、标题、元素集合完全没变、且页面上几乎没有别的可点，就在这次结果里附一句「没有可见变化」，并**明说这是猜测**。这一层覆盖所有没有签名的厂商：新出现的验证方式靠它接住，代价只是多问用户一句，而不是拿账号去撞墙。
- **`interactiveOnly` 不再把 iframe 剪掉**（`src/injected.ts` 与 `src/snapshot-aria.ts` 两个引擎都改）：iframe 的无障碍名就是内嵌控件自己的标题，是第 2 层唯一的证据。原来这个省 token 的开关一开，等于把验证码识别关掉 —— 一个**静默失效**。
- **已经认出是拦截面时，不再叠那句兜底提示**：「这是墙、原因是什么」才是可执行的信息，再叠一句更含糊的警告只是多花 prompt。
- **清掉仓库里漏网的 4 处本机绝对路径**（`README.md`、`PLUGIN-README.md`、`SNAPSHOT-RULES.md`、`scripts/autocommit.ps1`）。0.6.1 声称清干净了，实际漏了这四处；而它正是外部评审用来判断「这个项目离开作者的电脑就转不动」的证据。**这次改成脚本守**：`tests/doc-reality.test.ts` 新增守卫，扫全仓手写文本文件里「盘符 + 至少一段目录」的路径（已用探针验证：三条真实路径全部抓到，仓库里唯一命中是给读者的 `D:\path\to\…` 占位符，由白名单排除）。
- **npm 包从 85 个文件收到 75 个**：`files` 里那一整个 `scripts/` 收成逐个文件的白名单，只留 `doctor.mjs` 与 `dsh-browser-verify.mjs`（这两个只依赖 `lib/` 与 harness，装到 npm 的用户**能直接跑**）。顺带修掉一处假承诺：README 原来说 `measure-prompt-cost.mjs` 也随包可跑，但它依赖 `src/` 与 `shipped-gates.mjs`，在装好的包里**从来跑不起来**。`scripts/preflight.mjs` 的 `SHOULD_SHIP` 现在钉住这两个脚本，防止以后再被顺手丢掉。
- **新增上手一节「第一个任务」**（`README.md` / `PLUGIN-README.md` / `中文说明.md`）：三条可以直接复制的话 + 你会看到什么 + 第一天两个习惯（先看再点、不可逆的那步说停）。四家外部评审独立提到「装完不知道第一步干什么、文档过载」，而 `examples/` 目录一直不存在。

### Added

- `tests/challenge.test.ts`：**35 条**用例，正例与**必须不触发**的反例各占一半 —— 讲 reCAPTCHA 的文章、`验证码说明` 帮助链接、`获取验证码` 按钮、只是提到「请输入验证码」的长段落、普通搜索页、只有「安全」二字的标题。另有一条守卫：旁证语汇不得被任何厂商自己的名字满足。
- `tests/scenarios.test.ts`：**4 条真浏览器端到端**。①真实 `cf-mitigated: challenge` 响应头一路走到渲染结果（钉住「监听 → 快照 → 判定 → 模型读到的文字」这条链，单测盖不住）；②一个**完全没有任何签名**的拦截面（标题「请稍等」、一个点不动的按钮）由第 4 层兜底抓住，测试**先断言 `detectChallenge` 返回 null**，证明它不是靠签名抓到的；③`interactiveOnly` 下 iframe 名字仍在；④单页应用改 URL 后旧响应头不复用。
- `tests/snapshot-aria.test.ts`：`interactiveOnly` 保留 iframe 的用例。
- `tests/doc-reality.test.ts`：本机路径守卫（见上）。

### Fixed

- **`PlaywrightSession.blockedSnapshot` 从未声明返回类型**，于是 `navigate()` 的推断返回类型变成一个联合类型，新加的字段在类型上根本不存在。类型检查抓出来的，不是运行期 —— 这正是把 `typecheck` 扩到 `tests/` 的价值。
- **兜底指纹原来只读两层**：深层文字变化会被误判成「页面没变」，于是在一个正常页面上报出「没有可见变化」的假警告。现在读到 4 层。

## 0.6.1 — 2026-10-16
### Changed

- **清掉仓库里的本机绝对路径**：`DIALOG-POLICY.md` 里那条 `D:\dsh-plugins\…` 与 `codex-rules.md` 里那条 `C:\Users\…\.codex\…` 换成通用说法；`ci.yml` 里写死的验收计数（"(52 checks)"，实际 57 项）改成由脚本自己打印，从此不会再漂移。三处都是外部模型评审当场读出来的。
- **SECURITY.md 的扫描数字更新为 2026-10-16 对 0.6.0 的实测**：dsh.so 的 `dsh-plugin-vet` 扫出
  **1 Critical / 3 Warning / 25 Info**（80 个文件），此前记的是 v0.5.3 的 1 / 3 / 22（75 个文件）。
  Critical 与 Warning 的**条目**没变（Critical 仍是 `browser_evaluate` 的 `new Function`），只有 Info 随代码增长增加。
  （旧数字来自我们的上一次扫描；新数字来自 dsh.so 的独立扫描，用于核对。）

## 0.6.0 — 2026-10-16
一句话摘要：**`browser_fill` 现在也接受 `value` 这个参数名**（模型按语义猜也能一次成功），缺值时给的是指路错误，而不是"缺少属性 text"。

### Added

- **同一家公司的域折叠成一行**（用户："这种一个类型的肯定要放一起啊"）：对照表升级成「说明 + 归属公司」，
  载荷每行带 `group: { key, label }`，卡片按公司折叠（京东系 / 阿里系 / 字节系 / 微软系 / Meta 系 /
  Google 系 / 广告与统计平台），组行显示成员数与整族汇总，展开看单个域；只剩一个成员的组自动退回单行。
- 顺带修掉上一版说明行里**不配对的括号**：有网页标题时反而会把 cookie 计数吞掉（只在有标题的行上出现）。

### Added

- **每一行写明"这个域名是什么"**（用户："我都不知道我登的这些是什么"）：优先用**网页自己的标题**
  （浏览器与密码管理器的做法，网站自己报的名字，不出网），其次包内一份**离线对照表**
  （`src/site-aliases.ts`，60 多条：国内平台、京东系一大家子、国外服务，以及被明确标注的广告/统计域），
  认不出的只显示域名、不编。广告/统计域被标出来本身就是提示 —— 它出现在"像登录态"里通常说明判据被
  数据相似性骗了。`LoginSite` 新增 `alias?` 与 `title?`（标题由 `session.siteTitles()` 提供，
  `page.title()` 是异步的，所以该方法是 async）。

### Fixed

- **`browser_fill` 参数名歧义（评审 A1）**：`value` 作为 `text` 的别名被接受，两者都给时 `text` 优先。缺值时抛 `PARAM_MISSING`，消息同时点出两种写法，并说明"`text` 是要填入的值（要点可见标签请用 `browser_click`）"；这条检查在**获取会话之前**，所以参数传错不会白开一个浏览器。schema 里 `text` 不再是 required —— 参数 DSL 是扁平属性表、required 只能逐属性标，表达不了"text 与 value 二选一"，只能在处理函数里兜，代码注释写明了原因。
- **`PLUGIN-README.md` 的安装命令指向不存在的包**：它写着 `add dsh-browser-playwright`（0.4.0 改名前的旧包名，npm 上没有这个包）。已改为当前包名、标题同步；并修掉上一批我加错的说明 —— `git log --follow` 显示这份文件在初始提交里就叫 `README.md`，是本插件自己的英文自述，**不是**上游插件的文档。

### Changed

- 文档的常驻成本数字同步为实测值：20 工具 **15,269** 字符 ≈ **4,241** token/轮（全量注册 23 工具 18,122 ≈ 5,034），README / PLUGIN-README / 中文说明三处一致。本次改动净增约 236 字符（≈ +65 token/轮），是别名说明的代价。

### Changed（破坏性：工具面 20 → 18）

- **click / hover / click_at 合并成一个 `browser_click`**：三者的能力一个没丢，用两个开关表达 —— `mode:"hover"` = 只揭示不激活（原 `browser_hover`），`precise:true` = 几何中点兜底路径（原 `browser_click_at` 的 ref 模式），`x`+`y` = 裸坐标（原 `click_at` 的裸模式）。
  新旧对照：`browser_hover { ref | text }` → `browser_click { mode: "hover", ref | text }`；`browser_click_at { ref }` → `browser_click { ref, precise: true }`；`browser_click_at { x, y }` → `browser_click { x, y }`。
- **常驻成本**：20 工具 15,269 字符 ≈ 4,241 token/轮 → **18 工具 12,745 字符 ≈ 3,540 token/轮（−701，−16.5%）**；全量注册（含三个闸门工具）23 → 21。
- **守卫随之调整，而不是被绕过**：`tests/tool-descriptions.test.ts` 的 `RULES` 表从三个键并为 `browser_click` 一个键（29 条），覆盖原来 46 条里的核心；`SNAPSHOT-RULES.md §5` 的长度预算改成"每条 ≤1650；承接过多个同类工具的合并工具 ≤2400；整个描述面合计 ≤11500"，并写明理由 —— 去重后仍要 ~2165 字符才能把"精确点击兜底""悬停揭示失败怎么办"这两段失败路径一条不丢地说完，而它们属于规范里的五要素，不许删。

### Fixed

- **「已登录的站点」的归属模型与判据都错了**（这份功能第一次吐出真实名单时暴露的：231 个域、1177 个 cookie，
  `pubmatic.com`（广告交易所）27 个、`mmstat.com`（统计）30 个都排在前面，展示的 60 个**全被标"推测"**）。
  按两个成熟做法重写：
  1. **第一方归属**（Firefox Total Cookie Protection 的模型）：cookie 属于"你当时浏览的那个站"，
     不是"设它的那个域"。现在只把**浏览器真的访问过**的域当候选（用当前打开页面的 URL，**不读浏览历史**；
     浏览器没开时用导出文件里的 localStorage origins 顶上），其余只报个数（`thirdPartyTotal`）、不进列表。
  2. **OWASP 的会话特征**：`httpOnly` 且（会话级 或 值像令牌）才算"推测登录"；**名字与 cookie 条数不再作为依据**
     （上一版正是靠它们把广告域排到了前面）。值只在 `session.cookieJar()` 里被折算成一个布尔（`tokenLike`），
     值本身不出那个函数 —— 红线不变。
  另外：载荷补上诚实的统计（`likelyTotal` / `total` / `thirdPartyTotal`），卡片默认**只显示像登录态的**、
  可展开其余，每行给出可核对的证据（cookie 数 / httpOnly / 会话 / 值像令牌）；域级名单补上广告交易所
  （pubmatic / criteo / adnxs / rubiconproject / scorecardresearch / adsrvr / taboola / outbrain 等）。
  接口 `summarizeLoginSites` 的第 4 个参数改为**具名选项**（`{ visited, maxSites }`）—— 位置参数在这个位置
  太容易传错，改的时候就踩了一次。

### Added


- **设置页新增只读的「已登录的站点」名单**（配套件 `dsh-browser-toggle` 的卡片里）：provider 从浏览器自己的
  cookie 推断哪些站点像登录着，按可注册域聚合（含 `com.cn` / `co.uk` 这类多段后缀），剔除分析/风控 cookie
  （`_ga`、`__cf_bm`、`Hm_lvt_*`、`BAIDUID` 等），再按 httpOnly、有效期与名字特征打分，界面标"推测登录"。
  **出去的内容只有域名、条数与布尔信号 —— 没有 cookie 的名字，也没有值**；`src/login-sites.ts` 在唯一入口
  丢弃 `value`，测试断言整份产出序列化后搜不到任何名字或值。
  数据是内存态（不落盘），模型看不到（不注册工具、不进 diagnostics），唯一出口是
  `GET /api/browser-playwright/logins`，且强制 `x-dsh-plugin` 自定义头（不带即 403，有测试盯着）。
  新增 `tests/login-sites.test.ts`（8 条）与 `src/login-sites.ts`；会话接口 `BrowserSession` 增加
  `cookieJar()`（只返回 name/domain/expires/httpOnly/secure）。
- **顺手补掉一个真实缺口**：`GET /api/browser-playwright/state` 此前**不校验** `x-dsh-plugin` 防伪头
  （四个路由里唯一一个），现已补上；客户端读写都带头。这是加登录名单时顺手发现的 —— 一个暴露部署开关状态的
  GET 不该裸奔。

- **`tests/doc-reality.test.ts` 第 6 条守卫**：文档里的 `dsh plugin … add <spec>` 必须指向真实来源（本包名、本仓库 `github:` 或 URL、`link:`），引用上游命令的行除外。
- **README 的工具参数签名（评审 B2）**：新增 “Parameter signatures” 段，列出全部 21 个工具（18 常驻 + 3 个闸门，闸门工具带标记）的参数与必填性（`*` 必填 / `?` 可选）。
  **签名是从活的工具面导出的，不是手写的**；`tests/tool-schema.test.ts` 新增守卫逐项比对 README 与 schema —— 工具多一个少一个、参数名或必填性漂移都会红，并且这条守卫是用“故意把 README 写错一版”验证过确实会红的。中文说明的工具表本来就有参数列，英文 README 之前完全没有，调用方只能靠猜（`browser_fill` 的 `value` 就是这么猜错的）。
- 测试：schema 层断言别名在 schema 中可见、`ref` 是唯一必填；行为层断言用 `value` 填的值**真的进了页面**（以它触发的搜索结果为证），以及缺值时错误同时点出两种写法与 `browser_click`。

## 0.5.5

一句话摘要：**把 `NOTICE.md` 补进 npm 包**（此前从未随包发布过），并把发版审计固化成 `npm run preflight` —— 挂在 `prepublishOnly` 上，不通过就发不出去。

### Fixed

- **`NOTICE.md` 从未随包发布**：`package.json#files` 里没有它，而 npm 只会自动带上 `LICENSE`、不会带 `NOTICE`。那份文件说明的是"MIT 衍生部分保持 MIT、只有本项目的分析性散文才是 CC BY-NC-SA"，属于归属声明，必须送到用户手里。已加入 `files`：现在包内 79 个文件，含 NOTICE.md。
- 上游那个插件的 README 放在仓库根目录，容易与本包混淆（它写着旧包名与旧版本号）—— 顶部加了一行说明。
- 0.5.4 的 CHANGELOG 条目描述"哪里写错了"时，把失效路径与失效行号照抄进了正文，于是审计（正确地）把它们当成真引用。改为描述而不照抄。

### Added

- **`scripts/preflight.mjs`（`npm run preflight`）**：发版前审计，并挂到 `prepublishOnly`（`build && test && verify && preflight`）。检查项：
  - 包里装了什么 —— 必备文件清单（NOTICE / LICENSE / SECURITY / CHANGELOG / locale / cordis.patch.yml）、`lib/` 必须在、`src/` 与 `tests/` 与 `.bak` 必须不在；
  - 文档"关于世界的断言" —— 本包版本号、写死的工具数、写死的总 token 数、旧包名、反引号路径、「文件:行号」是否越界、markdown 相对链接是否失效；
  - 基线取自**命令本身**（`npm run cost`、`node --test`），不是文档自述；
  - 输出分 **✗ 必须修 / ？ 待确认 / ✓ 已核对** 三类，规则刻意收窄避免噪声。

## 0.5.4

一句话摘要：**把第三方评审（2026-10-11，8.6/10）指出的"对外表述与现实脱节"修干净，并把这些说法变成守卫** —— 运行时行为零变化。但 README / SECURITY / NOTICE 是**随包发布**的，所以必须发一版：不发版，从 npm 装的用户看到的仍是那句"不在 npm 上"。

### Fixed

- **README 声称"这个包不在 npm 上"**（与同一文件里的 `# from npm` 自相矛盾）：包从 v0.5.1 起已在 npm 上。改为「From npm (published since v0.5.1)」并给出 npm 安装命令，仓库与本地 link 两种方式保留。
- **NOTICE.md 的 7 个路径全部失效**（这 7 份文档都写成 `docs/` 前缀，实际都在仓库根目录）：已按根相对路径改正。同一段里指向**上游文档**的 `docs/browser-safety.md` 保持原样 —— 那是给读者的来源索引，不是我们的文件。顺带修掉 `MODE-TRADE-OFFS.md` 里同类一处。
- **README"安全一览"写死"2 Critical"**，而 dsh.so 当前扫描是 **1 Critical / 3 Warning / 22 Info**（v0.5.3、75 文件）：改为不含数字的说法。
- **SECURITY.md §2 与表格按当前扫描重写**：Critical 就是 `browser_evaluate` 的动态求值（`src/session.ts` → `lib/session.js`，出厂关闭）、3 条 Warning、22 条 Info；v0.4.9 的 2/5/26 作为历史留在引用块里，并写明"以他们的报告为准"。
- **SECURITY.md 里"某个文件 + 行号"式的引用在 0.5.x 拆分后失效**（该文件现在 55 行）：改为模块名 —— 行号会漂，模块名不会。
- **三份发帖草稿里的"2 个 Critical"**：去掉数字，改为"那个 Critical"。
- **几处把上游文件写得像我们自己的**：`docs/articles/focus-stealing.md`、`patches/README.md`、`codex-rules.md` 里标明那是**上游仓库**的文件。
- **README 增加 "Compatibility" 段**：写明构建与测试用的 DSH 版本是 `0.2.0-rc.1`、peer 范围故意留 `*`（换新版 harness 仍可安装）、升级后跑 `npm run doctor` 复核本插件导入的具名导出是否还在。

### Added

- **`tests/doc-reality.test.ts`（5 条守卫）**，把"文档对世界说的话"变成 CI 会拦的事实：
  1. 现行文档不得声称"不在 npm 上"（CHANGELOG 是历史，跳过）；
  2. README 必须给出 npm 安装路径（与第 1 条互为孪生）；
  3. 反引号包着的仓库路径必须真的在那个位置（规则：该路径不存在、但同名文件在本仓库里存在才报 —— 不误伤上游引用；`./`、`../` 相对所在文档解析，其余相对仓库根）；
  4. 文档里的「文件:行号」引用不得越界（行号 > 该文件现在的行数即报错 —— 正是 0.5.x 重构制造的那类腐烂）；
  5. 带数字的 `N Critical` 只允许出现在 SECURITY.md（计数会变，其它文档一律用文字指过去）。
  每条都做了"有牙复检"：把对应的旧文案塞回去，守卫立刻报红。

## 0.5.3

一句话摘要：**源码按职责拆开、可维护性大幅提升，并修掉拆分过程中暴露的三处隐患** —— 对用户可见的行为零变化：工具面、配置接口、出厂默认值全部不动。本版同时修掉中文说明里一处会让人误判权限状态的过期说法。

### Changed

- 源码按职责拆开：`playwright.ts` **2,727 → 55 行**，只剩注册入口 `apply()` 与一张给来访者的模块地图；对外零变化（loader 三行、`package.json` exports、`lib/` 入口、工具面全都不动）。做法是"纯搬运、一次一个接缝"：每步 `npm test` + `npm run verify` + 解析一致性脚本全绿才提交，任何一步不绿就当场回退（过程中真回退过一次：拆 `tool.ts` 时用启发式切错边界，回退后改用 TypeScript 解析器取精确范围）。
  - `provider.ts`（370 行）：profile/context 生命周期、会话注册、空闲回收、弹窗登记、标签记账。
  - `session.ts`（668）：会话骨架 —— 持有 page/context，处理弹窗、截图、页面数据、evaluate/CDP，并把动作/快照/诊断转发给对应模块。
  - `page-actions.ts`（786）：可点击性检查、点击（几何阶梯 + Playwright 兜底）、填充与写后核对、按键、悬停、滚动、前进后退、标签切换。
  - `page-snapshot.ts`（335）：等页面稳定、兼容/智能两种采集、ref 签名与差异、ref 解析与存活校验。
  - `page-diagnostics.ts`（198）：控制台消息、页面错误、网络请求的有界记录 + 失败原因归类。
  - `page-probes.ts`（288）：会被序列化进浏览器的页内函数（铁律：必须自包含）。
  - `window-focus.ts`（56）：承载窗口是否最小化、后台建标签 —— 只为了让窗口/标签不打扰用户。
  - `browser-lifecycle.ts`（183）：启动/复用持久化 context、清理 Chrome 锁、启动与 profile 参数。
  - `login-state.ts`（90）：登录态导出/恢复（窗口最小化读不到状态时只取 cookies）。
  - `config.ts` / `url-policy.ts` / `challenge.ts` / `extract.ts` / `tool-types.ts` / `tool-schemas.ts` / `tool-render.ts`：配置与常量、URL 策略、人机验证识别、提取工具辅助、工具面类型/schema/渲染。
- 12 个模块的文件说明与内容对齐（此前 6 处内容变了没改、5 处还留着拆分当天的占位文案）。

### Fixed

- **入口子路径恢复 `Config` 导出**（`./playwright`）：拆分时 schema 被搬进 `config.ts` 而入口忘了转出 —— Cordis 因此不会补默认值，而配置块里没有 `snapshot`，provider 又直接读 `config.snapshot.engine`，**下次重启就起不来**。该回归只存在于 main、从未随版本发布。现已补上入口契约测试：从 `src` 与 `lib` 两条路检查导出、校验 schema 补出默认值、复现"不含 `snapshot` 的 profile 配置"这一故障场景，并断言 `lib/` 与 `src/` 行为一致（防漂移）。
- **页内探测守卫覆盖不到 `hitTest`**：它原本是 `resolveClickPoint` 里的嵌套命名函数（同样会被 `keepNames` 改写成 `__name`），现已搬进 `page-probes.ts`；守卫从"手写 4 个函数"改成**枚举该模块所有函数导出**（并断言至少 5 个，避免空跑）。
- **中文说明写明两个闸门出厂关闭**：原文写"本包自带的 bundle 层是… `allowEvaluate`/`allowCdp` 打开"，与出厂 `false`/`false` 矛盾，读者会以为"页面任意 JS / 原始 CDP"默认可用。现在写明出厂关闭并指向 §4.6。
- **文档守卫补洞**：原规则要求行内出现 `: true|false`，而措辞检查写在这个提前返回**之后** → "…`allowCdp` 打开"这类写法永远走不进检查。现改为两条带邻近性的规则；负向自检三种坏写法全部被抓住，且 `SECURITY.md` 里那句合法表述不被误报。
- **新增两条守卫**：模块文件说明不得留下拆分脚本的占位文案；页内函数必须自包含（第 5 个函数 `hitTest` 因此归位）。
- **测试的导航预算 2500ms → 15s**：冷启动的 windows runner 连加载本机 fixture 页都超时（`page.goto: Timeout 2500ms exceeded`），一次挂掉 4 条与超时无关的用例；没有任何测试断言导航超时行为，journeys 另有 25s 兜底。
- **拆分过程中暴露的 3 处隐患**：`WeakMap<Request>` 实际落在浏览器内置的 DOM `Request`（两个类型身份）、`provider.ts` ⇄ `session.ts` 的**运行时**循环依赖（多个测试文件直接加载失败，用例从 119 掉到 46）、测试与脚本仍在旧路径引用搬走的符号。
- 清掉搬迁后残留的未使用 import/参数（以 `tsc --noUnusedLocals --noUnusedParameters` 为裁判，28 处 → 0）。

## 0.5.2

一句话摘要：**查出 Windows CI 抖动的真正根因并修掉**—— 测试用的转译器 tsx/esbuild 会开启 `keepNames`，把"要送进浏览器执行"的页内函数里的**命名内部函数**改写成 `__name(fn, "名字")`，而 `__name` 只存在于模块作用域、页面里没有 → 探测每次抛 `ReferenceError`，且被 `catch` 吞成无声的 `unreachable`。后果是**几何点击路径从来没工作过**：所有点击都退化成 Playwright 兜底点击（上限 3 秒），慢速 Windows runner 一超时，就把几何路径那句**误导性**的错误抛了出来。

### Fixed

- **根因：页内探测函数必须自包含。** `hitTest` 里那个 `const describe = (…) => …` 被 esbuild 包成 `__name(...)`，序列化进页面后直接抛 `ReferenceError: __name is not defined`（用 `fn.toString()` 在 tsx 下实测确认）。改为内联成字符串计算 —— 函数体里不再有任何函数字面量。
- **测试运行器换成 Node 原生类型剥离**（`node --test "tests/*.test.ts"`，CI 用 Node 24，引擎要求 `^22.19 || >=24`）。这从根上移除了整类陷阱：同一个测试在 tsx 下红、在原生下绿（已实测）。`tsx` 仍是 devDependency（`cost` 等脚本还在用），只是测试不再经过它。
- **失败原因不再被丢弃。** 原循环的判断读的是 `lastReason === null`，而变量初值是 `undefined`，所以那个分支**从未执行过**：瞬时失败一律伪装成 "could not find an unobstructed click point"。现在按信息量排序记录原因、在错误里点名、连探测抛出的**错误文本**也带上（正是它让我看到 `__name`）。
- **点击探测点改为取「元素 ∩ 视口」的中心**。`elementFromPoint()` 对视口外坐标返回 `null`，而原先取元素自身中心 —— 比视口高的元素、或中心落在折线以下的元素会三个对齐档全败。现在取可见交集中心；**完全不在屏幕上**给出独立的 `off-screen` 原因。
- **截图改用独立的超时下限**（`Math.max(timeoutMs, 10s)`）：全页截图的耗时由页面大小与 CPU 编码决定，复用"导航超时"（2500ms）会让慢机器把一次成功捕获判成失败 —— 2026-10-05 的 windows runner 正是这样挂的（`page.screenshot: Timeout 2500ms exceeded`）。这个下限只约束失败路径，拍好即返回。
- **每个对齐档允许有限重采样**（三次、间隔 60ms，稳定性等待只在第一次前做一次）。

### Tests

- `the click geometry pipeline itself delivers the click, not the fallback` —— **先写测试**并在旧源码上验红（红的时候它打印出的正是 `got: playwright actionability click delivered …`），在修复后转绿。它断言的是**哪条路径送出的点击**，所以能挡住这一类回归。
- `click by visible label reaches the element through the page-side probe` —— 新覆盖：此前**整套测试从未调用过** `clickText`，而它的页内探测（`labelTargetProbe`）同样被 `__name` 破坏，只会以"找不到这个文字"的形式表现出来。这条在 tsx 下红、原生下绿。
- `click by ref reaches an element taller than the viewport`、`an element that is never on screen is reported as off-screen` —— 夹视口与原因措辞的回归用例。
- `stale-ref journey` 改用**不在 `#recent` 里**的商品做断言：`#recent` 异步插入 `CATALOG.slice(0,4)`，其中恰好含原先那个商品，于是"链接数 === 0"只在竞态窗口内成立 —— 慢一点的点击就会输掉这个竞态（这正是本次调查中先撞上的那条失败）。

### Hardened afterwards

- **三个同类页内函数（`elementStabilityProbe` / `pageStabilityProbe` / `labelTargetProbe`，含 `labelOf` 内部的 `attr`）也改成对转译器免疫的写法。** 用的是实测安全的数组解构：`const [sig, tick] = [() => …, () => …]` —— 初始值是数组字面量而不是函数字面量，所以不会被 `__name` 包，而且两个函数仍可互相调用（自递归也验过）。
  验证方式很直接：同一批测试**在 tsx 下也变绿**。加固前 `click by visible label` 在 tsx 下红、原生下绿；加固后两种运行器全绿（本地全套 117 / 114 pass / 0 fail / 3 skipped，verify 57 项）。

## 0.5.1

一句话摘要：**npm 首发 + 元数据写成用户会搜的词** —— 包以 `dsh-browser-playwright-codex` 发布到 npm，于是安装可以只写包名；同时把 `package.json` 的 description / keywords 从术语改成需求词，补上 `repository` / `homepage`，并加 `prepublishOnly`（发布前强制 build + test）。**运行时一行未改。**

### Changed

- **Package metadata is written for search, not for maintainers.** The npm description used to open
  with "accessibility-snapshot interaction with stable element refs" — precise, and useless in a search
  box. It now opens with what a user does (fill in forms, scrape lists, work across tabs, using the
  logins you already have); keywords gained `automation`, `browser-automation`, `web-scraping`,
  `form-filling`, `deepseek`, `ai-agent`, `rpa`; `repository` and `homepage` were missing entirely, so
  the npm page had no link back to its source.
- **The README first screen carries the same words** (Chinese and English), because it is the other half
  of the same search surface — the Chinese one-liner used to say "上网办事", which nobody searches for.
- **GitHub topics gained the single-word head terms** (`browser`, `automation`, `web-automation`,
  `browser-automation`, `web-scraping`, `form-filling`, `rpa`, `ai-agent`, `deepseek`), because the
  repository search weights topics heavily.
- **`prepublishOnly: npm run build && npm test`** — a publish can no longer ship a `lib/` older than
  `src/`, which is the one way this package could go out subtly broken.
- **The README 更新记录 now states it lists minor milestones only**, so a patch release cannot make the
  log look like the project stopped at the previous version.
- **No runtime change:** `src/` and `lib/` are untouched; tools, gates and the CDP policy are exactly
  what 0.5.0 shipped.

## 0.5.0

一句话摘要：**CDP 白名单从「家族前缀匹配」收紧为「精确逐条列举」** —— `DOM.get` / `DOM.query` 两个前缀不再放行任何东西（它们此前多授权了 9 个 DOM 调用，并且会授权这两个家族将来新增的成员）；同时经复核收回 9 条更早手工列上、现已判定不需要的调试器/UA 内部特性。允许面**只收不放**：终表 19 条全部是原本就已放行的权限，插件自己的后台建页与窗口探测走内部会话、不受影响。

### Changed

- **The CDP allow-list matches exact names only** — breaking for agent-issued CDP.
  `DOM.get` / `DOM.query` were matched as families, which authorised nine DOM calls beyond the
  reviewed list (`getAnchorElement`, `getDetachedDomNodes`, `getElementByRelation`, `getFileInfo`,
  `getFlattenedDocument`, `getImplicitAnchorCandidates`, `getNodeStackTraces`, `getSearchResults`,
  `getTopLayerElements`) and would have authorised every future member of those families without
  anyone noticing. The policy is now 19 full method names (`CDP_ALLOWED_METHODS`, frozen) compared
  by equality, so an unknown name is denied by construction.
- **Nine more DOM methods were reviewed out** (hand-listed earlier, not prefix spill):
  `collectClassNamesFromSubtree`, `getContainerForNode`, `getFrameOwner`,
  `getNodesForSubtreeByStyle`, `getQueryingDescendantsForContainer`, `getRelayoutBoundary`,
  `performSearch`, `requestChildNodes`, `requestNode`. All eighteen stay denied and stay listed as
  denied in the tests: bringing one back is a policy decision, not a bug fix.
- **Nothing gained:** every one of the 19 allowed names was already allowed before this change, and the
  plugin's own `Target.createTarget` / `Browser.getWindowForTarget` calls use the internal session, so
  background tabs and the window probe are unaffected.
- **The tests pin the property, not examples.** `tests/cdp-policy.test.ts` writes the reviewed list out
  independently and asserts it equals the source (so widening the policy takes two edits and shows up in
  review), and a probe set — uppercase/lowercase/digit/dot suffixes, case flips, truncation, trailing
  space, whole-domain prefixes — is filtered through the real matcher and compared as a set, so any
  looser matching rule fails the suite. Written test-first: against the old implementation these cases
  fail (`DOM.getDocumentZzz` rode in; `DOM.getAnchorElement` was allowed; the two lists disagreed).

### Fixed

- **The README update log was missing this version's heading** (docs). The 0.5.0 entry had been filed
  under the 0.4.0 heading, so the first thing a visitor read — in the repository `v0.5.0` points at —
  said the project stopped at 0.4.0 while the release list showed v0.5.0 as latest. The entry now opens
  its own section, and a guard asserts that the opening entry is always the newest minor release
  (`tests/docs-consistency.test.ts`). No runtime code changed for this fix: `src/` and `lib/` are
  identical to the earlier 0.5.0 commit, which is why the tag was moved instead of a 0.5.1 being cut.

## 0.4.10

一句话摘要（0.4.9）：**文档对齐 + 指向配套件** —— README 里那句「出厂 patch 把两个闸门打开」在 0.4.7 之后已经过期（现在包里保持关闭），改成事实；同时指向新的配套仓库 `dsh-browser-toggle`（设置页卡片，那两个开关就在上面）。

### Added

- **`SECURITY.md`.** The scanner's output is the first thing a cautious user reads, and it said
  "2 Critical · dynamic code execution" with no context. The file now maps every finding to what it
  actually is and to the gate that decides whether it is reachable at all: both Criticals *are* the
  body of `browser_evaluate`, a tool this package ships switched off, so it is not registered until a
  deployment opts in. It also states plainly what the plugin can and cannot do with your logins (URL
  policy and its limits, dialog parking, the CDP allow-list, where it writes, no telemetry, and that
  the agent never types passwords or 2FA codes), plus how to re-check all of it yourself
  (`npm test` / `npm run verify` / `npm run doctor` / CI / the sandbox records).
  - It says the honest thing twice: the finding count **will not go to zero** (a scanner reads code,
    not runtime gates), and we did not try to hide or suppress it.

### Changed

- **README first screen rewritten.** It used to open with one 90-word sentence that only a maintainer
  would finish. Now: a one-line "what it does for you" in Chinese and English, the single install
  command, five concrete differences (login reuse, watchable window that does not steal focus,
  stopping for logins/captchas/dialogs, honest stale-ref failure, power tools off), then a pointer to
  `SECURITY.md`. The technical detail is all still below the fold.

### Fixed

- **Two more stale "the shipped layer enables the gates" claims** (README's tool section and its
  mirror `PLUGIN-README.md`) — the third and fourth appearance of that sentence, both now stating
  that the package ships `allowEvaluate: false` / `allowCdp: false` and pointing at `SECURITY.md` §1.

## 0.4.9

一句话摘要（0.4.8）：**设置页能如实显示并可切换两个强力工具** —— 工具族在注册时发布自己真正使用的闸门值，设置页显示的就是事实；配套卡片把用户的选择写进部署自己的配置层。

### Fixed

- **The READMEs no longer claim the shipped layer enables the gates.** They said the packaged
  `cordis.patch.yml` turns `allowEvaluate`/`allowCdp` **on** ("user choice, 2026-09-04") and even
  flagged the contradiction with the sample above it. 0.4.7 removed that, so the sentence described
  a state that no longer exists — exactly the kind of stale claim a third-party reader would take at
  face value. Both files now state what the package does: keeps them off, because the file travels
  inside the package and anything it enabled would be enabled for every installer.

### Added

- **A pointer to the companion package** [`dsh-browser-toggle`](https://github.com/miqian-nomad/dsh-browser-toggle),
  with the reason the card cannot live in this package: `dsh-client-modules` rejects a package mounted
  from multiple loader entries, and this one is mounted as three (`service`, `playwright`, `tool`),
  while a Settings card needs a client module. The card writes the gates into the deployment's
  home-level `cordis.patch.yml`, so what you download is never the thing that decided to enable them.

## 0.4.8

一句话摘要（0.4.7）：**智能模式原来几乎从未真正生效** —— 解析器把 `/placeholder:` 这类属性行当成「格式漂移」，于是**任何带输入框提示语的页面都静默退回兼容模式**；同时「先 flags 后跟冒号」的内联文字被丢掉，导致段落文字整条消失。两个都修了，并给智能模式补上端到端验收与「已回退」明示。另外：**包里不再默认打开 `browser_evaluate` / `browser_cdp`**（那是发给每个安装者的后门），本机授权改由 profile 配置承担。

### Added

- **`runtime-state.publishGates` / `getGates`.** The tool family publishes the gates it actually
  applied, so a Settings UI can show what is in effect instead of guessing at the package default —
  the value may come from the bundle patch, a profile patch or a home-level patch. Published from the
  same set that decides which tools register, so the two can never disagree. Purely additive: no
  behaviour change on its own (99 tests / 96 pass, verify 57/57, CI green on both runners).

## 0.4.7

一句话摘要（0.4.6）：**日志不再跨标签页混流** —— `browser_console_messages` / `browser_network_requests` 承诺给的是「当前这个标签页」的日志，实际给的是整个会话里所有标签页混在一起的大锅；现在只报当前页，并明确写出「另有 N 条来自其它标签页、已排除」。顺带修掉新开标签页**第一段导航完全没有日志采集**的问题。

### Fixed

- **Smart mode almost never actually ran, and said nothing.** The aria parser treated any
  attribute line other than `/url:` as format drift; an input with a `placeholder` produces
  `- /placeholder: …`, so the capture layer refused the whole tree and fell back to the legacy
  engine — silently, on most real pages (measured 2026-10-02: the Settings switch said
  "smart mode" while the engine never got to run). Attribute lines carry no tree structure, so
  they are now parsed (`/placeholder` names the input the same way the legacy walker does) and
  unknown ones are ignored instead of refused.
- **Inline text after flags was dropped, so paragraphs lost their text.** `- paragraph [ref=e5]: (未点)`
  parsed to a nameless, childless node — and nameless childless nodes are pruned, so in smart mode
  every paragraph rendered without its content. The text after the last `]` is now the node's name.
- **The fallback is no longer silent.** When the configured reader cannot read a page, the snapshot
  carries a `[page reader]` line saying the tree came from the compatible engine (and that refs below
  belong to it). A user who explicitly picked smart mode now sees when it is not what they are reading.
- **The package no longer ships the power gates on.** `cordis.patch.yml` travels inside the package, so
  the `allowEvaluate: true` / `allowCdp: true` it used to carry (one machine's 2026-09-04 choice) was
  handed to **every installer** — arbitrary page JavaScript plus raw CDP, on by default. Both gates now
  ship `false` (matching the code defaults and this README's own example), and per-deployment opt-in
  lives in that deployment's profile patch. This is also what a third-party scanner reads as
  "dynamic code execution, critical": their finding was right about the capability, and the packaging
  was what made it everyone's default.

### Added

- **Smart-mode end-to-end acceptance** (`npm run verify`, phase `[8]`): a page with hidden actionable
  elements *before* the form — the exact shape that used to shift every ref — is read with the aria
  engine, then the ref from that snapshot must click the element it names (and must not touch the
  hidden element ahead of it). The acceptance suite is now 57 checks and covers both engines.
- Guard tests for both parser bugs, plus the earlier ref-alignment guards.

## 0.4.6

一句话摘要（0.4.5）：**修掉智能模式下的 ref 指错元素** —— 它按「位置」把 DOM 里所有可交互元素（含隐藏的）贴到 aria 树里只有可见的节点上，页面上一有隐藏副本就整体错位；模型照着快照里的 ref 操作，可能命中另一个元素。

### Fixed

- **The diagnostics tools served every tab's entries as if they belonged to the driven tab.** Both
  rings live on the session (deliberately: chronology and eviction stay honest across a tab switch),
  but neither reader scoped its output to the page it was reporting on, while the tool descriptions
  promise "the tab this session is driving". Measured 2026-10-02: sitting on a GitHub OAuth page,
  `browser_console_messages` offered 抖音 CORS errors, B站 warnings and dsh.so failed loads — a
  misdiagnosis one step away for exactly the tool whose job is to answer "the action looked
  successful but nothing changed — was it the page or the request?".
  - Every entry now carries the page that produced it, the readers filter to the page the session is
    driving, and the rendered output discloses the excluded count
    (`[N matching entries from other tabs of the same window not shown …]`). An empty result now says
    "this tab is quiet" instead of implying the whole window is.
  - **Second gap found while testing the first:** `browser_open_tab` never called `trackPage`, so a tab
    opened through the tool had no console/network listeners during its first navigation — its own
    load was invisible. Capture is now wired before that first `goto`.
  - Guarded by a test that drives two tabs, makes each request a URL the other never uses, and asserts
    that the driven tab is reported, the other tab is not, and the exclusion is disclosed rather than
    silent.

## 0.4.5

一句话摘要（0.4.4）：**撤回 0.4.3 加的 SPDX 行** —— 实测它反而让 dsh.so 的「许可证」字段从 `MIT` 变成 `NOASSERTION`（他们的匹配器是整文模板比对，多一行就失配）。`LICENSE` 恢复原样，许可条款从未改变。

### Fixed

- **Smart mode could hand the model a ref that names one element and resolves to another.** The aria
  engine paired two independently produced lists **by position**: the DOM walk mints a ref for every
  actionable element in document order, while the accessibility tree contains only what a screen
  reader can reach. A single element the tree cannot see (a hidden menu copy, a 0×0 leftover from a
  re-render) shifts every later ref onto a different element — and a click on such a ref can land on
  another element **with no error at all**, which is precisely what this plugin promises never
  happens ("a stale ref can never silently match a different element").
  - Measured 2026-10-02 on `dsh-plugin.market/submit` (a React page): 7 hidden copies of the header
    nav sat ahead of the form, so the tree reported the search box as `…411` while `…411` was an
    invisible 0×0 link and the real input held `…423`. Both symptoms that started this investigation
    — "the element is not visible" and "could not find an unobstructed click point" — were this bug,
    not occlusion.
  - **Fix, part 1 — stop minting refs for elements the tree cannot see.** The DOM-side ref walk now
    skips the hidden attribute, `aria-hidden="true"`, `display:none`/`visibility:hidden` and
    zero-size elements (`display:contents` keeps its slot, because its children lay out normally).
    On the page above that turns 24 minted refs into the 17 the tree actually has, and the two
    sequences line up exactly (verified live, including the textbox landing at slot 11).
  - **Fix, part 2 — verify identity instead of assuming order.** Each consumed ref now carries the
    walker's role and must match the node's role (with aliases for `textarea`→`textbox`,
    `summary`/`image`→`button`), and leftover ref slots are refused when the tree was not truncated.
    Any mismatch discards the capture (`missing`), so the provider falls back to the legacy engine —
    which mints refs while it walks and therefore cannot drift. A ref is never guessed; the worst
    case is an honest fallback.
  - Guarded by four new tests: an aligned list passes, a shifted list is refused, leftover slots are
    refused, and deliberate truncation is **not** mistaken for drift.

## 0.4.4

Reverted the SPDX line added in 0.4.3. Measured against dsh.so's submission checker it made the
license field *worse* while leaving the format note untouched, so `LICENSE` is back to the exact
0.4.2 bytes. No code change, and the license terms never changed at any point.

### Fixed

- **Reverted the SPDX line added in 0.4.3.** Measured against dsh.so's submission checker on a `v0.4.3` freeze: the license field changed from `MIT` to `NOASSERTION`, while the format note `找到许可证文件，但无法确定 SPDX 标识` stayed exactly as before. Their matcher compares the whole file against known license templates, so one extra leading line makes identification fail. `LICENSE` is byte-identical to the 0.4.2 version again — verified with `git diff v0.4.2 -- LICENSE` (empty).
- The remaining format note is a quirk of that checker, not a licensing problem: `package.json` declares `"license": "MIT"` and the file is the standard MIT text. It is a warning, not a blocker — the submission was accepted with it in place.

## 0.4.3

一句话摘要（0.4.3）：**给 `LICENSE` 加上 SPDX 标识行** —— dsh.so 的提交检查读许可证文件时报「找到许可证文件，但无法确定 SPDX 标识」；MIT 正文本身是标准的、`package.json` 也写了 `"license": "MIT"`，但那一步要求标识出现在文件里。许可条款没有任何改动。

### Fixed

- **`LICENSE` now opens with `SPDX-License-Identifier: MIT`.** dsh.so's submission checker reads the
  license file and reported `找到许可证文件，但无法确定 SPDX 标识` while scanning `v0.4.2`; the MIT
  text was already standard and `package.json` already declared `"license": "MIT"`, but its detector
  wants the identifier inside the file. Everything below that line is byte-identical to the previous
  LICENSE.

## 0.4.2

一句话摘要（0.4.2）：**最后一个已知缺陷查清并修掉了** —— 每次操作后的登录态导出会为「访问过但标签已关」的站点临时开一个标签去读 localStorage，而那个标签不带 `background`，于是把用户最小化的窗口拽回桌面。

Root cause of the last known defect, found in playwright-core's source and fixed in-plugin: the
post-operation login-state export used `context.storageState()`, which opens a temporary page for
every visited origin whose page is gone — a page created without `background`, which activates the
window.

### Fixed

- **A minimized window is no longer dragged back onto the screen by the login-state export.**
  `context.storageState()` is not a pure read: for every origin the context has visited whose page is
  since gone, it opens a **temporary page**, navigates it to that origin, reads its storage and closes
  it (`playwright-core@1.62.1 lib/coreBundle.js:51663-51683`). The origin set is accumulated by
  `addVisitedOrigin` on every navigation (`:22352` → `:51634`) and is only ever reset by
  `setStorageState` (`:51737`), so a long-lived context always has leftovers. That page is created
  through `Target.createTarget` **without `background: true`** (`:38340-38342`), and Chromium
  activates the window on every tab creation — the same root as the earlier "tab creation raises the
  window" fix, with a trigger nobody had suspected: Playwright's own storage bookkeeping, running
  after every tool call.
  - **Why the earlier minimal reproduction could not see it:** in a fresh process every visited origin
    is still covered by an open page, so the temporary-page branch is never entered — `storageState()`
    is genuinely safe there. It needs a long-lived context that has navigated away from sites it no
    longer keeps open.
  - **The fix:** when the window is minimized — or its state cannot be read — export **cookies only**
    (`context.cookies()`; cookies never open a page, `:51639`). The full `context.storageState()` is
    used only when the window is positively visible, where a temporary page disturbs nobody.
  - This is strictly better than the mitigation it replaces: the old gate *skipped* the export while
    minimized, so the session-cookie fallback had a hole exactly for the user most likely to close the
    window by hand. The state file is a snapshot, and we no longer write origins we did not read —
    which also removes a subtler hazard: the old gate left the *previous* origins list sitting in the
    file, and `restoreState` re-applies that list with `addInitScript` on the next launch, overwriting
    whatever the profile had stored since. No durable loss either way: localStorage lives in the
    persistent profile.
- **Guards:** `tests/login-state.test.ts` drives that decision with a fake browser context (no
  browser, no network), pinning which playwright API is used per window state. Measured against the
  previous code it fails 3 of its 4 cases (it catches `storageState()` being reached while minimized,
  and the throttled export being skipped); it passes 4/4 now.

### Docs

- `FOCUS-STEALING.md` Cause 3 is no longer "only half understood": the four-link mechanism is written
  out with source lines, the "the A/B may have been confounded" alternative is withdrawn, and the
  method table explains why `storageState()` measured *safe* in a fresh process and still raised the
  window on a long-lived instance.

## 0.4.1

Adopted as the single canonical tree for this repository: the assets that only existed on the
GitHub side (docs, patches, analysis scripts, license/notice) are now here, `lib/` is committed
because this repository is the distribution channel, and the tests/verify no longer read the real
user settings file.

### Added

- **A settings-page switch for how pages are read** (`dsh-browser-toggle` card, right under
  the existing on/off switch): 兼容模式 (the plugin's own DOM walk) ↔ 智能模式 (the browser's
  official accessibility tree). It is persisted next to the enable flag and applies from the
  next operation — no restart, no config edit. The card shows the mode actually in effect and
  whether it is the user's pick or the deployment default, and the choice is rendered as radio
  rows (the pattern the search-provider card uses for a pick-one setting) rather than a switch.
  Landed after the 0.4.0 tag (`81d8769`), which is why it is listed here and not under 0.4.0.
- **`patches/`** — `upstream-window-activation.patch` plus its README: the minimized-window
  focus-stealing fix as a patch against upstream, so the diagnosis is reusable outside this fork.
- **`scripts/analysis/`** — four probes (`repro-minimize`, `hl-compare`, `live-handoff-probe`,
  `needs-human-probe`) used to produce the measured claims in `FOCUS-STEALING.md` and
  `MODE-TRADE-OFFS.md`.
- **Docs** — `FOCUS-STEALING.md`, `MODE-TRADE-OFFS.md`, `PLUGIN-README.md`, `中文说明.md`,
  `对比与优势.md`; **`LICENSE-DOCS`** and **`NOTICE.md`** (the docs' license and the provenance
  statement). They sit at the repository root, next to the docs this tree already had, and their
  cross-links were rewritten for that move.
- **`scripts/check-doc-links.py`** — dependency-free checker for every relative markdown link
  (21 checked, 0 broken as of this release). It exists because moving a doc silently breaks
  `../` links; run it after touching docs.

### Changed

- **`lib/` is committed again** (`.gitignore` now ignores only `lib/*.bak-*`). Reason: this
  repository *is* the distribution channel — `dsh plugin add github:…` clones it, and a clone with
  no build output has no `main` to load.
- **The `prepare` hook is gone** from `package.json#scripts`. pnpm 11 refuses to run a git
  dependency's build scripts (`ERR_PNPM_GIT_DEP_PREPARE_NOT_ALLOWED`), so keeping `prepare`
  guarantees a one-command install fails on a clean machine. `npm run build` stays.
- **`lib/` was rebuilt from this tree's `src/`**, not taken from the GitHub side's older artifacts.
- The three docs that exist on both sides (`codex-rules.md`, `DIALOG-POLICY.md`,
  `SNAPSHOT-RULES.md`) keep **this tree's** version: it already carries the `-codex` name and the
  corrected paths, while the GitHub copies still said `dsh-browser-playwright`.

### Fixed

- **Tests and the acceptance script no longer read the real user settings file**
  (`~/.dsh/dsh-browser-playwright.state.json`). Their expectations are written against the
  `legacy` engine, so a user who picks 智能模式 (aria) on the settings page turned the suite red
  while the code was untouched — measured 2026-10-01: reading the real state = 10 failures;
  isolated = 0 failures. Both now point `DSH_BROWSER_STATE_FILE` at a non-existent temp path, the
  override `src/runtime-state.ts` already provides for exactly this.
- **The README install command actually works now.** It said
  `dsh plugin --profile <name> add dsh-browser-playwright-codex`, but this package is not on npm
  (registry returns 404), so that one-liner could never have installed anything. It now shows the
  GitHub specifier this repository is actually distributed by, plus the `link:` form for a local
  checkout, and states that a fresh clone needs no build. The dsh.so install-verification badge is
  back at the top of the README, pointing at [the artifact page](https://www.dsh.so/zh/artifact/dsh-browser-playwright-codex/).
  The version inside that badge URL is the **dsh** version it was verified against, not the plugin
  version — corrected on 2026-10-02, when the badge was moved from `0.1.7-rc.2` to `0.2.0-rc.1`
  (dsh.so's newest verified row, 2026-09-30) and the risk badge was added. dsh.so's L4/L5
  *install* verification artifact is still `v0.3.1` while its security scan already reads `0.4.1`;
  both of those are theirs to refresh.

### Notes

- Local verification output (`test_*.txt`, `*_alone.txt`, `verify_clean.txt`) is now gitignored:
  it is scratch from a run, not repository content.

## 0.4.0

Renamed to `dsh-browser-playwright-codex`, localized (Chinese plugin metadata), and given an
opt-in accessibility-tree snapshot engine plus incremental snapshot diffs — including the first
version's real defect, found, fixed, and guarded.

### Changed

- **Package renamed** `dsh-browser-playwright` → `dsh-browser-playwright-codex`. A rename is a
  cross-file operation, so everything that carries the name moved with it: the three `name:`
  specifiers in this package's `cordis.patch.yml`, the `dsh-browser-toggle` host import
  (`…/runtime-state`) together with its `node_modules` link, and the profile link. Miss any one and
  the plugin stops loading with `MODULE_NOT_FOUND` — measured: the old specifier no longer resolves
  in either profile while the new one does.
- **The persisted switch file keeps its pre-rename name** (`~/.dsh/dsh-browser-playwright.state.json`)
  on purpose: it is user state, and renaming it would silently reset the Settings toggle.

### Added

- **Plugin metadata localization** (`locale/en.json`, `locale/zh.json`), plus the
  `"./locale/*.json"` export and a `locale` entry in `files` — without the export the harness'
  `require.resolve` fails and the metadata silently falls back to English.
- **`snapshot.engine: 'aria'`** (default `'legacy'`) — a semantic tree from Playwright's official
  `locator.ariaSnapshot({ mode: 'ai' })`, re-aligned onto the project's stable `data-dsh-ref`
  scheme so refs, `REF_PATTERN` and `refLocator` keep working unchanged.
- **`snapshot.diff`** (default `false`) — incremental `+ / - / ~` deltas keyed by stable ref, with a
  navigation-reset marker when the ref nonce changes, and full-snapshot degradation when the tree
  was truncated.

### Fixed

- **The first aria engine was broken on real pages while its tests were green.** The parser assumed
  a hand-written dialect (`- role "name" [flags] -> href`, nothing after the flags); real output ends
  every container line with `:`, carries hrefs on a deeper `- /url:` child line, and writes text as
  `- text: …`. On a 16-node page the parser produced 5 nodes: all structure and **every link** were
  dropped, and the capture still reported success, so nothing fell back. Measured before/after with a
  live `captureAriaSnapshot` probe.
- **Format drift is now loud.** Unreadable lines are collected (`parseAriaSnapshotWithStats`) and
  refuse the capture (`missing: true`), and `captureAria` falls back to the legacy DOM walker instead
  of handing the model an empty tree.
- The aria tests now parse **real captured YAML** (playwright-core 1.62, 2026-09-30) rather than a
  fixture written in the parser's own dialect.

### Security

- **The CDP allow-list is method-explicit.** The family-wide `Input.` prefix is gone in favour of
  `Input.dispatchMouseEvent` / `Input.dispatchKeyEvent` / `Input.dispatchTouchEvent` /
  `Input.insertText`, so `Input.setIgnoreInputEvents`, `Input.synthesizeScrollGesture`,
  `Input.dispatchDragEvent` and future `Input.*` mutations are denied by default; a widening-guard
  test now asserts that **no** entry may end in `.` (the previous guard allowed exactly one).

## 0.3.0

### Added

- **A real source tree** (`src/`, 12 modules) with the compiled `lib/` produced from it
  (`tsconfig.json` is `strict` + `exactOptionalPropertyTypes` + `noUncheckedIndexedAccess`;
  `lib/` is gitignored and rebuilt by `npm run build` / the `prepare` hook).
- **A test suite** (71 tests: contract/tool-schema, provider, scenario journeys, CDP policy,
  dialog policy, click/tab URL policy, snapshot rendering, descriptions) and a self-contained
  acceptance script `npm run verify` (52 checks) that needs no DSH and no network.
- **`npm run doctor`** — checks that the harness packages this plugin actually imports still
  export what it uses, plus where `playwright-core` resolves from at deploy time.
- **`npm run cost`** — resident prompt cost of the tool surface per configuration layer,
  so a change that silently taxes every turn is visible.
- **`src/contract.ts`** — tool suffixes and failure codes in one place, with a **load-time
  guard**: a tool the contract lists but the code never registers fails loudly at load instead
  of vanishing from the model's view.
- **`src/compat.ts`** — the boundary adapter for borrowed harness identifiers (the harness
  renames fast; `CallId` became `ToolCallId`).
- **Two model-facing diagnostics tools**: `browser_console_messages` and
  `browser_network_requests`, with bounded ring buffers (200 entries, explicit dropped count,
  truncated text/URL) and honest notes about what they do not capture.

### Fixed

- **`browser_cdp` was completely dead.** `CDPSession.send` was pulled off the session into a
  bare function and called unbound, so every call died on `this._channel` and surfaced as a
  misleading `CDP_ERROR: CDP command X failed`. It is bound now, and two gates keep it bound:
  a tool-level round-trip test (`DOM.getDocument`) and a `verify` group that exercises
  `session.cdp()` directly.
- **Non-persistent mode wrote the login-state export into the process working directory.**
  `stateFile` was `''` while every reader/writer guarded on `undefined`, so `'' + '.tmp'`
  landed in `<cwd>/.tmp` holding plaintext cookies and localStorage — and because the rename
  always threw, the 1-second throttle never engaged and it ran on every tool call. The field
  is `string | undefined` again (regression-tested, and the `.gitignore` line that had
  legitimised the artifact is gone).
- **`allowedDomains` could be bypassed by `browser_click_at`** — both ref mode and raw
  coordinates delivered the click without asking the policy, while `browser_click` refused it.
  All click paths now share one rule (`assertClickTargetAllowed`).
- **`javascript:` links were unclickable through `browser_click`.** The policy is about which
  hosts may be visited, but it was applied to every non-http(s) scheme, so ordinary
  `<a href="javascript:void(0)">` links were refused on the guarded path while the unguarded
  `click_at` path clicked them fine. `javascript:` is now exempt (it runs in-page and
  navigates nowhere); `file:` / `data:` / `mailto:` / `tel:` / custom schemes stay refused.
- **A tab a page opened itself bypassed the allow-list.** `target="_blank"` / `window.open`
  navigations never pass through the plugin, so `browser_switch_tab` now applies the host
  policy before moving: a tab outside the allow-list stays open (the user may be using it) but
  the agent refuses to drive it, and the session stays on the tab it was already on.
- **`extract.maxInputChars` now actually bounds the page data** handed to the auxiliary model
  (it was read from config and then ignored), with the truncation marked in the payload.
- Prompt/doc corrections where the text promised behaviour the code did not have: the dialog
  tool's "every other tool returns the pending dialog" (they fail with `DIALOG_PENDING`),
  `browser_click_at`'s landing-note claims, `browser_fill` pointing at tools that may not be
  registered, and persistent-mode `browser_close`.

### Changed

- Description budgets are pinned by tests (single description ≤ 1650 characters, whole surface
  ≤ 11,500) and the click family states each rule once; the wording fixes above added 211
  characters back on purpose — the old text was cheaper because it was wrong.
- `browser_close` and `browser_switch_tab` semantics in persistent mode are now documented as
  what they are (one shared window; the window closes with the last session).

### Compatibility

- No API changes: same tool names, same config keys, same failure codes.
- Two deliberate behaviour changes, both guard tightenings: `javascript:` links are clickable
  again, and `switch_tab` refuses hosts outside `allowedDomains`.

## 0.2.0

- Codex-inspired layer merged onto upstream `dsh-browser-playwright` v0.1.1: geometric click
  (`browser_click_at`) with landing-element reporting, the CDP policy layer, the persistent
  profile with login-state export, parked native dialogs, snapshot/safety rules.
- Distributed as compiled output only; the source of that build was not on the machine.
