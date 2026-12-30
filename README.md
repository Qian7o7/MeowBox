<div align="center">
  <img src="public/icon.png" width="96" height="96" alt="MeowBox Icon" />
  <h1>MeowBox</h1>
  <p>面向画师与设计师的 <strong>纯本地</strong> 参考图库、无限参考画布与速写练习工具</p>
  <p>A local-first reference library, infinite canvas &amp; gesture drawing timer for artists and designers.</p>
  <p>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0-emerald.svg" alt="License GPL-3.0" /></a>
    <img src="https://img.shields.io/badge/platform-Windows%2010%2F11%20(x64)-blue.svg" alt="Windows" />
    <img src="https://img.shields.io/badge/Electron-35-47848F.svg" alt="Electron 35" />
    <a href="#sponsor"><img src="https://img.shields.io/badge/%E8%B5%9E%E8%B5%8F%E6%94%AF%E6%8C%81-%E5%BE%AE%E4%BF%A1%E8%B5%9E%E8%B5%8F-07C160.svg" alt="微信赞赏" /></a>
  </p>
</div>

---

## 直接下载（无需编程）

前往 [GitHub Releases](https://github.com/Qian7o7/MeowBox/releases) 下载最新版本：

- **安装版（推荐）**：`MeowBox Setup 1.0.0.exe`
- **便携版（免安装）**：`MeowBox 1.0.0.exe`

> **提示**：由于目前为个人开源项目、尚未购买 Windows 代码签名证书，首次运行安装包时若 Windows SmartScreen 弹出「已保护你的电脑」，点击 **「更多信息」→「仍要运行」** 即可。所有公开发布的安装包均由 GitHub Actions 基于本仓库公开源码自动构建，并附带 `SHA256SUMS.txt` 校验值。

> **视频预览说明**：如需预览部分 Electron 未内置解码的视频格式（如 H.264 `.mp4`、`.mov`），可在本地自行安装 FFmpeg（例如终端执行 `winget install Gyan.FFmpeg`），MeowBox 会自动检测并按需调用（安装包本身不包含 FFmpeg）。

---

## 核心功能

- **纯本地隐私优先**：无账号、无广告、无遥测统计、零数据上传；所有图库索引与画布仅保存在你的电脑本地。
- **参考图库与多维筛选**：
  - 支持直接导入图片，或**索引本地文件夹**（支持自动监听同步与实时计数，移除文件夹时可自选“连同素材从图库移除”或“仅删除分类”，**绝不删除硬盘原文件**）。
  - 支持 **红心最爱**、**文件类型多选筛选**（JPG / PNG / WEBP / GIF / PSD / 视频）、**彩色标签**（支持「贴标模式」点图即打标）、**重复图片查重**（智能保留标注更完整的版本）。
- **无限参考画布**：缩放/平移/旋转/翻转/灰度/锁定/裁剪、网格辅助线、可调透明度的自定义便签、编组画框、对齐与自动排版、撤销/重做，以及导入 `.pur` 格式参考板。
- **1 / 2 / 3 自由分屏**：顶部标题栏自由切换 **图库 / 画布 / 速写计时器** 任意组合与排列顺序，拖拽分割条实时调整宽度。
- **黑白二分观察**：在画布、大图预览与速写计时器中支持 2–5 级单调递增阈值、简化模糊、反色及「并排 / 拉帘」实时对比。
- **速写计时器**：支持固定时长与阶梯课程模式，随机抽图练习，配合置顶、窗口透明度与鼠标穿透方便边看边画。
- **大图预览与吸管色卡**：右侧常驻属性栏，实时吸管取色并编辑色卡。
- **透明 / 文字水印导出**：支持文字与透明 PNG 水印、平铺/旋转/混合模式，以及一键复制原图、带水印图或文件到剪贴板。
- **跨软件拖拽与链接导入**：支持直接拖拽图片到 QQ、微信、资源管理器、PS、CSP，支持从浏览器拖图或 `Ctrl+V` 剪贴板粘贴入库，也支持使用公开画板 / 网页 / RSS 链接或批量图片直链导入（无需登录、纯标准协议）。

---

## 界面预览

| 图库与无限画布分屏 | 黑白二分对比、参考分组与自动色卡 |
| :---: | :---: |
| ![图库与画布分屏](docs/screenshots/main.png) | ![黑白二分与色卡](docs/screenshots/canva.png) |

| 速写计时器与三分辅助网格 | 速写练习设置（固定时长 / 课堂模式） |
| :---: | :---: |
| ![速写计时器](docs/screenshots/jishi.png) | ![速写计时器设置](docs/screenshots/jishisetting.png) |

---

<a id="sponsor"></a>

## 赞助支持（微信赞赏码）

<div align="center">
  <img src="public/sponsor-wechat.png" width="220" alt="微信赞赏码" />
</div>

<p align="center">
  <strong>MeowBox 永久开源免费，无广告、无订阅。</strong><br />
  如果这个小工具帮到了你的日常创作与练习，欢迎微信扫一扫自愿请作者喝杯咖啡。<br />
  所有资助将用于持续维护开发，以及未来购买 Windows 代码签名证书以消除系统安全提示。
</p>

---

## 本地开发与打包

环境要求：Node.js 20+（推荐 22 LTS）、Windows 10/11

```bash
# 1. 安装依赖（中国大陆网络可先将 .npmrc.example 复制为 .npmrc 加速 Electron 下载）
npm install

# 2. 启动开发模式
npm run dev

# 3. 严格类型检查
npx tsc --noEmit --noUnusedLocals --noUnusedParameters

# 4. 打包 Windows 安装包与便携版（产物输出到 release/）
npm run build:win
```

---

## 开源协议与致谢

本项目基于 **[GPL-3.0](LICENSE)** 协议开源发布：你可以自由使用、学习、修改与分享，但如果对外分发修改后的版本，也请以同样的 GPL-3.0 协议开源。

第三方依赖许可证详见 [THIRD-PARTY-LICENSES.md](THIRD-PARTY-LICENSES.md)。

问题反馈与功能建议请提交至 [GitHub Issues](https://github.com/Qian7o7/MeowBox/issues)。
