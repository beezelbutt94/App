import type { MetadataRoute } from "next";

/**
 * Web app manifest. It lives at the root of `app/`: Next.js only serves `/manifest.webmanifest` and adds the
 * `<link rel="manifest">` tag for a manifest file there, not for one inside a route group.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/app",
    name: "КоШиЯм — седмично меню и покупки",
    short_name: "КоШиЯм",
    description: "Меню и списък за пазаруване, налични и без интернет",
    start_url: "/app",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#ffffff",
    theme_color: "#165a38",
    lang: "bg",
    categories: ["food", "shopping", "lifestyle"],
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
    ],
    shortcuts: [
      { name: "Списък за покупки", short_name: "Покупки", url: "/app/shopping" },
      { name: "Моите менюта", short_name: "Менюта", url: "/app/menus" },
    ],
  };
}
