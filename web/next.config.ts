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

const PERMISSIONS_POLICY = "camera=(), microphone=(), geolocation=(self)";

const config: NextConfig = {
  poweredByHeader: false,
  // One branded 404 for unmatched URLs: the site has several root layouts (bg, en, admin), so no single not-found.
  experimental: { globalNotFound: true },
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
          // Geolocation is allowed for this site only: onboarding's "near me" store search calls
          // navigator.geolocation, which an empty allowlist would always deny.
          { key: "Permissions-Policy", value: PERMISSIONS_POLICY },
        ],
      },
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
