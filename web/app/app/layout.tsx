import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SpeedInsights } from "@vercel/speed-insights/next";
import "../globals.css";

export const metadata: Metadata = {
  title: { default: "Моите менюта · КоШиЯм", template: "%s · КоШиЯм" },
  robots: { index: false, follow: false },
};

export default function UserAppLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="bg">
      <body>
        {children}
        <SpeedInsights />
      </body>
    </html>
  );
}
