"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { signOut, useSession } from "next-auth/react";
import { useTranslations } from "next-intl";
import {
  Dices,
  Folder,
  LayoutGrid,
  LogOut,
  Server,
  Settings,
  Users,
  Wand2,
  X,
  type LucideIcon,
} from "lucide-react";
import { useNavDrawer } from "@/components/layout/nav-drawer";
import { useCurrentDomain } from "@/hooks/use-current-domain";
import { useDomainItems, useDomainSwitch, type DomainItem } from "@/hooks/use-domain-items";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { Glass } from "../glass";
import { glassMoved } from "../glass-registry";
import { MENU_BUTTON_ID } from "./liquid-header";

interface LibraryRow {
  id: string;
  name: string;
  type: string;
  movieCount: number;
}

const menuButton = () => document.getElementById(MENU_BUTTON_ID);

/**
 * The app menu: one glass panel growing out of the menu button. CSS glass even
 * over the stage: it covers titles and text of the page, which the canvas
 * underneath cannot blur.
 */
export function LiquidMenu() {
  const { open, setOpen } = useNavDrawer();
  const panel = useRef<HTMLDivElement | null>(null);
  const inner = useRef<HTMLDivElement | null>(null);
  // Content mounts once the page is idle (or on first open) and stays.
  const [mounted, setMounted] = useState(false);
  if (open && !mounted) setMounted(true);
  useEffect(() => {
    if (mounted) return;
    const t = setTimeout(() => setMounted(true), 1800);
    return () => clearTimeout(t);
  }, [mounted]);
  // Then paint it once, practically invisible: compiling the shaders and
  // decoding the thumbs on the first click would cost a visible hitch.
  useEffect(() => {
    const el = panel.current;
    if (!mounted || !el) return;
    el.dataset.warm = "";
    const t = setTimeout(() => delete el.dataset.warm, 400);
    return () => {
      clearTimeout(t);
      delete el.dataset.warm;
    };
  }, [mounted]);
  const close = useCallback(() => setOpen(false), [setOpen]);

  // The panel animates to its real height; keep that number current.
  useLayoutEffect(() => {
    const el = inner.current;
    if (!mounted || !el) return;
    const measure = () => panel.current?.style.setProperty("--lq-menu-h", `${el.offsetHeight}px`);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [mounted]);

  useEffect(() => {
    glassMoved();
    if (!open) return;
    const root = panel.current;
    const back = document.activeElement as HTMLElement | null;
    root?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // The page behind must not also treat this as "back".
        e.preventDefault();
        e.stopPropagation();
        close();
        return;
      }
      if (!["Tab", "ArrowDown", "ArrowUp", "Home", "End"].includes(e.key) || !root) return;
      const items = [...root.querySelectorAll<HTMLElement>("a[href], button")];
      if (!items.length) return;
      e.preventDefault();
      e.stopPropagation();
      const at = items.indexOf(document.activeElement as HTMLElement);
      const step = e.key === "ArrowUp" || (e.key === "Tab" && e.shiftKey) ? -1 : 1;
      const next =
        e.key === "Home"
          ? 0
          : e.key === "End"
            ? items.length - 1
            : at < 0
              ? step > 0
                ? 0
                : items.length - 1
              : (at + step + items.length) % items.length;
      items[next].focus();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      if (root?.contains(document.activeElement)) (back?.isConnected ? back : menuButton())?.focus();
    };
  }, [open, close]);

  return (
    <>
      <div aria-hidden className="lq-menu-scrim" data-open={open} data-vt-exit="" onPointerDown={close} />
      <Glass
        ref={panel}
        shape="panel"
        role="dialog"
        aria-modal="true"
        inert={!open}
        tabIndex={-1}
        data-open={open}
        data-vt-exit=""
        className="lq-menu"
      >
        <div className="lq-menu-scroll">
          <div ref={inner} className="lq-menu-inner">
            {mounted && <MenuContent onClose={close} />}
          </div>
        </div>
      </Glass>
    </>
  );
}

/** The libraries of the area one is in. */
const AREAS = {
  cinema: { home: "/", lists: ["/", "/movies"], type: "movie", label: "films", all: "allFilms", shelf: true, counts: true },
  // `movieCount` of a TV library counts episodes, not shows
  tv: { home: "/tv", lists: ["/tv", "/tv/browse"], type: "tvshow", label: "tv", all: "allShows", shelf: true, counts: false },
  photos: { home: "/photos", lists: ["/photos"], type: "photo", label: "photos", all: "allPhotos", shelf: false, counts: true },
  music: { home: "/music", lists: ["/music"], type: "music", label: "music", all: "allMusic", shelf: false, counts: true },
} as const;

