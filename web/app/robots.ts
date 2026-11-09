import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{
      userAgent: "*",
      allow: "/",
      disallow: ["/app", "/app/", "/en/app", "/en/app/", "/admin", "/api", "/api/"],
    }],
    sitemap: "https://koshiyam.app/sitemap.xml",
  };
}
