import type { MealType, Preferences } from "../domain/types.js";
import type { Protein } from "./recipes.js";
/** Preference bonus is expressed in EUR-equivalent basket-score units, not currency spent.
 * It never overrides allergy, availability, nutrition or checkout cost constraints. */
export function premiumPreferenceBonus(
 prefs: Pick<Preferences,"budgetEur"|"adults"|"children"|"days"|"mealsPerDay">,
 mealType:MealType,protein:Protein,perSlotEur:number,
):number {
 if(!Number.isFinite(prefs.budgetEur)||!Number.isFinite(perSlotEur)||prefs.days<=0)return 0;
 const strength=premiumStrength(prefs);
 if(mealType!=="lunch" && mealType!=="dinner")return 0;
 // Encourage diverse protein sources without requiring an expensive cut at every meal. Kept below one promotion's
 // bonus (planner PROMO_BONUS = 0.12): discounts come first, the better protein wins between otherwise equal dishes.
 const premiumProtein=["fish","turkey","beef"].includes(protein);
 return strength*perSlotEur*(premiumProtein?0.1:protein==="chicken"||protein==="pork"?0.05:0);
}
/** How strongly a budget favours better proteins: 0 below 25 EUR per person a week, full from 55 EUR. */
export function premiumStrength(prefs: Pick<Preferences,"budgetEur"|"adults"|"children"|"days">):number {
 if(!Number.isFinite(prefs.budgetEur)||prefs.days<=0)return 0;
 const weeklyPerPerson=prefs.budgetEur*7/prefs.days/Math.max(1,prefs.adults+prefs.children);
 return weeklyPerPerson>=55?1:weeklyPerPerson>=25?0.4:0;
}
export function shouldMinimizeBasketCost(
 prefs: Pick<Preferences,"budgetEur"|"adults"|"children"|"days">,
 totalEur:number,
):boolean{
 if(!Number.isFinite(totalEur)||totalEur<0||prefs.days<=0)return false;
 const perPerson=prefs.budgetEur*7/prefs.days/Math.max(1,prefs.adults+prefs.children);
 return perPerson<55 || totalEur>=prefs.budgetEur*0.85;
}
