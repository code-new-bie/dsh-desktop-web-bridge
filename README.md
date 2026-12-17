# DSH Desktop 远程连接

用浏览器连接**正在运行的同一个 DSH Desktop 实例**。可在本机浏览器访问，也可通过现有私网让手机或另一台电脑接入。不启动新的 Web profile，不是远程桌面。

DSH Desktop 最低版本为 **0.3.0-rc.1**（`engines.dsh: >=0.3.0-rc.1`，不设上限）。当前版本 **0.1.0-alpha.12**。[English](docs/DETAIL.md) · [验收记录](docs/VALIDATION.md)

## 安装与升级

- **首次安装**：在 **插件 → 添加插件** 粘贴 `github:code-new-bie/dsh-desktop-web-bridge`。
- **已安装，使用界面更新**：在 **插件 → 发现** 添加[项目索引](https://raw.githubusercontent.com/code-new-bie/dsh-desktop-web-bridge/main/index.json)，搜索「桌面远程连接」，选择 **更新**。DSH 0.3.0-rc.2 的此入口要求已安装的副本来自同一仓库的固定 Git 提交。如果只看到「有新版本」，不要返回「添加插件」重复添加。
- **已安装，没有「更新」按钮**：从托盘完全退出 Desktop。在 PowerShell 中进入 Desktop 的安装目录，用随应用附带的命令更新，不必先卸载。不要用另行安装的 npm 版 `dsh` 操作 Desktop profile。

```powershell
& ".\resources\runtime\cli\bin\dsh.cmd" plugin --profile desktop add "github:code-new-bie/dsh-desktop-web-bridge"
```

如果重复使用同一地址后版本没有变化，可从项目索引复制目标版本的 Git 提交，在地址末尾加上 `#完整提交号` 再运行。

安装或升级后打开 **设置 → 远程连接**。如果插件管理器提示需要重启，从托盘退出再启动。项目索引不是 DeepSeek 官方收录。[市场发现说明](docs/MARKETPLACES.md)

## 如何连接

- **本机浏览器**：打开「访问地址」中的本机链接，点「申请配对」，回到 Desktop 核对两端配对码，直接点「批准」，无需再次输入配对码。
- **另一台设备**：在页面底部「私网访问设置」选择网卡、协议和端口，再开启入口。用另一台设备打开显示的私网地址，申请配对；也可生成二维码或复制一次性登录链接。HTTPS 需要先在访问设备信任从插件导出的根证书；仅在可信私网可选 HTTP，无需证书。
- **二维码与一次性链接**：使用 DSH 官方短效邀请，默认 2 分钟、可兑换一次、可取消。插件不提供长期启动令牌；浏览器看到令牌输入框时不用填写。
- **端口与启动**：记住所选协议、IP 和端口。可勾选「随 DSH 启动自动开启」。手动关闭入口会断开现有连接，并停止自动开启，但不会清除设置或注销设备。要注销设备，在「设备管理」点「退出登录」并确认。

## 安全与排查

私网入口默认关闭，只绑定选定的本机私网 IPv4。配对或兑换邀请后，浏览器拥有完整的 DSH 管理权限。**不要进行公网端口转发，不要分享登录链接、二维码、令牌或带这些内容的截图。** HTTP 明文传输，仅在可信私网使用。

如果显示的是 `127.0.0.1`，只能本机打开，不要擅自替换成私网 IP；请在插件里开启私网入口。若其他设备打不开，先核对是否在同一私网、IP 和端口是否仍有效，再检查 Windows 防火墙是否允许该私网来源。插件不修改防火墙或目录选择器。

[已有外部 HTTPS 入口](docs/EXTERNAL-HTTPS.md) · [需求](docs/PRD.md) · [设计](docs/ALPHA9-DESIGN.md) · [开发及验收](docs/ALPHA9-TASKS.md)
