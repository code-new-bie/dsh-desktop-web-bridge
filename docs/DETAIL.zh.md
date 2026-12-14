# 桌面远程连接

通过浏览器连接正在运行的 Windows DSH Desktop，不用另起 Web profile。桌面设置按官方顺序提供访问地址、二维码登录、配对申请和设备管理，私网网卡、协议、端口及自动开启放在独立卡片中。

**兼容：Windows DSH Desktop 0.3.0-rc.1。** 在「插件 → 添加插件」粘贴 `github:code-new-bie/dsh-desktop-web-bridge`，再打开「设置 → 远程连接」。

私网入口默认关闭，仅绑定选中的本机私网 IPv4。HTTP 无需证书但不加密；HTTPS 需要信任导出的证书。两者都支持 DSH 官方设备配对或一次性登录邀请，不展示宿主启动令牌。不要将入口向公网开放。

[安装说明](https://github.com/code-new-bie/dsh-desktop-web-bridge#readme) · [验收记录](VALIDATION.md)
