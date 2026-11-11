import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { SpeedInsights } from "@vercel/speed-insights/next";
import PwaRegister from "@/components/PwaRegister";
import "../globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://koshiyam.app"),
  title: { default: "КоШиЯм — меню от промоциите в магазина", template: "%s · КоШиЯм" },
  description: "Седмично меню и списък за пазаруване от актуалните промоции на Lidl, Kaufland, BILLA, T Market, Fantastico, CBA и други вериги — за твоя бюджет, семейство и алергии.",
  alternates: { languages: { bg: "/", en: "/en" } },
  manifest: "/manifest.webmanifest",
  icons: { apple: "/icon-192.png" },
  appleWebApp: { capable: true, title: "КоШиЯм", statusBarStyle: "default" },
};
export const viewport: Viewport = { themeColor: "#165a38" };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="bg">
      <body>
        {children}
        <PwaRegister />
        <SpeedInsights />
      </body>
    </html>
  );
}
