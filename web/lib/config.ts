// Public configuration, safe to import from client components.
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://vrmcostsvticqtyqycky.supabase.co";
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
  // Public anon key (RLS-protected); same default as the Android app.
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZybWNvc3RzdnRpY3F0eXF5Y2t5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMwNjEzNjIsImV4cCI6MjEwODYzNzM2Mn0.-uyD6cL7unxzS75QtJITX2jplpo38gKE-5QrZipHf4w";

/** The КоШиЯм API (Vercel). The website forwards the signed-in user's own session to it and nothing else. */
export const API_BASE_URL = (process.env.API_BASE_URL ?? "https://api.koshiyam.app").replace(/\/$/, "");
