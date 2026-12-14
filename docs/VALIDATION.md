# 0.1.0-alpha.2 诊断补丁
- 增加来源脱敏及原因分类单测：回环、Host 不信任、HTTP、URL 带凭据和 Token。此补丁不更改审批或监听。
- Windows 截图已确认 α.1 设置页加载成功；尚不能由截图区分具体配置项，Windows 配对全流程仍未验收。

# 0.1.0-alpha.1 预览验证
- `npm run check`：生成包一致性检查及三项单测通过。
- 将插件安装到真实的 Linux DSH 0.3.0-rc.1。Chromium 使用桌面标识测试入口显示与操作，未运行 Windows Electron；HTTPS 测试代理转发至回环的真实 DSH Host。
- 验证匿名访问没有会话、未信任 Host 被拒绝、配对提交但未批准时不签发 Cookie、桌面原型页输错码无法批准、输对码可批准。官方配对接口只在批准后签发 Secure Cookie，持凭据可读取原生应用入口；另一条申请被拒绝且没有凭据。
- 未验收：Windows Desktop 打包运行时、Tailscale Serve、手机浏览器登录后 WebSocket 及同一会话继续交互、设备撤销和桌面两个「添加工作区」入口的实机行为。不要把 Linux 夹具结果当成 Windows 桌面验收。
