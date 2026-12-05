# 为 XunsBiliSift 做贡献

感谢你愿意帮助改进 XunsBiliSift。提交改动前，请先确认功能与项目目标一致：帮助用户筛选哔哩哔哩页面内容、改善观看体验，并遵守网站规则和内容访问权限。

## 开发环境

本项目使用 TypeScript + esbuild 构建为 Chrome / Edge Manifest V3 扩展：

1. Fork 并克隆仓库。
2. 安装开发依赖并构建：`npm install && npm run build`（开发时可使用 `npm run watch`）。
3. 在 Chrome 的 `chrome://extensions/`（或 Edge 的 `edge://extensions/`）中开启“开发者模式”。
4. 点击“加载已解压的扩展程序”，选择构建生成的 `dist/` 目录。
5. 修改源码并重新构建后，在扩展管理页重新加载扩展，再刷新哔哩哔哩页面。

## 提交改动

- 一个 Pull Request 尽量只处理一个主题。
- 保持零运行时依赖的 TypeScript / 原生 DOM 风格，不引入重型 UI 框架。
- 新增设置时，同步更新 `src/shared/settings.ts`、弹窗控件、悬浮面板、内容脚本处理逻辑与 README。
- 页面选择器应尽量兼容哔哩哔哩的动态加载，并避免误隐藏普通内容。
- 不接受绕过充电专属、会员、付费或其他访问权限的功能。

## 本地验证

提交前至少运行：

```powershell
npm run typecheck
npm run build
npm test
Get-Content -Raw dist/manifest.json | ConvertFrom-Json | Out-Null
```

同时请在 Chrome 或 Edge 中手动检查首页、搜索页、动态页和视频详情页，确认弹窗、悬浮面板和相关过滤开关正常工作。

## 问题反馈

提交 Issue 时，请提供：

- 浏览器和扩展版本
- 出现问题的页面类型或示例链接
- 可复现步骤
- 预期行为与实际行为
- 必要时附上已遮盖个人信息的截图
