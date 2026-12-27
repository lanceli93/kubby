"use client";

import {
  useCallback,
  useLayoutEffect,
  useRef,
  type ComponentPropsWithRef,
  type ElementType,
  type ReactNode,
  type Ref,
} from "react";
import Link from "next/link";
import { Popover } from "radix-ui";
import { cn } from "@/lib/utils";
import { glassMoved, registerGlass, type GlassShape } from "./glass-registry";
import { attachSurface, type SurfaceKind } from "./shell/surface";

export type GlassLayer = "stage" | "dom";

const useIsoLayoutEffect = typeof window === "undefined" ? () => undefined : useLayoutEffect;

/**
 * Callback ref that turns any element into CSS glass (needs class `lg` +
 * `data-shape`). For Radix content and other elements you don't render through
 * <Glass>. No-op outside the liquid UI.
 */
export function useGlassSurface(kind: SurfaceKind) {
  return useCallback(
    (el: HTMLElement | null) => {
      if (!el || document.documentElement.dataset.ui !== "liquid") return;
      return attachSurface(el, kind);
    },
    [kind],
  );
}

export interface GlassOwnProps {
  /** pill 2.75rem bars and buttons · orb round buttons · panel menus, popovers · track thin tubes. */
  shape?: GlassShape;
  /**
   * "stage": sits over the WebGL canvas; the engine draws the glass whenever
   * html[data-stage="on"], CSS draws it otherwise. "dom" (default): always CSS.
   */
  layer?: GlassLayer;
  /** Stage only: entries with the same group melt together when close. */
  group?: string;
  /** Stage only: element to draw as the raised, selected segment. */
  thumb?: () => HTMLElement | null;
  /** Stage only: a panel grows out of this element. */
  from?: () => HTMLElement | null;
  /** Lit state for toggles. */
  active?: boolean;
  /** Hover and press feedback on the glass body. */
  interactive?: boolean;
}

export type GlassProps<T extends ElementType> = GlassOwnProps & { as?: T } & Omit<
    ComponentPropsWithRef<T>,
    keyof GlassOwnProps | "as"
  >;

/** One piece of glass. Size, position and padding are yours (className). */
export function Glass<T extends ElementType = "div">(props: GlassProps<T>) {
  const {
    as,
    shape = "pill",
    layer = "dom",
    group,
    thumb,
    from,
    active,
    interactive,
    className,
    ref,
    ...rest
  } = props as GlassOwnProps & {
    as?: ElementType;
    className?: string;
    ref?: Ref<HTMLElement>;
  } & Record<string, unknown>;
  const Comp: ElementType = as ?? "div";
  const el = useRef<HTMLElement | null>(null);
  // Stable per forwarded ref: Radix sets state from its refs, so handing it a
  // new callback every render would loop.
  const setRef = useCallback(
    (node: HTMLElement | null) => {
      el.current = node;
      const undo = typeof ref === "function" ? ref(node) : undefined;
      if (ref && typeof ref === "object") ref.current = node;
      return () => {
        el.current = null;
        if (typeof undo === "function") undo();
        else if (typeof ref === "function") ref(null);
        else if (ref) ref.current = null;
      };
    },
    [ref],
  );
  const live = useRef({ thumb, from });
  const hasThumb = !!thumb;
  const hasFrom = !!from;

  useIsoLayoutEffect(() => {
    live.current = { thumb, from };
  });

  useIsoLayoutEffect(() => {
    if (!el.current) return;
    return attachSurface(el.current, shape);
  }, [shape]);

  useIsoLayoutEffect(() => {
    if (layer !== "stage" || !el.current) return;
    return registerGlass({
      el: el.current,
      shape,
      group,
      thumb: hasThumb ? () => live.current.thumb?.() ?? null : undefined,
      from: hasFrom ? () => live.current.from?.() ?? null : undefined,
    });
  }, [layer, shape, group, hasThumb, hasFrom]);

  return (
    <Comp
      {...rest}
      ref={setRef}
      data-shape={shape}
      data-layer={layer}
      data-active={active || undefined}
      data-interactive={interactive || undefined}
      className={cn("lg", className)}
    />
  );
}

