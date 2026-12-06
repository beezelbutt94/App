import type { NextConfig } from "next";

import { deployment } from "./lib/deployment";

const target = deployment(process.env);
const SUPABASE = new URL(target.db).hostname;

// Next.js hydrates with inline scripts, so script-src keeps 'unsafe-inline'; everything else is locked to this site
// and Supabase (admin sign-in and data). No plugins, no framing, no foreign form targets, HTTPS only.
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  target.mode === "public" ? "connect-src 'self'" : `connect-src 'self' https://${SUPABASE} wss://${SUPABASE}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests",
].join("; ");

const config: NextConfig = {
  poweredByHeader: false,
  env: {
    KSY_PUBLIC_MODE: target.mode,
    KSY_PUBLIC_API_ORIGIN: target.api,
    KSY_PUBLIC_DB_ORIGIN: target.db,
  },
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
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
      // The last matching rule wins. Keep geolocation available across SPA
      // transitions within /app, limited to this origin and browser consent.
      {
        source: "/app/:path*",
        headers: [{ key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" }],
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
