export type BaseUnit = "kg" | "l" | "pc";
export type RecipeUnit = "g" | "ml" | "pc";
export type Perishability = "high" | "medium" | "stable";
export type Diet =
  | "omnivore"
  | "vegetarian"
  | "vegan"
  | "pescatarian"
  | "keto"
  | "low_carb"
  | "halal"
  | "gluten_free"
  | "high_protein";
export type MealType = "breakfast" | "lunch" | "dinner" | "snack";
/** What the household wants from the menu. "balanced" is the default: organise a sensible week for me. */
export type MenuGoal = "balanced" | "lose_weight" | "gain_weight";
/** A general emphasis for the week; never a medical diet. */
export type MenuStyle = "balanced" | "low_sugar" | "high_vitamin";
/**
 * How a child eats, by age: under 6 months only milk (nothing is planned or bought), 6-11 months their own
 * purees, 12-35 months their own soft toddler dishes, from 3 years the family dishes in a child's portion.
 */
export type ChildStage = "milk_only" | "baby" | "toddler" | "child";
export type Locale = "bg" | "en";
export type Difficulty = "novice" | "moderate" | "test_of_skill" | "master_chef";
export type Cuisine = "bulgarian" | "mediterranean" | "asian" | "mexican" | "international";

export interface Ingredient {
  id: string;
  nameEn: string;
  nameBg: string;
  aliases?: string[];
  category: string;
  baseUnit: BaseUnit;
  perishability: Perishability;
  shelfLifeDays: number;
  allergens: string[];
  isAnimal: boolean;
  isMeat: boolean;
  isFish: boolean;
  isPork: boolean;
  kcalPerUnit: number | null;
  proteinPerUnit: number | null;
  carbsPerUnit: number | null;
  fatPerUnit: number | null;
}

export interface Preferences {
  diet: Diet;
  days: number;
  calorieTargetPerAdult: number | null;
  adults: number;
  children: number;
  childrenAges: number[];
  allergies: string[];
  excludedIngredients: string[];
  /** Catalog IDs of foods the household likes. Used only for ranking already eligible dishes. */
  preferredIngredients?: string[];
  mealsPerDay: number;
  /** The household is happy to bake bread, pitas and pastry itself. */
  allowFromScratch: boolean;
  locale: Locale;
  /** Members who eat differently from `diet` (e.g. 1 vegan among meat eaters); they are part of adults/children. */
  dietGroups?: DietGroup[];
  menuGoal?: MenuGoal;
  menuStyle?: MenuStyle;
  /** Tofu is left out of menus unless the household explicitly opts in here. */
  allowTofu?: boolean;
  /** Months past the last birthday (0-11) for each entry of `childrenAges`; decides a baby's stage under 1 year. */
  childrenMonths?: number[];
  /** Ingredient ids the children (3+) do not eat: kept out of the shared dishes like any other exclusion. */
  childDislikes?: string[];
}

export interface DietGroup {
  diet: Diet;
  adults: number;
  children: number;
  childrenAges?: number[];
}

/**
 * Modular meals for mixed-diet households: the recipe itself is the shared base every diet can eat; an add-on
 * is extra food for one diet group only (e.g. grilled sausage for the meat eaters), sized for that group.
 */
export interface AddOn {
  diet: Diet;
  portions: number; // adult-portion equivalents of the group, set by code
  ingredients: RecipeIngredient[];
  note: string;
}

export interface RecipeIngredient {
  ingredientId: string;
  quantityPerPortion: number;
  unit: RecipeUnit;
}

export interface Recipe {
  id: string;
  name: string;
  mealType: MealType;
  ingredients: RecipeIngredient[];
  steps: string[];
  prepMinutes: number;
  kcalPerPortion: number;
  difficulty: Difficulty;
  cuisine: Cuisine;
  /** Identity of the authored library entry. Preserved across a library swap. */
  culinarySourceId?: string;
  addOns?: AddOn[];
}

export interface PlanDay {
  day: number; // 0-based offset from the start date
  meals: { mealType: MealType; recipeId: string }[];
}

/** The separate menu of the household's babies or toddlers: their own recipes, sized per child. */
export interface LittleMenu {
  stage: "baby" | "toddler";
  /** How many children eat this menu; every recipe quantity is for ONE child. */
  children: number;
  /** Youngest age in months in the group: recipes are limited to what suits that age. */
  fromMonths: number;
  recipes: Recipe[];
  days: PlanDay[];
  notes: string[];
}

export interface PlanDraft {
  recipes: Recipe[];
  days: PlanDay[];
  notes: string[];
  /** Menus for babies (6-11 months) and toddlers (1-2 years); absent when the household has neither. */
  little?: LittleMenu[];
}