// ── Buttons ──────────────────────────────────────────────

interface GlassButtonProps extends Omit<ComponentPropsWithRef<"button">, "ref"> {
  icon?: ReactNode;
  /** Accessible name; also the tooltip when there is no visible text. */
  label: string;
  /** Visible text. Without it the button is a round orb. */
  children?: ReactNode;
  size?: "sm" | "md" | "lg";
  layer?: GlassLayer;
  group?: string;
  active?: boolean;
  /** Renders a next/link instead of a button. */
  href?: string;
  ref?: Ref<HTMLElement>;
}

/** Icon orb, or a pill once it has text. md = 2.75rem, the header row height. */
export function GlassButton({
  icon,
  label,
  children,
  size = "md",
  layer,
  group,
  active,
  href,
  className,
  ref,
  ...rest
}: GlassButtonProps) {
  const shared = {
    shape: children ? ("pill" as const) : ("orb" as const),
    layer,
    group,
    active,
    interactive: true,
    title: children ? undefined : label,
    "aria-label": label,
    "data-size": size,
    className: cn("lg-btn focus-ring", className),
  };
  const body = (
    <>
      {icon}
      {children != null && <span className="lg-btn-text">{children}</span>}
    </>
  );
  if (href !== undefined)
    return (
      <Glass as={Link} href={href} ref={ref as Ref<HTMLAnchorElement>} {...shared} {...(rest as Record<string, unknown>)}>
        {body}
      </Glass>
    );
  return (
    <Glass as="button" type="button" ref={ref as Ref<HTMLButtonElement>} aria-pressed={active} {...shared} {...rest}>
      {body}
    </Glass>
  );
}

// ── Segmented control ────────────────────────────────────

export interface GlassSegment<V extends string> {
  value: V;
  label: ReactNode;
  icon?: ReactNode;
  /** Makes the segment a link (still calls onChange on click). */
  href?: string;
  ariaLabel?: string;
}

interface GlassSegmentedProps<V extends string> {
  items: readonly GlassSegment<V>[];
  value: V | null;
  onChange?: (value: V) => void;
  /** Name of the group for assistive tech. */
  label: string;
  layer?: GlassLayer;
  size?: "sm" | "md";
  /** "quiet" is a flat track for use inside panels and dialogs. */
  variant?: "glass" | "quiet";
  /** More segments than fit: the bar scrolls sideways (wheel, touch) and keeps the selected one in view. */
  scroll?: boolean;
  className?: string;
}

