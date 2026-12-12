// Optional mysql2/promise helper for Eddy to call from authenticated routes.
// This module receives a pool; it does not create a connection or HTTP route.
// sessionUserId MUST come from req.session.userID, never from submitted form data.
import { SQL } from './recipe-queries.mjs';

export class RecipeInputError extends Error {
  constructor(message) {
    super(message);
    this.name = 'RecipeInputError';
    this.code = 'INVALID_RECIPE_INPUT';
  }
}

function requireObject(value, label) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new RecipeInputError(`${label} must be an object.`);
  }
}

function positiveId(value, label) {
  const id = typeof value === 'string' && /^[1-9]\d*$/.test(value)
    ? Number(value) : value;
  if (typeof id !== 'number' || !Number.isInteger(id) || id < 1 || id > 2147483647) {
    throw new RecipeInputError(`${label} must be a positive integer ID.`);
  }
  return id;
}

function text(value, label, maximum, required = true) {
  if (typeof value !== 'string') {
    throw new RecipeInputError(`${label} must be text.`);
  }
  const trimmed = value.trim();
  if ((required && !trimmed) || [...trimmed].length > maximum) {
    throw new RecipeInputError(`${label} must ${required ? 'contain 1 to' : 'contain no more than'} ${maximum} characters.`);
  }
  return trimmed;
}

function optionalText(value, label, maximum) {
  if (value === undefined || value === null) return null;
  return text(value, label, maximum, false) || null;
}

function recipeFields(input) {
  requireObject(input, 'Recipe');
  const name = text(input.name, 'Recipe name', 200);
  const category = text(input.category, 'Recipe category', 200);
  const instructions = text(input.instructions, 'Instructions', 65535);
  if (Buffer.byteLength(instructions, 'utf8') > 65535) {
    throw new RecipeInputError('Instructions exceed the 65,535-byte TEXT limit.');
  }
  const imageUrl = optionalText(input.imageUrl, 'Image URL', 500);

  if (imageUrl !== null) {

    if (!/^https?:\/\//i.test(imageUrl) || /\s/.test(imageUrl)) {
      throw new RecipeInputError(
        'Image URL must be a valid HTTP or HTTPS URL.'
      );
    }

    let parsed;

    try {
      parsed = new URL(imageUrl);
    } catch {
      throw new RecipeInputError('Invalid image URL.');
    }

    if (
      !['http:', 'https:'].includes(parsed.protocol) ||
      !parsed.hostname ||
      parsed.username ||
      parsed.password
    ) {
      throw new RecipeInputError('Invalid image URL.');
    }
  }
  return { name, category, imageUrl, instructions };
}

function recipeIngredients(value) {
  if (!Array.isArray(value) || value.length < 1 || value.length > 100) {
    throw new RecipeInputError('Include between 1 and 100 ingredients.');
  }
  return Array.from(value, (ingredient, index) => {
    requireObject(ingredient, `Ingredient ${index + 1}`);
    return {
      name: text(ingredient.name, `Ingredient ${index + 1} name`, 150),
      quantity: optionalText(ingredient.quantity, `Ingredient ${index + 1} quantity`, 100)
    };
  });
}

// One transaction saves the recipe, reusable ingredient names, and quantities.
// Assumes the verified project tables use InnoDB and the ingredient name is UNIQUE.
export async function createRecipeWithIngredients(pool, sessionUserId, input) {
  const userId = positiveId(sessionUserId, 'Session user');
  const recipe = recipeFields(input);
  const ingredients = recipeIngredients(input.ingredients);
  // All submitted fields have been checked before requesting a connection.
  const connection = await pool.getConnection();
  let transactionStarted = false;
  try {
    await connection.beginTransaction();
    transactionStarted = true;
    const [created] = await connection.execute(SQL.insertRecipe, [
      recipe.name, recipe.category, recipe.imageUrl, recipe.instructions, userId
    ]);
    const recipeId = positiveId(created.insertId, 'Created recipe');
    const seenIngredientIds = new Set();
    for (const ingredient of ingredients) {
      const [saved] = await connection.execute(SQL.ensureIngredient, [ingredient.name]);
      const ingredientId = positiveId(saved.insertId, 'Saved ingredient');
      // The database's collation decides which names are equal, including accents/case.
      if (seenIngredientIds.has(ingredientId)) {
        throw new RecipeInputError('Each ingredient may appear only once in a recipe.');
      }
      seenIngredientIds.add(ingredientId);
      await connection.execute(SQL.insertRecipeIngredient, [
        recipeId, ingredientId, ingredient.quantity
      ]);
    }
    await connection.commit();
    return { recipeId, ingredientCount: ingredients.length };
  } catch (error) {
    if (transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        // Keep the original failure visible while retaining the rollback problem.
        if (error instanceof Error && Object.isExtensible(error)) error.rollbackError = rollbackError;
      }
    }
    throw error;
  } finally {
    connection.release();
  }
}

// Both filters belong to the SAME Favorites JOIN result. Blank means no filter.
export async function getFavorites(pool, sessionUserId, filters = {}) {
  const userId = positiveId(sessionUserId, 'Session user');
  requireObject(filters, 'Favorites filters');
  const name = text(filters.name === undefined ? '' : filters.name, 'Name filter', 200, false);
  const category = text(filters.category === undefined ? '' : filters.category, 'Category filter', 200, false);
  const [rows] = await pool.execute(SQL.favoritesView, [userId, name, name, category, category]);
  return rows;
}

export async function getRecipeIngredients(pool, recipeId) {
  const id = positiveId(recipeId, 'Recipe');
  const [rows] = await pool.execute(SQL.recipeIngredientsView, [id]);
  return rows;
}

export async function getRecipeForEdit(pool, recipeId, sessionUserId) {
  const id = positiveId(recipeId, 'Recipe');
  const userId = positiveId(sessionUserId, 'Session user');
  const [rows] = await pool.execute(SQL.recipeForEdit, [id, userId]);
  return rows[0] ?? null;
}

// Update four fields, then retrieve the row using the same owner restriction.
// A submitted value may already match the saved value: zero changes is not an error.
export async function updateRecipe(pool, recipeId, sessionUserId, input) {
  const id = positiveId(recipeId, 'Recipe');
  const userId = positiveId(sessionUserId, 'Session user');
  const recipe = recipeFields(input);
  await pool.execute(SQL.updateRecipe, [
    recipe.name, recipe.category, recipe.imageUrl, recipe.instructions, id, userId
  ]);
  return getRecipeForEdit(pool, id, userId);
}
