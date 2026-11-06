import type { StaffIdentity, StaffCapability } from "./staff";

const links: ReadonlyArray<{ title: string; href: string; capability: StaffCapability }> = [
  { title: "Модерация на общността", href: "/admin/community", capability: "community.moderate" },
  { title: "Каталози и магазини", href: "/admin/catalog", capability: "catalog.review" },
  { title: "Видео и брошури", href: "/admin/media", capability: "catalog.review" },
  { title: "Expert Board", href: "/admin/board", capability: "billing.read" },
];

export function staffCanSeeFinancials(staff: StaffIdentity): boolean {
  return staff.role === "owner" ||
    (["administrator", "analyst"].includes(staff.role) && staff.permissions.includes("billing.read"));
}

export function staffDashboardLinks(staff: StaffIdentity): Array<{title:string;href:string}> {
  const permitted = links.filter(link =>
    staff.role === "owner" || staff.permissions.includes(link.capability));
  return [
    ...permitted.map(({ title, href }) => ({ title, href })),
    ...(staff.role === "owner" ? [{ title: "Екип и разрешения", href: "/admin/team" }] : []),
  ];
}
