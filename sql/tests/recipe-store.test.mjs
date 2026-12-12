// Unit tests with a fake mysql2 pool/connection. No MySQL server is contacted.
// These verify helper control flow/parameters, not database SQL behavior.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SQL } from '../recipe-queries.mjs';
import {
  RecipeInputError, createRecipeWithIngredients, getFavorites,
  getRecipeIngredients, getRecipeForEdit, updateRecipe
} from '../recipe-store.mjs';

function exampleRecipe(overrides = {}) {
  return {
    name: "Fidel's Pasta", category: 'Vegetarian', imageUrl: 'https://example.com/pasta.jpg',
    instructions: 'Boil pasta. Add oil and salt.',
    ingredients: [{ name: 'Oil', quantity: '1 tbsp' }, { name: 'Salt', quantity: '1 tsp' }],
    ...overrides
  };
}

function transactionPool(options = {}) {
  const events = [];
  const calls = [];
  const ingredientIds = [...(options.ingredientIds ?? [11, 22])];
  let linkCount = 0;
  const connection = {
    async beginTransaction() {
      events.push('begin');
      if (options.beginError) throw options.beginError;
    },
    async execute(sql, params) {
      calls.push({ sql, params });
      if (sql === SQL.insertRecipe) {
        events.push('recipe');
        return [{ insertId: 401 }];
      }
      if (sql === SQL.ensureIngredient) {
        events.push('ingredient');
        return [{ insertId: ingredientIds.shift() }];
      }
      assert.equal(sql, SQL.insertRecipeIngredient);
      events.push('link');
      linkCount += 1;
      if (linkCount === options.failLinkNumber) throw options.linkError;
      return [{ affectedRows: 1 }];
    },
    async commit() {
      events.push('commit');
      if (options.commitError) throw options.commitError;
    },
    async rollback() {
      events.push('rollback');
      if (options.rollbackError) throw options.rollbackError;
    },
    release() { events.push('release'); }
  };
  const pool = {
    async getConnection() { events.push('acquire'); return connection; },
    async execute() { assert.fail('Creation must use its acquired connection, not pool.execute.'); }
  };
  return { pool, events, calls };
}

function readPool(responses) {
  const calls = [];
  const remaining = [...responses];
  return {
    calls,
    async execute(sql, params) {
      calls.push({ sql, params });
      assert.ok(remaining.length, 'An unexpected extra database query was issued.');
      return [remaining.shift()];
    }
  };
}

test('creation uses one connection and binds the session owner, ingredients, and quantities', async () => {
  const { pool, events, calls } = transactionPool();
  const result = await createRecipeWithIngredients(pool, '7', exampleRecipe({ userId: 999 }));
  assert.deepEqual(result, { recipeId: 401, ingredientCount: 2 });
  assert.deepEqual(events, ['acquire', 'begin', 'recipe', 'ingredient', 'link', 'ingredient', 'link', 'commit', 'release']);
  assert.deepEqual(calls.map(call => call.params), [
    ["Fidel's Pasta", 'Vegetarian', 'https://example.com/pasta.jpg', 'Boil pasta. Add oil and salt.', 7],
    ['Oil'], [401, 11, '1 tbsp'], ['Salt'], [401, 22, '1 tsp']
  ]);
});

test('failure on a later ingredient link rolls back, never commits, and releases once', async () => {
  const originalError = new Error('Simulated second-link failure');
  const { pool, events } = transactionPool({ failLinkNumber: 2, linkError: originalError });
  await assert.rejects(createRecipeWithIngredients(pool, 7, exampleRecipe()), error => error === originalError);
  assert.deepEqual(events.slice(-2), ['rollback', 'release']);
  assert.equal(events.includes('commit'), false);
  assert.equal(events.filter(event => event === 'release').length, 1);
});

