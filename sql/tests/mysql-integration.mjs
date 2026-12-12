// Real MySQL tests. Requires an isolated, empty schema created from schema-for-testing.sql.
// Never use the shared project database: this runner commits synthetic test records.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import mysql from 'mysql2/promise';
import { SQL } from '../recipe-queries.mjs';
import {
  createRecipeWithIngredients, getFavorites, getRecipeIngredients,
  getRecipeForEdit, updateRecipe
} from '../recipe-store.mjs';

const database = process.env.SQL_TEST_DATABASE;
if (!database || !/^cst336_sql_test(?:_[a-z0-9_]+)?$/i.test(database)) {
  throw new Error('Set SQL_TEST_DATABASE to a disposable cst336_sql_test schema. Shared databases are refused.');
}
const pool = mysql.createPool({
  ...(process.env.SQL_TEST_SOCKET
    ? { socketPath: process.env.SQL_TEST_SOCKET }
    : { host: process.env.SQL_TEST_HOST || '127.0.0.1', port: Number(process.env.SQL_TEST_PORT || 3306) }),
  user: process.env.SQL_TEST_USER || 'root',
  password: process.env.SQL_TEST_PASSWORD || '',
  database,
  connectionLimit: 2,
  charset: 'utf8mb4',
  multipleStatements: false
});
const runId = randomUUID().replaceAll('-', '').slice(0, 16);
const prefix = `SQL_TEST_${runId}`;
const results = [];
let version;
let firstUser;
let otherUser;
let firstRecipe;
let secondRecipe;
let privateRecipe;
let reusedIngredient;
const recipeInput = (name, category = 'Vegetarian') => ({
  name, category, imageUrl: null,
  instructions: 'Mix the ingredients and cook for ten minutes.',
  ingredients: [{ name: `${prefix} Salt`, quantity: '1 teaspoon' }]
});

async function check(name, fn) {
  await fn();
  results.push({ name, status: 'PASS' });
  console.log(`PASS ${name}`);
}

async function counts() {
  const tables = ['Recipes', 'Ingredients', 'Recipe_Ingredients'];
  const values = [];
  for (const table of tables) {
    // Table names come only from this fixed list; no input is interpolated.
    const [rows] = await pool.query(`SELECT COUNT(*) AS total FROM \`${table}\``);
    values.push(Number(rows[0].total));
  }
  return values;
}

