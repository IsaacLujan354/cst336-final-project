-- Recipe Finder live SQL verification. Run the WHOLE script in one request.

-- Select the project database first. The final ROLLBACK removes all synthetic records.

-- Uses only InnoDB DML and prepared statements; no schema changes or COMMIT.

-- Auto-increment counters may advance even though the test records are rolled back.

-- Select the intended database in phpMyAdmin before running this complete batch.

ROLLBACK;

START TRANSACTION;

SET @cst_token = CONCAT('CST336CHECK_', REPLACE(UUID(), '-', ''));

SET @cst_before_users = (SELECT COUNT(*) FROM `Account_Information`);

SET @cst_before_recipes = (SELECT COUNT(*) FROM `Recipes`);

SET @cst_before_ingredients = (SELECT COUNT(*) FROM `Ingredients`);

SET @cst_before_links = (SELECT COUNT(*) FROM `Recipe_Ingredients`);

SET @cst_before_favorites = (SELECT COUNT(*) FROM `Favorites & Rated`);

INSERT INTO `Account_Information` (`User Name`, `Password`) VALUES (CONCAT(@cst_token, '_owner'), 'DISABLED_TEST_ACCOUNT');

SET @cst_owner = LAST_INSERT_ID();

INSERT INTO `Account_Information` (`User Name`, `Password`) VALUES (CONCAT(@cst_token, '_other'), 'DISABLED_TEST_ACCOUNT');

SET @cst_other = LAST_INSERT_ID();

PREPARE cst_insertRecipe FROM 'INSERT INTO `Recipes`
  (`Recipe Name`, `Recipe Category`, `Image URL`, `Instructions`, `User Id`)
VALUES (?, ?, ?, ?, ?)';

PREPARE cst_ensureIngredient FROM 'INSERT INTO `Ingredients` (`Ingredient Name`)
VALUES (?)
ON DUPLICATE KEY UPDATE
  `Ingredient Id` = LAST_INSERT_ID(`Ingredient Id`)';

PREPARE cst_insertRecipeIngredient FROM 'INSERT INTO `Recipe_Ingredients`
  (`Recipe Id`, `Ingredient Id`, `Quantity`)
VALUES (?, ?, ?)';

PREPARE cst_favoritesView FROM 'SELECT r.*, f.`rating`
FROM `Favorites & Rated` AS f
JOIN `Recipes` AS r
  ON r.`Recipe Id` = f.`Recipe Id`
