"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutGrid, BadgeCheck, SlidersHorizontal, Play, Languages } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCurrentDomain } from "@/hooks/use-current-domain";

export function PreferencesSidebar() {
  const pathname = usePathname();
  const t = useTranslations("preferences");
  // The media-preferences group follows the domain the user came from (cookie-
  // backed on neutral routes like /preferences). Only the group HEADER changes;
  // the entries point at the same shared pages, which become domain-aware
  // internally. Cinema/photos/music keep the "Cinema" header (unchanged).
  const domain = useCurrentDomain();
  const mediaGroupLabel = domain === "tv" ? t("groupTv") : t("groupCinema");

  const cinemaItems = [
    // Only the TV home still has a poster mosaic to configure.
    ...(domain === "tv"
      ? [{ label: t("heroMosaic"), href: "/preferences/hero-mosaic", icon: LayoutGrid }]
      : []),
    { label: t("cardBadges"), href: "/preferences/card-badges", icon: BadgeCheck },
    { label: t("ratingsBookmarks"), href: "/preferences/ratings-bookmarks", icon: SlidersHorizontal },
    { label: t("playback"), href: "/preferences/playback", icon: Play },
  ];
  const generalItems = [{ label: t("language"), href: "/preferences/language", icon: Languages }];
  const sidebarGroups = [
    { label: mediaGroupLabel, items: cinemaItems },
    { label: t("groupGeneral"), items: generalItems },
  ];
  const sidebarItems = [...cinemaItems, ...generalItems];

  return (
    <>
      <aside className="hidden md:flex w-60 flex-col gap-4 border-r border-white/[0.06] bg-black/30 backdrop-blur-xl py-6 ring-1 ring-white/[0.06] lq-side liquid:border-0 liquid:bg-transparent liquid:pl-[calc(var(--lq-gutter)-1rem)] liquid:pt-[var(--lq-top)] liquid:ring-0 liquid:backdrop-blur-none">
        <div>
          <span className="mb-2 px-5 text-[0.6875rem] font-semibold uppercase tracking-wider text-[#555568] liquid:hidden">
            {t("title")}
          </span>
          <div className="mx-3 mt-2 h-px bg-gradient-to-r from-white/[0.06] via-white/[0.03] to-transparent liquid:hidden" />
        </div>
        {sidebarGroups.map((group) => (
          <div key={group.label} className="flex flex-col gap-1">
            <span className="mb-1 px-5 text-[0.625rem] font-medium uppercase tracking-wider text-[#444458] liquid:text-[0.8rem] liquid:normal-case liquid:tracking-normal liquid:text-[var(--lq-text-3)]">
              {group.label}
            </span>
            {group.items.map((item) => {
              const isActive = pathname.startsWith(item.href);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`group relative mx-2 flex h-10 items-center gap-3 rounded-lg px-3 text-sm transition-all duration-200 liquid:rounded-[0.8rem] ${
                    isActive
                      ? "bg-gradient-to-r from-primary/[0.12] to-transparent font-medium text-foreground liquid:bg-white/[0.1] liquid:bg-none"
                      : "font-normal text-muted-foreground hover:bg-white/[0.04] hover:text-foreground"
                  }`}
                >
                  {isActive && (
                    <div className="absolute left-0 top-1/2 h-5 w-[0.1875rem] -translate-y-1/2 rounded-r-full bg-primary liquid:hidden" />
                  )}
                  <Icon
                    className={`h-[1.125rem] w-[1.125rem] transition-colors ${
                      isActive ? "text-primary liquid:text-foreground" : "text-[#666680] liquid:text-[var(--lq-text-3)] group-hover:text-muted-foreground"
                    }`}
                  />
                  {item.label}
                </Link>
              );
            })}
          </div>
        ))}
      </aside>
      {/* Mobile horizontal nav */}
      <nav className="flex md:hidden overflow-x-auto border-b border-white/[0.06] bg-black/30 backdrop-blur-xl px-2 py-2 gap-1 lq-side scrollbar-hide liquid:border-0 liquid:bg-transparent liquid:px-4 liquid:pt-[var(--lq-top)] liquid:backdrop-blur-none">
        {sidebarItems.map((item) => {
          const isActive = pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors liquid:rounded-full ${
                isActive
                  ? "bg-primary/[0.12] font-medium text-foreground liquid:bg-white/[0.12]"
                  : "text-muted-foreground hover:bg-white/[0.04] hover:text-foreground"
              }`}
            >
              <Icon className={`h-4 w-4 ${isActive ? "text-primary liquid:text-foreground" : "text-[#666680] liquid:text-[var(--lq-text-3)]"}`} />
              {item.label}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
