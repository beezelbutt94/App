import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { SpeedInsights } from "@vercel/speed-insights/next";
import PwaRegister from "@/components/PwaRegister";
import "../globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://koshiyam.app"),
  title: { default: "КоШиЯм — меню и рецепти за твоето домакинство", template: "%s · КоШиЯм" },
  description: "Безплатен генератор на менюта и рецепти: кажи кой ще яде, за колко дни и как се храните, и получаваш меню с рецепти и списък на продуктите.",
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
