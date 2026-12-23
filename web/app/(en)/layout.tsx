import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SpeedInsights } from "@vercel/speed-insights/next";
import "../globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://koshiyam.app"),
  title: { default: "КоШиЯм — menus and recipes for your household", template: "%s · КоШиЯм" },
  description: "A free menu and recipe generator: say who is eating, for how many days and how you eat, and get a menu with recipes and a list of ingredients.",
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