function MenuContent({ onClose }: { onClose: () => void }) {
  const t = useTranslations("nav");
  const tAuth = useTranslations("auth");
  const tRecommend = useTranslations("recommend");
  const pathname = usePathname();
  const libraryId = useSearchParams().get("libraryId");
  const isAdmin = useIsAdmin();
  const { data: session } = useSession();
  const area = AREAS[useCurrentDomain()];
  const cinema = area.home === "/";
  const domains = useDomainItems();
  const switchDomain = useDomainSwitch("menu");

  const { data: libraries } = useQuery<LibraryRow[]>({
    queryKey: ["libraries"],
    queryFn: () => fetch("/api/libraries").then((r) => r.json()),
    staleTime: 5 * 60 * 1000,
  });
  const here = (area.lists as readonly string[]).includes(pathname);
  const own = Array.isArray(libraries) ? libraries.filter((l) => l.type === area.type) : [];
  const link = (id: string) => `${area.home}?libraryId=${id}`;
  const name = session?.user?.name ?? "";

  return (
    <>
      <div className="lq-menu-top">
        <button type="button" className="lq-menu-x focus-ring" aria-label={t("closeMenu")} onClick={onClose}>
          <X />
        </button>
        <span className="lq-brand">Kubby</span>
      </div>

      {domains.length > 1 && (
        <div className="lq-domains" data-odd={domains.length % 2 ? "" : undefined}>
          {domains.map((d) => (
            <DomainTile
              key={d.domain}
              item={d.domain === "cinema" ? { ...d, label: t("films") } : d}
              onClick={(e) => {
                switchDomain(e, d);
                // Opened in a new tab, or already there: either way we're done.
                if (d.active) onClose();
              }}
            />
          ))}
        </div>
      )}

      <nav className="lq-menu-group" aria-label={t(area.label)}>
        {own.length > 1 && area.shelf && (
          <Row href={area.home} onClick={onClose} active={here && !libraryId}>
            {t("libraries")}
          </Row>
        )}
        <Row href={own.length > 1 && area.shelf ? link("all") : area.home} onClick={onClose} active={here && (own.length > 1 && area.shelf ? libraryId === "all" : !libraryId)}>
          {t(area.all)}
          {area.counts && <Count n={own.reduce((n, l) => n + l.movieCount, 0)} />}
        </Row>
        {own.length > 1 &&
          own.map((l) => (
            <Row key={l.id} href={link(l.id)} onClick={onClose} active={here && libraryId === l.id}>
              {l.name}
              {area.counts && <Count n={l.movieCount} />}
            </Row>
          ))}
        {cinema && (
          <Row href="/movies/recommend" onClick={onClose} active={pathname === "/movies/recommend"} icon={Dices}>
            {tRecommend("title")}
          </Row>
        )}
      </nav>

      {isAdmin && (
        <nav className="lq-menu-tools" aria-label={t("admin")}>
          <Tool href="/dashboard/libraries" icon={Folder} onClick={onClose} pathname={pathname}>
            {t("libraries")}
          </Tool>
          {cinema && (
            <Tool href="/metadata/browse" icon={LayoutGrid} onClick={onClose} pathname={pathname}>
              {t("metadata")}
            </Tool>
          )}
          {cinema && (
            <Tool href="/metadata/scraper" icon={Wand2} onClick={onClose} pathname={pathname}>
              {t("providers")}
            </Tool>
          )}
          <Tool href="/dashboard/users" icon={Users} onClick={onClose} pathname={pathname}>
            {t("users")}
          </Tool>
          <Tool href="/dashboard" exact icon={Server} onClick={onClose} pathname={pathname}>
            {t("system")}
          </Tool>
        </nav>
      )}

      <div className="lq-menu-user">
        <Link href="/profile" onClick={onClose} className="lq-menu-me focus-ring" title={t("profile")}>
          <span aria-hidden className="lq-menu-avatar">
            {name.trim().charAt(0).toUpperCase() || "K"}
          </span>
          <span className="truncate">{name || t("profile")}</span>
        </Link>
        <Link
          href="/preferences"
          onClick={onClose}
          className="lq-menu-icon focus-ring"
          aria-label={t("preferences")}
          title={t("preferences")}
        >
          <Settings />
        </Link>
        <button
          type="button"
          className="lq-menu-icon focus-ring"
          aria-label={tAuth("signOut")}
          title={tAuth("signOut")}
          onClick={() => {
            onClose();
            void signOut({ callbackUrl: "/login" });
          }}
        >
          <LogOut />
        </button>
      </div>
    </>
  );
}

function DomainTile({
  item,
  onClick,
}: {
  item: DomainItem;
  onClick: (e: React.MouseEvent<HTMLAnchorElement>) => void;
}) {
  return (
    <Link
      href={item.href}
      onClick={onClick}
      aria-current={item.active ? "page" : undefined}
      className="lq-domain focus-ring"
      data-square={item.domain === "photos" || item.domain === "music" ? "" : undefined}
    >
      <span aria-hidden className="lq-domain-art">
        {[...new Set(item.previews)].slice(0, 3).map((src) => (
          // eslint-disable-next-line @next/next/no-img-element -- tiny authenticated thumbs
          <img key={src} src={src} alt="" draggable={false} />
        ))}
      </span>
      <span className="lq-domain-name">{item.label}</span>
    </Link>
  );
}

function Row({
  href,
  icon: Icon,
  active,
  onClick,
  children,
}: {
  href: string;
  icon?: LucideIcon;
  active?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className="lq-row focus-ring"
    >
      {Icon && <Icon />}
      {children}
    </Link>
  );
}

const Count = ({ n }: { n: number }) => <span className="lq-count">{n > 0 ? n.toLocaleString() : ""}</span>;

function Tool({
  href,
  icon: Icon,
  exact,
  pathname,
  onClick,
  children,
}: {
  href: string;
  icon: LucideIcon;
  exact?: boolean;
  pathname: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  const active = exact
    ? pathname === href || pathname.startsWith("/dashboard/networking")
    : pathname.startsWith(href);
  return (
    <Link href={href} onClick={onClick} aria-current={active ? "page" : undefined} className="lq-tool focus-ring">
      <Icon />
      <span className="truncate">{children}</span>
    </Link>
  );
}
