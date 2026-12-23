/** The list's sections: the planner's categories under the names a household knows. */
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
