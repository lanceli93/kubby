"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import { useTranslations } from "next-intl";
import { ChevronLeft, Menu, Search } from "lucide-react";
import { useNavDrawer } from "@/components/layout/nav-drawer";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { GlassButton } from "../glass";
import { areaHome, shellRoute } from "./routes";

export const MENU_BUTTON_ID = "lq-menu-button";

/** Floating header: menu + brand (or back) on the left, search + account right. */
export function LiquidHeader() {
  const { open, setOpen } = useNavDrawer();
  const pathname = usePathname();
  const router = useRouter();
  const personId = useSearchParams().get("personId");
  const route = shellRoute(pathname, personId);
  const { data: session } = useSession();
  const isAdmin = useIsAdmin();
  const t = useTranslations("nav");

  // Same cache as the panel on the dashboard that clears the demo content.
  const { data: demo } = useQuery<{ hasDemo: boolean; hasDemoUser?: boolean }>({
    queryKey: ["demo-status"],
    queryFn: () => fetch("/api/setup/demo").then((r) => r.json()),
    enabled: isAdmin,
  });

  if (route.bare) return null;

  const goBack = () => {
    if (personId && route.back) router.push(route.back);
    else if (window.history.length > 1) router.back();
    else router.push(route.back ?? "/");
  };
  const initial = session?.user?.name?.trim().charAt(0).toUpperCase();

  return (
    <header className="lq-header" data-menu-open={open || undefined}>
      {!route.bleed && <div aria-hidden className="lq-header-fade" />}
      <div className="lq-header-start">
        <GlassButton
          id={MENU_BUTTON_ID}
          layer="stage"
          group="nav"
          icon={<Menu />}
          label={t("openMenu")}
          aria-expanded={open}
          aria-haspopup="dialog"
          onClick={() => setOpen(!open)}
        />
        {route.back ? (
          <GlassButton
            layer="stage"
            group="nav"
            icon={<ChevronLeft />}
            label={t("back")}
            onClick={goBack}
            className="pl-[0.85rem]"
          >
            {t("back")}
          </GlassButton>
        ) : (
          <Link href={areaHome(pathname)} className="lq-brand focus-ring">
            Kubby
          </Link>
        )}
        {(demo?.hasDemo || demo?.hasDemoUser) && !route.wall && (
          <Link href="/dashboard#demo-data" title={t("demoBadgeTitle")} className="lq-demo focus-ring">
            {t("demoBadge")}
          </Link>
        )}
      </div>
      {!route.wall && (
        <div className="lq-header-end">
          {pathname !== "/search" && (
            <GlassButton
              layer="stage"
              group="account"
              href="/search"
              icon={<Search />}
              label={t("search")}
            />
          )}
          {pathname !== "/profile" && (
            <GlassButton
              layer="stage"
              group="account"
              href="/profile"
              label={t("profile")}
              icon={<span className="text-[0.95rem] leading-none">{initial ?? "K"}</span>}
              className="hidden md:inline-flex"
            />
          )}
        </div>
      )}
    </header>
  );
}
