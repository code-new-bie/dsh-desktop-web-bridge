# 0.1.0-alpha.3 同机配对
- 回环 HTTP 仅匹配官方接纳的该监听地址、协议和端口，以及 Host 实测的回环连接来源。覆盖跨端口、不同来源、分组空格，跨设备仍要求私网 HTTPS。
- 真实 Linux DSH 0.3.0-rc.1 官方 Host + Chromium 测试桌面标识：本机浏览器未登录返回 401；申请后能在桥接页看到；错误码不能批准，带分组空格的正确码批准后签发官方 Cookie，受保护入口返回 200。不是 Windows 实机验收。

# 0.1.0-alpha.2 诊断补丁
- 增加来源脱敏及原因分类单测：回环、Host 不信任、HTTP、URL 带凭据和 Token。此补丁不更改审批或监听。
- Windows 截图已确认 α.1 设置页加载成功；尚不能由截图区分具体配置项，Windows 配对全流程仍未验收。

# 0.1.0-alpha.1 预览验证
- `npm run check`：生成包一致性检查及三项单测通过。
- 将插件安装到真实的 Linux DSH 0.3.0-rc.1。Chromium 使用桌面标识测试入口显示与操作，未运行 Windows Electron；HTTPS 测试代理转发至回环的真实 DSH Host。
- 验证匿名访问没有会话、未信任 Host 被拒绝、配对提交但未批准时不签发 Cookie、桌面原型页输错码无法批准、输对码可批准。官方配对接口只在批准后签发 Secure Cookie，持凭据可读取原生应用入口；另一条申请被拒绝且没有凭据。
- 未验收：Windows Desktop 打包运行时、Tailscale Serve、手机浏览器登录后 WebSocket 及同一会话继续交互、设备撤销和桌面两个「添加工作区」入口的实机行为。不要把 Linux 夹具结果当成 Windows 桌面验收。

## α.4 私网入口

- `npm run check`：10 项通过。新增覆盖私网网卡限制、来源与原生凭据隔离、证书校验、未配对 HTTP/WebSocket 拒绝、已配对的升级转发、关闭主动断流。
- 实际 DSH 0.3.0-rc.1 Linux 宿主：安装候选包，加载官方 Desktop 私有凭据提供方。受限环境下以测试网卡映射模拟私网绑定，HTTPS 客户端严格验证证书。通过宿主 ConfigEditor 写入精确可信地址，无需重启宿主；在 Chromium 桌面标记模拟窗口操作开启并下载公用根证书。官方配对请求出现，错误码不可批准，正确码批准后签发 Secure cookie，验证登录及 WebSocket；关闭后断流、拒绝新连接，并确认移除本次添加的可信地址。未替浏览器注入已配对身份。
- Windows Electron、实际跨设备连通、防火墙、系统证书导出与安装仍需实机验收。测试没有修改目录选择器或改变宿主原生权限。

## α.5 HTTP 兼容

- 12 项自动测试通过，覆盖 HTTP 不篡改官方 Secure 标记、私网 HTTP 仅允许本入口收到的配对申请。
- 实际 DSH 0.3.0-rc.1 Linux 宿主 + Chromium 桌面标记，用受限环境的测试网卡映射验证 HTTP 和 HTTPS。HTTP 不勾选明文确认不能开启；确认后无需证书，未配对不能访问，正式配对后可登录并使用 WebSocket；关闭主动断流并恢复本次可信地址配置。HTTPS 证书导出和 Secure cookie 回归通过。
- Windows Electron 双机连接仍需现场实测。

## α.6 登录邀请与断线回归

- 14 项自动测试通过。主动重置 HTTP 上传与已升级连接，网关继续服务。
- 实际 DSH 0.3.0-rc.1 Linux 宿主 + Chromium 桌面标记：HTTPS 复制官方邀请，首次兑换成功并签发 Secure cookie，重复或取消后兑换均被拒，宿主启动 Token 仍不可走私网网关。关闭恢复公告地址与可信地址。HTTP 不提供邀请，仍通过原生设备配对。
- 在实际 DSH 宿主截断 HTTP 模式的已认证 WebSocket TCP 连接，宿主存活，浏览器请求和 WebSocket 重连成功。Windows 日志仅记录 Node 读取 TCP 时遭到重置，没有定位到具体模块；此测试不能证明 Windows 上的原退出已修复。

