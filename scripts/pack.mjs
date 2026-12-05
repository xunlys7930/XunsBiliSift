import { execFileSync } from "node:child_process";
import { cp, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import process from "node:process";

const rootDir = process.cwd();
const distDir = path.join(rootDir, "dist");

function buildUserGuide(version) {
  return `====================================================================
XunsBiliSift v${version} · 哔哩哔哩内容筛选 & 无服务端自动空降助手
====================================================================

一、安装步骤（Chrome / Edge 通用，无需任何服务端）
--------------------------------------------------------------------
1. 先将整个压缩包解压到一个固定文件夹（请勿直接删掉解压后的文件夹）。
2. 打开浏览器扩展管理页：
   - Chrome 地址栏输入：chrome://extensions/
   - Edge   地址栏输入：edge://extensions/
3. 打开页面右上角的【开发者模式】开关。
4. 点击【加载已解压的扩展程序】，选择解压目录里面的【extension】文件夹。
5. 打开或刷新 B 站首页、搜索页、动态页或任意视频页面即可使用！

二、功能说明
--------------------------------------------------------------------
1. 无服务端自动空降（视频播放页）
   - 自动分析当前视频的弹幕指路/恰饭暗语爆发、简介与置顶评论时间轴、
     官方章节及 AI/CC 字幕口播，并在播放器进度条上标出彩色段落：
       * 绿色：恰饭广告（高置信自动跳过，疑似段弹出手动跳过按钮）
       * 黄色：无偿 / 自推（默认仅标出）
       * 青色：片头 / 开场（默认仅标出）
       * 蓝色：片尾 / 鸣谢（默认仅标出）
       * 粉红竖点：精彩空降点（高能名场面，仅标出，永不自动跳）
   - 点开视频页右侧粉色悬浮工具栏中的【空降助手】，可以直接调整
     「跳过恰饭广告」策略、查看片段列表并跳转、一键本地打点，
     或绑定搬运视频的 YouTube 链接/ID 查询上游 SponsorBlock 公开库。
   - 点击浏览器右上角扩展图标 ->【自动空降】标签页，支持导出/导入本地标记 JSON。

2. 页面净化与快捷工具
   - 默认屏蔽首页商业广告、小火箭推广与播放页右侧/视频下方商业广告。
   - 充电专属视频、活动推广横幅、自动登录弹窗及 12 类首页内容类型
     （直播/番剧/电影/电视剧/国创/综艺/纪录片/课堂/漫画/赛事/游戏/其他）
     均可在【内容过滤】中按需开启。
   - 视频页支持记住播放倍速（0.5x ~ 3x）、复制带当前时间的链接、保存截帧 PNG。

3. 常用快捷键
   - Alt + Shift + R ：切换播放倍速
   - Alt + Shift + C ：复制当前时间链接
   - Alt + Shift + S ：保存视频截帧
   - Enter           ：手动跳过提示弹出时立即跳过
   - Backspace       ：自动跳过后撤销并跳回原位置

三、重要说明（能力边界）
--------------------------------------------------------------------
受限于本项目完全没有自建服务端和众包数据库，以及开发者个人能力有限，
自动空降功能仅实现了参考项目（BilibiliSponsorBlock / SponsorBlock）
核心体验的一部分（综合参考还原度约 40% ~ 60%）。
对于刚发布或弹幕/评论较少的冷门视频可能存在漏识别；为防止误跳正片，
系统默认采取“高置信自动跳过 + 疑似弹出手动跳过按钮”的保守策略。

四、分享、反馈与支持
--------------------------------------------------------------------
- 喜欢这款扩展的话，欢迎直接把这个分享包转发给身边的朋友！
- 使用中遇到任何问题、Bug 或有好点子，欢迎加 QQ 群联系我：1073623448
- 本项目仓库（欢迎点个 Star 鼓励一下）：
  https://github.com/xunlys7930/XunsBiliSift

顺便安利一下我的另一个开源项目 —— AniMeow（追番喵）：
一款离线优先的本地追番与 ACGN 收藏进度管理工具（支持动画/小说/漫画/游戏/音声），
开源了 Android 客户端与 Windows 桌面端，欢迎有兴趣的朋友去看看并点个 Star：
  https://github.com/xunlys7930/AniMeow
====================================================================
`;
}

async function main() {
  const manifestRaw = await readFile(path.join(distDir, "manifest.json"), "utf8");
  const manifest = JSON.parse(manifestRaw);
  const version = String(manifest.version || "0.0.0");

  const distStat = await stat(distDir).catch(() => null);
  if (!distStat?.isDirectory()) {
    throw new Error("未找到 dist/ 目录，请先运行 npm run build");
  }

  const zipName = `XunsBiliSift-v${version}.zip`;
  const outZipPath = path.join(rootDir, zipName);
  const tmpRoot = await mkdtemp(path.join(os.tmpdir(), "xbs-pack-"));
  const stageDir = path.join(tmpRoot, `XunsBiliSift-v${version}`);

  try {
    await cp(distDir, path.join(stageDir, "extension"), { recursive: true });
    await writeFile(
      path.join(stageDir, "使用说明.txt"),
      buildUserGuide(version),
      "utf8"
    );

    await rm(outZipPath, { force: true });
    execFileSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-Command",
        `Compress-Archive -Path '${stageDir}' -DestinationPath '${outZipPath}' -Force`
      ],
      { stdio: "inherit" }
    );

    const zipStat = await stat(outZipPath);
    console.log(`[pack] created ${zipName} (${(zipStat.size / 1024).toFixed(1)} KB)`);
  } finally {
    await rm(tmpRoot, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error("[pack] failed:", err);
  process.exit(1);
});
