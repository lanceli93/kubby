import type { Metadata } from "next";
import { Inter } from "next/font/google";
import localFont from "next/font/local";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages } from "next-intl/server";
import { LiquidRoot } from "@/liquid/shell/liquid-root";
import { UI_MODE_SCRIPT } from "@/liquid/shell/ui-mode";
import "./globals.css";
import "@/liquid/liquid.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

// Display + UI face of the liquid theme (variable weight and width). CJK falls
// through to the system fonts.
const archivo = localFont({
  src: "./fonts/archivo.woff2",
  variable: "--font-archivo",
  weight: "100 900",
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Kubby",
  description: "Self-hosted media server",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const locale = await getLocale();
  const messages = await getMessages();

  return (
    <html lang={locale} className="h-full overflow-hidden" suppressHydrationWarning>
      <head>
        {/* data-ui must be right before the first paint */}
        <script dangerouslySetInnerHTML={{ __html: UI_MODE_SCRIPT }} />
        <link
          href="https://fonts.googleapis.com/css2?family=Material+Symbols+Rounded:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className={`${inter.variable} ${archivo.variable} font-primary h-full overflow-hidden antialiased`}>
        <NextIntlClientProvider messages={messages}>
          <LiquidRoot />
          {children}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
