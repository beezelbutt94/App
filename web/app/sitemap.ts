import type { MetadataRoute } from "next";

const BASE = "https://koshiyam.app";
const publicRoutes = ["", "/en", "/privacy", "/terms", "/refund", "/disclaimer", "/eula", "/en/privacy", "/en/terms", "/en/refund", "/en/disclaimer", "/en/eula"];

export default function sitemap(): MetadataRoute.Sitemap {
  return publicRoutes.map((path) => ({
    url: `${BASE}${path || "/"}`,
    changeFrequency: path === "" || path === "/en" ? "weekly" : "monthly",
    priority: path === "" || path === "/en" ? 1 : 0.3,
  }));
}
