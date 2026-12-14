# DSH Desktop 浏览器连接桥接 · 0.1.0-alpha.5

这是给 **Windows DSH Desktop 0.3.0-rc.1** 的预览插件。浏览器连接正在运行的同一个 Desktop 宿主，不是远控 Windows，也不用另开 `dsh --profile web`。桌面端「设置 → 浏览器连接」提供官方配对审批和可手动开启的私网入口（HTTPS 或 HTTP）。浏览器侧登录、权限、撤销、会话和原生页面全部由 DSH 自己处理。

**默认不开放任何私网端口。不要使用 Tailscale Funnel、路由器端口转发或公网监听。** 获批的浏览器有完整 DSH 管理权限。以下是 Windows 实机验证步骤，不是已通过 Windows 验收的宣告。

## 仅在同一台电脑用浏览器打开 Desktop

不需要 Tailscale，不改 profile，也不运行 `dsh --profile web`。

1. 在 DSH Desktop 打开「设置 → 浏览器连接」，点击面板里的当前本机地址。Windows 的回环端口由宿主分配，重启后请以这里显示的为准。
2. 在本机浏览器的「配对此设备」点击「申请配对」。不用填写上面的 Token 框。
3. 回到 **DSH 桌面应用**（不是浏览器登录页），点「刷新配对申请 → 核对配对码」，输入浏览器当前显示的码，再点「允许连接」。分组空格可以省略。
4. 手机或另一台电脑不能使用这个回环地址；不要把该端口暴露到其他设备。跨设备使用下面的私网 HTTPS 方案。

## 手机或另一台电脑连接：插件内置入口

1. 在 Desktop「设置 → 浏览器连接 → 私网访问」选择运行 DSH 的电脑在现有私网上的网卡。默认端口为 8443；如被占用可换一个。点「开启私网访问」。无需安装 Caddy、另起 Web 或手改 YAML。若 Windows 防火墙需要放行，只向需要连接的私网客户端开放所选端口。
2. 在同一设置卡片点「导出根证书」，通过可信渠道把 **这台宿主导出的证书** 传到访问设备并安装为受信任的根。iOS 手动安装后还需在「设置 → 通用 → 关于本机 → 证书信任设置」开启完全信任。不要跳过警告或信任其他机器给出的证书。
3. 在另一台设备打开设置页显示的 **HTTPS** 地址，点「申请配对」。回到 Desktop 刷新，核对该浏览器显示的配对码，再点「允许连接」。不要输入或分享 Desktop 启动 Token。
4. 不用时点「关闭私网访问」，已有入口连接会断开。重新启动 Desktop 后入口仍为关闭，需手动开启。关闭不等于注销设备；需要撤销时先在官方「设置 → 远程连接 → 设备管理」撤销该设备。

**不想安装证书？** 在「访问协议」选择「HTTP（仅可信私网）」，阅读并勾选明文提示再开启。另一台设备打开页面生成的 `http://` 链接即可，无需证书，仍要通过官方配对。登录页上方的令牌框不用填，私网入口不接受宿主启动令牌。先关闭当前入口再切换协议。HTTP 不加密登录 Cookie、会话或配对数据，不用于公共网络，也不要做端口转发。

私网入口目前只支持当前网卡拥有的私有 IPv4（含 CGNAT 地址段），不会在所有网卡上监听，不会自动安装证书或修改防火墙。服务端通过宿主的配置编辑器添加精确的可信地址，不改认证和目录选择器。正常关闭尝试还原插件添加的可信条目，不覆盖其间的其他配置修改；异常退出可能留下可信条目，但不会自动监听。

## 已有外部 HTTPS 入口时（可选）

推荐电脑和手机加入同一个私有 Tailscale 网络，只允许自己的设备访问。电脑需要设置好 Tailscale HTTPS/MagicDNS。先停用曾造成工作区入口消失的 `dsh-remote-mobile`，不修改其他插件。DSH 的宿主仍只监听回环。