WHERE f.`User Id` = ?
  AND (? = '''' OR LOCATE(?, r.`Recipe Name`) > 0)
  AND (? = '''' OR r.`Recipe Category` = ?)
ORDER BY r.`Recipe Name`, r.`Recipe Id`, f.`Favorite Id`';

PREPARE cst_recipeIngredientsView FROM 'SELECT r.`Recipe Id`, r.`Recipe Name`,
       i.`Ingredient Id`, i.`Ingredient Name`, ri.`Quantity`
FROM `Recipes` AS r
JOIN `Recipe_Ingredients` AS ri
  ON ri.`Recipe Id` = r.`Recipe Id`
JOIN `Ingredients` AS i
  ON i.`Ingredient Id` = ri.`Ingredient Id`
WHERE r.`Recipe Id` = ?
ORDER BY i.`Ingredient Name`, i.`Ingredient Id`';

PREPARE cst_recipeForEdit FROM 'SELECT `Recipe Id`, `Recipe Name`, `Recipe Category`, `Image URL`, `Instructions`
FROM `Recipes`
WHERE `Recipe Id` = ? AND `User Id` = ?';

PREPARE cst_updateRecipe FROM 'UPDATE `Recipes`
SET `Recipe Name` = ?,
    `Recipe Category` = ?,
    `Image URL` = ?,
    `Instructions` = ?
WHERE `Recipe Id` = ? AND `User Id` = ?';

PREPARE cst_countFavorites FROM 'SELECT COUNT(*), COALESCE(GROUP_CONCAT(q.`Recipe Id` ORDER BY q.`Recipe Id`), '''') INTO @cst_count, @cst_ids FROM (SELECT r.*, f.`rating`
FROM `Favorites & Rated` AS f
JOIN `Recipes` AS r
  ON r.`Recipe Id` = f.`Recipe Id`
WHERE f.`User Id` = ?
  AND (? = '''' OR LOCATE(?, r.`Recipe Name`) > 0)
  AND (? = '''' OR r.`Recipe Category` = ?)
ORDER BY r.`Recipe Name`, r.`Recipe Id`, f.`Favorite Id`) AS q';

PREPARE cst_countIngredients FROM 'SELECT COUNT(*) INTO @cst_count FROM (SELECT r.`Recipe Id`, r.`Recipe Name`,
       i.`Ingredient Id`, i.`Ingredient Name`, ri.`Quantity`
FROM `Recipes` AS r
JOIN `Recipe_Ingredients` AS ri
  ON ri.`Recipe Id` = r.`Recipe Id`
JOIN `Ingredients` AS i
  ON i.`Ingredient Id` = ri.`Ingredient Id`
WHERE r.`Recipe Id` = ?
ORDER BY i.`Ingredient Name`, i.`Ingredient Id`) AS q';

PREPARE cst_countEdit FROM 'SELECT COUNT(*) INTO @cst_count FROM (SELECT `Recipe Id`, `Recipe Name`, `Recipe Category`, `Image URL`, `Instructions`
FROM `Recipes`
WHERE `Recipe Id` = ? AND `User Id` = ?) AS q';

SET @cst_name = CONCAT(@cst_token, ' Mon ami 100%_ Pasta'), @cst_category = 'Vegetarian', @cst_image = NULL, @cst_instructions = 'Mix and cook for ten minutes.';

EXECUTE cst_insertRecipe USING @cst_name, @cst_category, @cst_image, @cst_instructions, @cst_owner;

SET @cst_recipe_a = LAST_INSERT_ID();

SET @cst_ingredient = CONCAT(@cst_token, ' Cafe'), @cst_quantity = '2 teaspoons';

EXECUTE cst_ensureIngredient USING @cst_ingredient;

SET @cst_ingredient_a = LAST_INSERT_ID();

EXECUTE cst_insertRecipeIngredient USING @cst_recipe_a, @cst_ingredient_a, @cst_quantity;

SET @cst_ingredient = CONCAT(@cst_token, ' CAFE');

EXECUTE cst_ensureIngredient USING @cst_ingredient;

SET @cst_ok_1 = (LAST_INSERT_ID() = @cst_ingredient_a);

SET @cst_ingredient = CONCAT(@cst_token, ' Caf', CONVERT(0xC3A9 USING utf8mb4));

EXECUTE cst_ensureIngredient USING @cst_ingredient;

SET @cst_ok_2 = (LAST_INSERT_ID() = @cst_ingredient_a);

SET @cst_ingredient = CONCAT(@cst_token, ' Pasta'), @cst_quantity = '200 g';

EXECUTE cst_ensureIngredient USING @cst_ingredient;

SET @cst_ingredient_b = LAST_INSERT_ID();

EXECUTE cst_insertRecipeIngredient USING @cst_recipe_a, @cst_ingredient_b, @cst_quantity;

SET @cst_ok_3 = ((SELECT COUNT(*) FROM `Recipes` WHERE `Recipe Id` = @cst_recipe_a AND `User Id` = @cst_owner AND `Recipe Name` = @cst_name COLLATE utf8mb4_0900_ai_ci AND `Recipe Category` = @cst_category COLLATE utf8mb4_0900_ai_ci AND `Image URL` IS NULL AND `Instructions` = @cst_instructions COLLATE utf8mb4_0900_ai_ci) = 1);

SET @cst_ok_4 = ((SELECT COUNT(*) FROM `Recipe_Ingredients` WHERE `Recipe Id` = @cst_recipe_a AND ((`Ingredient Id` = @cst_ingredient_a AND `Quantity` = '2 teaspoons') OR (`Ingredient Id` = @cst_ingredient_b AND `Quantity` = '200 g'))) = 2);

EXECUTE cst_countIngredients USING @cst_recipe_a;

SET @cst_ok_5 = (@cst_count = 2);

SET @cst_missing = 2147483647;

SET @cst_ok_6 = ((SELECT COUNT(*) FROM `Recipes` WHERE `Recipe Id` = @cst_missing) = 0);

EXECUTE cst_countIngredients USING @cst_missing;

SET @cst_ok_7 = (@cst_count = 0);

SET @cst_name = CONCAT(@cst_token, ' Fish Soup'), @cst_category = 'Seafood';

EXECUTE cst_insertRecipe USING @cst_name, @cst_category, @cst_image, @cst_instructions, @cst_owner;

SET @cst_recipe_b = LAST_INSERT_ID();

SET @cst_name = CONCAT(@cst_token, ' Other Salad'), @cst_category = 'Vegetarian';

EXECUTE cst_insertRecipe USING @cst_name, @cst_category, @cst_image, @cst_instructions, @cst_other;

SET @cst_recipe_other = LAST_INSERT_ID();

INSERT INTO `Favorites & Rated` (`User Id`, `Recipe Id`, `rating`) VALUES (@cst_owner, @cst_recipe_a, 4), (@cst_owner, @cst_recipe_b, 5), (@cst_other, @cst_recipe_other, 3);

SET @cst_filter_name = '', @cst_filter_category = '';

EXECUTE cst_countFavorites USING @cst_owner, @cst_filter_name, @cst_filter_name, @cst_filter_category, @cst_filter_category;

SET @cst_ok_8 = (@cst_count = 2 AND @cst_ids = CONCAT(@cst_recipe_a, ',', @cst_recipe_b));

SET @cst_filter_name = 'Mon ami', @cst_filter_category = '';

EXECUTE cst_countFavorites USING @cst_owner, @cst_filter_name, @cst_filter_name, @cst_filter_category, @cst_filter_category;

SET @cst_ok_9 = (@cst_count = 1 AND @cst_ids = CAST(@cst_recipe_a AS CHAR));

SET @cst_filter_name = '', @cst_filter_category = 'Seafood';

EXECUTE cst_countFavorites USING @cst_owner, @cst_filter_name, @cst_filter_name, @cst_filter_category, @cst_filter_category;

SET @cst_ok_10 = (@cst_count = 1 AND @cst_ids = CAST(@cst_recipe_b AS CHAR));

SET @cst_filter_name = 'Mon ami', @cst_filter_category = 'Vegetarian';

EXECUTE cst_countFavorites USING @cst_owner, @cst_filter_name, @cst_filter_name, @cst_filter_category, @cst_filter_category;

SET @cst_ok_11 = (@cst_count = 1 AND @cst_ids = CAST(@cst_recipe_a AS CHAR));

SET @cst_filter_name = 'Mon ami', @cst_filter_category = 'Seafood';

EXECUTE cst_countFavorites USING @cst_owner, @cst_filter_name, @cst_filter_name, @cst_filter_category, @cst_filter_category;

SET @cst_ok_12 = (@cst_count = 0);

SET @cst_filter_name = 'no such test recipe', @cst_filter_category = '';

EXECUTE cst_countFavorites USING @cst_owner, @cst_filter_name, @cst_filter_name, @cst_filter_category, @cst_filter_category;

SET @cst_ok_13 = (@cst_count = 0);

SET @cst_filter_name = '100%_', @cst_filter_category = '';

EXECUTE cst_countFavorites USING @cst_owner, @cst_filter_name, @cst_filter_name, @cst_filter_category, @cst_filter_category;

SET @cst_ok_14 = (@cst_count = 1 AND @cst_ids = CAST(@cst_recipe_a AS CHAR));

SET @cst_filter_name = ''' OR 1=1 --', @cst_filter_category = '';

EXECUTE cst_countFavorites USING @cst_owner, @cst_filter_name, @cst_filter_name, @cst_filter_category, @cst_filter_category;

SET @cst_ok_15 = (@cst_count = 0);

SET @cst_filter_name = '', @cst_filter_category = 'Vegetarian'' OR 1=1 --';

EXECUTE cst_countFavorites USING @cst_owner, @cst_filter_name, @cst_filter_name, @cst_filter_category, @cst_filter_category;

SET @cst_ok_16 = (@cst_count = 0);

SET @cst_filter_name = '', @cst_filter_category = ''; 

EXECUTE cst_countFavorites USING @cst_other, @cst_filter_name, @cst_filter_name, @cst_filter_category, @cst_filter_category;

SET @cst_ok_17 = (@cst_count = 1 AND @cst_ids = CAST(@cst_recipe_other AS CHAR));

SET @cst_name = CONCAT(@cst_token, ' Edited Pasta'), @cst_category = 'Pasta', @cst_image = 'https://example.com/recipe.jpg', @cst_instructions = 'Chef''s instructions: simmer for fifteen minutes.';

EXECUTE cst_updateRecipe USING @cst_name, @cst_category, @cst_image, @cst_instructions, @cst_recipe_a, @cst_owner;

SET @cst_ok_18 = ((SELECT COUNT(*) FROM `Recipes` WHERE `Recipe Id` = @cst_recipe_a AND `Recipe Name` = @cst_name COLLATE utf8mb4_0900_ai_ci AND `Recipe Category` = @cst_category COLLATE utf8mb4_0900_ai_ci AND `Image URL` = @cst_image COLLATE utf8mb4_0900_ai_ci AND `Instructions` = @cst_instructions COLLATE utf8mb4_0900_ai_ci) = 1);

EXECUTE cst_updateRecipe USING @cst_name, @cst_category, @cst_image, @cst_instructions, @cst_recipe_a, @cst_owner;

EXECUTE cst_countEdit USING @cst_recipe_a, @cst_owner;

SET @cst_ok_19 = (@cst_count = 1);

EXECUTE cst_countEdit USING @cst_recipe_a, @cst_other;

SET @cst_ok_20 = (@cst_count = 0);

SET @cst_name = 'Unauthorized change';

EXECUTE cst_updateRecipe USING @cst_name, @cst_category, @cst_image, @cst_instructions, @cst_recipe_a, @cst_other;

SET @cst_ok_21 = ((SELECT `Recipe Name` FROM `Recipes` WHERE `Recipe Id` = @cst_recipe_a) = CONCAT(@cst_token, ' Edited Pasta') COLLATE utf8mb4_0900_ai_ci);

EXECUTE cst_updateRecipe USING @cst_name, @cst_category, @cst_image, @cst_instructions, @cst_missing, @cst_owner;

SET @cst_ok_22 = ((SELECT COUNT(*) FROM `Recipes` WHERE `Recipe Id` = @cst_missing AND `User Id` = @cst_owner) = 0);

SET @cst_name = CONCAT(@cst_token, ' Chef''s Soup'), @cst_instructions = 'Mix gently. ''); DROP TABLE Recipes; -- is only sample text.';

EXECUTE cst_updateRecipe USING @cst_name, @cst_category, @cst_image, @cst_instructions, @cst_recipe_a, @cst_owner;

SET @cst_ok_23 = ((SELECT COUNT(*) FROM `Recipes` WHERE `Recipe Id` = @cst_recipe_a AND `Recipe Name` = @cst_name COLLATE utf8mb4_0900_ai_ci AND `Instructions` = @cst_instructions COLLATE utf8mb4_0900_ai_ci) = 1);

SAVEPOINT cst_partial_recipe;

SET @cst_name = CONCAT(@cst_token, ' Rolled Back Recipe');

EXECUTE cst_insertRecipe USING @cst_name, @cst_category, @cst_image, @cst_instructions, @cst_owner;

SET @cst_rollback_recipe = LAST_INSERT_ID();

SET @cst_ingredient = CONCAT(@cst_token, ' Rolled Back Ingredient'), @cst_quantity = '1 cup';

EXECUTE cst_ensureIngredient USING @cst_ingredient;

SET @cst_rollback_ingredient = LAST_INSERT_ID();

EXECUTE cst_insertRecipeIngredient USING @cst_rollback_recipe, @cst_rollback_ingredient, @cst_quantity;

ROLLBACK TO SAVEPOINT cst_partial_recipe;

SET @cst_ok_24 = ((SELECT COUNT(*) FROM `Recipes` WHERE `Recipe Id` = @cst_rollback_recipe) = 0 AND (SELECT COUNT(*) FROM `Ingredients` WHERE `Ingredient Id` = @cst_rollback_ingredient) = 0 AND (SELECT COUNT(*) FROM `Recipe_Ingredients` WHERE `Recipe Id` = @cst_rollback_recipe) = 0);

ROLLBACK;

SET @cst_ok_25 = ((SELECT COUNT(*) FROM `Account_Information`) = @cst_before_users AND (SELECT COUNT(*) FROM `Account_Information` WHERE `User Id` IN (@cst_owner, @cst_other)) = 0);

SET @cst_ok_26 = ((SELECT COUNT(*) FROM `Recipes`) = @cst_before_recipes AND (SELECT COUNT(*) FROM `Recipes` WHERE `Recipe Id` IN (@cst_recipe_a, @cst_recipe_b, @cst_recipe_other, @cst_rollback_recipe)) = 0);

SET @cst_ok_27 = ((SELECT COUNT(*) FROM `Ingredients`) = @cst_before_ingredients AND (SELECT COUNT(*) FROM `Ingredients` WHERE `Ingredient Id` IN (@cst_ingredient_a, @cst_ingredient_b, @cst_rollback_ingredient)) = 0);

SET @cst_ok_28 = ((SELECT COUNT(*) FROM `Recipe_Ingredients`) = @cst_before_links AND (SELECT COUNT(*) FROM `Recipe_Ingredients` WHERE `Recipe Id` IN (@cst_recipe_a, @cst_recipe_b, @cst_recipe_other, @cst_rollback_recipe)) = 0);

SET @cst_ok_29 = ((SELECT COUNT(*) FROM `Favorites & Rated`) = @cst_before_favorites AND (SELECT COUNT(*) FROM `Favorites & Rated` WHERE `User Id` IN (@cst_owner, @cst_other)) = 0);

DEALLOCATE PREPARE cst_insertRecipe;

DEALLOCATE PREPARE cst_ensureIngredient;

DEALLOCATE PREPARE cst_insertRecipeIngredient;

DEALLOCATE PREPARE cst_favoritesView;

DEALLOCATE PREPARE cst_recipeIngredientsView;

DEALLOCATE PREPARE cst_recipeForEdit;

DEALLOCATE PREPARE cst_updateRecipe;

DEALLOCATE PREPARE cst_countFavorites;

DEALLOCATE PREPARE cst_countIngredients;

DEALLOCATE PREPARE cst_countEdit;

SELECT 1 AS test_number, 'Ingredient upsert reuses the same ID for case-equivalent names' AS check_name, IF(@cst_ok_1, 'PASS', 'FAIL') AS result
UNION ALL
SELECT 2 AS test_number, 'Ingredient upsert reuses the same ID for accent-equivalent names' AS check_name, IF(@cst_ok_2, 'PASS', 'FAIL') AS result
UNION ALL
SELECT 3 AS test_number, 'Recipe insertion saves the owner and all five supplied fields' AS check_name, IF(@cst_ok_3, 'PASS', 'FAIL') AS result
UNION ALL
SELECT 4 AS test_number, 'Two ingredient links save their separate quantities' AS check_name, IF(@cst_ok_4, 'PASS', 'FAIL') AS result
UNION ALL
SELECT 5 AS test_number, 'Second JOIN result returns both ingredients for the requested recipe' AS check_name, IF(@cst_ok_5, 'PASS', 'FAIL') AS result
UNION ALL
SELECT 6 AS test_number, 'Missing-recipe test ID is absent' AS check_name, IF(@cst_ok_6, 'PASS', 'FAIL') AS result
UNION ALL
SELECT 7 AS test_number, 'Ingredient JOIN returns no rows for an unknown recipe' AS check_name, IF(@cst_ok_7, 'PASS', 'FAIL') AS result
UNION ALL
SELECT 8 AS test_number, 'Favorites JOIN with no filters returns exactly the owner''s two favorites' AS check_name, IF(@cst_ok_8, 'PASS', 'FAIL') AS result
UNION ALL
SELECT 9 AS test_number, 'Name filter alone returns the matching recipe' AS check_name, IF(@cst_ok_9, 'PASS', 'FAIL') AS result
UNION ALL
SELECT 10 AS test_number, 'Category filter alone returns the matching recipe' AS check_name, IF(@cst_ok_10, 'PASS', 'FAIL') AS result
UNION ALL
SELECT 11 AS test_number, 'Both filters together return their intersection' AS check_name, IF(@cst_ok_11, 'PASS', 'FAIL') AS result
UNION ALL
SELECT 12 AS test_number, 'Two incompatible filters return no rows' AS check_name, IF(@cst_ok_12, 'PASS', 'FAIL') AS result
UNION ALL
SELECT 13 AS test_number, 'A name with no match returns no rows' AS check_name, IF(@cst_ok_13, 'PASS', 'FAIL') AS result
UNION ALL
SELECT 14 AS test_number, 'Percent and underscore are literal substring characters' AS check_name, IF(@cst_ok_14, 'PASS', 'FAIL') AS result
UNION ALL
SELECT 15 AS test_number, 'SQL-looking name input stays a bound value' AS check_name, IF(@cst_ok_15, 'PASS', 'FAIL') AS result
UNION ALL
SELECT 16 AS test_number, 'SQL-looking category input stays a bound value' AS check_name, IF(@cst_ok_16, 'PASS', 'FAIL') AS result
UNION ALL
SELECT 17 AS test_number, 'The other user sees only their own favorite' AS check_name, IF(@cst_ok_17, 'PASS', 'FAIL') AS result
UNION ALL
SELECT 18 AS test_number, 'UPDATE changes all four recipe fields' AS check_name, IF(@cst_ok_18, 'PASS', 'FAIL') AS result
UNION ALL
SELECT 19 AS test_number, 'An unchanged edit still identifies the existing owned record' AS check_name, IF(@cst_ok_19, 'PASS', 'FAIL') AS result
UNION ALL
SELECT 20 AS test_number, 'Another user cannot load the recipe for editing' AS check_name, IF(@cst_ok_20, 'PASS', 'FAIL') AS result
UNION ALL
SELECT 21 AS test_number, 'Another user cannot UPDATE the recipe' AS check_name, IF(@cst_ok_21, 'PASS', 'FAIL') AS result
UNION ALL
SELECT 22 AS test_number, 'UPDATE for a nonexistent recipe leaves no owned record' AS check_name, IF(@cst_ok_22, 'PASS', 'FAIL') AS result
UNION ALL
SELECT 23 AS test_number, 'Apostrophes and SQL-looking instructions are saved as ordinary text' AS check_name, IF(@cst_ok_23, 'PASS', 'FAIL') AS result
UNION ALL
SELECT 24 AS test_number, 'Rollback removes a partial recipe, its new ingredient, and its link' AS check_name, IF(@cst_ok_24, 'PASS', 'FAIL') AS result
UNION ALL
SELECT 25 AS test_number, 'Final rollback restores Account_Information count and removes every test ID' AS check_name, IF(@cst_ok_25, 'PASS', 'FAIL') AS result
UNION ALL
SELECT 26 AS test_number, 'Final rollback restores Recipes count and removes every test ID' AS check_name, IF(@cst_ok_26, 'PASS', 'FAIL') AS result
UNION ALL
SELECT 27 AS test_number, 'Final rollback restores Ingredients count and removes every test ID' AS check_name, IF(@cst_ok_27, 'PASS', 'FAIL') AS result
UNION ALL
SELECT 28 AS test_number, 'Final rollback restores Recipe_Ingredients count and removes every test ID' AS check_name, IF(@cst_ok_28, 'PASS', 'FAIL') AS result
UNION ALL
SELECT 29 AS test_number, 'Final rollback restores Favorites & Rated count and removes every test ID' AS check_name, IF(@cst_ok_29, 'PASS', 'FAIL') AS result;

SELECT VERSION() AS mysql_version, @@collation_connection AS client_collation, IF(@cst_ok_1,1,0) + IF(@cst_ok_2,1,0) + IF(@cst_ok_3,1,0) + IF(@cst_ok_4,1,0) + IF(@cst_ok_5,1,0) + IF(@cst_ok_6,1,0) + IF(@cst_ok_7,1,0) + IF(@cst_ok_8,1,0) + IF(@cst_ok_9,1,0) + IF(@cst_ok_10,1,0) + IF(@cst_ok_11,1,0) + IF(@cst_ok_12,1,0) + IF(@cst_ok_13,1,0) + IF(@cst_ok_14,1,0) + IF(@cst_ok_15,1,0) + IF(@cst_ok_16,1,0) + IF(@cst_ok_17,1,0) + IF(@cst_ok_18,1,0) + IF(@cst_ok_19,1,0) + IF(@cst_ok_20,1,0) + IF(@cst_ok_21,1,0) + IF(@cst_ok_22,1,0) + IF(@cst_ok_23,1,0) + IF(@cst_ok_24,1,0) + IF(@cst_ok_25,1,0) + IF(@cst_ok_26,1,0) + IF(@cst_ok_27,1,0) + IF(@cst_ok_28,1,0) + IF(@cst_ok_29,1,0) AS tests_passed, 29 AS tests_total, IF(@cst_ok_25 AND @cst_ok_26 AND @cst_ok_27 AND @cst_ok_28 AND @cst_ok_29, 'PASS: synthetic rows removed and original counts restored', 'CHECK FAILED: review cleanup results') AS data_status;

-- phpMyAdmin may not display prepared-statement result sets.
-- This deliberate summary signal runs AFTER rollback; read its PASS/FAIL counts.
SET @cst_summary = CONCAT('CST336 SQL: ', IF(@cst_ok_1,1,0) + IF(@cst_ok_2,1,0) + IF(@cst_ok_3,1,0) + IF(@cst_ok_4,1,0) + IF(@cst_ok_5,1,0) + IF(@cst_ok_6,1,0) + IF(@cst_ok_7,1,0) + IF(@cst_ok_8,1,0) + IF(@cst_ok_9,1,0) + IF(@cst_ok_10,1,0) + IF(@cst_ok_11,1,0) + IF(@cst_ok_12,1,0) + IF(@cst_ok_13,1,0) + IF(@cst_ok_14,1,0) + IF(@cst_ok_15,1,0) + IF(@cst_ok_16,1,0) + IF(@cst_ok_17,1,0) + IF(@cst_ok_18,1,0) + IF(@cst_ok_19,1,0) + IF(@cst_ok_20,1,0) + IF(@cst_ok_21,1,0) + IF(@cst_ok_22,1,0) + IF(@cst_ok_23,1,0) + IF(@cst_ok_24,1,0) + IF(@cst_ok_25,1,0) + IF(@cst_ok_26,1,0) + IF(@cst_ok_27,1,0) + IF(@cst_ok_28,1,0) + IF(@cst_ok_29,1,0), '/29 PASS; cleanup=', IF(@cst_ok_25 AND @cst_ok_26 AND @cst_ok_27 AND @cst_ok_28 AND @cst_ok_29, 'PASS', 'FAIL'), '; checks=', IF(@cst_ok_1,'1','0'), IF(@cst_ok_2,'1','0'), IF(@cst_ok_3,'1','0'), IF(@cst_ok_4,'1','0'), IF(@cst_ok_5,'1','0'), IF(@cst_ok_6,'1','0'), IF(@cst_ok_7,'1','0'), IF(@cst_ok_8,'1','0'), IF(@cst_ok_9,'1','0'), IF(@cst_ok_10,'1','0'), IF(@cst_ok_11,'1','0'), IF(@cst_ok_12,'1','0'), IF(@cst_ok_13,'1','0'), IF(@cst_ok_14,'1','0'), IF(@cst_ok_15,'1','0'), IF(@cst_ok_16,'1','0'), IF(@cst_ok_17,'1','0'), IF(@cst_ok_18,'1','0'), IF(@cst_ok_19,'1','0'), IF(@cst_ok_20,'1','0'), IF(@cst_ok_21,'1','0'), IF(@cst_ok_22,'1','0'), IF(@cst_ok_23,'1','0'), IF(@cst_ok_24,'1','0'), IF(@cst_ok_25,'1','0'), IF(@cst_ok_26,'1','0'), IF(@cst_ok_27,'1','0'), IF(@cst_ok_28,'1','0'), IF(@cst_ok_29,'1','0'));
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = @cst_summary;
