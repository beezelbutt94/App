import type { MetadataRoute } from "next";
import { LEGAL_DOCS } from "@/lib/legal";

// Index only public marketing and legal pages. Authenticated content is excluded.
export default function sitemap(): MetadataRoute.Sitemap {
  const origin = "https://koshiyam.app";
  const routes = ["/", "/en", ...Object.keys(LEGAL_DOCS).flatMap(doc => [`/${doc}`, `/en/${doc}`])];
  return routes.map(route => ({
    url: new URL(route, origin).toString(),
    changeFrequency: route === "/" || route === "/en" ? "weekly" : "monthly",
    priority: route === "/" ? 1 : route === "/en" ? 0.8 : 0.3,
  }));
}
