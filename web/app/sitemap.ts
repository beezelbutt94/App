import type { MetadataRoute } from "next";

// Public, indexable marketing and legal pages only.
// Never expose authenticated menus, households, or profile routes in the sitemap.
export default function sitemap(): MetadataRoute.Sitemap {
  const origin = "https://koshiyam.app";
  const routes = ["/", "/en", "/terms", "/privacy", "/refund", "/disclaimer"];
  return routes.map((route) => ({
    url: new URL(route, origin).toString(),
    changeFrequency: route === "/" || route === "/en" ? "weekly" : "monthly",
    priority: route === "/" ? 1 : route === "/en" ? 0.8 : 0.3,
  }));
}