## α.7 入口偏好及自动开启

- 15 项自动测试通过，新增偏好读写、损坏时保持关闭、无 HTTP 明文确认时不采纳配置。
- 实际 DSH 0.3.0-rc.1 Linux 宿主，三个独立进程使用同一个测试 profile：首次设置私网 HTTP 与固定端口；第二次 Host 使用不同本机端口，私网仍以原端口自动连到新的 Host；主动关闭后，第三次启动不监听，但保留原端口。
- HTTPS 一次性链接仍可兑换一次并可取消，HTTP 不提供邀请，保留原生配对。Windows 已知此前截图是 HTTP 已启用；本版本 Windows 双机自动开启、VPN 网卡迟到与本机防火墙尚未实测。

## α.8 私网 HTTP 一次性登录

- 15 项自动测试通过，邀请仅匹配入口实际的协议、IP 和端口。
- 实际 DSH 0.3.0-rc.1 Linux 宿主与 Chromium 桌面标记模拟：HTTP 和 HTTPS 都能从插件生成邀请；官方首次兑换成功，重复兑换及取消后兑换被拒，宿主启动 Token 仍被阻挡。HTTP 保留原生非 Secure cookie，HTTPS 保留 Secure cookie；关闭并恢复公告地址的流程通过。
- 并未取消 HTTP 开启前的明文确认、私网网卡约束或默认关闭。Windows 双机未实测。

## α.9 Desktop 远程连接布局

- 15 项自动测试通过。在实际 DSH 0.3.0-rc.1 Linux 宿主 + Chromium Desktop 标记模拟窗口断言五个卡片顺序、官方设备目录显示已认证的当前 Desktop。
- HTTP 与 HTTPS 均验证本地二维码生成、复制同一官方邀请、首次兑换和取消。访问地址不包含启动 Token。原有配对审批、HTTP 持续连接、HTTPS 根证书导出和关闭断流通过。
- 在 Desktop 面板确认退出浏览器会调用官方 DeviceHub；测试确认被退出的浏览器 Cookie 返回 401。Windows Electron 原生样式和手机扫码尚未实机验收。

### 主分支合并记录

2026-12-14，项目维护者确认试用 α.9 后可以合并。此前的自动回归仍按测试环境口径记录，不据此推定所有 Windows、iOS 或宿主版本通过。

## α.10 DSH Desktop 0.3.0-rc.2 适配

- 对照 [DSH 0.3.0-rc.2 官方源码](https://github.com/deepseek-ai/deepseek-harness/tree/dsh-v0.3.0-rc.2)，远程连接、Desktop 凭据校验、设备管理和 Web 服务的实现未变。只扩展插件声明的宿主版本，不改页面、鉴权或转发逻辑。
- 15 项自动测试通过。实际 rc.2 Linux Host + Chromium（模拟 Desktop 标记）通过 HTTP/HTTPS 回归：远程连接页面、配对码核对、二维码与一次性链接、重放和取消拦截、设备退出、HTTPS 证书导出及关闭后断开连接。rc.1 的 HTTP 流程也通过。
- 在同一测试 profile 中从 rc.1 + α.9 覆盖升级到 rc.2 + α.10，保留原端口与已开启的自启动。手动关闭后再重启，端口设置保留且入口不自动开放。
- Windows Electron 实机尚未验收。

## α.11 桌面配对审批

- 配对申请保留配对码与完整访问权限提示。核对后直接点击「批准」或「拒绝」，不再输入配对码。提交前仍重新确认申请存在、未过期、编号及配对码未变。
- `npm run check`：15 项通过。DSH 0.3.0-rc.2 Linux Host + Chromium（模拟 Desktop 标记）通过私网 HTTP/HTTPS 回归：批准后签发官方 Cookie 并登录，拒绝不签发 Cookie，二维码、设备退出及关闭入口行为正常。
- 保持 rc.1 / rc.2 兼容声明；未改变配对鉴权、Cookie 有效期或私网配置。Windows Electron 和 iOS Safari 隔夜行为未实测。
