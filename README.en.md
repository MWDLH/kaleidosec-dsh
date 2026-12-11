# kaleidosec-dsh

[简体中文](README.md)

The [Kaleidosec](https://github.com/MWDLH/kaleidosec) adapter for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (dsh): one Agent preset, 「渗透决策模式」. Selecting it puts the penetration-testing judgment protocol in context — pick paths by evidence, control depth, stop in time. dsh itself remains the hands.

Built for `@deepseek-ai/dsh` 0.2.2-rc.5.

## Install

```bash
dsh plugin --profile web add https://github.com/MWDLH/kaleidosec-dsh/releases/download/v0.1.0/kaleidosec-dsh-0.1.0.tgz
```

Restart dsh, open a new session, and choose 「渗透决策模式」 from the preset dropdown above the input box.

![Preset dropdown](images/preset.png)

To confirm the protocol is in context, send this:

~~~text
不要读文件、不要调用任何工具，严格按下面三行回答，不要解释、不要追问、不要加别的文字：
预设：<名字>
协议：<上下文里协议正文的标题>
硬边界：<§0 五条的简称，用 / 分隔>
~~~

The answer should be three lines, with no file reads or tool calls.

![Three-line verification answer](images/protocol-in-context.png)

## What the protocol does

- **Evidence discipline**: fingerprints, version strings and errors are observations, not findings. Only a reproduced result counts.
- **Pruning and stopping**: start with the cheap baseline, deepen only when evidence demands it; one cross-check closes a homogeneous surface, and parked paths carry a reactivation condition.
- **Finding contract**: each finding needs executable reproduction and false-positive checks; anything short of that goes to `notes/`, not the report.

Five impact classes require per-event human approval — persistence, trust or privilege change, production or control-plane mutation, irreversible or business-interrupting actions, and other durable change. With no human available, park the branch as "pending confirmation" rather than downgrading it.

State goes to `<cwd>/.kaleidosec/state.json` in the workspace; reference cards ship with the bundle and are read on demand when their signal appears.

## Authorization and disclaimer

For explicitly authorized security testing, red-team exercises and assessments only. Whether a target is authorized is the user's call. Do not keep unredacted customer data, credentials or evidence in reports. Model output is not fully trustworthy; review high-risk or sensitive operations yourself.

## License

[MIT](LICENSE)
