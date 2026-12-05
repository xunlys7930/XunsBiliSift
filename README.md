# XunsBiliSift

XunsBiliSift 是一个基于 TypeScript + esbuild 构建的轻量级 Chrome / Edge（Manifest V3）扩展，为哔哩哔哩首页、搜索页、动态页和视频页提供内容筛选与常用快捷功能。

> 本扩展不会解锁、破解或绕过充电专属及其他付费内容的访问权限；相关功能仅用于识别和隐藏不希望看到的卡片。

## 已有功能

- **无服务端自动空降（Serverless SponsorBlock）**：
  - 搭便车解码 B 站 `seg.so` 弹幕（零额外风控请求），结合指路/落地界碑聚类、AI/CC 字幕口播检测与简介/评论区课代表/官方章节交叉验证，自动识别恰饭、片头片尾和高能空降点
  - 进度条彩色片段标记与右下角跳过/撤销提示条（支持 `Enter` 手动跳过、`Backspace` 撤销）
  - 搬运视频识别或手动绑定 YouTube ID 后，只读查询上游 SponsorBlock 公开库
  - 支持视频页一键本地打点、本地片段列表跳转与 JSON 导入/导出
- 首页、搜索页和动态页显示精简悬浮窗，保留“内容过滤”设置入口
- 视频详情页显示完整悬浮工具栏，提供视频快捷操作和过滤设置
- 悬浮窗可拖动、可收起并能记住位置
- 内容类型按钮明确显示“保留”或“已屏蔽”，开关打开即表示屏蔽
- 首页内容类型全面支持：直播、番剧、电影、电视剧、国创、综艺、纪录片、课堂、漫画、赛事、游戏、其他推广
- 一键循环切换 `0.5×` 到 `3×` 播放速度
- 记住上次播放倍速，并在切换视频或起播时防止播放器重置回 `1×`
- 复制带当前播放时间的分享链接
- 将当前视频画面保存为 PNG 图片
- 自动识别并隐藏首页、搜索页和推荐列表中的充电专属视频
- 隐藏首页广告、带小火箭的推广视频、播放页右侧轮播/特殊推广/游戏推广以及视频下方商业横幅和活动横幅
- 屏蔽未登录状态下的自动登录弹窗与引导浮层（主动点击登录按钮时自动放行）
- 按标题多关键词过滤，分别支持 OR（任一命中）和 AND（全部命中）逻辑
- 按 UP 主名称或 UID 关键词过滤，并可精确屏蔽指定 UP 名称、UID 或空间链接
- 按视频时长范围过滤，只保留符合最短和最长分钟数的内容
- 所有偏好设置通过浏览器同步存储保存

## 构建与安装

### 环境要求

- Node.js 20+

### 构建步骤

```powershell
npm install
npm run build
```

构建产物会输出到 `dist/` 目录。

### 加载到浏览器

1. 打开 Chrome 的 `chrome://extensions/`，或 Edge 的 `edge://extensions/`。
2. 打开页面右上角的“开发者模式”。
3. 点击“加载已解压的扩展程序”。
4. 选择本仓库构建生成的 `dist/` 文件夹。
5. 打开或刷新哔哩哔哩首页、搜索页、动态页或视频页面。

修改源码后运行 `npm run build`（或 `npm run watch` 监听模式），在扩展管理页点击本扩展的“重新加载”，再刷新哔哩哔哩页面即可看到变化。

## 高级过滤说明

- 多个关键词可每行填写一个，也可使用中文或英文逗号、分号分隔。
- 标题与 UP 主关键词分别设置 OR / AND；不同过滤类别之间按 OR 组合，任一类别命中即屏蔽。
- “指定 UP”采用精确匹配，支持 UP 主名称、纯数字 UID、`UID:123456` 或哔哩哔哩空间链接。
- 时长设置表示仅保留范围内视频；留空或填 `0` 表示不限制，无法识别时长的卡片会保留。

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
│  └─ build.mjs               # esbuild 构建脚本，输出至 dist/
├─ src/
│  ├─ manifest.json           # MV3 扩展清单
│  ├─ shared/                 # 设置、存储与纯函数过滤规则引擎
│  ├─ background/             # Service Worker
│  ├─ main-world/             # MAIN world 路由与网络事件桥接
│  ├─ content/                # 内容脚本（DOM 过滤、播放器控制、悬浮面板）
│  └─ popup/                  # 扩展弹窗控制面板
└─ tests/
   └─ filterRules.test.ts     # 规则引擎单元测试
```

## 权限说明

- `storage`：保存插件开关、过滤规则和本地状态。
- `activeTab`：从扩展弹窗向当前页面发送快捷操作。
- `https://www.bilibili.com/*`、`https://search.bilibili.com/*`、`https://t.bilibili.com/*`、`https://api.bilibili.com/*`：在哔哩哔哩相关页面注入助手并支持扩展能力。
- `https://sponsor.ajay.app/*`：搬运视频匹配 YouTube ID 时，只读查询上游 SponsorBlock 公开片段库（使用 SHA-256 前缀隐私查询）。
- `https://*.hdslb.com/*`：按需只读拉取当前视频的 AI / CC 字幕 JSON，辅助识别少弹幕新视频中的口播恰饭段落。

扩展不会上传浏览记录、账号信息或视频数据。

## 参与贡献

欢迎提交 Issue 或 Pull Request。开发约定和验证方式请参阅 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 联系与交流

- 作者：`xunlys7930`
- QQ 群：`1073623448`
- 问题反馈：[GitHub Issues](https://github.com/xunlys7930/XunsBiliSift/issues)

## 许可证

本项目基于 [MIT License](LICENSE) 开源。
