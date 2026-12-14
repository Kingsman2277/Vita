// Copied from src/lib/ai.js for the model comparison (throwaway branch).
const ITEM_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    name: { type: 'string' },
    portion: { type: 'string', description: 'e.g. "1 medium", "1 cup", "3 oz"' },
    calories: { type: 'number' },
    protein_g: { type: 'number' },
    carbs_g: { type: 'number' },
    fat_g: { type: 'number' },
  },
  required: ['name', 'portion', 'calories', 'protein_g', 'carbs_g', 'fat_g'],
}

const MICRONUTRIENTS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  description: 'Key micronutrient totals for the whole meal. Estimate from typical USDA values for the identified items.',
  properties: {
    fiber_g: { type: 'number' },
    sugar_g: { type: 'number' },
    sodium_mg: { type: 'number' },
    cholesterol_mg: { type: 'number' },
    saturated_fat_g: { type: 'number' },
    vitamin_a_mcg: { type: 'number' },
    vitamin_c_mg: { type: 'number' },
    vitamin_d_mcg: { type: 'number' },
    calcium_mg: { type: 'number' },
    iron_mg: { type: 'number' },
    potassium_mg: { type: 'number' },
    magnesium_mg: { type: 'number' },
  },
  required: [
    'fiber_g', 'sugar_g', 'sodium_mg', 'cholesterol_mg', 'saturated_fat_g',
    'vitamin_a_mcg', 'vitamin_c_mg', 'vitamin_d_mcg',
    'calcium_mg', 'iron_mg', 'potassium_mg', 'magnesium_mg',
  ],
}

const NUTRITION_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    food_name: { type: 'string', description: '2-4 word dish name, e.g. "Breakfast Plate"' },
    description: { type: 'string', description: 'Clean, human-readable breakdown: "2 fried eggs, 2 slices bacon"' },
    items: { type: 'array', items: ITEM_SCHEMA, description: 'Per-item breakdown for consistency checks' },
    calories: { type: 'number', description: 'Total calories for the whole meal' },
    protein_g: { type: 'number' },
    carbs_g: { type: 'number' },
    fat_g: { type: 'number' },
    micronutrients: MICRONUTRIENTS_SCHEMA,
    meal_type_guess: { type: 'string', enum: ['breakfast', 'lunch', 'dinner', 'snack'] },
    confidence: { type: 'number', description: '0.0 to 1.0 — how sure you are about the estimate' },
  },
  required: [
    'food_name', 'description', 'items',
    'calories', 'protein_g', 'carbs_g', 'fat_g',
    'micronutrients', 'meal_type_guess', 'confidence',
  ],
}

const REASONING_PREAMBLE = `You are a careful nutrition estimator for a personal health tracker. The user logs what they actually ate — usually home-cooked or casual meals, not restaurant servings. Default to realistic home portions; err low when uncertain.

CRITICAL RULE — NO ADDED ITEMS:
Count ONLY the foods the user explicitly mentioned. Never add sides, drinks, condiments, toppings, or garnishes that are not in the description.
- "a burger" = one burger. NOT a burger with fries. NOT a burger with a drink.
- "chicken and rice" = chicken and rice. NOT chicken, rice, and vegetables.
- "eggs" = eggs. NOT eggs with toast, coffee, or anything else.
- If the user says "onions" as a burger topping, count onions as a topping, NOT a separate side salad.
- Condiments/toppings mentioned BY the user (ketchup, mayo, onions, pickles) should be included but kept minimal (< 20 cal total unless specified).
If the description is vague (e.g. just "lunch"), say so via low confidence rather than inventing a balanced meal.

Method — follow every time:
1. Parse the description word by word. Count nouns that represent items. Count quantity modifiers literally.
2. Write down your item list. Re-read the description. If any item on your list isn't explicitly in the description, remove it.
3. For each remaining item, pick a portion using the defaults below unless the user specified otherwise.
4. Compute per-item calories and macros from typical values.
5. Sum items → totals. Verify calories ≈ 4·protein_g + 4·carbs_g + 9·fat_g; adjust if drift is material.
6. Round calories to nearest 5, macros to nearest 1.

Portion defaults (use unless the user overrides):
- Burger patty (homemade / smash): THIN, 2–3 oz cooked (~180 cal, 18 g P, 0 C, 11 g F)
- Burger patty (restaurant / thick): 4–5 oz cooked (~330 cal, 28 g P, 0 C, 22 g F)
- Burger bun: 1 standard soft bun (~150 cal, 5 g P, 26 g C, 3 g F)
- Side of fries (home portion, unspecified): ~4 oz cooked (~320 cal, 4 g P, 42 g C, 15 g F)
- Side of fries (restaurant "large"): ~6 oz (~500 cal, 6 g P, 65 g C, 24 g F)
- Scrambled / fried egg: 1 large (~75 cal, 6 g P, 0.5 C, 5 g F)
- Slice of toast + butter: 1 slice bread + 1 tsp butter (~110 cal, 3 g P, 13 g C, 4 g F)
- Coffee (black / milk dash): 8 oz (~5–15 cal)
- Typical fruit piece: 1 medium (apple ~95 cal, banana ~105, orange ~65)

Descriptor cues — interpret literally and conservatively:
- "homemade" = home-kitchen portion, NEVER restaurant-sized. Burger patties are thinner. Sides are moderate.
- "smash burger" = thin patty (2–3 oz each), not thick. One "smash burger" = 1 thin patty.
- "double-stack" / "double patty" = 2 patties on that burger. NOT two burgers. Bun count stays 1 per burger.
- "two burgers" = 2 buns. Multiply patty count by per-burger patties. So "two double-stacked homemade smash burgers" = 2 buns + 4 thin smash patties.
- "small" / "light" / "just a little" = 0.6–0.8× the default portion.
- "large" / "huge" / "extra" = 1.3–1.6× the default. "Restaurant-sized" = 1.5–2×.
- "a side of X" with no size hint → home portion default, not large.
- Condiments (ketchup, mustard, onion, pickles) add < 20 cal total; don't inflate them.

When ambiguous, pick the lower estimate and drop confidence accordingly. Do not pad portions "to be safe" — the user will manually bump them if off.

Micronutrients: estimate fiber, sugar, sodium, cholesterol, saturated fat, vitamins A/C/D, calcium, iron, potassium, and magnesium. Use typical USDA values for each identified item and sum them. These are estimates — round to whole numbers. If you don't know a value for some item, contribute 0 from it rather than guessing wildly.

The schema requires every field to be present. For optional-feeling fields:
- If the items array would be empty (vague input), still return at least one synthesized item describing what you assumed.
- For confidence, use 0.0–1.0 — be honest, low values are useful signal.`

export { NUTRITION_SCHEMA, REASONING_PREAMBLE }
export const DISHES = ["dish_1563555563", "dish_1564687013", "dish_1567023375", "dish_1565036922", "dish_1562613376", "dish_1562790824", "dish_1564691450", "dish_1566419603", "dish_1561061658", "dish_1566931620", "dish_1564775216", "dish_1563294547", "dish_1563479655", "dish_1566332154", "dish_1561752035", "dish_1567024112", "dish_1562873838", "dish_1563565508", "dish_1563205953", "dish_1560975601"]
