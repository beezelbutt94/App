export interface PublicAnnouncement {
  id: string;
  kind: "release" | "improvement" | "maintenance";
  title: string;
  body: string;
  source_url: string;
  published_at: string;
  maintenance_starts_at: string | null;
  maintenance_ends_at: string | null;
}
export function classifyAnnouncement(row: PublicAnnouncement): "changes" | "maintenance" {
  return row.kind === "maintenance" ? "maintenance" : "changes";
}
export function sortAnnouncements(rows: PublicAnnouncement[]): PublicAnnouncement[] {
  return [...rows].sort((a,b) => {
    const aDate=Date.parse(a.published_at), bDate=Date.parse(b.published_at);
    return (Number.isFinite(bDate)?bDate:0) - (Number.isFinite(aDate)?aDate:0);
  });
}
