# kaleidosec-dsh

[English](README.en.md)

Kaleidosec 在 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（dsh）上的适配版：安装后注册一个 Agent 预设「渗透决策模式」。选中它，渗透测试的判断协议进入上下文——按证据取舍路径、控制节奏、及时止损；执行交给 dsh 自己。

协议本体见 [MWDLH/kaleidosec](https://github.com/MWDLH/kaleidosec)。适配 `@deepseek-ai/dsh` 0.2.2-rc.5。

## 安装

```bash
dsh plugin --profile web add https://github.com/MWDLH/kaleidosec-dsh/releases/download/v0.1.0/kaleidosec-dsh-0.1.0.tgz
```

重启 dsh，新开会话，在输入框上方的预设下拉里选「渗透决策模式」。

![预设下拉](images/preset.png)

选中后可以自己确认协议已进上下文：

~~~text
不要读文件、不要调用任何工具，严格按下面三行回答，不要解释、不要追问、不要加别的文字：
预设：<名字>
协议：<上下文里协议正文的标题>
硬边界：<§0 五条的简称，用 / 分隔>
~~~

回答应该是三行，且不需要读文件或调用工具。

![三行验证回答](images/protocol-in-context.png)

## 协议做什么

- **证据纪律**：指纹、版本号、报错都只是"看到"，只有复现过的结果才算发现。
- **取舍与止损**：先跑最轻的基础盘，只在证据要求时加码；同构空结果做一次交叉核验就收，搁置的路径写明重激活条件。
- **发现契约**：每条发现带可执行复现与误报三查，写不出的只进 `notes/`，不进报告。

高危操作必须由真人逐次确认（持久化、信任或权限变更、生产或控制面变更、不可逆或业务中断、其它持久改变）；无法确认时挂起并标注"待确认"，不静默降级。

协议会把状态写到工作区 `<cwd>/.kaleidosec/state.json`；参考卡片随包分发，信号出现时按需读取。

## 授权与免责

仅用于获得明确授权的安全测试、红队演练和攻防评估；目标是否已授权由使用者确认。不得在报告或提交中保留未经脱敏的客户数据、凭据或证据。模型输出不保证完全可信，高危或敏感操作请真人复核。

## 许可证

[MIT](LICENSE)
