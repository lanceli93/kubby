"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { Clapperboard, Dices, Images, Music, Search, Settings, Tv } from "lucide-react";
import { useCurrentDomain } from "@/hooks/use-current-domain";
import { Glass } from "../glass";
import { shellRoute } from "./routes";

/** Phone navigation: a floating glass pill above the home indicator. */
export function LiquidTabs() {
  const pathname = usePathname();
  const domain = useCurrentDomain();
  const t = useTranslations("nav");
  if (shellRoute(pathname, null).bare) return null;

  const second = {
    cinema: { label: t("tonight"), href: "/movies/recommend", icon: Dices },
    tv: { label: t("tv"), href: "/tv", icon: Tv },
    photos: { label: t("photos"), href: "/photos", icon: Images },
    music: { label: t("music"), href: "/music", icon: Music },
  }[domain];
  const tabs = [
    { label: t("films"), href: "/", icon: Clapperboard },
    second,
    { label: t("search"), href: "/search", icon: Search },
    { label: t("preferences"), href: "/preferences", icon: Settings },
  ];
  const active = pathname === "/movies" ? "/" : tabs.find((x) => x.href !== "/" && pathname.startsWith(x.href))?.href ?? (pathname === "/" ? "/" : null);

  return (
    <Glass
      as="nav"
      layer="stage"
      aria-label={t("media")}
      thumb={() => document.querySelector<HTMLElement>(".lq-tab[aria-current]")}
      className="lq-tabs md:hidden"
    >
      {tabs.map(({ label, href, icon: Icon }) => (
        <Link
          key={href}
          href={href}
          aria-current={href === active ? "page" : undefined}
          className="lq-tab focus-ring"
        >
          <Icon />
          <span>{label}</span>
        </Link>
      ))}
    </Glass>
  );
}
