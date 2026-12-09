# State And Findings

The engagement keeps its memory in a directory, not in the conversation. Create it in the workspace
root on the first action of any engagement:

```
<workspace>/.kaleidosec/
  state.json        five fields, rewritten at material points
  findings/         one file per verified finding
  notes/            suspected items without executable reproduction
```

A plain `.kaleidosec` **file** (engagement_id / objective / tier) is the older form and still works;
it carries no findings. The full `scripts/session_state.py` schema remains available for long
engagements that need scope, authorization profiles, and module stacks.

## Two layers

- `state.json` is the **summary** layer: what someone would need to resume in ten seconds.
- `findings/` and `notes/` are the **document** layer: full commands, outputs, checks.

Never copy a document into the summary. Reference it by id instead. If resume needs the detail, the
next session opens the file.

## state.json

Five fields. No narrative, no timestamps per line, no logs.

```json
{
  "engagement_id": "client-target-20260101",
  "objective": "prove whether the admin console is reachable without authentication",
  "tier": "QUICK",
  "path": {
    "current": "admin console behind SSO — testing pre-auth endpoints",
    "why": "login page exposes a JSON config endpoint that returns project metadata"
  },
  "paths": [
    {"id": "P-001", "title": "pre-auth endpoints on the admin console", "status": "active"},
    {"id": "P-002", "title": "captcha bypass on the SSO login", "status": "closed",
     "reason": "no account to protect, no bypass value"}
  ],
  "targets": ["target.example.com", "10.0.0.5"],
  "confirmed": [
    {"id": "CF-001", "fact": "GET /api/config returns 200 without a session",
     "evidence": "findings/F-001.md", "path": "P-001"}
  ],
  "rejected": [
    {"path": "captcha bypass on the SSO login", "reason": "no account to protect, no bypass value"}
  ],
  "pending": [
    {"item": "test IDOR on /api/order/{id}", "waiting_on": "a second account from the client"}
  ]
}
```

Rules:

- Rewrite the whole file; do not append.
- Only material changes: a new confirmed fact, a path change, a rejected direction, a new blocker.
- Every `confirmed` entry names the `path` it came from and points at a finding or a note. Unsourced
  facts do not belong here.
- `paths[]` is the route list: `active`, `deep_dive`, `parked`, or `closed`. A path that closes keeps
  its `reason`; a parked path keeps its reactivation condition.

## Traceability

```
finding (findings/F-001.md)  ──names──▶  fact (confirmed[].id)  ──names──▶  path (paths[].id)
```

- A finding's header carries `path: P-001` and `facts: CF-001`.
- A fact carries `path: P-001` and `evidence: findings/F-001.md` (or a note).
- No node is created without naming its parent. A finding with no path is a loose observation; it
  belongs in `notes/` until it attaches to a route.

### If there is no state file

Keep working from current context. Do not block the engagement and do not fabricate a resume.
`init` is still the first action of a new engagement, but a missing file is a visible gap, not a
failure: a directory named `.kaleidosec/` without a parseable `state.json` is not an engagement
marker, so the session stays outside operator mode until it is created.

## findings/F-00N.md

A finding exists only when it carries **executable reproduction**. Three parts, all required:

```markdown
# F-001 未授权读取项目配置

- verification: 已触发未利用        # 疑似 / 已触发未利用 / 完整利用链 / 影响证明
- asset: https://target.example.com/api/config
- path: P-001
- facts: CF-001
- recorded: 2026-01-01T10:00:00+08:00

## 复现

### 前置条件
- 无会话；目标可达；无需账号

### 命令
```bash
curl -s -o /dev/null -w '%{http_code}' https://target.example.com/api/config
```

### 期望输出
- `200`，且响应体包含 `"projectId"` 字段

### 基线（可选）
- 测试前的正常行为，例如：未登录访问返回 302；正常请求返回固定结构。

### 负对照（可选）
- 一个**不该触发**的请求及结果，并说明它排除了什么替代解释。例：不存在的 ID 也返回同样内容 → 排除"对象级授权差异"。
- 这两段是事前对照，与下面的「误报三查」事后自检不能互相替代；两者都不强制。

## 误报检查

- 环境差异：直连与代理均返回 200，排除本机代理影响
- 工具假象：curl 与浏览器请求一致，排除工具缓存
- 自身副作用：本次未写入任何数据，排除自己造成的状态

## 影响

未认证用户可读取项目标识与配置项，可用于后续接口枚举。
```

Rules:

- `verification: 疑似` is not allowed in `findings/`. A suspected item goes to `notes/`.
- The command must be re-runnable as written: no placeholders left unfilled, no "see above".
- `期望输出` must be a checkable property (status code, header, substring, timing), not "it worked".
- Severity in any report must match the verification level.

## notes/N-00N.md

Short, no template required. Capture the observation, why it is not yet reproducible, and what would
make it a finding. Example:

```
N-001 登录响应时间异常
观察到登录接口固定 9 秒返回。尚未排除本机代理因素，不能记为发现。
下一步：直连对比 curl / http.client / urllib 三种客户端的耗时。
```

## 写入时机

| 时机 | 写什么 |
|---|---|
| 开工 | `state.json`（objective / path） |
| 得到一个可复现的结论 | `findings/` + `confirmed` |
| 放弃一条路径 | `rejected` + 原因 + 重激活条件 |
| 卡在外部条件 | `pending` + 等谁 |
| 会话结束前 | 校对 `state.json` 与目录内容一致 |

不要写叙事日志。过程信息留在对话里，只把会改变下一步判断的内容落盘。
