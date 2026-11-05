import type { Metadata } from "next";

export const metadata: Metadata = {
  alternates: { canonical: "/en", languages: { bg: "/", en: "/en" } },
};

import { Landing } from "@/components/Landing";
import { SiteShell } from "@/components/SiteShell";

export default function Home() {
  return <SiteShell lang="en"><Landing lang="en" /></SiteShell>;
}
