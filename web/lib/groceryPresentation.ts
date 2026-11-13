/** Presentation-only conversions: source quantities and pack rounding remain unchanged. */
const decimal = (n:number)=>new Intl.NumberFormat("bg-BG",{maximumFractionDigits:3}).format(n);
export function formatPurchaseQuantity(value:number,unit:string):string{
 if(!Number.isFinite(value)||value<0)return "—";
 const u=unit.trim().toLowerCase();
 if(["kg","кг"].includes(u))return value<1 ? decimal(value*1000)+" г" : decimal(value)+" кг";
 if(["l","л"].includes(u))return value<1 ? decimal(value*1000)+" мл" : decimal(value)+" л";
 if(["pc","pcs","бр","бр.","брой"].includes(u))return decimal(value)+" бр.";
 return decimal(value)+" "+unit;
}
const labels:Record<string,string>={
 dairy:"Млечни продукти",milk:"Млечни продукти",vegetables:"Зеленчуци",vegetable:"Зеленчуци",
 produce:"Плодове и зеленчуци",fruit:"Плодове",fruits:"Плодове",meat:"Месо",
 fish:"Риба",seafood:"Риба",bakery:"Хляб и тестени изделия",bread:"Хляб и тестени изделия",
 grains:"Ориз, брашно и зърнени",grain:"Ориз, брашно и зърнени",
 pantry:"Трайни продукти",canned:"Консерви",frozen:"Замразени продукти",
 oils:"Мазнини и подправки",spices:"Мазнини и подправки",other:"Други продукти",
 legumes:"Бобови храни",eggs:"Яйца",beverages:"Напитки",deli:"Колбаси и деликатеси",
};
export function grocerySectionLabel(category:string|null|undefined):string {
 return labels[(category??"").trim().toLowerCase()] ?? "Други продукти";
}
export function groupByShoppingSection<T extends {category?:string|null}>(items:readonly T[]):Array<{label:string;items:T[]}>{
 const groups=new Map<string,T[]>();
 for(const item of items){const label=grocerySectionLabel(item.category);groups.set(label,[...(groups.get(label)??[]),item]);}
 return [...groups].map(([label,items])=>({label,items}));
}
