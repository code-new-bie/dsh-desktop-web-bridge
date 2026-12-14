# 外部 HTTPS 入口（可选）

推荐电脑和手机加入同一个私有 Tailscale 网络，只允许自己的设备访问。电脑需要设置好 Tailscale HTTPS/MagicDNS。先停用曾造成工作区入口消失的 `dsh-remote-mobile`，不修改其他插件。DSH 的宿主仍只监听回环。

1. 按[首页安装步骤](../README.md#安装与升级)安装并启用插件；不要启动第二个 Web profile。
2. 通过实际 Desktop profile 找到 `cordis.patch.yml`。默认是 `%USERPROFILE%\.dsh\profiles\desktop\cordis.patch.yml`；设过 `DSH_HOME` 则用实际目录。先备份。查看已有的 `webserver`、`connection`、`web-runtime` 条目，把 [示例补丁](desktop-profile.example.yml) 对应字段合入，**不要整份覆盖，也不要留下重复 ID**。将示例域名替换为电脑实际的 MagicDNS 完整域名。端口 18783 可换为另一个未占用端口；保持 DSH 绑定 `127.0.0.1`。
3. 完全退出并重开 Desktop。PowerShell 显式运行：
   ```powershell
   tailscale serve http://127.0.0.1:18783
   ```
   先使用前台模式，不加 `--bg`，以后按 Ctrl+C 可关闭这次测试。不要覆盖既有 Serve 配置。浏览器端使用 Serve 输出的 HTTPS 地址，它必须与配置的 `publicUrl` 相同。
4. 手机浏览器打开上述 **HTTPS** 地址，在 DSH 登录页点「申请配对」。桌面端到「设置 → 远程连接」点「刷新配对申请」，找到手机显示的那条，点「核对配对码」，输入手机显示的码，再点「允许连接」。不复制或转发登录 Token。
5. 手机打开一个电脑上已经存在的会话；再检查 Desktop 里的「添加工作区」没有消失。若目录选择器呈现应用内文件夹列表，这是官方对可信远程地址的处理，不是本插件替换了选择器。先不在桌面或手机同时发送消息。

## 如果设置页提示地址未配置

这个提示说明插件已加载，但官方配对还没有可用的接入地址。面板会显示宿主公布的来源（仅协议、域名、端口）和具体原因。它不探测代理是否在线，也不会自动修改网络：

1. **要跨设备**但显示 `127.0.0.1` 或 `localhost`：检查 **Desktop** 的 `cordis.patch.yml`，而不是 Web profile；确认 `web-runtime.config.publicUrl` 是实际 HTTPS 地址。修改后完全退出并重开。
2. 显示 HTTPS 但不受信任：核对 `connection.config.trustedHosts` 和 Serve 实际域名／端口。不要拿示例域名或带 Token 的链接替代。
3. 设置页已显示可用的 HTTPS 链接、但手机打不开：再检查 Serve 是否在运行、电脑／手机是否在同一私网，以及代理上游的回环端口是否和 Desktop 一致。

