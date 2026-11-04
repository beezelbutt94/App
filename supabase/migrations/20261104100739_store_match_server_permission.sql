-- The Node API calls this invoker RPC after verifying the user's JWT. Keep its server permission explicit;
-- plain Postgres and future deployments must not depend on Supabase's implicit default function grants.
grant execute on function public.match_nearest_store(double precision, double precision) to service_role;
