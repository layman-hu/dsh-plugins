[English](README.md) | 中文

# @layman-hu/dsh-desktop-question-popup

DeepSeek Harness（DSH）的 Windows 桌面提问弹窗：当 agent 需要用户做选择时，
同一个问题会同时出现在屏幕右下角的置顶窗口里。**弹窗与 DSH 界面任一方先作答，
另一方立即结束**。

## 概述

DSH 的 `ask_user_question` 原本只在 DSH 窗口内等待。本 bundle 为它增加第二个入口：

- 问题渲染在主屏右下角的小窗口中，深色 DSH 风格，并且置顶显示；
- 窗口里显示与 DSH 卡片相同的题目、选项、自定义回答框和倒计时；
- 在弹窗里提交 → 该答案返回给模型，DSH 卡片消失；在 DSH 界面作答 → 弹窗隐藏；
- 关闭弹窗（点关闭按钮或按 Esc）**不产生答案**：DSH 继续等待，你仍可在 DSH 界面作答；
- 弹窗**可以拖动**：拖动后的位置在同一问题内不会因页面高度变化被拉回，会被记住供后续提问沿用
  （跨 DSH 重启也有效），拖出工作区会自动收回可见范围；
- **DSH 窗口在前台时弹窗自动隐藏**，DSH 失焦后自动恢复：焦点变化**不产生答案、不结束请求**，
  DSH 界面里的提问卡片始终可答（可用 `hideWhenDshFocused: false` 恢复旧行为）。

弹窗在**第一次提问时**才懒启动（常驻 helper 进程 + Edge `--app` 窗口），空闲时隐藏，
bundle 被停用/卸载时整体清理。

## 为什么需要 timed 模式（影子工具）

DSH 自带的 `ask_user_question` 位于 agent preset 内，有两种模式：

- **legacy**（阻塞）：DSH 卡片只能由用户在 DSH 界面操作才移除。因此弹窗作答后
  卡片永远关不掉。
- **timed**：请求携带 `{ callId, timed: true }`，Web Client 通过 `attachWait` 流持有
  这次等待，宿主关闭该等待才会触发卡片移除。

DSH 那一行在 preset 里，profile patch 够不到它，已挂载的 agent 也不会重建；
因此本 bundle 在每个活动 agent **自己的 tools 层**注册一个 timed 版
`ask_user_question`，用「scoped 工具覆盖继承层」的机制生效。模型面契约
（description、含 `timeout` 的 parameters、output schema、pending 提示文案）
逐字段取自 DSH 的 timed 工具，见 `NOTICE`。

停用本 bundle 后会自动恢复内置 legacy 工具，**不需要改任何配置**。

## 系统要求

- Windows 10/11（x64/arm64）；
- 已安装 Microsoft Edge（仅作为弹窗页面的渲染宿主）；
- Windows PowerShell 5.1（系统自带）或 PowerShell 7（`pwsh`）用于窗口 helper；
- DSH `>=0.2.2-rc.1 <0.3.0`（见 `engines.dsh`）。

## 安装

### 方式一：通过插件市场索引

在 DSH 的 Discover / 设置 → 插件里加入索引 URL：

```
https://raw.githubusercontent.com/layman-hu/dsh-plugins/main/index.json
```

然后从列表中安装 **Desktop question popup / 桌面提问弹窗**。

### 方式二：用 `plugin_manager` 显式安装

Git（npm 发布前的推荐方式）。把 `<commit>` 换成 `index.json` 或 release 里的
40 位十六进制 commit：

```
plugin_manager install_bundle  target=git+https://github.com/layman-hu/dsh-plugins.git#<commit>&path:/packages/dsh-desktop-question-popup
```

npm（包发布到 npm 之后）：

```
plugin_manager install_bundle  target=@layman-hu/dsh-desktop-question-popup@0.1.1
```

两种方式都会挂载本 bundle 的 `cordis.patch.yml`（只有一条 host 平面行），
**不需要**修改 preset 或 `tool-ask-user` 行。

## 配置

所有字段可选；bundle patch 使用默认值。

| 字段 | 默认值 | 含义 |
|---|---|---|
| `enabled` | `true` | 设为 `false`：保留 timed 工具但不弹窗 |
| `shadowTimedTool` | `true` | 设为 `false`：不注册影子工具（仅对已是 timed 的请求弹窗） |
| `timeout` | `120` | 影子工具的默认 `timeout`（秒） |
| `width` | `460` | 窗口宽度（DIP） |
| `minHeight` / `maxHeight` | `240` / `620` | 内容高度夹取范围（DIP） |
| `margin` | `12` | 距工作区右边/下边的余量（DIP） |
| `rememberPosition` | `true` | 记住你拖动后的弹窗位置（状态文件 `%TEMP%\dsh-question-popup\window-position.json`）；设 `false` 则每次提问都回到右下角 |
| `hideWhenDshFocused` | `true` | DSH 窗口在前台时隐藏弹窗、失焦后自动恢复；焦点变化不产生答案、不结束请求（`false` = 旧的始终可见行为） |
| `dshFocusProcesses` | `["DeepSeek Harness"]` | 视为“DSH 前台”的进程名列表（大小写不敏感，可带 `.exe`） |
| `edgePath` | 自动探测 | `msedge.exe` 路径 |
| `shellPath` | 自动探测 | helper 宿主（优先 `pwsh.exe`，否则 `powershell.exe`） |
| `userDataDir` | `%TEMP%\dsh-question-popup\edge-profile` | 专用 Edge profile |
| `logFile` | `%TEMP%\dsh-question-popup\popup.log` | 单行诊断日志 |
| `debugPort` | `0` | 非 0 时在该本机端口暴露 Chromium DevTools（仅开发用） |