try {
  await check('MySQL 8, InnoDB, all five expected tables, and accent-insensitive collation', async () => {
    const [[runtime]] = await pool.query('SELECT VERSION() AS version, DATABASE() AS selected_database');
    version = runtime.version;
    assert.match(version, /^8\./);
    assert.equal(runtime.selected_database, database);
    const [tables] = await pool.execute(
      'SELECT TABLE_NAME, ENGINE, TABLE_COLLATION FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? ORDER BY TABLE_NAME',
      [database]
    );
    assert.deepEqual(tables.map(t => t.TABLE_NAME).sort(),
      ['Account_Information', 'Favorites & Rated', 'Ingredients', 'Recipe_Ingredients', 'Recipes'].sort());
    for (const table of tables) {
      assert.equal(table.ENGINE, 'InnoDB');
      assert.equal(table.TABLE_COLLATION, 'utf8mb4_0900_ai_ci');
    }
  });

  await check('Synthetic owners and a reusable ingredient are available', async () => {
    const [first] = await pool.execute(
      'INSERT INTO `Account_Information` (`User Name`, `Password`) VALUES (?, ?)',
      [`${prefix}_owner`, 'DISABLED_TEST_ACCOUNT']
    );
    firstUser = first.insertId;
    const [other] = await pool.execute(
      'INSERT INTO `Account_Information` (`User Name`, `Password`) VALUES (?, ?)',
      [`${prefix}_other`, 'DISABLED_TEST_ACCOUNT']
    );
    otherUser = other.insertId;
    const [ingredient] = await pool.execute(SQL.ensureIngredient, [`${prefix} Café`]);
    reusedIngredient = ingredient.insertId;
    assert.ok(reusedIngredient > 0);
  });

  await check('Create a complete recipe with an existing ingredient, a new ingredient, and quantities', async () => {
    const input = recipeInput(`${prefix} Mon ami 100%_ Pasta`);
    input.ingredients = [
      { name: `${prefix} Cafe`, quantity: '2 teaspoons' },
      { name: `${prefix} Pasta`, quantity: '200 g' }
    ];
    const result = await createRecipeWithIngredients(pool, firstUser, input);
    firstRecipe = result.recipeId;
    assert.equal(result.ingredientCount, 2);
    const [owner] = await pool.execute('SELECT `User Id` FROM `Recipes` WHERE `Recipe Id` = ?', [firstRecipe]);
    assert.equal(owner[0]['User Id'], firstUser);
    const rows = await getRecipeIngredients(pool, firstRecipe);
    assert.equal(rows.length, 2);
    assert.ok(rows.some(row => row['Ingredient Id'] === reusedIngredient && row.Quantity === '2 teaspoons'));
    assert.ok(rows.some(row => row['Ingredient Name'] === `${prefix} Pasta` && row.Quantity === '200 g'));
    const [ingredients] = await pool.execute('SELECT `Ingredient Id` FROM `Ingredients` WHERE `Ingredient Name` = ?', [`${prefix} cafe`]);
    assert.equal(ingredients.length, 1);
    assert.equal(ingredients[0]['Ingredient Id'], reusedIngredient);
  });

  await check('Two users have separate Favorites records for filter and ownership checks', async () => {
    secondRecipe = (await createRecipeWithIngredients(pool, firstUser, recipeInput(`${prefix} Fish Soup`, 'Seafood'))).recipeId;
    privateRecipe = (await createRecipeWithIngredients(pool, otherUser, recipeInput(`${prefix} Other User Salad`))).recipeId;
    for (const [userId, recipeId, rating] of [[firstUser, firstRecipe, 4], [firstUser, secondRecipe, 5], [otherUser, privateRecipe, 3]]) {
      await pool.execute('INSERT INTO `Favorites & Rated` (`User Id`, `Recipe Id`, `rating`) VALUES (?, ?, ?)', [userId, recipeId, rating]);
    }
    const rows = await getFavorites(pool, firstUser);
    assert.deepEqual(rows.map(row => row['Recipe Id']).sort((a,b) => a-b), [firstRecipe, secondRecipe].sort((a,b) => a-b));
    assert.ok(rows.every(row => Object.hasOwn(row, 'rating')));
  });

  await check('Favorites JOIN: no filter, name only, category only, both, and no match', async () => {
    assert.equal((await getFavorites(pool, firstUser)).length, 2);
    assert.deepEqual((await getFavorites(pool, firstUser, { name: 'Mon ami' })).map(r => r['Recipe Id']), [firstRecipe]);
    assert.deepEqual((await getFavorites(pool, firstUser, { category: 'Seafood' })).map(r => r['Recipe Id']), [secondRecipe]);
    assert.deepEqual((await getFavorites(pool, firstUser, { name: 'Mon ami', category: 'Vegetarian' })).map(r => r['Recipe Id']), [firstRecipe]);
    assert.deepEqual(await getFavorites(pool, firstUser, { name: 'Mon ami', category: 'Seafood' }), []);
    assert.deepEqual(await getFavorites(pool, firstUser, { name: 'No matching recipe' }), []);
  });

  await check('Every Favorites filter preserves user scope; SQL-looking and wildcard text remain literal values', async () => {
    for (const filters of [{}, { name: prefix }, { category: 'Vegetarian' }, { name: prefix, category: 'Vegetarian' }]) {
      const rows = await getFavorites(pool, firstUser, filters);
      assert.ok(rows.every(r => r['Recipe Id'] !== privateRecipe));
    }
    assert.deepEqual(await getFavorites(pool, firstUser, { name: "' OR 1=1 --" }), []);
    assert.deepEqual(await getFavorites(pool, firstUser, { category: "Vegetarian' OR 1=1 --" }), []);
    assert.deepEqual((await getFavorites(pool, firstUser, { name: '100%_' })).map(r => r['Recipe Id']), [firstRecipe]);
    assert.deepEqual((await getFavorites(pool, otherUser)).map(r => r['Recipe Id']), [privateRecipe]);
  });

  await check('Ingredient JOIN returns only the requested recipe and handles a nonexistent recipe', async () => {
    const rows = await getRecipeIngredients(pool, firstRecipe);
    assert.equal(rows.length, 2);
    assert.ok(rows.every(row => row['Recipe Id'] === firstRecipe));
    assert.deepEqual(await getRecipeIngredients(pool, 2147483647), []);
  });

  await check('Recipe edit changes four fields and retrieves the saved values', async () => {
    const before = await getRecipeForEdit(pool, firstRecipe, firstUser);
    assert.equal(before['Recipe Id'], firstRecipe);
    const edit = {
      name: `${prefix} Edited Pasta`, category: 'Pasta',
      imageUrl: 'https://example.com/recipe.jpg',
      instructions: "Chef's instructions: simmer for fifteen minutes."
    };
    const saved = await updateRecipe(pool, firstRecipe, firstUser, edit);
    assert.equal(saved['Recipe Name'], edit.name);
    assert.equal(saved['Recipe Category'], edit.category);
    assert.equal(saved['Image URL'], edit.imageUrl);
    assert.equal(saved.Instructions, edit.instructions);
    const unchanged = await updateRecipe(pool, firstRecipe, firstUser, edit);
    assert.deepEqual(unchanged, saved);
  });

  await check('Another user and a nonexistent recipe cannot be edited', async () => {
    const before = await getRecipeForEdit(pool, firstRecipe, firstUser);
    const edit = { name: 'Unauthorized change', category: 'Other', imageUrl: null, instructions: 'Must not be saved.' };
    assert.equal(await getRecipeForEdit(pool, firstRecipe, otherUser), null);
    assert.equal(await updateRecipe(pool, firstRecipe, otherUser, edit), null);
    assert.equal(await updateRecipe(pool, 2147483647, firstUser, edit), null);
    assert.deepEqual(await getRecipeForEdit(pool, firstRecipe, firstUser), before);
  });

  await check('Duplicate case/accent-equivalent ingredient rolls back the recipe, links, and newly inserted ingredient', async () => {
    const before = await counts();
    const input = recipeInput(`${prefix} Should Roll Back`);
    input.ingredients = [
      { name: `${prefix} Temporary Ingredient`, quantity: '1 cup' },
      { name: `${prefix} Café`, quantity: '1 spoon' },
      { name: `${prefix} CAFE`, quantity: '2 spoons' }
    ];
    await assert.rejects(createRecipeWithIngredients(pool, firstUser, input));
    assert.deepEqual(await counts(), before);
    const [leftovers] = await pool.execute('SELECT `Ingredient Id` FROM `Ingredients` WHERE `Ingredient Name` = ?', [`${prefix} Temporary Ingredient`]);
    assert.deepEqual(leftovers, []);
  });

  await check('Apostrophes and SQL-looking instructions are stored unchanged through prepared statements', async () => {
    const input = recipeInput(`${prefix} Chef's Soup`);
    input.instructions = "Mix gently. '); DROP TABLE Recipes; -- is only sample text.";
    const { recipeId } = await createRecipeWithIngredients(pool, firstUser, input);
    const saved = await getRecipeForEdit(pool, recipeId, firstUser);
    assert.equal(saved['Recipe Name'], input.name);
    assert.equal(saved.Instructions, input.instructions);
    const [[count]] = await pool.query('SELECT COUNT(*) AS total FROM `Recipes`');
    assert.ok(count.total >= 4);
  });

  await check('A real foreign-key failure can be rolled back without leaving partial rows', async () => {
    const before = await counts();
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [recipe] = await connection.execute(SQL.insertRecipe, [`${prefix} FK rollback`, 'Other', null, 'Test only', firstUser]);
      await assert.rejects(
        connection.execute(SQL.insertRecipeIngredient, [recipe.insertId, 2147483647, '1 cup']),
        error => error.code === 'ER_NO_REFERENCED_ROW_2'
      );
      await connection.rollback();
    } finally {
      connection.release();
    }
    assert.deepEqual(await counts(), before);
  });

  await check('Invalid and oversized values are rejected without changing stored records', async () => {
    const before = await counts();
    for (const input of [
      { ...recipeInput(''), name: '' },
      { ...recipeInput('Too long'), name: 'x'.repeat(201) },
      { ...recipeInput('Invalid image'), imageUrl: 'javascript:alert(1)' },
      { ...recipeInput('Invalid ingredients'), ingredients: [] },
      { ...recipeInput('Too much text'), instructions: 'é'.repeat(32768) }
    ]) await assert.rejects(createRecipeWithIngredients(pool, firstUser, input));
    await assert.rejects(getFavorites(pool, firstUser, { name: ['unexpected array'] }));
    await assert.rejects(getRecipeIngredients(pool, '1 OR 1=1'));
    assert.deepEqual(await counts(), before);
  });

  console.log(JSON.stringify({
    status: 'PASS', mysqlVersion: version, mysql2Version: '3.24.6',
    passedGroups: results.length, databaseKind: 'isolated synthetic test database',
    sharedDatabaseTested: false, websiteIntegrationTested: false, results
  }, null, 2));
} catch (error) {
  console.error(JSON.stringify({ status: 'FAIL', mysqlVersion: version, passedGroups: results.length, message: error.message, code: error.code || null, results }, null, 2));
  process.exitCode = 1;
} finally {
  await pool.end();
}
