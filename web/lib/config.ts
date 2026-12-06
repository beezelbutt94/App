// next.config.ts pins these public values for server and browser alike.
// NODE_ENV=production also occurs in Preview builds and is not proof of production.
export const WEB_MODE = process.env.KSY_PUBLIC_MODE ?? "public";
export const SUPABASE_URL = process.env.KSY_PUBLIC_DB_ORIGIN ?? "https://disabled.invalid";
export const API_BASE_URL = process.env.KSY_PUBLIC_API_ORIGIN ?? "https://disabled.invalid";
export const SUPABASE_ANON_KEY = WEB_MODE === "public" ? "disabled"
  : process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
    (WEB_MODE === "production"
      ? "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZybWNvc3RzdnRpY3F0eXF5Y2t5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMwNjEzNjIsImV4cCI6MjEwODYzNzM2Mn0.-uyD6cL7unxzS75QtJITX2jplpo38gKE-5QrZipHf4w"
      : "disabled");