重置位置：状态文件只在插件**启动/重载**时读取一次，**热删不会立即生效**——删除
`%TEMP%\dsh-question-popup\window-position.json` 后，需要重载插件（把 profile 里本插件 entry 的
`id` 与 `?rev=` 同时+1）或重启 DSH，下一次提问才会回到右下角；`rememberPosition: false` 同样在
下次重载后生效（之后不读不写）。2026-11-10 E2E 实测：删除状态文件 + bump `?rev` 后，
新弹窗回到右下角 1235,609。

## 行为与语义边界

| 场景 | 行为 |
|---|---|
| `timeout >= 1`（默认取 config） | 走 `askTimed`，**弹窗参与**，任一方先答即结束 |
| `timeout = -1`（模型要求「必须回答才能继续」） | 走内置阻塞路径，**不弹窗**：没有 `wait.timed` 时，弹窗答完 DSH 卡片收不掉 |
| 非 timed 的 `user-questions/request` | 原样交给 DSH 原生路径 |
| 弹窗不可用（非 Windows／找不到 Edge／helper 起不来／页面没就绪） | 记一次原因，之后只走原生对话框；不阻塞、不抛给工具 |
| 用户关闭弹窗 | 不产生答案；DSH 继续等待，仍可在 DSH 界面作答 |
| 弹窗未结束时又来一个问题 | 第二个走原生对话框（不叠窗口） |
| 用户拖动弹窗（标题栏） | **不会被拉回**：同一问题内页面高度变化只改高度、保持你放的左上角；位置会被记住供后续提问沿用；拖出工作区会被收回 |
| DSH 窗口获得焦点 | 弹窗自动隐藏（**不产生答案、不结束请求**，DSH 原生卡片照常可答）；DSH 失焦后自动恢复显示（保持位置/高度/置顶） |
| timed 等待超时 | 工具返回 `{ pending: true, callId, message }`，弹窗隐藏 |
| bundle 被停用/卸载 | 影子注册移除，自动恢复内置 legacy 工具 |

默认等待 120 秒；超时返回的是 `pending`（不是跳过）。被别的 agent 拥有的子 agent
发起提问时，DSH 本身会拒绝（`DELEGATED_CALLER`），本 bundle 不改变这条边界。

## 隐私与安全

- 页面由 `127.0.0.1` 上随机端口的本机 HTTP 服务提供，每次运行生成随机 token，
  所有提问/作答接口都校验 token。
- 弹窗运行在 **专用 Edge profile**（`%TEMP%\dsh-question-popup\edge-profile`），
  绝不动你日常浏览器的 profile、Cookie、历史记录和扩展。
- 不截屏、不读取其它窗口；除本机回环外无任何网络访问。页面不加载任何 CDN、
  外部字体或远程资源。
- 诊断日志不记录题面与答案，只有生命周期信息（题目数量、窗口矩形、状态、call id）。
- 清理时只结束「命令行包含本 bundle 专用 profile 目录」的 `msedge.exe`，绝不碰你
  自己的 Edge 窗口。

## 已知限制

- **仅 Windows**；非 Windows 主机跳过弹窗、保持原生流程。
- 依赖 Edge 与 PowerShell；缺失时弹窗降级为原生对话框。
- 影子工具依赖 DSH 的工具/agent 内部机制（`dsh-tools` 的 scoped 层、
  `user-questions` 的 timed 等待），因此用 `engines.dsh >=0.2.2-rc.1 <0.3.0`
  限定版本；超出范围的 DSH 升级可能需要更新本 bundle。
- `timeout: -1` 按设计不参与弹窗（见上表）。
- 空闲时会常驻一个 Edge 进程和一个 PowerShell helper（约 100–200 MB）以便秒开；
  退出 DSH 或停用 bundle 时释放。

## 卸载

- 在 DSH 的插件页或 `plugin_manager` 里禁用/移除本 bundle 行：清理会关闭本机
  HTTP 服务、结束 helper、停止专用 Edge 进程。
- 专用 Edge profile 与日志仍在 `%TEMP%\dsh-question-popup\`；删除该目录即可清除全部
  本地状态。

## 排障

| 现象 | 排查 |
|---|---|
| 没有弹窗，但 DSH 对话框正常 | 看 `%TEMP%\dsh-question-popup\popup.log`，找 `desktop popup unavailable, native questions only: <原因>` |
| `popup page did not become ready` | Edge 是否安装？`edgePath` 是否正确？`debugPort` 是否被别的进程占用？ |
| 弹窗出现但没置顶 | 生产环境不要设置 `debugPort`、不要额外注入 Edge 启动参数；本实现是在窗口显示**之后**单独断言置顶的 |
| 弹窗作答后 DSH 卡片还在 | 该请求不是 timed（例如 `timeout: -1`），或 `shadowTimedTool` 为 `false` |
| 窗口尺寸卡在旧值 | 页面每次渲染都会重报内容高度；若开了 `debugPort`，可看页面控制台 |

## 开发

```powershell
cd packages/dsh-desktop-question-popup
node --test            # 76 个离线用例（Node 24；不要传目录参数）
```

`tools/e2e-cdp.mjs` 通过 Chromium DevTools 驱动真实弹窗（需要 `debugPort`）：
`--action answer --label <选项>`、`--action dismiss`、`--action observe`，
输出一行 JSON（含 DOM 证据与时间戳）。

仓库级检查：`npm run check`（import 哨兵 + 测试 + index 校验）。
更多说明见仓库根 `README.md` 与 `docs/DESIGN.md`。

## 许可

MIT（见仓库 `LICENSE`）。模型面 schema 与 vendored 索引校验器取自 MIT 许可的
DeepSeek Harness 包——见 `NOTICE`。
