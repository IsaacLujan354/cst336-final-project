# Recipe Finder: SQL handoff

**December 10, 2026 — ready for review and backend integration.**

This folder covers the SQL work Eddy requested: save custom recipes and ingredients, return two JOIN results, filter one result in two ways, and update at least three recipe fields. It builds on his existing Favorites work on `backend-crud`.

The live schema was checked on December 10. The SQL passed **29 checks on MySQL 8.4.8** using temporary records inside a transaction. All test records were rolled back. The optional JavaScript helper passed **15 tests with a simulated database connection**. The website still needs backend and frontend integration; these results do not establish that the complete application works.

## Start here

If you are reviewing your part, read `MY_PART.md` first. For backend integration, start with `recipe-queries.mjs` and `recipe-store.mjs`.

The ZIP contains a folder named `sql`. Copy that folder into the project after reviewing it. The main server can then import from `./sql/recipe-store.mjs`. Keep the project's existing `mysql2/promise` pool and authentication middleware.

| File | Purpose |
| --- | --- |
| `recipe-queries.mjs` | Seven SQL templates and their parameter order. Importing it does not run queries. |
| `recipe-store.mjs` | Optional functions that validate input and run the queries with an existing pool. |
| `queries.sql` | A readable copy of the same SQL. The `?` placeholders need separate values; this is not an import file. |
| `schema-check.sql` | Read-only table-definition checks. |
| `TEST_RESULTS.md` | What was tested, what passed, and what still needs integration testing. |
| `MY_PART.md` | A short explanation for review and the group demonstration. |
| `tests/recipe-store.test.mjs` | JavaScript tests using a simulated connection. |
| `tests/phpmyadmin-rollback-test.sql` | The live SQL verification script, with an explicit final rollback. Read its notes before rerunning it. |
| `tests/schema-for-testing.sql` | Empty schema for a separate test database. It contains no original account or recipe records. |
| `tests/mysql-integration.mjs` | A separate Node-to-MySQL test runner for a disposable database. This runner has not been executed. |

## How the queries meet Eddy's request

| Requirement | Queries and behavior |
| --- | --- |
| Create recipes and ingredients | `insertRecipe`, `ensureIngredient`, and `insertRecipeIngredient` save the recipe, reusable ingredient names, and quantities in one transaction. |
| First JOIN result | `favoritesView` combines a user's Favorites records with recipe information. It keeps Eddy's existing result shape: all recipe columns plus `rating`. |
| Second JOIN result | `recipeIngredientsView` combines recipes, ingredient links, and ingredient names. It returns the recipe ID/name, ingredient ID/name, and quantity. |
| Two filters on one result | Favorites can be filtered by a literal recipe-name substring and an exact category. Either filter can be used alone or together. |
| Update three or more fields | `updateRecipe` changes the name, category, image URL, and instructions. The recipe ID and owner ID restrict the update. |
| Parameterized input | Every input-dependent statement uses `?` placeholders with values passed separately to `execute`. |

These are two application results. No `CREATE VIEW` object is required by Eddy's message or the attached assignment.

## Parameter order

| Query | Values, in order |
| --- | --- |
| `insertRecipe` | name, category, image URL or null, instructions, session user ID |
| `ensureIngredient` | ingredient name |
| `insertRecipeIngredient` | new recipe ID, ingredient ID, quantity or null |
| `favoritesView` | session user ID, name filter, name filter, category filter, category filter |
| `recipeIngredientsView` | recipe ID |
| `recipeForEdit` | recipe ID, session user ID |
| `updateRecipe` | name, category, image URL or null, instructions, recipe ID, session user ID |

The repeated filter values fill separate placeholders. Use an empty string for a filter that is not selected. Optional image and quantity values become `null`, never `undefined`.

## Using the helper

```js
import {
  createRecipeWithIngredients,
  getFavorites,
  getRecipeIngredients,
  getRecipeForEdit,
  updateRecipe,
  RecipeInputError
} from './sql/recipe-store.mjs';
```

The acting user ID must come from `req.session.userID`. Do not take it from a hidden form field or request body.

### Create a recipe

Example input:

```js
const recipe = {
  name: 'Vegetable Pasta',
  category: 'Vegetarian',
  imageUrl: null,
  instructions: 'Cook the pasta, add the vegetables, and mix.',
  ingredients: [
    { name: 'Pasta', quantity: '200 g' },
    { name: 'Tomato', quantity: '2 tomatoes' }
  ]
};

const created = await createRecipeWithIngredients(
  pool, req.session.userID, recipe
);
// Result: { recipeId, ingredientCount }
```

The helper checks every submitted field before acquiring a connection. It then uses that one connection for the entire transaction. It saves the recipe ID immediately, reuses or creates each ingredient, and links the ingredient to the recipe with its quantity. It commits after all links succeed. A failure triggers rollback and releases the connection.

