# XunsBiliSift

[![GitHub Repo](https://img.shields.io/badge/GitHub-XunsBiliSift-fb7299?logo=github)](https://github.com/xunlys7930/XunsBiliSift)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

XunsBiliSift 是一个基于 TypeScript + esbuild 构建的轻量级、**完全无自建服务端（Serverless）** Chrome / Edge（Manifest V3）扩展，为哔哩哔哩首页、搜索页、动态页和视频页提供内容筛选、视频快捷工具与本地自动空降功能。

> **能力边界说明**：
> 本项目没有自建后端和众包数据库，受限于无服务端架构与开发者个人能力有限，**自动空降功能仅实现了参考项目（BilibiliSponsorBlock / SponsorBlock）核心体验的一部分（综合参考还原度约 40% ~ 60%）**。对于刚发布或弹幕/评论较少的冷门视频可能存在漏识别；为防止误跳正片，系统默认采取“高置信自动跳 + 疑似弹出手动跳过按钮”的保守策略，并支持一键本地打点与 JSON 分享。
>
> 本扩展不会解锁、破解或绕过充电专属及其他付费内容的访问权限；相关功能仅用于识别和隐藏不希望看到的卡片。

## 快速安装与使用说明

### 方式一：普通用户直接安装（推荐）

1. 前往 [GitHub Releases](https://github.com/xunlys7930/XunsBiliSift/releases) 下载最新版本的分享压缩包（如 `XunsBiliSift-v0.9.6.zip`）并解压。
2. 打开 Chrome 浏览器地址栏输入 `chrome://extensions/`（或 Edge 浏览器输入 `edge://extensions/`）。
3. 打开页面右上角的 **“开发者模式”** 开关。
4. 点击 **“加载已解压的扩展程序”**，选择解压后里面的 **`extension`** 文件夹即可完成安装。
5. 打开或刷新哔哩哔哩首页、搜索页、动态页或任意视频播放页即可使用。

### 方式二：开发者从源码构建

需要 Node.js 20+：

```powershell
npm install
npm run build
```

构建产物会输出到 `dist/` 目录，加载 `dist/` 即可测试；运行 `npm run pack` 可自动生成带使用说明的本地分享压缩包。

## 功能与日常使用指南

### 1. 无服务端自动空降（视频播放页）

- **多源本地识别**：搭便车解码 B 站 `seg.so` 弹幕（零额外风控请求），结合指路/落地界碑聚类、无时间戳恰饭暗语爆发检测、AI/CC 字幕口播辅助检测、以及简介/置顶评论课代表/官方章节交叉验证。
- **进度条色块颜色说明**：
  - **绿色**：恰饭广告（默认高置信自动跳过，疑似段弹出手动跳过按钮）
  - **黄色**：无偿 / 自推（默认仅标出）
  - **青色**：片头 / 开场（默认仅标出）
  - **蓝色**：片尾 / 鸣谢（默认仅标出）
  - **粉红竖点**：精彩空降点（高能名场面，仅标出，永不自动跳）
- **播放器内快捷操作**：
  - 点开视频页右侧悬浮条中的 **「空降助手」**，可直接切换「跳过恰饭广告」策略、查看识别片段列表并点击跳转、一键设定起止点保存到本地，或绑定搬运视频的 YouTube ID 只读查询上游 [SponsorBlock](https://sponsor.ajay.app/) 公开库。
  - 点击浏览器右上角扩展图标 → **「自动空降」** Tab，可精细调整各分类策略与导入/导出本地标记 JSON。

### 2. 首页 / 搜索 / 动态内容过滤与视频快捷工具

- 首页、搜索页、动态页右侧显示精简悬浮入口；视频详情页显示完整悬浮工具栏（支持拖动位置与折叠记忆）。
- 默认屏蔽首页商业广告、小火箭推广与播放页右侧/视频下方商业广告（充电专属、活动横幅、自动登录弹窗及 12 类首页内容类型均可按需开启）。
- 支持多关键词 OR/AND 过滤标题或 UP 主名称/UID、精确屏蔽指定 UP 主，以及按视频时长范围过滤。
- 视频页提供 **播放倍速循环（0.5× ~ 3×，防起播重置）**、**复制带当前时间的分享链接**、**保存当前视频截帧 PNG**。

## 快捷键

| 快捷键 | 功能 |
| --- | --- |
| `Alt + Shift + R` | 切换播放倍速 |
| `Alt + Shift + C` | 复制当前时间链接 |
| `Alt + Shift + S` | 保存视频截帧 |
| `Enter` | 手动跳过提示弹出时立即跳过 |
| `Backspace` | 自动跳过后撤销并跳回原位置 |

## 项目结构

```text
XunsBiliSift/
├─ package.json
├─ tsconfig.json
├─ scripts/
│  ├─ build.mjs               # esbuild 构建脚本，输出至 dist/
│  ├─ pack.mjs                # 一键打包生成本地分享压缩包
│  └─ generate-icons.mjs      # 生成 16/48/128 扩展图标
├─ src/
│  ├─ manifest.json           # MV3 扩展清单
│  ├─ icons/                  # 扩展图标
│  ├─ shared/                 # 设置、存储、过滤规则、弹幕解码与空降分析引擎
│  ├─ background/             # Service Worker（上游 SponsorBlock 与字幕代理）
│  ├─ main-world/             # MAIN world 路由与网络事件只读桥接
│  ├─ content/                # 内容脚本（DOM 过滤、播放器控制、空降 UI、悬浮面板）
│  └─ popup/                  # 双 Tab 扩展弹窗控制面板
└─ tests/                     # 单元测试
```

## 权限说明

- `storage`：保存插件开关、过滤规则和本地标记状态。
- `activeTab`：从扩展弹窗向当前页面发送快捷操作。
- `https://www.bilibili.com/*`、`https://search.bilibili.com/*`、`https://t.bilibili.com/*`、`https://api.bilibili.com/*`：在哔哩哔哩相关页面注入助手并支持扩展能力。
- `https://sponsor.ajay.app/*`：搬运视频匹配 YouTube ID 时，只读查询上游 SponsorBlock 公开片段库（使用 SHA-256 前缀隐私查询）。
- `https://*.hdslb.com/*`：按需只读拉取当前视频的 AI / CC 字幕 JSON，辅助识别少弹幕新视频中的口播恰饭段落。

扩展不会上传浏览记录、账号信息或视频数据。

## 作者的其他开源项目推荐

如果你喜欢看番、追小说、玩 Galgame 或记录 ACGN 收藏进度，欢迎顺便看看我的另一个开源项目：

- **[AniMeow（追番喵）](https://github.com/xunlys7930/AniMeow)**：一款**离线优先**的本地追番与收藏进度管理工具，支持动画、轻小说/漫画、游戏、音声分类管理、观看历史、放送日程与多端备份互通，开源了 **Android 原生客户端** 与 **Windows 桌面端（AniMeow Studio）**。

## 交流、分享与支持

- 觉得好用的话，欢迎自由分享给身边的朋友！
- 有任何问题、Bug 反馈或功能建议，欢迎加入 QQ 群 **`1073623448`** 联系我，或提交 [GitHub Issues](https://github.com/xunlys7930/XunsBiliSift/issues)。
- 如果这个项目帮到了你，欢迎给 **[XunsBiliSift](https://github.com/xunlys7930/XunsBiliSift)** 和 **[AniMeow](https://github.com/xunlys7930/AniMeow)** 点个免费的 Star ⭐！

## 参与贡献

欢迎提交 Issue 或 Pull Request。开发约定和验证方式请参阅 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 许可证

本项目基于 [MIT License](LICENSE) 开源。
