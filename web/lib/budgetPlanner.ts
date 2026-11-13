/** Deterministic, side-effect-free optimiser. Prices are checkout pack costs in cents. */
export type Slot = "breakfast" | "lunch" | "dinner";
export type HouseholdState = {
  household_size: number;
  weekly_budget: number;
  macros_target: { protein_g: number; carbs_g: number; fat_g: number } | null;
  dietary_exclusions: string[];
  days: number;
  meals: Slot[];
};
export type Candidate = {
  id: string; title: string; slot: Slot; ingredientIds: string[];
  allergens: string[]; costCents: number; kcal: number; proteinG: number;
  vegetablesG: number; quality: number; tier: "value" | "standard" | "premium";
  aisle: string; priceVerified: boolean;
};
export type MenuSelection = {
  selections: Array<{ day: number; slot: Slot; recipe: Candidate }>;
  totalCents: number; budgetCents: number; unspentCents: number; tier: Candidate["tier"];
};
const tierRank = { value: 0, standard: 1, premium: 2 };
const finite = (v: number) => Number.isFinite(v) && v >= 0;
const HARD_QUALITY_FLOOR = 55;
const bad = (c: Candidate) => !c.priceVerified || !Number.isInteger(c.costCents) || c.costCents <= 0 ||
  !finite(c.kcal) || c.kcal < 150 || !finite(c.proteinG) || c.proteinG < 5 ||
  !finite(c.vegetablesG) || !finite(c.quality) || c.quality < HARD_QUALITY_FLOOR;
const score = (c: Candidate, tier: number, proteinTarget: number) =>
  c.quality * 10 + Math.min(40, c.vegetablesG / 10) +
  Math.min(50, c.proteinG / Math.max(1, proteinTarget) * 30) +
  (tierRank[c.tier] <= tier ? tierRank[c.tier] * 160 : -350) -
  (c.costCents / 100) * 0.5;
export function optimizeWeeklyMenu(state: HouseholdState, catalog: Candidate[]): MenuSelection {
  if (!Number.isInteger(state.household_size) || state.household_size < 1 || state.household_size > 30 ||
    !Number.isInteger(state.days) || state.days < 1 || state.days > 7 ||
    !finite(state.weekly_budget) || state.weekly_budget <= 0 || !Array.isArray(state.meals) ||
    !state.meals.length || state.meals.some(s => !["breakfast","lunch","dinner"].includes(s)) ||
    !Array.isArray(state.dietary_exclusions)) throw Error("Invalid household/menu input");
  const budgetCents = Math.round(state.weekly_budget * 100);
  const excluded = new Set(state.dietary_exclusions.map(x => x.toLowerCase()));
  const safe = catalog.filter(c => !bad(c) &&
    ![...c.allergens, ...c.ingredientIds].some(x => excluded.has(x.toLowerCase())));
  const slots = Array.from({length:state.days},(_,i)=>state.meals.map(slot=>({day:i+1,slot}))).flat();
  const perPersonWeek = state.weekly_budget * 7 / state.days / state.household_size;
  const tier = perPersonWeek >= 55 ? 2 : perPersonWeek >= 25 ? 1 : 0;
  const proteinPerMeal = (state.macros_target?.protein_g ?? 75) / state.meals.length;
  const cheapest = slots.map(({slot}) => {
    const eligible = safe.filter(c => c.slot === slot).sort((a,b)=>a.costCents-b.costCents || a.id.localeCompare(b.id));
    if (!eligible.length) throw Error("No safe, nutritious candidates for " + slot);
    return eligible[0].costCents;
  });
  const suffix = new Array(slots.length + 1).fill(0);
  for(let i=slots.length-1;i>=0;i--) suffix[i]=suffix[i+1]+cheapest[i];
  if(suffix[0]>budgetCents) throw Error("Budget infeasible; do not invent cheap meals or prices");
  let spent=0;
  const counts=new Map<string,number>();
  const selections: MenuSelection["selections"]=[];
  for(let i=0;i<slots.length;i++){
    const {day,slot}=slots[i];
    const available=budgetCents-spent-suffix[i+1];
    const eligible=safe.filter(c => c.slot===slot && c.costCents<=available)
      .sort((a,b)=>score(b,tier,proteinPerMeal)-score(a,tier,proteinPerMeal) ||
        a.costCents-b.costCents || a.id.localeCompare(b.id));
    // Prefer variation, but do not relax nutrition, allergy or price hard gates.
    const chosen=eligible.find(c=>(counts.get(c.id)??0)<Math.ceil(slots.length / Math.max(1,state.meals.length) / 2)) ??
      eligible[0];
    if(!chosen) throw Error("No feasible menu under remaining budget");
    selections.push({day,slot,recipe:chosen});spent+=chosen.costCents;
    counts.set(chosen.id,(counts.get(chosen.id)??0)+1);
  }
  return {selections,totalCents:spent,budgetCents,unspentCents:budgetCents-spent,
    tier: tier===2?"premium":tier===1?"standard":"value"};
}
