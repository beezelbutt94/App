import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SpeedInsights } from "@vercel/speed-insights/next";
import "@fontsource-variable/playfair-display";
import "../globals.css";

export const metadata: Metadata = {
  title: { default: "КоШиЯм admin", template: "%s · КоШиЯм admin" },
  robots: { index: false, follow: false },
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
