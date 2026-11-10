export const diets = {omnivore:"Всеядно",vegetarian:"Вегетарианско",vegan:"Веганско",pescatarian:"С риба",keto:"Кето",low_carb:"Нисковъглехидратно",halal:"Халал",gluten_free:"Без глутен",high_protein:"Високопротеиново"};
export function needsOnboarding(p: {preferred_store_ids?:unknown} | null): boolean {return !p || !Array.isArray(p.preferred_store_ids) || p.preferred_store_ids.length===0;}
export function validatePreferences(raw:unknown, allergenCodes:string[]) {
 if (!raw || typeof raw!=="object" || Array.isArray(raw)) throw Error("Невалидни настройки.");
 const p=raw as Record<string,unknown>;
 const number=(key:string,min:number,max:number,integer=true)=>{const v=p[key];if(typeof v!=="number" || !Number.isFinite(v) || v<min || v>max || (integer&&!Number.isInteger(v))) throw Error("Провери бюджета, периода и броя хора.");return v;};
 const strings=(key:string,max:number)=>{const v=p[key];if(!Array.isArray(v)||v.length>max||v.some(x=>typeof x!=="string"||x.length>80)) throw Error("Невалиден избор.");return [...new Set(v)] as string[];};
 const diet=p.diet;if(typeof diet!=="string" || !Object.hasOwn(diets,diet)) throw Error("Избери хранителен режим.");
 const allergies=strings("allergies",14);if(allergies.some(x=>!allergenCodes.includes(x))) throw Error("Непознат алерген.");
 if(allergies.length&&p.health_consent!==true) throw Error("Необходимо е съгласие за запазване на алергиите.");
 const stores=strings("preferred_store_ids",3);if(!stores.length||stores.some(x=>!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(x))) throw Error("Избери от един до три магазина.");
 const children=number("household_children",0,12);const ages=p.children_ages;
 if(!Array.isArray(ages)||ages.length!==children||ages.some(x=>typeof x!=="number"||!Number.isInteger(x)||x<0||x>17))throw Error("Посочи възрастта на всяко дете.");
 return {diet,budget_eur:number("budget_eur",1,10000,false),timeframe_days:number("timeframe_days",1,31),household_adults:number("household_adults",1,12),household_children:children,children_ages:ages as number[],allergies,preferred_store_ids:stores,excluded_ingredients:strings("excluded_ingredients",50).map(x=>x.trim()).filter(Boolean),meals_per_day:number("meals_per_day",1,5)};
}
