import type { MetadataRoute } from "next";

// Authenticated app and API endpoints are not discoverable marketing pages.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/app/", "/app", "/api/", "/admin/"],
    },
    sitemap: "https://koshiyam.app/sitemap.xml",
  };
}
