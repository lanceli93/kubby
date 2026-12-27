# 液态玻璃改版方案（影片库）

依据：`data/demos/modern-ui/liquid2.html`（书签）、`liquid3.html`（影片墙、评分特效、卡片展开）、`data/demos/cinema-ui/book.html`（写真集）。用户已看过并选定。分支 `feat/liquid-ui`，完成后由用户验收，再决定合并和下一步。

## 范围
- 改：影片域全部页面（主页、影片墙、详情、演员、搜索、播放器）、菜单与顶栏、元数据编辑/浏览/刮削、偏好、管理、个人资料、登录。
- 不改：照片、音乐、剧集的页面和它们的顶栏/抽屉。这些路径下外观必须和改版前一致。
- 不改数据库结构；真正在用的功能要保留（找片、筛选、排序、播放、续播、收藏、看过、评分、书签、编辑、删除、权限判断、快捷键），逐项核对旧页面。

## 取舍（用户授权：和主题不符的可以直接去掉或改造，值得借鉴的可自由发挥，整体一致和流畅优先）
- 去掉：主页倾斜海报马赛克、环境光、对应偏好页"主页海报墙"（剧集那半保留到剧集改版）；Cover Flow 海报墙；主页"媒体库"卡片排（改为片盒主页，菜单里也能选，管理在"媒体库"页）；"类型"标签页的多排滚动（并入筛选）；影片域的倾斜卡片和流动描边。
- 改造：继续看、收藏、猜你喜欢、按库浏览、演员分级筛选、今晚看什么（场景保留，选项栏和按钮换成玻璃）。
- 旧组件若还被剧集使用就留着，只是影片域不再引用；完全没人用的由主会话最后统一删。

## 两层结构
1. **舞台（WebGL2）** `src/liquid/stage/**`：全屏一张 canvas，常驻 (main) 布局。画影片墙、演员墙、详情背景剧照，以及浮在上面的玻璃控件（折射、融合、水滴）。从 `liquid3` 移植。只在 `/`、`/movies`、`/movies/[id]`、`/people/[id]` 工作，其它页面停止渲染。
2. **玻璃组件（CSS）** `src/liquid/glass.tsx` + `src/liquid/liquid.css`：其余页面、弹窗、菜单。Chromium 用 `backdrop-filter: url(#…)` 位移图做真折射，其它浏览器退回模糊。
- 开关：`html[data-ui="liquid"]`，路径不是 `/photos` `/music` `/tv` 时为 liquid，否则 `classic`。首屏前由内联脚本设置，切路由时更新。所有新样式写在这个作用域里。
- 接口：`src/liquid/glass-registry.ts`。控件登记后，`html[data-stage="on"]` 时由舞台画玻璃本体，CSS 玻璃关掉。
- 没有 WebGL2 时：影片墙退回 DOM 网格，功能完整。

## 页面
| 页面 | 新样子 |
|---|---|
| 主页 `/`（12-27 改定） | 媒体库片盒：每个库一个深色盒子，里面扇形立着最新的 3–5 张海报，前面一块磨砂玻璃写库名和数量；第一个是"全部影片"。库少盒子大，30 个左右一屏放完，再多才滚动。悬停时海报散开；点开后海报从盒里飞出铺成影片墙，返回时收回盒里。只有一个库时直接是影片墙。左上菜单钮 + Kubby；中间：影片 / 继续看 / 收藏 / 演员；右侧：今晚看什么、搜索（在片盒页直接打字就搜全部影片） |
| `/movies` | 同一个墙组件，读现有 URL 参数（libraryId、genre、tag、studio、years、personId、tab、sort…），筛选收进玻璃面板 |
| 静置点亮 | 已去掉（用户 12-27：没什么用） |
| 影片墙（12-27 定） | 左上角是库名标题，点开是所有库的封面面板（9 个以上可打字找），旁边的 ‹ 或 Esc 回片盒页；收藏、演员也能这样按库看。每面墙以一张大剧照开头，往下每 3 排再插一张，左右交替；海报下写片名、年份、评分（自己打过分的用等级色）。弃用过："每个库一块"往下排（要翻很多页）、墙顶一排库名（"不精巧"，库多了只是一长串字） |
| 悬停 | 海报放大成玻璃片，边缘镀膜按个人评分分档，片名光晕（只要光晕，不要流苏）；SSS 光晕流动，片名光只从左往右循环。玻璃片上有 收藏 / 看过 / 更多，右键也能开菜单 |
| 详情 | 卡片展开（不要水漫）。第一屏只有片名、资料和一条底栏（播放、书签时间轴、通往下方的几个词）；往下滚依次是书签 / 演员 / 相关 / 档案，不用页签（用户 12-27 验收时定，嫌原来凌乱）。没有书签也没看过的不显示空时间轴；上一部 / 下一部在左右边缘，靠近才出现 |
| 演员墙 | 与影片墙同一引擎，海报换成人像 |
| 演员详情 | 剧照背景 + 资料 + 作品，写真集入口是一本合着的书，点开进入翻页 |
| 写真集 | 保留书本身的一切：弯曲翻页、纸张、布面封皮、大字排版。木桌照 demo 保留（用户 12-26 确认喜欢这种老派木纹），控件用玻璃 |
| 菜单 | 影片域不再把整页推远，改为从菜单钮长出来的一整块玻璃面板 |
| 弹窗/表单 | 大块面板用低反光厚玻璃，输入框和列表行安静，只有主要按钮有强调色 |

