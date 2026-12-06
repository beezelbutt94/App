import { FamilyPackWorkspace } from "@/components/FamilyPackWorkspace";

export const dynamic = "force-dynamic";
export const metadata = { title: "Семеен пакет · Оператор", robots: { index: false, follow: false } };

export default function DelegatedFamilyPack({ searchParams }: { searchParams: Promise<{ result?: string }> }) {
  return <FamilyPackWorkspace searchParams={searchParams} delegated />;
}
