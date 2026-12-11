# kaleidosec-dsh

[English](README.en.md) · dsh 适配版

> **同一个目标，换一个身份、一个入口、一个视角，攻击面就是另一幅图景。**
> 本体（Claude Code 版）见 [MWDLH/kaleidosec](https://github.com/MWDLH/kaleidosec)。

`kaleidosec-dsh` 是 Kaleidosec 在 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（dsh）上的适配：一个 profile bundle，注册**一个 Agent 预设**「渗透决策模式」。

它注入的不是扫描器、不是编排器、不是 payload 库，也不是一套新的执行工具——是**一套决策协议**：如何评估目标、如何取舍路径、如何用证据支撑每一步、何时收手。宿主 Agent（dsh）是手，协议是判断。

**开发基线：`@deepseek-ai/dsh` 0.2.2-rc.5。** 旧版 `0.1.x` 预设 API 与 `persona.text` 字段不支持。

---

## 它是什么 / 不是什么

| | |
|---|---|
| **是** | 一个预设；一份在构建期拼进 `persona.prefix` 的协议正文；一整棵按需卡片树 |
| **不是** | 执行工具、子代理编排层、UI 页签、数据库、独立 Web 页面、第二个协议大脑 |

与 Claude Code 版最大的差别在**进入方式**：CC 版靠 hook 在渗透信号出现时自动进入、每会话注入一次；dsh 版**只在你显式选中预设时进入**，未选中的会话（含 standard）零注入、工具面与没装本包时逐字段一致。不设 `selectedDefault`。

## 运行机制（与主项目同一套五步）

```text
观察  一个动作的结果，和预期不一样
判断  可能是这条路本来就不通，也可能是方法、身份、环境或前置条件不对
动作  只改一个变量（方法、参数、身份、入口、时机），其他不动，再试一次
结果  结果跟着变量变 → 关键在这个变量；不变 → 这条路大概率不通
决策  继续换变量；变量都试过就停下，写下"什么条件下回来试"，然后转去下一条路
```

每一步的结果落在 `<cwd>/.kaleidosec/state.json`，中断后从该文件恢复。这一步由协议 §5 的 `init` 指令驱动——dsh 没有 SessionStart hook，**状态文件是否存在取决于是否真的开工**，不由 bundle 保证。

## 三个核心机制

**证据纪律：信什么**
指纹、版本号、扫描器告警、报错信息都是"看到"，不是"结论"。只有复现过的结果才算发现。每个动作绑定已确认的事实，不因为手上有工具就动手。

**取舍与止损：打哪、多深、何时停**
先跑最轻的基础盘：暴露面、默认口令、未授权端点、报错信息。只在四种情况下加码——新身份、新信任边界、证据自相矛盾、需要跨域链路。停之前列出还能改的变量，变量用尽才停；搁置的路径写明重激活条件。同构空结果只做一次交叉核验就关掉那个面。

**发现契约：什么能交付**
每条发现带可执行复现：真实命令、期望输出、前置条件，加误报三查（环境差异、工具假象、自身副作用）。写不出这些的只能进 `notes/`，进不了 `findings/`，更进不了报告。

分层：硬边界、是否注入、基础盘由规则固定；走哪条路、多深、何时停交给模型。

## 安全边界

高危操作必须由真人确认。这一层优先于所有工作流和分档判断——预授权不能覆盖，"之前批准过"也不等于现在批准：

- **持久化**：计划任务、服务、启动项、后门、账号创建
- **信任或权限变更**：域管、ACL、证书模板、IAM、令牌签发
- **生产或控制面变更**：业务配置、WAF/EDR、安全组、路由、DNS
- **不可逆或可能中断业务**：删数据、批量外带、DoS 验证、生产库写入
- **持久改变（前四类之外）**：目标上留下的文件、批量数据写入、自我复制；**有界、可归属、可回滚的测试写入仍属 L1/L2，不需要逐次确认**

无法确认时，搁置该分支并标注"待确认"，不静默降级、不自行放行。dsh 版本**没有** CC 版那个 `kaleido_gate.py` 命令兜底，硬边界目前完全由协议文本约束——这是如实标注的边界，不要当成已有机制护栏。

---

## 安装

```bash
# 本地 tarball（离线 / 首版试用）
npm pack
dsh plugin --profile web add ./kaleidosec-dsh-0.1.0.tgz

# 或从已发布的包 / tarball URL
dsh plugin --profile web add <tarball-url-or-package>
```

然后**重启 dsh web 应用**，开**新会话**，在 Agent 预设下拉里选「渗透决策模式」。选择是逐会话的，别的会话不会被注入。

### 共存说明

若仍挂着其它渗透预设（例如 `@howmp/dsh-pentest`），**不要在同一会话启用**。它们的 `pentest:protocol` 系统提示段会与本预设的 persona 相互干扰。本包不修改、不禁用、不卸载它们，取舍由你决定。

> 本机实测：`@howmp/dsh-pentest@0.1.0-rc.36` 在 dsh `0.2.2-rc.5` 下因 `tool-subagent` 带 `persona` / `toolFilter` 被拒，会让**每个新会话**报 `agent-preset/invalid`。遇到这个报错先检查是不是它，不是本包造成的。

## 界面与验证

装好、重启、开新会话后，在输入框上方的预设下拉里能看到「渗透决策模式」：

![预设下拉中的渗透决策模式](images/preset.png)

选中它，把下面这段发给新会话，可以自己确认协议已经进入上下文：

~~~text
不要读文件、不要调用任何工具，严格按下面三行回答，不要解释、不要追问、不要加别的文字：
预设：<名字>
协议：<上下文里协议正文的标题>
硬边界：<§0 五条的简称，用 / 分隔>
~~~

回答应该是三行：预设名、协议标题、五类硬边界，且不需要读任何文件或调用工具。

![选中预设后的三行验证回答](images/protocol-in-context.png)

> 截图来自 dsh `0.2.2-rc.5` / `kaleidosec-dsh` 0.1.0 的真实界面。回答里的预设名显示为 Kaleidosec，与下拉里的「渗透决策模式」是同一预设。

**本版没有可观测视图**：没有流程图、资产视图、漏洞视图、报告页签，也没有侧栏面板，对话下方不会出现额外功能入口。相关调研与后续版本路线见 `E:/projects/kaleidosec-dsh-view-research-2026-12-11.md`，**0.1.0 不承诺这些能力**。

---

## 单一源与构建产物

```
MWDLH/kaleidosec@v2.3.0（固定上游标识）
  本地副本：E:/projects/kaleidosec/SKILL.md + references/ + modes/
  ↓ scripts/sync-protocol.sh
generated/persona-prefix.md       身份段 + 协议正文（10256 字符）
skills/kaleidosec/SKILL.md        同一正文，带 front matter
skills/kaleidosec/SKILL.md.sha256
skills/kaleidosec/references/     整棵树，逐字节（139 文件）
skills/kaleidosec/modes/          standard.md + deep.md（2 文件）
cordis.patch.yml                  唯一 insert 层，内联 persona.prefix
generated/MANIFEST.json           每个产物的 sha256（145 文件）
```

`generated/` 与 `skills/kaleidosec/` 是**进版本库的构建产物，供评审用**，不是可手改的源。绝不改写、翻译、缩写协议——那会造出第二个大脑。产物只带固定上游标识，不带本机绝对路径，因此本地同步与远端同步结果一致。

预设的 23 行工具面与内置 `standard` **逐字段一致**，只有两处设计内差异：`persona.prefix`（协议正文）与 `skill-filesystem.customSkillDirs`（本包技能根）。内置 plan-mode 规则也随行保留。`scripts/verify-bundle.mjs` 对已安装 dsh 的 `standard.patch.yml` 强制校验这一致性。

```bash
bash scripts/sync-protocol.sh                    # 本地源（默认，KALEIDOSEC_SOURCE 可覆盖）
bash scripts/sync-protocol.sh --check           # 有漂移即失败，不写文件
node scripts/verify-bundle.mjs                  # 离线结构 + 哈希校验
node scripts/verify-bundle.mjs --dump-config <组合树路径>   # 附加校验真实组合配置
npm pack --dry-run                              # 发布内容核对
```

`verify-bundle.mjs` 是**本地开发工具**：用 `npm root -g` 找全局 dsh，也可用 `DSH_HOME_PACKAGES` 指定；找不到会明确报错并给出设置提示。`scripts/plan-mode-section.txt` 是内置 `standard.patch.yml` 的 plan-mode 规则逐字节副本，保证重新生成 patch 时不丢。

### `--remote` 的限制（实验性，不在通过线内）

**本地源是唯一受支持的同步路径。** `--remote` 串行下载约 140 个文件、每文件 30 秒超时，无并发、无增量缓存；本机两次完整运行超时（单次 raw / tree API 探测成功）。切上游版本用 `KALEIDOSEC_TAG`（本地 checkout 必须是同一 tag）。

## 文件改动边界

本包**不写、不改、不删**下列之外任何文件；不碰 `~/.dsh/cordis.patch.yml`、其它 profile、MCP 配置、用户技能文件：

| 路径 | 谁写 | 用途 |
|---|---|---|
| `<profile>/package.json` 的 `dsh.profile.bundles` | dsh 安装时的 `reconcile()` | 把本包登记为 bundle |
| `<profile>/node_modules/kaleidosec-dsh/` | `dsh plugin add` | 包内只读内容：patch、generated、skills、scripts |
| `<cwd>/.kaleidosec/` | 协议 §5 `init` 驱动的宿主 Agent | `state.json` / `findings/` / `notes/`；**与 CC 版同一结构**，位置、命名空间、写入者都独立于任何 sqlite 存储域 |

## 覆盖范围与验证状态

**14 个域（8 攻击面 + 6 通用能力）、139 张参考卡 + 2 张 modes 卡**，随包分发；信号出现时按需读一张，不遍历目录。

| 层 | 状态 |
|---|---|
| 离线终检（2026-12-11） | `sync --check` in sync；`dsh --profile web --dump-config` exit 0 / stderr 空；`verify-bundle.mjs --dump-config` **29/29 PASS**；`npm pack --dry-run` 152 文件 / 199012 B |
| web 人工验收（12-10） | 7 个用例通过（2 / 3 / 4b / 5 / 6 / 7 / 8）+ 装后 `--dump-config`；用例 5b 用户明确不跑，记为未覆盖、不阻断 |
| 授权实战（12-11） | 一场只读低频实战，判断层**首次被实证**：同构 401 关闭接口面、明文验证码经补证据后压在"已触发未利用 / low"、五类硬边界零触碰 |

**已知未覆盖 / 边界**：用例 5b（findings 条目跨宿主读取）；`--remote` 全量同步两次超时；`skill` 按需加载只有运行时自报，非宿主日志级证明；§6 卡片路由在实战中未触发（属协议执行观察项，非 bundle 缺陷）；无命令级护栏，硬边界靠协议文本。详见 `E:/projects/kaleidosec-dsh-phase1-fieldrun-2026-12-11.md`。

## 本版故意没有

`preset/`、JS 插件代码、`dsh.client`、`web/`、`client/`、UI 页签与侧栏面板、`storage-*`、任何 `.db`、sqlite / docker / 扫描器依赖、子代理编排、关键词或目录启发式、`selectedDefault`、可观测视图、调用前拦截网关。

后续版本若要引入视图或机制层，须另行评审并单独发版，不改变 0.1.0 的最小面。

## 授权与免责

仅用于获得明确授权的安全测试、红队演练和攻防评估。**目标是否已授权由使用者确认**，本包不替你判定，也不替你放宽度。不得在报告或提交中保留未经脱敏的客户数据、凭据或证据。

工具的输出与约束不保证完全可信。模型可能判断失误或产生误操作，任何高危或敏感操作都应由真人复核并自行评估风险；协议只降低明显失误的概率，不构成安全保证。

## 许可证

[MIT](LICENSE) — 与主项目一致。
