[English](README.md) | [中文](README.zh-CN.md)

# Kubby

受 Jellyfin 启发，用现代技术栈重新构建的自托管个人影音服务器。基于 Next.js。Kubby 覆盖四个媒体域——**电影**、**剧集与番剧**、**照片**、**音乐**——每个域都有独立的媒体库、扫描器和浏览体验，共享同一套暗色影院主题。

本人从 2022 年开始使用 Jellyfin，每周都会关注 release update，想看看 feature request 中的新功能是否有加入。但不幸的是 Jellyfin 的更新实在太慢了，比如社区呼声很高的 lazy loading 功能 2020 年就有人提出，但至今仍未实现。不过也可以理解，毕竟 Jellyfin 已迭代多年，从 Media Browser 到 Emby 再到 Jellyfin，可谓牵一发而动全身。于是我决定自行用 AI + 现代技术栈重写一个类似的本地影音系统，这就是本项目 Kubby。

本项目 UI 界面由 [Kiro](https://kiro.dev) + [Pencil](https://pencil.dev)（Vibe design tool）设计，代码部分全部由 [Claude Code](https://claude.ai/claude-code)（with AWS Bedrock API）+ Kiro 编写。我没有写任何一行代码。如有任何 feature 建议欢迎随时讨论！

> **注意：** 如果你的媒体库和 Jellyfin 共用，添加媒体库时务必开启 **Jellyfin 兼容模式**（设置向导和媒体库设置中均可开启）。不开的话，Kubby 会往媒体库文件夹写入和修改 NFO 文件，可能覆盖 Jellyfin 的元数据。开启兼容模式后，Kubby 对媒体库只读（不写 NFO），演员照片会复制到 Kubby 自己的元数据目录，不影响 Jellyfin。

![Kubby 主页：点开片盒铺成影片墙，打开影片，再返回](docs/screenshots/home.webp)

## 基础功能

- 直接兼容已有的 Jellyfin 和 Kodi 媒体库（NFO + 文件夹结构，不用重新整理）
- TMDB 刮削器，自动拉取元数据、海报、演员照片和传记
- 浏览器内播放，带进度记录，支持多碟电影
- 在浏览器中播放 MKV、AVI、WMV、FLV、MOV、TS、HEVC、AV1、HDR 等格式：能直接播就直接播，否则由 FFmpeg 实时转换
- 切换音轨，ASS 字幕按原样式显示，支持蓝光图形字幕，进度条预览图
- 全面支持移动端 — 手机浏览器即可浏览媒体库、观看视频（包括 VR 360° 全景），响应式 UI + 触控优化控件 + iOS/Android HEVC 硬解
- 中英文双语界面

## 电影

### 主页

每个媒体库是一个片盒，里面立着最新的几张海报。鼠标放上去，海报会散开；点一下，海报从盒里飞出来铺成影片墙，返回时再收回盒里。没看完的和最近添加的影片就在片盒下面，常用的东西第一屏都有。片盒会自己调整大小，三个库还是三十个库，都放在一页里。

按钮、菜单和面板都是用 WebGL 画的液态玻璃：会折射背后的海报，两块靠近时会融在一起。动画都很短，随时可以打断。浏览器不支持 WebGL2 时会换成普通的海报网格，功能一样。

### 影片墙

只放海报，下面是片名、年份和评分。鼠标放上去，海报会浮起来变成一块玻璃，显示详细信息。你打过高分的影片，边缘有颜色，片名会发光：A 和 B 是细边，SSS 是流动的金色。直接打字就能搜片名、导演和演员，也能按类型、标签、片商、年份等筛选，点左上角的库名可以换库。往下滚会自动加载，不分页。方向键、回车、Esc 和右键都能用。

### 影片页

第一屏只有剧照、影片资料和一条底栏：播放、时间轴上的书签，以及去其他内容的入口。往下滚是书签、演员、相关影片和文件信息。

![影片页](docs/screenshots/film-page.webp)

### 外部播放器

HEVC、DTS 这些浏览器放不了的格式，可以交给外部播放器。播放按钮旁边一直写着当前用的是哪个播放器，点开就能在网页播放器和 PotPlayer（Windows）或 IINA（macOS）之间切换，也可以只用这一次。在运行 Kubby 的电脑上直接打开本地文件，在别的设备上用串流。

### 写真集

给演员放几张照片，就会变成一本放在木桌上的写真集，翻页时纸张会弯曲。

![写真集](docs/screenshots/photo-book.webp)

### 今晚看什么

不知道看什么？点一下骰子，Kubby 会给你抽五张牌：大多是电影，加一位演员，有时还有一个片段（你自己的视频书签，点开就从标记处播放）。用"冷门佳作""短平快"这样的预设或自己的筛选条件决定牌堆里有什么。抽牌会偏向你的口味，但不会全是同一类，每张牌都写着为什么选它。喜欢的可以锁住，再抽其余的。有牌桌和星云两套主题。

![今晚看什么](docs/screenshots/tonight.webp)

### 自定义多维度评分

自己定义评分维度，例如电影按剧情、摄影、配乐打分，演员按颜值、演技打分。综合分会自动算出等级（SSS/SS/S/A/B/...）。整个片库可以按任意单个维度排序，找"摄影最好的电影"只要点一下。

### 视频书签

播放时按 B 快速加书签，Shift+B 可以选图标、加标签、写备注。书签会显示在进度条和影片页的时间轴上。内置 9 个图标，也可以自己上传。

VR 和高码率视频实时转码可能太卡。书签模式不用播放，拖动进度条就能一帧帧看，服务端 1-2 秒取出一帧。看到喜欢的画面还可以直接存进演员的照片里。

### 360° VR 视频

在浏览器里直接看 360° / VR 视频：拖动环顾四周，滚轮或双指缩放，按 `R` 重置视角。360° 模式下加的书签会记住当时的视角，再点开就是你当时看到的画面。电脑和手机都支持。

![移动端 360° VR 播放](docs/screenshots/mobile-vr-360.webp)

### 按出演年龄排序

演员页会显示每部电影出演时的年龄，也可以按年龄排序。

## 剧集与番剧

把 Kubby 指向剧集或番剧文件夹，它会解析 `Season NN`/`Specials` 文件夹和 `SxxExx` 文件名，整理成剧集 → 季 → 单集，并从 `tvshow.nfo`/`episodedetails` 和 TMDB 获取海报、单集剧照和演员。观看状态和续播进度按单集记录，剧集主页的 **Next Up** 会告诉你每部剧接下来看哪一集。剧集列表还可以用全屏的 Cover Flow 海报墙浏览。

![剧集详情页，按季展示单集](docs/screenshots/tv-detail.webp)

## 照片

按 EXIF 拍摄时间整理照片和视频：时间线滚动几千张也流畅，灯箱里能看照片信息、直接播放视频，相册不会移动或复制原文件。

![照片时间线（个人照片，已做模糊处理）](docs/screenshots/photos-timeline.webp)

## 音乐

读取内嵌标签，整理成专辑、艺人和歌曲，封面取自文件或文件夹。合作歌曲会拆开，归到每位艺人名下。全屏播放器有旋转的唱片、同步歌词和频谱；浏览其他页面时，底部会留一个小播放器。浏览器放不了的格式会实时转换。

![正在播放](docs/screenshots/music-nowplaying.webp)

电影、剧集、照片、音乐各有自己的主页，共用一个账号，在菜单里切换。

## 快速开始（开发）

```bash
npm install
npm run dev
```

打开 [http://localhost:3000](http://localhost:3000)，设置向导会引导你创建管理员账号和添加媒体库。

## 安装（macOS）

### 1. 下载

从 [Releases](https://github.com/lanceli93/kubby/releases) 页面下载 `Kubby.dmg`。

### 2. 安装

1. 双击 `Kubby.dmg` 打开
2. 把 **Kubby.app** 拖到 **Applications** 文件夹
3. 推出 DMG

### 3. 首次启动

Kubby 没有用 Apple Developer ID 签名，macOS 下载后会给它打上隔离标记。只需去掉一次隔离标记，之后就能一直正常打开：

```bash
xattr -dr com.apple.quarantine /Applications/Kubby.app
```

这是目前所有 macOS 版本上都可靠的办法。执行完这条命令后，像平常一样双击打开 Kubby 即可。

> **注意：** 老办法"右键 → 打开" / "仍要打开"在较新的 macOS（Sequoia 及以后）对未公证的应用已经失效——你往往只会看到 *"Kubby 已损坏，无法打开"*，连绕过按钮都没有。请改用上面的 `xattr` 命令。

### 启动后会发生什么

- 在 `http://localhost:8665` 跑起一个本地服务
- 自动打开浏览器
- Dock 栏和菜单栏（右上角）会出现 Kubby 图标
- 数据存在 `~/Library/Application Support/Kubby/`

### 退出

右键 Dock 里的 Kubby 图标 → **退出**，或者点菜单栏托盘图标 → **退出**。

### 卸载

1. 把 Kubby 从 Applications 拖到废纸篓
2. （可选）删除用户数据：`rm -rf ~/Library/Application\ Support/Kubby`

### 关于 macOS 门禁（Gatekeeper）

| 状态 | 用户体验 |
|------|---------|
| **未签名**（目前） | 被拦成"已损坏"/"无法验证开发者"，用 `xattr -dr com.apple.quarantine /Applications/Kubby.app` 去掉一次隔离标记即可 |
| **已签名**（Developer ID，$99/年） | 提示"来自已识别的开发者"，直接点打开就行 |
| **签名 + 公证** | 没有任何警告，跟 App Store 装的一样 |

## 安装（Windows）

### 1. 下载

从 [Releases](https://github.com/lanceli93/kubby/releases) 页面下载 `KubbySetup.exe`。

### 2. 安装

1. 双击 `KubbySetup.exe`
2. 跟着安装向导走（选安装路径 → 安装）
3. 在完成页面勾选 **启动 Kubby**

安装器会创建开始菜单和桌面快捷方式。

### 3. 首次启动

Windows SmartScreen 可能会对未签名应用弹出警告。点 **更多信息** → **仍要运行**。

### 启动后会发生什么

- 在 `http://localhost:8665` 跑起一个本地服务
- 自动打开浏览器
- 系统托盘（右下角）出现 Kubby 图标
- 数据存在 `%LOCALAPPDATA%\Kubby\`

### 退出

右键系统托盘里的 Kubby 图标 → **退出**。这会关掉所有后台进程（kubby.exe 和 node.exe）。

### 升级

跑一下新版的 `KubbySetup.exe` 就行。它会自动关掉正在运行的实例，覆盖安装，数据不会丢。

### 卸载

控制面板 → 程序和功能 → Kubby → 卸载。或者用开始菜单里的 **卸载 Kubby** 快捷方式。

用户数据在 `%LOCALAPPDATA%\Kubby\` 里会保留。想彻底删干净的话手动删一下。

## 安装（Docker / Linux / NAS）

支持 **amd64** 和 **arm64**。群晖、威联通、Unraid 和各种 Linux 服务器都能跑。

### Docker Compose（推荐）

```yaml
services:
  kubby:
    image: ghcr.io/lanceli93/kubby:latest
    ports:
      - "8665:8665"
    volumes:
      - kubby-data:/data
      - /path/to/your/movies:/media
    restart: unless-stopped

volumes:
  kubby-data:
```

```bash
docker compose up -d
```

打开 `http://<你的服务器IP>:8665`。

### Docker CLI

```bash
docker run -d \
  --name kubby \
  -p 8665:8665 \
  -v kubby-data:/data \
  -v /path/to/your/movies:/media \
  --restart unless-stopped \
  ghcr.io/lanceli93/kubby:latest
```

### 挂载目录

| 挂载点 | 用途 |
|--------|------|
| `/data` | 数据库、配置、日志、元数据（一定要持久化！） |
| `/media` | 你的媒体库文件夹（读写，Kubby 会往里面写 NFO 和海报文件） |

### 更新

```bash
docker compose pull && docker compose up -d
```

### 本地构建镜像

```bash
git clone <repo> && cd kubby
docker build -t kubby .
docker run -d -p 8665:8665 -v kubby-data:/data kubby
```

## 从源码构建

### 前置依赖

- Node.js 22+
- Go 1.25+
- npm

### 打包

```bash
npm install
npx tsx scripts/package.ts                       # macOS → Kubby.dmg
npx tsx scripts/package.ts --platform win-x64    # Windows → KubbySetup.exe
```

每个安装包大约 80-90 MB，里面包含：
- Go 启动器（系统托盘 + 进程管理）
- Node.js 运行时
- ffprobe 二进制文件
- Next.js 独立服务器

加 `--skip-build` 跳过 Next.js 重新构建，加 `--skip-download` 复用已缓存的二进制文件。Windows 包可以在 macOS 上交叉构建（原生模块会自动替换）。

### 跨平台打包

```bash
npx tsx scripts/package.ts --platform darwin-arm64   # macOS Apple Silicon
npx tsx scripts/package.ts --platform darwin-x64     # macOS Intel
npx tsx scripts/package.ts --platform win-x64        # Windows
```

## 技术栈

| 层 | 技术 |
|----|------|
| 框架 | Next.js 16 (App Router) + TypeScript |
| UI | shadcn/ui + Tailwind CSS v4 |
| 数据库 | SQLite (better-sqlite3, WAL 模式) + Drizzle ORM |
| 认证 | NextAuth.js v5 (Credentials + JWT) |
| 启动器 | Go (getlantern/systray) |

## 许可证

GPL-2.0
