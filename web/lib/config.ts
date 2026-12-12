// Public configuration, safe to import from client components.
// A blank value (an unedited .env.example line, or an empty Vercel variable) counts as unset: Supabase refuses an empty
// URL or key, which would turn every page behind the session proxy into a 500.
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || "https://vrmcostsvticqtyqycky.supabase.co";
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
  // Public anon key (RLS-protected); same default as the Android app.
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZybWNvc3RzdnRpY3F0eXF5Y2t5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMwNjEzNjIsImV4cCI6MjEwODYzNzM2Mn0.-uyD6cL7unxzS75QtJITX2jplpo38gKE-5QrZipHf4w";

/**
 * The КоШиЯм API (Vercel). The website forwards the signed-in user's own session to it and nothing else.
 * `API_BASE_URL` is the setting; `ADMIN_API_BASE_URL` is its older name and is still honoured so an existing
 * deployment keeps one API for the user app and the founder dashboard. Read per call so tests and
 * redeploy-free environment changes see the current value.
 */
export function apiBaseUrl(): string {
  const configured = process.env.API_BASE_URL?.trim() || process.env.ADMIN_API_BASE_URL?.trim() || "https://api.koshiyam.app";
  return configured.replace(/\/+$/, "");
}