## 手感规则（用户多轮反馈）
- 快：展开约 0.24s 到 90%，返回约 0.22s；界面淡入 ≤0.16s；任何动画随时可打断；起步不许慢。
- 落位要连续：尺寸先对齐再交接，不许最后一帧跳变，不许重影。
- 固定镜头，不推进、不旋转、无整屏漂移。静止时安静，特效不靠加亮。
- 不要：流动的黏液边框、大斜扫光、木纹和琥珀光（写真集的木桌除外）、每格一团彩光、明亮主题、投影光柱。
- 实用优先：信息密度、键盘操作（方向键/Enter/Esc）、右键菜单、可读性都不能退步。
- 文案短而自然，中英文都要有。

## 工程规则
- 测试服务 `http://localhost:3100`（已在运行，数据在 `data/liquid-test`，admin / lgtest，279 部影片）。不要重启、不要再起 dev server；不要碰 `data/kubby.db`、`test-media`。
- 截图：`node data/liquid-test/tools/shoot.js`（用法在文件头，独立无头 Chrome，可并行）。**不要用** chrome-devtools / windows / blender MCP。
- 测试影片：La La Land `b308335f-8fbc-48e2-9c84-f57f05f05c8d`（7 个书签）、Interstellar `d99fefd8-dc04-4850-a838-26d78935e23f`（SSS）。有写真的演员：Ana de Armas `973d2ffe-b469-4882-bb78-2cebd81c0864`、Zendaya `3572a400-c48d-486f-b76c-022328f3a843`、Emma Stone `6af81447-e5c7-4cd4-8c26-f3af24d456c5`、Uma Thurman `2ac7648f-2e09-4bcd-8a60-34e17c55ae3a`。
- 只改自己名下的文件。要动别人的文件，写进汇报，不要自己改。`messages` 用 Edit 小改，只加自己命名空间下的键，中英文同步。
- 不做 git 操作（主会话统一提交）。不装新依赖。TypeScript 不许 any 泛滥，`npx tsc --noEmit` 和 `npx eslint <改动文件>` 必须过。React Compiler 开着，别在 render 里读写 ref。
- 尺寸用 rem；fixed 的全屏层注意祖先 transform；`preserve-3d` 下 backdrop-filter 失效；`setPointerCapture` 要 try/catch。更多坑见 `.claude/skills/kubby/references/feature-patterns.md`。
- `prefers-reduced-motion` 下全部退化为淡入淡出。页面不可见或静止时舞台不耗帧（SSS 呼吸只重画小块，demo 已做）。

## 分工与文件归属
| 阶段 | 任务 | 归属 |
|---|---|---|
| 1 | 舞台引擎、影片墙、展开/返回 | `src/liquid/stage/**`、`src/liquid/wall/**`、`(main)/page.tsx`、`(main)/movies/page.tsx` |
| 1 | 玻璃组件、顶栏、菜单、基础控件 | `src/liquid/glass.tsx`、`src/liquid/liquid.css`、`src/liquid/shell/**`、`src/components/layout/**`、`src/components/ui/**`、`(main)/layout.tsx`、`app/layout.tsx`、`globals.css` |
| 1 | 写真集 | `src/liquid/book/**` |
| 2 | 影片详情 + 书签 | `src/liquid/detail/**`、`(main)/movies/[id]/page.tsx` |
| 2 | 演员详情 + 写真集接入 | `src/liquid/person/**`、`(main)/people/[id]/page.tsx`、`person-gallery.tsx` |
| 2 | 元数据编辑、浏览、刮削、评分弹窗 | `(main)/metadata/**`、`components/movie/*-editor/dialog`、`components/people/*-editor`、`components/shared/**` |
| 2 | 偏好、管理、资料、搜索、登录、播放器 | 对应页面与 `components/library/**`、`components/search/**`、`components/player/**` |
| 3 | 主会话整合：性能、手机、旧域回归、文档 | 全部 |
