# 插件市场发现与收录

| 渠道 | 发现方式 | 本项目状态 |
| --- | --- | --- |
| DSH「插件 → 发现」 | 手动添加 [项目索引](https://raw.githubusercontent.com/code-new-bie/dsh-desktop-web-bridge/main/index.json)。[官方格式指南](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.3.0-rc.1/docs/user/guide/plugin-market.zh.md) | 项目维护的 format 1 索引，安装固定 Git 提交；不是官方推荐 |
| 扫描 GitHub 的社区市场 | 公开仓库的 `dsh-plugin` 等主题和 DSH 包清单进入候选。[自动扫描示例](https://github.com/2BingLing/dsh-market) | 可由各自索引扫描；不代表已收录或通过审核 |
| Awesome DSH Plugin / dsh-market 社区精选 | 提交条目，由维护者审核。[社区精选](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin) · [市场数据源说明](https://github.com/dsh-market/dsh-market) | 尚未提交 |
| 开放插件市场 | [收录规则](https://github.com/polang233/dsh-plugin-index)要求明确许可证；常规使用 npm，也可由维护者确认采用固定 Git 提交 | 尚未提交；本项目未发布 npm 包，整体项目尚未选定许可证 |

## 收录资料

- 项目：`code-new-bie/dsh-desktop-web-bridge`，公开 GitHub 源码。
- 插件名：桌面远程连接 / Desktop remote connection。
- 分类建议：远程与移动端。
- 内容简介：用浏览器连接现有 DSH Desktop，提供私网 HTTP/HTTPS、一次性登录与二维码、配对和设备管理。
- 安装方式：GitHub 安装，不依赖 npm registry 上的本插件。版本和固定提交以项目索引为准；无需共享本机地址、真实配对码、二维码或登录信息。
- 下次更新：发布新版本时同步更新索引的版本、固定提交及宿主兼容范围；不要把候选包或未验证的宿主版本填成可用。
