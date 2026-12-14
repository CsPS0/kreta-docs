import type { Metadata } from "next";
import "@fontsource-variable/atkinson-hyperlegible-next/wght.css";
import "@fontsource-variable/atkinson-hyperlegible-mono/wght.css";
import "./globals.css";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { PAGES, SITE_NAME } from "@/lib/pages";
import { THEME_SCRIPT } from "@/lib/theme";

export const metadata: Metadata = {
  title: { default: SITE_NAME, template: `%s | ${SITE_NAME}` },
  description: "Nem hivatalos leírás fejlesztőknek: melyik Kréta-cím mire való, és melyik alkalmazás használja.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The script below may add data-theme before React starts.
    <html lang="hu" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="flex min-h-dvh flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-10 focus:bg-paper focus:px-4 focus:py-2"
        >
          Ugrás a tartalomra
        </a>
        <Header pages={PAGES} />
        <main id="main" tabIndex={-1} className="grow outline-none">{children}</main>
        <Footer pages={PAGES} />
      </body>
    </html>
  );
}
