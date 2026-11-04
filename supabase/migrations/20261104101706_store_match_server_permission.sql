-- Mirrored from production. The Node API calls this invoker RPC after verifying the user's JWT; keep its server
-- permission explicit so plain Postgres and future deployments do not depend on implicit default function grants.
grant execute on function public.match_nearest_store(double precision, double precision) to service_role;
