import type { Metadata } from "next";
import Link from "next/link";
import { SiteShell } from "@/components/SiteShell";

export const metadata: Metadata = {
  title: "Weekly meal plan for four with a shopping list",
  description: "Cook seven Bulgarian dinners for four, from lentil stew to stuffed peppers. See ingredient quantities for each dinner and one grocery list for the week.",
  alternates: { canonical: "/en/guides/weekly-meal-plan-for-four", languages: { bg: "/guides/sedmichno-menyu-za-semeystvo", en: "/en/guides/weekly-meal-plan-for-four" } },
};

const dinners = [
  {
    day: "Monday", dish: "Lentil stew",
    ingredients: "300 g dried lentils, 1 onion, 2 carrots and 200 g tomatoes.",
    tip: "Finely chop the vegetables. Simmer the onion and carrots with the lentils. Add the tomatoes once the lentils are tender and finish with summer savory.",
  },
  {
    day: "Tuesday", dish: "Baked chicken and rice",
    ingredients: "800 g chicken legs, 250 g rice, 1 onion and 1 carrot.",
    tip: "Soften the onion and carrot in a little oil, add the rice and transfer to a baking dish. Arrange the chicken on top, add hot water according to the rice packet and bake until the chicken is cooked through.",
  },
  {
    day: "Wednesday", dish: "Potato bake with white cheese",
    ingredients: "1 kg potatoes, 200 g Bulgarian brined white cheese, 3 eggs and 200 g plain yogurt.",
    tip: "Parboil the potatoes, slice them and arrange in a baking dish. Crumble the cheese over the top, beat the eggs with the yogurt and pour over the potatoes. Bake until golden.",
  },
  {
    day: "Thursday", dish: "White bean soup with spearmint",
    ingredients: "700 g cooked and drained white beans, 1 onion, 1 carrot, 1 pepper and 200 g tomatoes.",
    tip: "Soften the chopped onion, carrot and pepper in a little oil. Add the tomatoes and cooked beans, then enough water for the consistency you like. Simmer with spearmint.",
  },
  {
    day: "Friday", dish: "Mish-mash with peppers, eggs and cheese",
    ingredients: "5 peppers, 400 g tomatoes, 8 eggs and 200 g Bulgarian brined white cheese.",
    tip: "Cook the peppers and tomatoes in a wide pan. When their juices have evaporated, crumble in the cheese and stir in the eggs. Keep stirring until the eggs are set.",
  },
  {
    day: "Saturday", dish: "Rice-stuffed peppers",
    ingredients: "8 medium peppers, 280 g rice, 1 onion, 1 carrot and 400 g tomatoes.",
    tip: "Cook the onion and carrot with the rice and some of the tomatoes. Loosely fill the peppers. Put the remaining tomatoes and a little water in the bottom of the baking dish for the sauce. Bake until the rice and peppers are tender.",
  },
  {
    day: "Sunday", dish: "Potato and leek soup",
    ingredients: "700 g potatoes, 3 leeks and 200 g plain yogurt to serve.",
    tip: "Thinly slice the leeks and soften them in a little oil. Add the diced potatoes and water. Simmer until tender, then mash some of the potatoes in the pot to thicken the soup.",
  },
];

export default function FamilyDinnerGuide() {
  return (
    <SiteShell lang="en" alternate="/guides/sedmichno-menyu-za-semeystvo">
      <article>
        <header className="ks-article-hero">
          <div className="ks-article-width">
            <Link href="/en/guides">Meal planning and shopping guides</Link>
            <h1>A weekly meal plan for four with a shopping list</h1>
            <p className="ks-article-lead">
              These seven Bulgarian dinners share ingredients across the week.
              Each dinner makes about four portions. Adjust the amounts for the appetites around your table.
            </p>
            <a href="#shopping-list">Jump to the weekly shopping list</a>
          </div>
        </header>
        <div className="ks-article-width ks-article-body">
          {dinners.map(({ day, dish, ingredients, tip }) => (
            <section key={day}>
              <h2>{day} · {dish}</h2><p>{ingredients}</p><p>{tip}</p>
            </section>
          ))}
          <section id="shopping-list">
            <h2>What to buy for seven dinners</h2>
            <ul>
              <li><strong>Vegetables.</strong> 1.7 kg potatoes, 14 medium peppers, 4 onions, 5 carrots, 3 leeks and 1.2 kg fresh or canned tomatoes.</li>
              <li><strong>Rice and pulses.</strong> 530 g rice, 300 g dried lentils and 700 g cooked white beans. For canned beans, check the drained weight on the label.</li>
              <li><strong>Meat and eggs.</strong> 800 g chicken legs and 11 eggs.</li>
              <li><strong>Dairy.</strong> 400 g Bulgarian brined white cheese and 400 g plain yogurt.</li>
              <li><strong>Check the cupboard.</strong> Cooking oil, salt, summer savory, spearmint and paprika to taste.</li>
            </ul>
            <h2>How to keep the shopping within budget</h2>
            <p>Cross off what you already have. If you have 500 g of rice in the cupboard, you only need another 30 g for the two rice dishes. You can use 30 g less in the stuffed peppers and save buying a whole packet.</p>
            <p>Compare the price per kilogram for peppers and chicken in the <Link href="/en/brochures">weekly supermarket flyers</Link>. Frozen chopped peppers work well for the mish-mash. Keep the whole peppers for stuffing.</p>
          </section>
        </div>
      </article>
    </SiteShell>
  );
}
