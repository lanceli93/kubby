# 舞台（WebGL2）

一张常驻全屏 canvas：海报墙、详情背景剧照、两者之间的卡片、以及浮在上面的所有玻璃。页面只管 DOM（文字、链接、按钮），画面归舞台。

## 给详情页 / 演员页：最少要写什么

```tsx
"use client";
import { useLiquidStage, useStageScene } from "@/liquid/stage/liquid-stage";
import { useSceneTile, useStageTimeline, useUnderSlab } from "@/liquid/stage/hooks";

const stage = useLiquidStage();
// 数据没到时传 null：从墙上展开的卡片会继续走，不用等你
const { view, sceneReady } = useStageScene(movie && {
  id, kind: "movie", still: movie.fanartPath, poster: movie.posterPath,
  rating: movie.userData?.personalRating,
  scrim: isPhone ? "bottom" : "left",         // 压暗哪边给文字用，"even" = 四周一样
});

<div className="absolute inset-0 transition-opacity"
     data-glass-hidden={view === "wall" || undefined}      // 返回时本页的玻璃一起收起
     style={{ opacity: sceneReady ? 1 : 0, transitionDuration: view === "wall" ? "90ms" : "160ms" }}>
```

- 页面必须**透明**（不要自己再画剧照、不要实底）。`still` / `poster` 直接传 API 给的路径。
- `sceneReady`：剧照基本铺满时变 true（约 0.2s），用它淡入文字；返回一开始就变 false。
- 不调用 `useStageScene` 的页面，舞台 1.4s 后停掉（`html[data-stage]` 消失，控件退回 CSS 玻璃）。
- 没有剧照：舞台用海报的大片虚化代替。没有海报的影片，墙上用剧照中间一条当海报；都没有就把片名排成大字（`type-poster.ts`）。没有 WebGL2：`stage.status === "unsupported"`，这时页面自己放一张普通背景图。

### `useLiquidStage()`
| 成员 | 作用 |
|---|---|
| `status` `view` `sceneId` `sceneReady` | 见上；`status`: off / booting / on / unsupported |
| `back()` | 当帧开始缩回海报，再回到打开它的那面墙（跨过中间看过的几部）；直接打开的页面回 `/` |
| `step(1 \| -1)` | 上一部 / 下一部：新剧照作为卡片从侧面滑入，`router.replace`。到头返回 false |
| `neighbours()` | `{ prev, next }`，用来决定箭头显示与否。没有墙（直接打开）时都是 null |
| `open(scene, fromEl?)` | 去另一部的详情；给了元素，卡片就从那张小海报长出来（配合 `useSceneTile`） |
| `engine()` | 底层引擎，下面的零散能力在这里 |

`engine()` 上常用的：
- `setScrim(0): Promise` 播放前把压暗撤掉，露出整张剧照，完成后再 `router.push(".../play")`；回来 `setScrim(1)`。
- `setDim(0..1)` 手机上内容滚过剧照时整体压暗。
- `prefetchStill(path)` 预取某部的剧照。
- `onProgress(cb)` / `useStageProgress()` 逐帧进度（不经过 React）。
- `setSceneText(id, { canvas, rect, size })` 可选：把片名画进画面，玻璃能折射它、带评分光晕。canvas 里片名用**纯红**（发光），要染成评分色的字用绿，其它用黑，alpha 是字形。一般用 DOM 文字加 `useUnderSlab()` 就够。

### 页面上的小海报 / 书签截图：`useSceneTile(item)`
渲染一个透明的真实链接，尺寸定好，把 ref 给它。图由舞台画，悬停或键盘聚焦时同样浮成玻璃片。`item` 是 `StageItem`（`types.ts`），电影可用 `wall/items.ts` 的 `toItem()` 生成。横图：`wide: true`，图取 `still`。放在横向滚动容器里要传 `clip`，还能继续滚的那一端会渐隐。`title` 和 `rows` 都空时只放大图，不压暗、不写字。

### 方图和封套（音乐）
- 一个域要么全是 2:3 海报，要么全是方图（`domains.ts` 的 `DOMAINS[..].square`）。渲染器有两套贴图数组（`Renderer.faces`），`posters` / `large` / `blurs` 永远指向当前那套，着色器不知道区别；换域时 `setSquare()` 立刻释放另一套，所以显存不会叠加。
- `KINDS[..].sleeve`（专辑）：打开时卡片不铺满全屏，封面整张飞到页面左侧停住，背景单独淡入。落点由 `view.ts` 的 `sleeveBox()` 算出，页面还没挂载时引擎就知道往哪飞；页面用同一个函数摆放占位元素，再把 `useStageSleeve()` 的 ref 给它（滚动时画面跟着元素走）。飞行中封面画在合成层，落定后画进页面的剧照层，两者是同一个 `TileField.cover()`，所以交接时不变。
- 封面在空中时墙上那一格是空的（`quads(…, away)`），落回去的同一帧再补上。
- `scrim: "even"`：四周一样暗，用于左右都有文字的页面。

### 压在玻璃片下面的文字：`useUnderSlab()`
DOM 永远画在 canvas 上面，所以透镜或玻璃片滑到正文上时，正文要让开。把这个 ref 给标题/简介的容器，舞台会按玻璃的形状逐帧挖掉那一块。

## 书签时间轴

