import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SpeedInsights } from "@vercel/speed-insights/next";
import "../globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://viraltrending.online"),
  title: { default: "КоШиЯм — menus from this week's supermarket offers", template: "%s · КоШиЯм" },
  description: "Weekly menus and shopping lists from the current offers of Lidl, Kaufland, BILLA, T Market, Fantastico, CBA and more — for your budget, family and allergies.",
  alternates: { languages: { bg: "/", en: "/en" } },
};

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <SpeedInsights />
      </body>
    </html>
  );
}