test('a rollback failure preserves the original write error and still releases', async () => {
  const originalError = new Error('Simulated link failure');
  const rollbackError = new Error('Simulated connection lost during rollback');
  const { pool, events } = transactionPool({ failLinkNumber: 1, linkError: originalError, rollbackError });
  await assert.rejects(createRecipeWithIngredients(pool, 7, exampleRecipe()), error => error === originalError);
  assert.equal(originalError.rollbackError, rollbackError);
  assert.deepEqual(events.slice(-2), ['rollback', 'release']);
});

test('equal ingredient IDs returned by the database reject duplicate names and roll back', async () => {
  const { pool, events, calls } = transactionPool({ ingredientIds: [11, 11] });
  const input = exampleRecipe({ ingredients: [{ name: 'Tomato' }, { name: 'tomàto' }] });
  await assert.rejects(createRecipeWithIngredients(pool, 7, input), /only once/);
  assert.equal(calls.filter(call => call.sql === SQL.insertRecipeIngredient).length, 1);
  assert.equal(events.includes('commit'), false);
  assert.deepEqual(events.slice(-2), ['rollback', 'release']);
});

test('a commit failure is returned after attempted rollback and release', async () => {
  const originalError = new Error('Simulated commit failure; actual server outcome may be unknown');
  const { pool, events } = transactionPool({ commitError: originalError });
  await assert.rejects(createRecipeWithIngredients(pool, 7, exampleRecipe()), error => error === originalError);
  assert.deepEqual(events.slice(-3), ['commit', 'rollback', 'release']);
});

test('a failed transaction start releases the connection without pretending a transaction began', async () => {
  const originalError = new Error('Simulated begin failure');
  const { pool, events } = transactionPool({ beginError: originalError });
  await assert.rejects(createRecipeWithIngredients(pool, 7, exampleRecipe()), error => error === originalError);
  assert.deepEqual(events, ['acquire', 'begin', 'release']);
});

test('invalid IDs and every submitted field are rejected before acquiring a connection', async () => {
  const invalidCases = [
    [0, exampleRecipe()], [-1, exampleRecipe()], [1.5, exampleRecipe()],
    [2147483648, exampleRecipe()], ['1 OR 1=1', exampleRecipe()], [true, exampleRecipe()],
    [7, null], [7, []], [7, exampleRecipe({ name: '   ' })],
    [7, exampleRecipe({ name: '🍲'.repeat(201) })],
    [7, exampleRecipe({ category: ['Vegetarian'] })],
    [7, exampleRecipe({ category: 'x'.repeat(201) })],
    [7, exampleRecipe({ imageUrl: 'javascript:alert(1)' })],
    [7, exampleRecipe({ imageUrl: '/relative/image.jpg' })],
    [7, exampleRecipe({ imageUrl: 5 })],
    [7, exampleRecipe({ instructions: '🍲'.repeat(16384) })],
    [7, exampleRecipe({ instructions: ' ' })],
    [7, exampleRecipe({ ingredients: [] })],
    [7, exampleRecipe({ ingredients: new Array(2) })],
    [7, exampleRecipe({ ingredients: Array.from({ length: 101 }, () => ({ name: 'Salt' })) })],
    [7, exampleRecipe({ ingredients: [{ name: 'Salt' }, null] })],
    [7, exampleRecipe({ ingredients: [{ name: 'Salt' }, { name: 'x'.repeat(151) }] })],
    [7, exampleRecipe({ ingredients: [{ name: 'Salt', quantity: {} }] })],
    [7, exampleRecipe({ ingredients: [{ name: 'Salt', quantity: 'x'.repeat(101) }] })]
  ];
  for (const [userId, input] of invalidCases) {
    const { pool, events } = transactionPool();
    await assert.rejects(createRecipeWithIngredients(pool, userId, input), RecipeInputError);
    assert.deepEqual(events, [], 'Invalid input acquired a connection.');
  }
});

test('Unicode length uses code points and the TEXT byte boundary is respected', async () => {
  const { pool, calls } = transactionPool({ ingredientIds: [11] });
  const title = '🍲'.repeat(200);
  const instructions = '🍲'.repeat(16383) + 'abc';
  assert.equal(Buffer.byteLength(instructions, 'utf8'), 65535);
  await createRecipeWithIngredients(pool, 2147483647, exampleRecipe({
    name: title, instructions, ingredients: [{ name: 'Salt' }]
  }));
  assert.equal(calls[0].params[0], title);
  assert.equal(calls[0].params[3], instructions);
});

