// CST 336 Recipe Finder SQL handoff, December 10, 2026.
// No connection or side effects on import. See TEST_RESULTS.md for verification status.

export const SQL = Object.freeze({
  insertRecipe: [
    "INSERT INTO `Recipes`",
    "  (`Recipe Name`, `Recipe Category`, `Image URL`, `Instructions`, `User Id`)",
    "VALUES (?, ?, ?, ?, ?)"
  ].join("\n"),

  ensureIngredient: [
    "INSERT INTO `Ingredients` (`Ingredient Name`)",
    "VALUES (?)",
    "ON DUPLICATE KEY UPDATE",
    "  `Ingredient Id` = LAST_INSERT_ID(`Ingredient Id`)"
  ].join("\n"),

  insertRecipeIngredient: [
    "INSERT INTO `Recipe_Ingredients`",
    "  (`Recipe Id`, `Ingredient Id`, `Quantity`)",
    "VALUES (?, ?, ?)"
  ].join("\n"),

  favoritesView: [
    "SELECT r.*, f.`rating`",
    "FROM `Favorites & Rated` AS f",
    "JOIN `Recipes` AS r",
    "  ON r.`Recipe Id` = f.`Recipe Id`",
    "WHERE f.`User Id` = ?",
    "  AND (? = '' OR LOCATE(?, r.`Recipe Name`) > 0)",
    "  AND (? = '' OR r.`Recipe Category` = ?)",
    "ORDER BY r.`Recipe Name`, r.`Recipe Id`, f.`Favorite Id`"
  ].join("\n"),

  recipeIngredientsView: [
    "SELECT r.`Recipe Id`, r.`Recipe Name`,",
    "       i.`Ingredient Id`, i.`Ingredient Name`, ri.`Quantity`",
    "FROM `Recipes` AS r",
    "JOIN `Recipe_Ingredients` AS ri",
    "  ON ri.`Recipe Id` = r.`Recipe Id`",
    "JOIN `Ingredients` AS i",
    "  ON i.`Ingredient Id` = ri.`Ingredient Id`",
    "WHERE r.`Recipe Id` = ?",
    "ORDER BY i.`Ingredient Name`, i.`Ingredient Id`"
  ].join("\n"),

  recipeForEdit: [
    "SELECT `Recipe Id`, `Recipe Name`, `Recipe Category`, `Image URL`, `Instructions`",
    "FROM `Recipes`",
    "WHERE `Recipe Id` = ? AND `User Id` = ?"
  ].join("\n"),

  updateRecipe: [
    "UPDATE `Recipes`",
    "SET `Recipe Name` = ?,",
    "    `Recipe Category` = ?,",
    "    `Image URL` = ?,",
    "    `Instructions` = ?",
    "WHERE `Recipe Id` = ? AND `User Id` = ?"
  ].join("\n")
});

// Array entries are positional. Repeated names require repeated values.
// For optional favorites filters, use '' for no filter; never undefined.
export const PARAMETER_NAMES = Object.freeze({
  insertRecipe: Object.freeze(["recipeName","recipeCategory","imageUrlOrNull","instructions","sessionUserId"]),
  ensureIngredient: Object.freeze(["ingredientName"]),
  insertRecipeIngredient: Object.freeze(["newRecipeId","ingredientId","quantityOrNull"]),
  favoritesView: Object.freeze(["sessionUserId","nameFilter","nameFilter","categoryFilter","categoryFilter"]),
  recipeIngredientsView: Object.freeze(["recipeId"]),
  recipeForEdit: Object.freeze(["recipeId","sessionUserId"]),
  updateRecipe: Object.freeze(["recipeName","recipeCategory","imageUrlOrNull","instructions","recipeId","sessionUserId"])
});

