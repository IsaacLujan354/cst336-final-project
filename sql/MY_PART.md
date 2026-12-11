# My database and SQL part

## Where the work stands

The database foundation was delivered to the team in November. Eddy's newer request was for the SQL the website needs. Those queries are now prepared and checked against the live database. This package is ready for team review and integration. Eddy can connect the queries to the backend, and Isaac can connect the screens.

## 1. Save one complete recipe

Think about a recipe called **Vegetable Pasta** with **200 g of pasta** and **2 tomatoes**.

| Table | What it stores |
| --- | --- |
| `Recipes` | Vegetable Pasta, its category, instructions, image, and owner |
| `Ingredients` | Reusable names such as Pasta and Tomato |
| `Recipe_Ingredients` | Which ingredients this recipe uses, with each quantity |

We first save the recipe and get its new ID. We then find or create each ingredient and connect it to that recipe. A transaction keeps those steps together: a successful save keeps the complete recipe; a failure before commit rolls the work back.

The quantity belongs in the connecting table because two recipes can use different amounts of the same ingredient.

## 2. Show two useful JOIN results

**Favorites:** a Favorites row contains a user ID and a recipe ID. Joining it to `Recipes` supplies the recipe name and other information the screen needs.

**Ingredients:** joining `Recipes`, `Recipe_Ingredients`, and `Ingredients` supplies the selected recipe's ingredient names and quantities.

Those are two different results. The two JOIN clauses inside the ingredients query produce one result together.

## 3. Filter Favorites in two ways

The same Favorites result supports:

1. A recipe-name search, such as `pasta`.
2. A category selection, such as `Vegetarian`.

Using both returns recipes that match both choices. The query always limits the result to the current user's Favorites. TheMealDB filters are a separate feature.

## 4. Edit a recipe

The update changes four fields: **name, category, image URL, and instructions**. The assignment requires at least three.

The WHERE clause includes both the recipe ID and the logged-in user's ID. This limits edits to recipes owned by that user.

## Why the question marks matter

```sql
WHERE `Recipe Id` = ? AND `User Id` = ?
```

The SQL text stays fixed. The application supplies the two values separately. The first value identifies the recipe; the second identifies the logged-in owner. Input containing an apostrophe or SQL-looking text is treated as a value.

## A short explanation you can practice

“My part is the database and SQL. I worked on the tables and their relationships, and this query package supports saving recipes with their ingredients. It also provides two JOIN results: Favorites and recipe ingredients. Favorites can be filtered by name and category. The update changes four recipe fields and checks the recipe's owner. The queries use parameters to keep input separate from SQL.”

Use this after you have reviewed the code. Change any wording that does not describe what you understand or did.

## Your next action

Open `recipe-queries.mjs` and find `insertRecipe`. Explain which value goes into each of its five question marks. Then follow how the returned recipe ID is used by `insertRecipeIngredient`.

The test record is in `TEST_RESULTS.md`: 29 live SQL checks passed and 15 JavaScript helper tests passed. The live SQL test records were removed by rollback. Website integration and the Git commit are separate next steps.