`Ingredient Name` is unique. The upsert returns the existing ingredient ID when the name already exists. The helper checks returned IDs to reject duplicate ingredients within one recipe, including names the database treats as equal despite case or accent differences.

If the connection fails during `COMMIT`, the server's final outcome may be uncertain. Check before retrying a submission; do not assume every connection error means nothing was saved.

### Filter Favorites

Use this inside Eddy's existing authenticated Favorites handler, replacing its current query. Keep one handler for that route.

```js
const rows = await getFavorites(pool, req.session.userID, {
  name: req.query.name ?? '',
  category: req.query.category ?? ''
});
res.json(rows);
```

The owner condition always applies. A blank name/category means no filter. Name matching uses `LOCATE`, so `%` and `_` are ordinary characters. Category matching follows the database's collation.

### Show ingredients and edit a recipe

```js
const ingredients = await getRecipeIngredients(pool, req.params.id);
const existing = await getRecipeForEdit(pool, req.params.id, req.session.userID);
const saved = await updateRecipe(pool, req.params.id, req.session.userID, {
  name: req.body.name,
  category: req.body.category,
  imageUrl: req.body.imageUrl,
  instructions: req.body.instructions
});
```

These are separate examples for the corresponding handlers. An edit lookup or update returns `null` when the record is missing or belongs to another user. Submitting unchanged values is allowed. The update reads the current owned row afterward; another simultaneous edit could change that row before the readback.

The helper requires positive integer IDs, nonempty recipe name/category/instructions, and 1–100 ingredients for creation. Limits match the verified schema: names/categories 200 characters, ingredient names 150, image URLs 500, quantities 100, and instructions 65,535 UTF-8 bytes. Image URLs may be blank/null or an absolute HTTP/HTTPS URL.

Eddy can return a validation response for `RecipeInputError` and a general server error for an unexpected database failure. The existing authenticated route should handle these errors.

## Integration notes

- Keep Eddy's existing Favorites add/remove routes. This package supplies the filtered retrieval query and the missing recipe/ingredient queries.
- Pass local `Recipes.Recipe Id` values to these queries. TheMealDB IDs are separate and cannot be assumed to exist in the local database.
- Add new handlers before the server's final `/api` 404 handler. Keep local custom-recipe routes distinct from the existing TheMealDB routes.
- Connect both JOIN results to actual screens. The Favorites screen needs name and category controls that reach this database query.
- Recipe creation and adding a favorite can be two separate INSERT actions for the assignment. Multiple inserts within one recipe-save transaction still represent one interface action.
- Verify the four-field edit through the website, including the saved result. A SQL test alone does not satisfy the interface demonstration.
- The required `admin` account was absent in the live database on December 10. Eddy should create and test it through the project's normal registration/login flow using the assignment's required credentials.

## Running the tests

For the JavaScript tests, run this from the `sql` folder:

```bash
node --test tests/recipe-store.test.mjs
```

These tests need no database and no extra packages. They use a simulated pool to check parameters, validation, and transaction control.

The phpMyAdmin script must run as one complete batch. Select the intended database in phpMyAdmin before running the batch. The script deliberately has no hard-coded database name. Leave phpMyAdmin's **Rollback when finished** checkbox off; the script handles its own transaction and rollback. That checkbox rejects mixed batches containing `PREPARE` and other non-DML statements.

The script deliberately ends with a `SIGNAL` after rollback because phpMyAdmin did not reliably display the prepared-statement results. The red summary is expected. Acceptance requires **29/29 PASS**, **cleanup=PASS**, and 29 `1` values. Any other error or result needs investigation. Auto-increment counters may advance even though all synthetic rows are removed.

For a separate Node-to-MySQL run, install the pinned dependency with `npm ci`, create an empty database named `cst336_sql_test`, and import `tests/schema-for-testing.sql` there. Set the `SQL_TEST_*` environment variables described at the start of `tests/mysql-integration.mjs`, then run `npm run test:mysql`. That runner commits synthetic records and refuses the shared project database name. It has **not** been run in this session because the temporary environment could not start a local MySQL socket.

## Sources and assistance

The assignment comes from Eddy's message on page 8 of the supplied group chat and the December 10 Canvas Final Project PDF. The schema was checked live on December 10. The current code references are `main` at `6102446` and Eddy's `backend-crud` at `cf1c045`.

Technical references: [MySQL upserts](https://dev.mysql.com/doc/refman/8.0/en/insert-on-duplicate.html), [mysql2 prepared statements](https://sidorares.github.io/node-mysql2/docs/documentation/prepared-statements), and [MySQL SIGNAL](https://dev.mysql.com/doc/refman/8.4/en/signal.html).

ChatGPT assisted with the query package, helper, tests, and documentation. See `assistance-record.md`. Review the code and be ready to explain it before submitting or presenting it.
