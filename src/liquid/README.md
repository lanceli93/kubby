# Liquid glass UI

Film-side and neutral routes run `html[data-ui="liquid"]`; `/photos`, `/music`
and `/tv` run `classic` and must not change. The switch is set before first
paint (`shell/ui-mode.ts`) and follows client navigation (`shell/liquid-root.tsx`).
Two renderers draw the same glass: the WebGL stage (`stage/README.md`) and CSS.

## Components (`glass.tsx`)

| | Use |
|---|---|
| `<Glass shape layer …>` | Any single piece of glass. You give size, position, padding |
| `<GlassButton icon label>` | Round icon button; with children it becomes a pill. `sm` 2.15rem, `md` 2.75rem, `lg` 3.5rem. `active`, `href` |
| `<GlassSegmented items value onChange label>` | 2–6 views. `variant="quiet"` inside panels and dialogs |
| `<GlassPopover trigger>` | Panel growing out of its button. Focus goes to the panel; use `autoFocus` on a field to override |
| `useGlassSurface("panel")` | Ref for Radix content: also needs `className="lg" data-shape="panel"` |

- `layer="stage"`: floats over the canvas (`/`, `/movies`, `/movies/[id]`,
  `/people/[id]`). Registered in `glass-registry.ts`; while `html[data-stage="on"]`
  the canvas draws it and the CSS body is off. Off the stage it is CSS glass.
- `layer="dom"` (default): always CSS. Dialogs, menus, ordinary pages.
- Shapes: `pill` frosted bar · `orb` clear, strongest lens · `panel` heavy frost,
  low gloss · `track` thin tube.

CSS glass is one element: `backdrop-filter: blur() url(#tone) url(#lens)` for the
body and a 9-slice `border-image` for the lit rim, both computed in
`shell/optics.ts` with the stage shader's formulas and cached by radius/size.
Refraction is Chromium only; Safari and Firefox get frost plus the same rim
(`html[data-no-lens]`).

## Page container (`shell/liquid-page.tsx`)

```tsx
<LiquidPage title="媒体库" subtitle="5 个库" actions={<Button>添加</Button>}
            toolbar={<GlassSegmented …/>} width="text|wide|full" ref={scroller}>
  <LiquidSection title="播放" description="…" actions={…}>…</LiquidSection>
</LiquidPage>
```

It owns the scrolling, starts below the header, and lets content slide under it.
Remove the page's own `h-full overflow-y-scroll` wrapper and `<h1>`. `width="text"`
for forms, `full` for grids. `toolbar` sticks under the header. It also works
inside the preferences / system layouts next to their side navigation. Pages
without it get a plain top offset and are cut off at that line.

## Tokens

| | |
|---|---|
| `--lq-text`, `-2`, `-3` | Text: primary, secondary, hints (don't go dimmer) |
| `--lq-fill`, `-2`, `-3` | Field / hover / selected fill |
| `--lq-hair` | Divider |
| `--lq-accent`, `-2` | #6366f1 fill, #818cf8 lines. Text uses `text-primary` (lightened) |
| `--lq-r-panel` 1.6rem, `--lq-r-card` 1.1rem, `--lq-r-field` 0.8rem | Radii; buttons are full pills |
| `--lq-shadow`, `--lq-shadow-panel` | Contact shadow, panel shadow |
| `--lq-ease` | Easing for opens |
| `--lq-gutter`, `--lq-bar-top`, `--lq-bar`, `--lq-top` | Header geometry and content start (smaller on phones) |

The shadcn tokens are remapped, so `bg-card`, `text-muted-foreground` etc. fit.
In Tailwind, `liquid:` applies a class to this UI only (needed in files the TV or
music pages share). Base controls in `components/ui` use it; override them with
`liquid:` too, a plain class loses to it.

## Rules for rebuilding a page

1. Glass is for what floats: header, bars, menus, dialogs. Content sits on the
   page or in a `LiquidSection`, not on glass.
2. No glass inside glass. An ancestor with `backdrop-filter`, `filter`, `opacity`
   below 1, `mask` or `will-change` on those breaks the inner one.
3. No borders or rings for grouping; use space, then a fill, then a hairline.
4. One accent-filled button per view. Everything else is `outline` or `ghost`.
5. Selected = lighter fill and white text, not indigo.
6. Titles 1.9rem/680 and 1.08rem/620, body 0.93rem. No uppercase labels, no
   letter-spacing, no decorative icons in front of headings.
7. Opening ≤ 180ms, closing ≤ 120ms, no bounce on large surfaces, interruptible.
   No staggered page entrances.
8. Quiet at rest: no glow, no drifting backgrounds, no hover lift.
9. Size in rem. Check 390, 1366, 1920 and 2560 wide.
