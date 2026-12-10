import { FamilyPackWorkspace } from "@/components/FamilyPackWorkspace";
import { requireAdmin } from "@/lib/admin";

export const dynamic = "force-dynamic";

export default async function FounderFamilyPack({ searchParams }: { searchParams: Promise<{ result?: string }> }) {
  await requireAdmin();
  return <FamilyPackWorkspace searchParams={searchParams} />;
}
