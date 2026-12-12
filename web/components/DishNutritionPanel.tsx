import { nutrientGroups, type DishNutrition, type NutrientAmount } from "../lib/dishNutrition";

const numberBg = new Intl.NumberFormat("bg-BG", { maximumFractionDigits: 2 });
const fmt = (n: number) => numberBg.format(n);
const roundedDown = (n: number) => Math.floor(n * 100 + 1e-10) / 100;
const roundedUp = (n: number) => n > 0 ? Math.max(0.01, Math.ceil(n * 100 - 1e-10) / 100) : 0;

export function formatNutrient(value: NutrientAmount | undefined, unit: string): string {
  if (!value) return "Няма данни";
  const { low, high, upperLimit, trace } = value;
  if (!high && trace) return "Следи";
  const roundedHigh = roundedUp(high);
  const figure = low === high ? (high > 0 && high < 0.01 ? "< 0,01" : fmt(high))
    : (low === 0 && upperLimit ? "< " + fmt(roundedHigh) : fmt(roundedDown(low)) + "–" + fmt(roundedHigh));
  return figure + " " + unit + (trace ? " + следи" : "");
}

export default function DishNutritionPanel({ nutrition, portionLabel = "1 порция" }:
  { nutrition?: DishNutrition | null; portionLabel?: string }) {
  const energy = nutrition?.values.energy_kcal;
  return <details className="dish-nutrition">
    <summary>
      <span>Хранителна стойност · {portionLabel}</span>
      {energy && <span className="dish-nutrition-energy">≈ {formatNutrient(energy, "kcal")}</span>}
    </summary>
    {nutrition && Object.keys(nutrition.values).length > 0 ? <>
      <p className="note">Ориентировъчни стойности по записаните количества на съставките. Не са коригирани за готвене, отцеждане или добавки на вкус. Когато се използват етикети, те са примери за сходни продукти.</p>
      {nutrition.boneInEstimate && <p className="note">За пилешките бутчета е изчислен диапазон за ядливата част. Костите не са включени.</p>}
      <NutrientTable group={nutrientGroups[0]} nutrition={nutrition} />
      <details>
        <summary>Витамини, минерали и други компоненти</summary>
        {nutrientGroups.slice(1).map(group => <NutrientTable key={group.title} group={group} nutrition={nutrition} />)}
      </details>
      <p className="note">„Няма данни“ не означава нулево съдържание. Данните не удостоверяват алергени.</p>
      <p className="note">Източници за съставките и преобразуванията</p>
      <ul>{nutrition.sources.map(source => <li key={source.url}><a href={source.url} rel="noreferrer">{source.name}</a></li>)}</ul>
    </> : <p className="note">Няма достатъчно данни за съставките, количествата или порциите, за да се изчисли стойност.
      {nutrition && nutrition.matched > 0 && <> Налични референтни данни за {nutrition.matched} от {nutrition.ingredients} съставки.</>}
    </p>}
  </details>;
}

function NutrientTable({ group, nutrition }: { group: typeof nutrientGroups[number]; nutrition: DishNutrition }) {
  return <table>
    <caption>{group.title}</caption>
    <tbody>{group.rows.map(([id, label, unit]) => <tr key={id}>
      <th scope="row">{label}</th>
      <td>{formatNutrient(nutrition.values[id], unit)}</td>
    </tr>)}</tbody>
  </table>;
}