/** Glass bar with a raised thumb under the selected segment. */
export function GlassSegmented<V extends string>({
  items,
  value,
  onChange,
  label,
  layer = "dom",
  size = "md",
  variant = "glass",
  scroll = false,
  className,
}: GlassSegmentedProps<V>) {
  const root = useRef<HTMLElement | null>(null);
  const thumbEl = useRef<HTMLSpanElement | null>(null);
  const selected = useCallback(
    () => root.current?.querySelector<HTMLElement>("[data-segment][data-on]") ?? null,
    [],
  );

  // The stage must not draw the thumb where the bar has scrolled it out of itself.
  const visible = useCallback(() => {
    const s = selected();
    const r = root.current;
    if (!s || !r || !scroll) return s;
    return s.offsetLeft >= r.scrollLeft - 2 && s.offsetLeft + s.offsetWidth <= r.scrollLeft + r.clientWidth + 2 ? s : null;
  }, [selected, scroll]);
  useIsoLayoutEffect(() => {
    const r = root.current;
    if (!r || !scroll) return;
    const ends = () => {
      r.toggleAttribute("data-before", r.scrollLeft > 2);
      r.toggleAttribute("data-after", r.scrollLeft + r.clientWidth < r.scrollWidth - 2);
    };
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || r.scrollWidth <= r.clientWidth) return;
      e.preventDefault();
      r.scrollLeft += (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * (e.deltaMode === 1 ? 32 : 1);
    };
    ends();
    r.addEventListener("wheel", wheel, { passive: false });
    r.addEventListener("scroll", ends, { passive: true });
    const ro = new ResizeObserver(ends);
    ro.observe(r);
    return () => {
      r.removeEventListener("wheel", wheel);
      r.removeEventListener("scroll", ends);
      ro.disconnect();
    };
  }, [scroll, items]);
  useIsoLayoutEffect(() => {
    const r = root.current;
    const s = selected();
    if (!r || !s || !scroll) return;
    r.scrollTo({ left: s.offsetLeft - (r.clientWidth - s.offsetWidth) / 2, behavior: "auto" });
  }, [value, scroll, selected]);

  // Place the thumb from layout; only slide once it has been placed.
  useIsoLayoutEffect(() => {
    const r = root.current;
    const t = thumbEl.current;
    if (!r || !t) return;
    const place = () => {
      const s = selected();
      t.style.opacity = s ? "1" : "0";
      if (!s) return;
      t.style.width = `${s.offsetWidth}px`;
      t.style.transform = `translateX(${s.offsetLeft}px)`;
      if (!t.dataset.placed) {
        void t.offsetWidth;
        t.dataset.placed = "";
      }
    };
    place();
    glassMoved();
    const ro = new ResizeObserver(place);
    ro.observe(r);
    for (const s of r.querySelectorAll("[data-segment]")) ro.observe(s);
    return () => ro.disconnect();
  }, [value, items, selected]);

  const inner = (
    <>
      <span ref={thumbEl} aria-hidden className="lg-thumb" />
      {items.map((it) => {
        const on = it.value === value;
        const common = {
          "data-segment": "",
          "data-on": on ? "" : undefined,
          "aria-label": it.ariaLabel,
          className: "lg-seg focus-ring",
          onClick: () => onChange?.(it.value),
        };
        const body = (
          <>
            {it.icon}
            {it.label}
          </>
        );
        return it.href !== undefined ? (
          <Link key={it.value} href={it.href} aria-current={on ? "page" : undefined} {...common}>
            {body}
          </Link>
        ) : (
          <button key={it.value} type="button" aria-pressed={on} {...common}>
            {body}
          </button>
        );
      })}
    </>
  );

  if (variant === "quiet")
    return (
      <div
        ref={root as Ref<HTMLDivElement>}
        role="group"
        aria-label={label}
        data-size={size}
        className={cn("lg-segmented lg-quiet", className)}
      >
        {inner}
      </div>
    );
  return (
    <Glass
      ref={root as Ref<HTMLDivElement>}
      shape="pill"
      layer={layer}
      thumb={visible}
      role="group"
      aria-label={label}
      data-size={size}
      data-scroll={scroll || undefined}
      className={cn("lg-segmented", className)}
    >
      {inner}
    </Glass>
  );
}

// ── Popover ──────────────────────────────────────────────

interface GlassPopoverProps {
  /** The button that opens it; must accept a ref and props (GlassButton does). */
  trigger: ReactNode;
  children: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  layer?: GlassLayer;
  side?: "top" | "bottom" | "left" | "right";
  align?: "start" | "center" | "end";
  sideOffset?: number;
  label?: string;
  className?: string;
}

/** Panel that grows out of its trigger. Esc / click outside close it. */
export function GlassPopover({
  trigger,
  children,
  open,
  onOpenChange,
  layer = "dom",
  side = "bottom",
  align = "end",
  sideOffset = 10,
  label,
  className,
}: GlassPopoverProps) {
  const button = useRef<HTMLButtonElement | null>(null);
  const from = useCallback(() => button.current, []);
  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger asChild ref={button}>
        {trigger}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          asChild
          side={side}
          align={align}
          sideOffset={sideOffset}
          collisionPadding={12}
          aria-label={label}
          // Focus the panel, not its first control: no stray ring on open. A
          // field with autoFocus keeps the focus it took.
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            const el = e.currentTarget as HTMLElement | null;
            if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true });
          }}
        >
          <Glass shape="panel" layer={layer} from={from} className={cn("lg-popover", className)}>
            {children}
          </Glass>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