```tsx
// 要解构：写成 tl.lensRef 会被 react-hooks/refs 误报。marks / formatTime 要稳定（useMemo / 模块级函数）
const { tubeRef, lensRef, tipRef, iconRef, active, countOf, at, select, light, dropIn, mute } = useStageTimeline({ duration, position, marks, formatTime });
<Glass ref={tubeRef} shape="track" layer="stage" className="absolute left-[7rem] right-[7rem] h-[1.8rem]" />
{marks.map(m => <i key={m.id} ref={iconRef(m.id)} className="pointer-events-none absolute left-0 top-0">{countOf(m.id) > 1 ? countOf(m.id) : <Icon/>}</i>)}
<div ref={tipRef} className="pointer-events-none absolute left-0 top-0 opacity-0" />
<div ref={lensRef} className="absolute left-0 top-0 opacity-0">
  <div data-lens-text className="absolute inset-x-0 bottom-0 px-4 pb-3">{/* active 对应的内容和按钮 */}</div>
</div>
```

- `marks`: `{ id, t 秒, color "#rrggbb", shot?: { url, aspect, crop? } }`。`url` 是图片地址（`resolveImageSrc(thumb, 640)`），`crop` 是 `[x, y, w, h]` 比例。没有截图就省略 `shot`，透镜只显示文字。
- 图标、提示、透镜元素的位置由舞台逐帧写 `transform` / `opacity`，它们的定位祖先必须在视口左上角（0,0），不要自己加位移或过渡。
- 透镜高度 = 图 + `[data-lens-text]` 的实际高度，内容变化会自动跟上。鼠标从珠子移到透镜上有缓冲，不会半路关掉。
- 靠得太近的书签合成一颗带数字的胶囊，鼠标靠近再散开。
- 点击：给管子写 `onClick`，`at(e.clientX)` 返回 `{ id }` 或 `{ time }`。键盘：`select(id)`。悬停下方截图时 `light(id)` 让对应的珠子亮起，不开透镜。新增：先 `dropIn(id)` 再把它加进 `marks`。
- `position` 是液面；跳转时会晃一下。`null` = 没有液体。
- 着色器接口在 `shaders/marks.ts`（`uTube uFill uLiquid uBead uBeadC uShot* uSlab`），数据由 `marks.ts` 的 `Timeline` 填。最多 24 颗珠子。

## 生命周期
1. `LiquidStageProvider` 挂在 (main) 布局。`domains.ts` 里列出的墙和详情页打开舞台，其它路由立刻停止渲染，1.5s 后释放全部纹理和帧缓冲（上下文和着色器留着）。
2. 点海报：同一帧开始展开 + `router.push`。墙的数据、滚动位置留在引擎里，页面卸载也不丢。
3. 返回（按钮、Esc、浏览器后退）：`popstate` 时立刻开始，比 React 早一次渲染；卡片每帧瞄准海报**当前**位置，尺寸先对齐再交接。看过别的片再返回，墙会滚到那一张。海报不在墙上就缩小淡出。
4. 静止时不排帧。例外：可见的 SSS 光，只重画那几小块。页面隐藏、写真集打开（`html[data-book=open]`）时停。
5. 上下文丢失：保留状态，恢复后重建。`prefers-reduced-motion`：全部改为淡入淡出。

## 坐标与 DPR
- 一律 CSS px，视口左上角为原点，y 向下。墙的布局用内容坐标，减 `scroll` 得到视口坐标。
- 设计尺寸用 `u = rem / 16`，着色器里 `uLamp.w` 就是它；粗细、圆角都要乘。
- DPR 上限 2，总像素上限 950 万，超过就降采样。离屏目标第 0 行是屏幕**顶部**，只有最后的玻璃 pass 翻转 y。
- 颜色全程线性，贴图和离屏目标是 SRGB8_ALPHA8，只有玻璃 pass 编码成 sRGB。

## 渲染顺序
`box`（片盒）和 `tiles`（墙，同一张目标）→ `scene`（剧照 ×2 槽）→ `card`（移动中才有：墙或旧剧照 + 正在长大的卡片）→ `glass`（对上一步的结果做折射，直接上屏）。前三步各自生成 mip，磨砂就是读高级 mip。

| 文件 | 内容 |
|---|---|
| `engine.ts` | 状态机、输入、每帧流程 |
| `renderer.ts` `gl.ts` | WebGL 资源和四个 pass |
| `tile-field.ts` | 可见海报、换序滑动、预取、从片盒飞出 / 收回 |
| `box.ts` `shaders/box.ts` | 主页片盒：海报站位、一次画完盒子 + 海报 + 磨砂前板 |
| `scenes.ts` | 剧照槽、左右切换 |
| `view.ts` | 窗口尺寸、播放条占位、封套落点 |
| `drop.ts` | 水滴 / 玻璃片的物理 |
| `glass-bodies.ts` | 量 `glass-registry` 里的控件 |
| `marks.ts` | 书签时间轴 |
| `layer-cache.ts` `still-cache.ts` `image-worker.ts` | 纹理 LRU、解码线程 |
| `plate.ts` `label-cache.ts` | 玻璃里的字、海报上的字 |

## 加一种新的玻璃形状
1. `glass-registry.ts` 的 `GlassShape` 加名字。
2. `glass-bodies.ts` 的 `draw()` 里给一条 `f.body(中心x, 中心y, 半宽, 半高, 圆角, 斜面宽, 斜面高, 融合距离, 轮廓, 磨砂, 组)`。轮廓 0 = 水滴，1 = 平板；磨砂 0 清透，0.5 控件，0.9 面板。不同组之间不融合，水滴和谁都融；摊平的玻璃片直接盖在别的玻璃上。
3. 圆角矩形以外的形状，在 `shaders/glass.ts` 的 `field()` 里换距离函数（返回距离和外法线）。
4. 同屏上限 34 个，凸起的小块（选中段、玻璃片上的按钮）12 个。

## 调试
`window.__stage`（仅开发）是引擎实例；`?stage=off` 强制走 DOM 网格。
