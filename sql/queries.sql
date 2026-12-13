-- CST 336 Recipe Finder SQL handoff — December 10, 2026.
-- These are driver templates, not a phpMyAdmin import.
-- Bind ? values separately using mysql2/promise execute(sql, values).

-- insertRecipe
-- Parameters: recipeName, recipeCategory, imageUrlOrNull, instructions, sessionUserId
INSERT INTO `Recipes`
  (`Recipe Name`, `Recipe Category`, `Image URL`, `Instructions`, `User Id`)
VALUES (?, ?, ?, ?, ?);

-- ensureIngredient
-- Parameters: ingredientName
INSERT INTO `Ingredients` (`Ingredient Name`)
VALUES (?)
ON DUPLICATE KEY UPDATE
  `Ingredient Id` = LAST_INSERT_ID(`Ingredient Id`);

-- insertRecipeIngredient
-- Parameters: newRecipeId, ingredientId, quantityOrNull
INSERT INTO `Recipe_Ingredients`
  (`Recipe Id`, `Ingredient Id`, `Quantity`)
VALUES (?, ?, ?);

-- favoritesView
-- Parameters: sessionUserId, nameFilter, nameFilter, categoryFilter, categoryFilter
SELECT r.*, f.`rating`
FROM `Favorites & Rated` AS f
JOIN `Recipes` AS r
  ON r.`Recipe Id` = f.`Recipe Id`
WHERE f.`User Id` = ?
  AND (? = '' OR LOCATE(?, r.`Recipe Name`) > 0)
  AND (? = '' OR r.`Recipe Category` = ?)
ORDER BY r.`Recipe Name`, r.`Recipe Id`, f.`Favorite Id`;

-- recipeIngredientsView
-- Parameters: recipeId
SELECT r.`Recipe Id`, r.`Recipe Name`,
       i.`Ingredient Id`, i.`Ingredient Name`, ri.`Quantity`
FROM `Recipes` AS r
JOIN `Recipe_Ingredients` AS ri
  ON ri.`Recipe Id` = r.`Recipe Id`
JOIN `Ingredients` AS i
  ON i.`Ingredient Id` = ri.`Ingredient Id`
WHERE r.`Recipe Id` = ?
ORDER BY i.`Ingredient Name`, i.`Ingredient Id`;

-- recipeForEdit
-- Parameters: recipeId, sessionUserId
SELECT `Recipe Id`, `Recipe Name`, `Recipe Category`, `Image URL`, `Instructions`
FROM `Recipes`
WHERE `Recipe Id` = ? AND `User Id` = ?;

-- updateRecipe
-- Parameters: recipeName, recipeCategory, imageUrlOrNull, instructions, recipeId, sessionUserId
UPDATE `Recipes`
SET `Recipe Name` = ?,
    `Recipe Category` = ?,
    `Image URL` = ?,
    `Instructions` = ?
WHERE `Recipe Id` = ? AND `User Id` = ?;