test('missing or blank optional image and quantity values become null parameters', async () => {
  const { pool, calls } = transactionPool({ ingredientIds: [11] });
  await createRecipeWithIngredients(pool, 7, exampleRecipe({
    imageUrl: '  ', ingredients: [{ name: ' Salt ', quantity: undefined }]
  }));
  assert.equal(calls[0].params[2], null);
  assert.deepEqual(calls[1].params, ['Salt']);
  assert.deepEqual(calls[2].params, [401, 11, null]);
});

test('favorites binds both repeated filters and keeps SQL-looking text outside query text', async () => {
  const rows = [{ 'Recipe Id': 401, rating: 4 }];
  const pool = readPool([rows]);
  const name = "x' OR 1=1 --";
  assert.equal(await getFavorites(pool, '7', { name, category: ' Vegetarian ' }), rows);
  assert.deepEqual(pool.calls, [{ sql: SQL.favoritesView, params: [7, name, name, 'Vegetarian', 'Vegetarian'] }]);
  assert.equal(pool.calls[0].sql.includes(name), false);
});

test('favorites defaults filters to empty strings and rejects array/object filter inputs', async () => {
  const pool = readPool([[]]);
  assert.deepEqual(await getFavorites(pool, 7), []);
  assert.deepEqual(pool.calls[0].params, [7, '', '', '', '']);
  for (const filters of [null, [], { name: ['pasta'] }, { category: {} }, { name: 'x'.repeat(201) }]) {
    const emptyPool = readPool([]);
    await assert.rejects(getFavorites(emptyPool, 7, filters), RecipeInputError);
    assert.deepEqual(emptyPool.calls, []);
  }
});

test('ingredient detail and edit prefill use the expected recipe and owner parameters', async () => {
  const detail = [{ 'Ingredient Name': 'Salt', Quantity: '1 tsp' }];
  const owned = { 'Recipe Id': 401, 'Recipe Name': "Fidel's Pasta" };
  const pool = readPool([detail, [owned], []]);
  assert.equal(await getRecipeIngredients(pool, '401'), detail);
  assert.equal(await getRecipeForEdit(pool, '401', '7'), owned);
  assert.equal(await getRecipeForEdit(pool, 401, 8), null);
  assert.deepEqual(pool.calls.map(call => call.params), [[401], [401, 7], [401, 8]]);
});

test('unchanged owned update succeeds through owner-scoped readback even with zero affected rows', async () => {
  const current = { 'Recipe Id': 401, 'Recipe Name': "Fidel's Pasta" };
  const pool = readPool([{ affectedRows: 0, changedRows: 0 }, [current]]);
  assert.equal(await updateRecipe(pool, '401', '7', exampleRecipe({ userId: 99 })), current);
  assert.deepEqual(pool.calls, [
    { sql: SQL.updateRecipe, params: ["Fidel's Pasta", 'Vegetarian', 'https://example.com/pasta.jpg', 'Boil pasta. Add oil and salt.', 401, 7] },
    { sql: SQL.recipeForEdit, params: [401, 7] }
  ]);
});

test('missing or unowned update returns null; both queries retain the owner restriction', async () => {
  const pool = readPool([{ affectedRows: 0 }, []]);
  assert.equal(await updateRecipe(pool, 401, 8, exampleRecipe()), null);
  assert.deepEqual(pool.calls[0].params.slice(-2), [401, 8]);
  assert.deepEqual(pool.calls[1].params, [401, 8]);
});

test('invalid update input causes no database write', async () => {
  const pool = readPool([]);
  await assert.rejects(updateRecipe(pool, 401, 7, exampleRecipe({ category: '' })), RecipeInputError);
  assert.deepEqual(pool.calls, []);
});
