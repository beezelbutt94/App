// The shops' brochure pages the brochures agent reads (backend/scripts/brochures/run.ts, started by hand only).
// The website no longer has a copy: its brochure pages were removed. Directory links never carry a validity period.
export const STORES = {
  lidl: { name: "Lidl", directory: "https://www.lidl.bg/c/broshura/s10020060" },
  kaufland: { name: "Kaufland", directory: "https://www.kaufland.bg/broshuri.html" },
  billa: { name: "BILLA", directory: "https://www.billa.bg/promocii" },
  fantastico: { name: "Фантастико", directory: "https://www.fantastico.bg/special-offers" },
  tmarket: { name: "T Market", directory: "https://tmarket.bg/#brochure" },
  cba: { name: "CBA", directory: "https://www.cba.bg/brochures.php" },
  metro: { name: "METRO", directory: "https://www.metro.bg/oferti/broshuri" },
} as const;

export type Chain = keyof typeof STORES;
export type IssueLink = { chain: Chain; url: string; key: string };
export const CHAINS = Object.keys(STORES) as Chain[];

// These retailer locations identify individual issues. Product listings, notices, generic promotion pages
// and directory URLs are not issued dates. Keep routing parameters (flyx, id, catalog) and remove tracking only.
export function issueLink(raw: string): IssueLink | null {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    const path = decodeURIComponent(u.pathname).trimEnd().toLowerCase().replace(/\/+$/, "");
    const query = u.searchParams;
    let chain: Chain;
    if (host === "lidl.bg" && /^\/c\/broshura\/s\d+$/.test(path) && /^[a-z0-9-]+$/i.test(query.get("flyx") || "")) chain = "lidl";
    else if (host === "lidl.bg" && /^\/l\/bg\/broshura\/[\w-]+\/ar\/\d+$/i.test(path)) chain = "lidl";
    else if ((host === "kaufland.bg" && path === "/broshuri.html" && /^[\w-]+$/.test(query.get("catalog") || "")) ||
      (host === "leaflets.kaufland.com" && /^\/bg-bg\/bg_[a-z0-9_-]+(?:\/(?:ar|page)\/\d+)?$/i.test(path))) chain = "kaufland";
    else if (host === "billa.bg" && /^\/(?:promocii\/)?(?:[a-z-]*broshura(?:-[a-z0-9-]+)?|katalog-[a-z0-9-]+)$/.test(path)) chain = "billa";
    else if (host === "fantastico.bg" && /^\/special-offers\/(?:[^/]+\/)?[^/]*(?:broshura|katalog|брошура|каталог)[^/]*$/.test(path)) chain = "fantastico";
    else if (host === "cba.bg" && path === "/brochures_view.php" && /^\d+$/.test(query.get("id") || "")) chain = "cba";
    else if (host === "catalogues.metro.bg" && /^\/[a-z0-9][a-z0-9-]*\d[a-z0-9-]*$/i.test(path)) chain = "metro";
    else return null;
    for (const k of [...query.keys()]) if (/^(utm_.+|fbclid|gclid|msclkid|_gl)$/i.test(k)) query.delete(k);
    const key = new URL(u.href);
    key.hostname = host;
    key.searchParams.sort();
    key.pathname = key.pathname.replace(/\/+$/, "") || "/";
    return { chain, url: u.href, key: key.href };
  } catch { return null; }
}

export function evidenceLabel(from: string, to: string) {
  return "Период, посочен от търговеца (" + from + " – " + to + ").";
}
