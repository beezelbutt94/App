import { createHash } from "node:crypto";

/**
 * Preflight for third-party Bulgarian recipes. This is intentionally an intake
 * quarantine, NOT a publisher and NOT an allergy/nutrition verification system.
 * Existing catalog editorial approval + manufacturer allergen checks remain mandatory.
 */
export interface BulgarianRecipeCandidate {
  titleBg: string;
  cuisine: string;
  ingredients: Array<{ nameBg: string; quantity: number; unit: "g" | "ml" | "pc" }>;
  stepsBg: string[];
  servings: number;
  sourceUrl: string;
  sourceId: string;
  attribution: string;
  license: string;
  bulgarianCuisineEvidence: string;
}

export type IntakeRejection =
  | "invalid_title" | "not_bulgarian_cuisine" | "missing_cuisine_evidence"
  | "invalid_source" | "unapproved_license" | "missing_attribution"
  | "invalid_servings" | "invalid_ingredients" | "invalid_steps"
  | "duplicate_recipe";

export interface IntakeResult {
  accepted: Array<BulgarianRecipeCandidate & { fingerprint: string; reviewRequired: true }>;
  rejected: Array<{ sourceId: string; reasons: IntakeRejection[] }>;
  targetCount: 2000;
  acceptedCount: number;
  gapToTarget: number;
}

const allowedLicenses = new Set(["CC0-1.0", "CC-BY-4.0", "MIT", "OWNED"]);
const canonical = (s: string) => s.normalize("NFKC").toLocaleLowerCase("bg-BG")
  .replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
const signature = (r: BulgarianRecipeCandidate) => JSON.stringify({
  title: canonical(r.titleBg),
  ingredients: r.ingredients.map(i => [canonical(i.nameBg), i.quantity, i.unit])
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
});
const safeSource = (url: string): boolean => {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && !!parsed.hostname && !parsed.username && !parsed.password;
  } catch { return false; }
};

/** Never infer Bulgarian cuisine just from a Cyrillic title or Bulgarian language. */
export function preflightBulgarianRecipes(
  rows: readonly BulgarianRecipeCandidate[],
  previouslySeenFingerprints: ReadonlySet<string> = new Set()
): IntakeResult {
  const seen = new Set(previouslySeenFingerprints);
  const accepted: IntakeResult["accepted"] = [];
  const rejected: IntakeResult["rejected"] = [];
  for (const row of rows) {
    const reasons: IntakeRejection[] = [];
    if (canonical(row.titleBg).length < 3 || row.titleBg.length > 240) reasons.push("invalid_title");
    if (row.cuisine !== "bulgarian") reasons.push("not_bulgarian_cuisine");
    if (row.bulgarianCuisineEvidence.trim().length < 8) reasons.push("missing_cuisine_evidence");
    if (!safeSource(row.sourceUrl) || !row.sourceId.trim()) reasons.push("invalid_source");
    if (!allowedLicenses.has(row.license)) reasons.push("unapproved_license");
    if (!row.attribution.trim()) reasons.push("missing_attribution");
    if (!Number.isInteger(row.servings) || row.servings < 1 || row.servings > 100) reasons.push("invalid_servings");
    if (!row.ingredients.length || row.ingredients.length > 100 ||
      row.ingredients.some(i => !canonical(i.nameBg) || !Number.isFinite(i.quantity) ||
        i.quantity <= 0 || i.quantity > 100000 || !["g", "ml", "pc"].includes(i.unit))) reasons.push("invalid_ingredients");
    if (!row.stepsBg.length || row.stepsBg.length > 60 ||
      row.stepsBg.some(step => !step.trim() || step.length > 4000)) reasons.push("invalid_steps");
    const fingerprint = createHash("sha256").update(signature(row)).digest("hex");
    if (seen.has(fingerprint)) reasons.push("duplicate_recipe");
    if (reasons.length) rejected.push({ sourceId: row.sourceId, reasons });
    else {
      seen.add(fingerprint);
      accepted.push({ ...row, fingerprint, reviewRequired: true });
    }
  }
  return {
    accepted, rejected, targetCount: 2000,
    acceptedCount: accepted.length,
    gapToTarget: Math.max(0, 2000 - accepted.length),
  };
}
