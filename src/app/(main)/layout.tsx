import { SessionProvider } from "@/providers/session-provider";
import { QueryProvider } from "@/providers/query-provider";
import { ScanProvider } from "@/providers/scan-provider";
import { MusicPlayerProvider } from "@/providers/music-player-provider";
import { AppHeader } from "@/components/layout/app-header";
import { GlobalScanBar } from "@/components/layout/global-scan-bar";
import { BottomTabs } from "@/components/layout/bottom-tabs";
import { DomainCookieSync } from "@/components/layout/domain-cookie-sync";
import { NowPlayingBarGate } from "@/components/music/now-playing-bar-gate";
import { NavDrawerProvider, PageShell } from "@/components/layout/nav-drawer";
import { NavSidebar } from "@/components/layout/nav-sidebar";
import { ShellMain } from "@/liquid/shell/shell-main";
import { LiquidStageProvider } from "@/liquid/stage/liquid-stage";

export default function MainLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <SessionProvider>
      <QueryProvider>
        <ScanProvider>
          {/* Mounted unconditionally so playback (and the persistent <audio>)
              survives route navigation; only the visible bar is gated below. */}
          <MusicPlayerProvider>
            {/* WebGL canvas behind the page; idle outside the film routes. */}
            <LiquidStageProvider>
              <NavDrawerProvider>
                {/* The drawer opening pushes this shell back into depth; the
                    drawer itself is a sibling so it is never transformed. */}
                <PageShell>
                  <DomainCookieSync />
                  <AppHeader />
                  <ShellMain>{children}</ShellMain>
                  <GlobalScanBar />
                  <NowPlayingBarGate />
                  <BottomTabs />
                </PageShell>
                <NavSidebar />
              </NavDrawerProvider>
            </LiquidStageProvider>
          </MusicPlayerProvider>
        </ScanProvider>
      </QueryProvider>
    </SessionProvider>
  );
}
