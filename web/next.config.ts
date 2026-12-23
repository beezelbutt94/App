import type { NextConfig } from "next";

// The Supabase project the browser talks to (lib/config.ts reads the same variable): a staging or local project
// must be allowed by connect-src too, or every sign-in and browser query is blocked.
const SUPABASE = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || "https://vrmcostsvticqtyqycky.supabase.co").origin;
const SUPABASE_REALTIME = SUPABASE.replace(/^http/, "ws");

// Next.js hydrates with inline scripts, so script-src keeps 'unsafe-inline'; everything else is locked to this site
// and Supabase (admin sign-in and data). No plugins, no framing, no foreign form targets, HTTPS only.
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src 'self' ${SUPABASE} ${SUPABASE_REALTIME}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests",
].join("; ");

// The email-link confirmation pages (admin and user) are one form with inline styles: no scripts, no fetches,
// no framing. The link's one-time token is in the page address, so the address must never be sent on as a referrer.
// "strict-origin" sends the bare origin at most and, unlike "no-referrer", keeps the Origin header on the page's
// own form: a browser posts a form from a no-referrer page with "Origin: null", and both callbacks refuse any
// Origin but this site's, so the link could never be confirmed.
const CONFIRMATION_PAGE_HEADERS = [
  { key: "Content-Security-Policy",
    value: "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'" },
  { key: "Referrer-Policy", value: "strict-origin" },
];

// Nothing on the site uses the camera, the microphone or the visitor's location.
const PERMISSIONS_POLICY = "camera=(), microphone=(), geolocation=()";

// Pages that left when the site became recipe-only. Old links and bookmarks land on the page that replaced them.
const RETIRED_PAGES = [
  { source: "/broshuri", destination: "/" },
  { source: "/en/brochures", destination: "/en" },
  { source: "/app/cards", destination: "/app" },
  { source: "/app/cards/:path*", destination: "/app" },
  { source: "/admin/catalog", destination: "/admin/status" },
];

const config: NextConfig = {
  poweredByHeader: false,
  // One branded 404 for unmatched URLs: the site has several root layouts (bg, en, admin), so no single not-found.
  experimental: { globalNotFound: true },
  async redirects() {
    return RETIRED_PAGES.map((page) => ({ ...page, permanent: false }));
  },
  async headers() {
    return [
      {
        source: "/app/:path*",
        headers: [{ key: "Cache-Control", value: "private, no-store, max-age=0" }],
      },
      {
        source: "/app",
        headers: [{ key: "Cache-Control", value: "private, no-store, max-age=0" }],
      },
      {
        source: "/:path*",
        headers: [
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
          { key: "Content-Security-Policy", value: CONTENT_SECURITY_POLICY },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: PERMISSIONS_POLICY },
        ],
      },
      // After the site-wide rule, so these replace its values. Which layer wins when both set a header depends on
      // the host: the built-in server keeps the value configured here, Vercel keeps the route's own. The two callback
      // routes therefore send these same values themselves (lib/confirmationPage.ts; the tests compare them).
      { source: "/admin/auth/callback", headers: CONFIRMATION_PAGE_HEADERS },
      { source: "/app/auth/callback", headers: CONFIRMATION_PAGE_HEADERS },
      {
        source: "/download/:file*.apk",
        headers: [
          { key: "Content-Type", value: "application/vnd.android.package-archive" },
          { key: "Content-Disposition", value: "attachment; filename=\"koshiyam.apk\"" },
          { key: "Cache-Control", value: "public, max-age=300" },
        ],
      },
    ];
  },
};

export default config;