1. 在 Desktop「插件 → 添加插件」选择或粘贴本地 `dsh-desktop-web-bridge-0.1.0-alpha.5.tgz` 的绝对路径。安装并启用。若页面没有出现，待下面配置完成后完全退出再打开 Desktop。
2. 通过实际 Desktop profile 找到 `cordis.patch.yml`。默认是 `%USERPROFILE%\.dsh\profiles\desktop\cordis.patch.yml`；设过 `DSH_HOME` 则用实际目录。先备份。查看已有的 `webserver`、`connection`、`web-runtime` 条目，把 [示例补丁](docs/desktop-profile.example.yml) 对应字段合入，**不要整份覆盖，也不要留下重复 ID**。将示例域名替换为电脑实际的 MagicDNS 完整域名。端口 18783 可换为另一个未占用端口；保持 DSH 绑定 `127.0.0.1`。
3. 完全退出并重开 Desktop。PowerShell 显式运行：
   ```powershell
   tailscale serve http://127.0.0.1:18783
   ```
   先使用前台模式，不加 `--bg`，以后按 Ctrl+C 可关闭这次测试。不要覆盖既有 Serve 配置。浏览器端使用 Serve 输出的 HTTPS 地址，它必须与配置的 `publicUrl` 相同。
4. 手机浏览器打开上述 **HTTPS** 地址，在 DSH 登录页点「申请配对」。桌面端到「设置 → 浏览器连接」点「刷新配对申请」，找到手机显示的那条，点「核对配对码」，输入手机显示的码，再点「允许连接」。不复制或转发登录 Token。
5. 手机打开一个电脑上已经存在的会话；再检查 Desktop 里的「添加工作区」没有消失。若目录选择器呈现应用内文件夹列表，这是官方对可信远程地址的处理，不是本插件替换了选择器。先不在桌面或手机同时发送消息。

## 如果设置页提示地址未配置

这个提示说明插件已加载，但官方配对还没有可用的接入地址。α.2 显示宿主公布的来源（仅协议、域名、端口）和具体原因。它不探测代理是否在线，也不会自动修改网络：

1. **要跨设备**但显示 `127.0.0.1` 或 `localhost`：检查 **Desktop** 的 `cordis.patch.yml`，而不是 Web profile；确认 `web-runtime.config.publicUrl` 是实际 HTTPS 地址。修改后完全退出并重开。
2. 显示 HTTPS 但不受信任：核对 `connection.config.trustedHosts` 和 Serve 实际域名／端口。不要拿示例域名或带 Token 的链接替代。
3. 设置页已显示可用的 HTTPS 链接、但手机打不开：再检查 Serve 是否在运行、电脑／手机是否在同一私网，以及代理上游的回环端口是否和 Desktop 一致。

## 停止、撤销和还原

- 立即中断这次浏览器访问：先停掉本次前台 Serve。关闭 Serve 不等于撤销设备凭据。
- 正式使用前请完成撤销测试：在已登录的浏览器进入官方「设置 → 远程连接 → 设备管理」，撤销测试设备，再确认该设备不能刷新登录。可用第二个已授权且受信任的浏览器执行撤销。桌面桥接页不提供设备撤销按钮。
- 回退：停止本次 Serve，完全退出 Desktop，恢复已备份的 profile 补丁，重新打开。然后可在插件管理中停用或卸载桥接。若曾批准测试设备，建议在关闭访问前先撤销，再停止 Serve。

## 验证与边界

- [Desktop 说明](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.3.0-rc.1/apps/desktop/README.zh.md) · [官方配对](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.3.0-rc.1/packages/client/remote-connection/README.zh.md) · [Tailscale Serve](https://tailscale.com/docs/reference/tailscale-cli/serve)
- [验收记录](docs/VALIDATION.md) · [需求](docs/PRD.md) · [设计](docs/DESIGN.md) · [任务](docs/TASKS.md)
- 当前不自动改 Windows 防火墙、开机开放监听或接管目录选择器。公网连接、二维码生成、桌面内设备管理和其他宿主版本不在首版范围。
