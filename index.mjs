
import express from 'express';
import mysql from 'mysql2/promise';
import bcrypt from 'bcrypt';
import session from 'express-session';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
    createRecipeWithIngredients,
    getFavorites,
    getRecipeIngredients,
    getRecipeForEdit,
    updateRecipe,
    RecipeInputError
} from './sql/recipe-store.mjs';

// Load database credentials
if (existsSync('.env')) process.loadEnvFile('.env');

const app = express();

app.set('json spaces', 2);
app.set('view engine', 'ejs');

app.use(express.static('public', { index: false }));
app.use(express.urlencoded({ extended: true }));
app.use(express.json({ limit: '32kb' }));

app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
});


// DATABASE CONNECTION

const pool = mysql.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_DATABASE,
    connectionLimit: 10,
    waitForConnections: true
});


// SESSION SETTINGS

app.set('trust proxy', 1);

app.use(session({
    secret: process.env.SESSION_SECRET || randomBytes(32).toString('hex'),
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production'
    }
}));


// HOME PAGE

app.get('/', isUserAuthenticated, (req, res) => {
    res.render('home.ejs', {
        username: req.session.username
    });
});

// Login routes

app.get('/login', (req, res) => {
    res.render('login.ejs');
});

app.post('/login', async (req, res) => {

    let username = typeof req.body?.username === 'string'
        ? req.body.username.trim() : '';

    let password = typeof req.body?.password === 'string'
        ? req.body.password : '';

    // Validate login fields
    if (!username || !password || Buffer.byteLength(password, 'utf8') > 72) {
        return res.render('login.ejs', {
            error: 'Invalid username or password'
        });
    }

    try {

        let query = 'SELECT * FROM Account_Information WHERE `User Name` = ?';

        let [rows] = await pool.query(query, [username]);

        if (rows.length === 0 || !await bcrypt.compare(password, rows[0].Password)) {

            return res.render('login.ejs', {
                error: 'Invalid username or password'
            });
        }

        // Generate a new session after successful login
        await new Promise((resolve, reject) => {
            req.session.regenerate(err => err ? reject(err) : resolve());
        });

        req.session.authenticated = true;
        req.session.userID = rows[0]['User Id'];
        req.session.username = rows[0]['User Name'];

        // Save session before redirecting
        await new Promise((resolve, reject) => {
            req.session.save(err => err ? reject(err) : resolve());
        });

        res.redirect('/');

    } catch (err) {

        console.error('Login error:', err.code || err.message);

        res.status(500).render('login.ejs', {
            error: 'Unable to log in'
        });
    }
});

// New user routes

app.get('/newUser', (req, res) => {
    res.render('newUser.ejs');
});

app.post('/createUser', async (req, res) => {

    let username = typeof req.body?.username === 'string'
        ? req.body.username.trim() : '';

    let password = typeof req.body?.password === 'string'
        ? req.body.password : '';

    let confirmPassword = typeof req.body?.confirmPassword === 'string'
        ? req.body.confirmPassword : '';

    // Check for empty fields
    if (!username || !password.trim() || !confirmPassword.trim()) {

        return res.render('newUser.ejs', {
            error: 'All fields are required'
        });
    }
    // Validate username length

    if ([...username].length > 100) {
        return res.status(400).render('newUser.ejs', {
            error: 'Username cannot exceed 100 characters'
        });
    }
    // Check maximum bcrypt password length
    if (Buffer.byteLength(password, 'utf8') > 72) {

        return res.render('newUser.ejs', {
            error: 'Password is too long (maximum 72 bytes)'
        });
    }

    // Check if passwords match
    if (password !== confirmPassword) {

        return res.render('newUser.ejs', {
            error: 'Passwords do not match'
        });
    }

    try {

        let createUserSql = 'INSERT INTO Account_Information (`User Name`, Password) VALUES (?, ?)';

        let hashedPassword = await bcrypt.hash(password, 10);
        let params = [username, hashedPassword];

        await pool.query(createUserSql, params);

        res.redirect('/login');



        // Recipe routes
    } catch (err) {

        // Check for duplicate usernames
        if (err.code === 'ER_DUP_ENTRY') {

            return res.render('newUser.ejs', {
                error: 'Username already exists'
            });
        }

        console.error(err.code || err.message);

        res.status(500).render('newUser.ejs', {
            error: 'Unable to create account'
        });
    }
});

app.get('/updateUser', isUserAuthenticated, (req, res) => {
    res.render('updateUser.ejs', {
        username: req.session.username
    });
});

app.post('/updateProfileInfo', isUserAuthenticated, async (req, res) => {
    const username = typeof req.body?.username === 'string' ?
        req.body.username.trim() : '';

    const currentPassword = typeof req.body?.currentPassword === 'string' ?
        req.body.currentPassword : '';

    const newPassword = typeof req.body?.newPassword === 'string' ?
        req.body.newPassword : '';

    const confirmNewPassword = typeof req.body?.confirmNewPassword === 'string' ?
        req.body.confirmNewPassword : '';

    const userId = req.session.userID;

    let encryptedDatabasePassword;

    try {
        let query = 'SELECT Password FROM Account_Information WHERE `User Id` = ?';
        let [rows] = await pool.query(query, [userId]);
        encryptedDatabasePassword = rows[0].Password;
    } catch (err) {
        console.error(err.code || err.message);
        return res.status(500).render('updateUser.ejs', {
            username: req.session.username,
            error: 'Unable to find user password in database'
        });
    }

    // Check if username or current password are empty
    if (!username || !currentPassword) {

        return res.render('updateUser.ejs', {
            username: req.session.username,
            error: 'Username and current password are required'
        });
    }

    // Check maximum bcrypt password length
    if (Buffer.byteLength(newPassword, 'utf8') > 72) {

        return res.render('updateUser.ejs', {
            username: req.session.username,
            error: 'New password is too long (maximum 72 bytes)'
        });
    }

    // Check if passwords match
    if (newPassword !== confirmNewPassword) {

        return res.render('updateUser.ejs', {
            username: req.session.username,
            error: 'New passwords do not match'
        });
    }

    // Check if only one of the new password fields is filled
    if ((newPassword && !confirmNewPassword) || (!newPassword && confirmNewPassword)) {
        return res.render('updateUser.ejs', {
            username: req.session.username,
            error: 'Both new newPassword and confirmNewPassword fields must be filled if changing password'
        });
    }

    // Verify current password
    if (await bcrypt.compare(currentPassword, encryptedDatabasePassword)) {

        // If only changing the username
        if (!newPassword && !confirmNewPassword) {

            try {
                let updateUsernameSql = 'UPDATE Account_Information SET `User Name` = ? WHERE `User Id` = ?';
                let params = [username, userId];

                await pool.query(updateUsernameSql, params);

                res.redirect('/logout');
            } catch (err) {

                // Check for duplicate usernames
                if (err.code === 'ER_DUP_ENTRY') {

                    return res.render('updateUser.ejs', {
                        username: req.session.username,
                        error: 'Username already exists'
                    });
                }

                console.error(err.code || err.message);

                res.status(500).render('updateUser.ejs', {
                    username: req.session.username,
                    error: 'Unable to update profile'
                });

            }

        } else {

            try {
                let updateProfileSql = 'UPDATE Account_Information SET `User Name` = ?, Password = ? WHERE `User Id` = ?';
                let hashedNewPassword = await bcrypt.hash(newPassword, 10);
                let params = [username, hashedNewPassword, userId];

                await pool.query(updateProfileSql, params);

                res.redirect('/logout');
            } catch (err) {

                // Check for duplicate usernames
                if (err.code === 'ER_DUP_ENTRY') {
                    return res.render('updateUser.ejs', {
                        username: req.session.username,
                        error: 'Username already exists'
                    });
                }

                console.error(err.code || err.message);

                res.status(500).render('updateUser.ejs', {
                    username: req.session.username,
                    error: 'Unable to update profile'
                });

            }

        }

    } else {
        return res.render('updateUser.ejs', {
            username: req.session.username,
            error: 'Current password is incorrect'
        });
    }

});


// DATABASE RECIPE LIST

app.get('/recipeList', isUserAuthenticated, async (req, res) => {

    try {

        // Gets recipes from database
        const [rows] = await pool.query('SELECT * FROM Recipes');

        // Gets the categories from the API
        const { meals: categories } = await fetchMeals('list.php', { c: 'list' });

        // Gets all recipes from the API for each category
        const results = await Promise.all(categories.map(category => fetchMeals('filter.php', { c: category.strCategory })));

        // Turns the results into a single array of recipes
        const mealDbRecipes = results.flatMap(result => result.meals);

        res.render('recipe.ejs', {
            databaseRecipes: rows,
            apiRecipes: mealDbRecipes
        });

    } catch (err) {

        console.error('Recipe list error:', err.code || err.message);

        res.status(500).send('Unable to retrieve database recipes');
    }
});

app.get('/recipeDetails/:id', isUserAuthenticated, async (req, res) => {
    const { id } = req.params;
    const source = req.query.source ?? 'local';

    // /^[1-9]\d*$/ checks if the id is a positive integer and does not start with 0
    if (!/^[1-9]\d*$/.test(id) || !['local', 'mealdb'].includes(source)) {
        return res.status(400).send('Invalid recipe ID or source');
    }

    const isLocal = source === 'local';
    const recipeUrl = isLocal ? `/api/local-recipes/${id}` : `/api/recipes/${id}`;

    res.render('recipeDetails.ejs', { recipeUrl, isLocal });
});

app.get('/newRecipe', isUserAuthenticated, (req, res) => {
    res.render('newRecipe.ejs');
});


// GET CURRENT LOGGED-IN USER

app.get('/api/me', isUserAuthenticated, (req, res) => {

    res.json({
        username: req.session.username,
        userID: req.session.userID ?? null
    });
});

// UPDATE CURRENT USER ACCOUNT

app.put('/api/me', isUserAuthenticated, async (req, res) => {

    let username = req.body?.username;
    let currentPassword = req.body?.currentPassword;
    let newPassword = req.body?.newPassword ?? '';

    if (
        typeof username !== 'string' ||
        !username.trim() ||
        typeof currentPassword !== 'string' ||
        !currentPassword ||
        typeof newPassword !== 'string' ||
        Buffer.byteLength(currentPassword, 'utf8') > 72 ||
        Buffer.byteLength(newPassword, 'utf8') > 72
    ) {
        return res.status(400).json({
            error: 'Invalid account information'
        });
    }

    username = username.trim();
    if ([...username].length > 100) {
        return res.status(400).json({
            error: 'Username cannot exceed 100 characters'
        });
    }
    try {

        let [rows] = await pool.query(
            'SELECT * FROM Account_Information WHERE `User Id` = ?',
            [req.session.userID]
        );

        if (!rows.length) {
            return res.status(404).json({
                error: 'Account not found'
            });
        }

        let validPassword = await bcrypt.compare(
            currentPassword,
            rows[0].Password
        );

        if (!validPassword) {
            return res.status(403).json({
                error: 'Current password is incorrect'
            });
        }

        let hashedPassword = rows[0].Password;

        if (newPassword) {
            hashedPassword = await bcrypt.hash(newPassword, 10);
        }

        await pool.query(
            'UPDATE Account_Information SET `User Name` = ?, Password = ? WHERE `User Id` = ?',
            [username, hashedPassword, req.session.userID]
        );

        req.session.username = username;

        res.json({
            successful: true,
            username: username
        });

    } catch (err) {

        if (err.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                error: 'Username already exists'
            });
        }

        console.error('Account update error:', err.message);

        res.status(500).json({
            error: 'Unable to update account'
        });
    }
});
// SEARCH RECIPES STORED IN OUR DATABASE

app.get('/api/local-recipes', isUserAuthenticated, async (req, res) => {

    let search = req.query.search ?? '';

    if (typeof search !== 'string' || search.length > 200) {

        return res.status(400).json({
            error: 'Invalid search'
        });
    }

    try {

        let query = `
            SELECT
    \`Recipe Id\` AS id,
    \`Recipe Name\` AS name,
    \`Recipe Category\` AS category,
    \`Image URL\` AS image
            FROM Recipes
            WHERE LOCATE(?, \`Recipe Name\`) > 0
            ORDER BY \`Recipe Name\`
            LIMIT 100
        `;

        let [rows] = await pool.query(query, [search.trim()]);

        res.json(rows);

    } catch (err) {

        console.error('Local recipe search error:', err.code || err.message);

        res.status(500).json({
            error: 'Unable to retrieve database recipes'
        });
    }
});
// CREATE CUSTOM RECIPE WITH INGREDIENTS

app.post('/api/local-recipes', isUserAuthenticated, async (req, res) => {

    try {

        let result = await createRecipeWithIngredients(
            pool,
            req.session.userID,
            req.body
        );

        res.status(201).json({
            successful: true,
            recipeId: result.recipeId,
            ingredientCount: result.ingredientCount
        });

    } catch (err) {

        if (err instanceof RecipeInputError) {

            return res.status(400).json({
                error: err.message
            });
        }

        console.error('Recipe creation error:', err.message);

        res.status(500).json({
            error: 'Unable to create recipe'
        });
    }
});
//adding recipe to fav's
app.post('/api/favorites', isUserAuthenticated, async (req, res) => {
    let userID = req.session.userID;
    let recipeId = Number(req.body?.recipeId);
    let rating = req.body?.rating;

    if (
        !Number.isInteger(recipeId) ||
        recipeId <= 0 ||
        recipeId > 2147483647 ||
        !/^\d+$/.test(String(req.body?.recipeId))
    ) {
        return res.status(400).json({
            successful: false,
            error: 'Invalid recipe ID'
        });
    }

    if (rating !== undefined && (!Number.isInteger(rating) || rating < 1 || rating > 5)) {
        return res.status(400).json({
            successful: false,
            error: 'Rating has to be an integer between 1 and 5'
        });
    }

    try {
        // Updating the user's rating when submitted
        if (rating !== undefined) {
            let [result] = await pool.query(
                'UPDATE `Favorites & Rated` SET rating = ? WHERE `User Id` = ? AND `Recipe Id` = ?',
                [rating, userID, recipeId]
            );

            if (result.affectedRows === 0) {
                return res.status(404).json({
                    successful: false,
                    error: 'Favorite not found'
                });
            }

            return res.json({
                successful: true,
                favorited: true,
                rating
            });
        }
    } catch (err) {
        console.error(err.message);
        res.status(500).json({ successful: false });
    }

    try {
        let [recipes] = await pool.query(
            'SELECT `Recipe Id` FROM Recipes WHERE `Recipe Id` = ?',
            [recipeId]
        );

        if (recipes.length === 0) {
            return res.status(404).json({
                successful: false,
                error: 'Recipe not found'
            });
        }
        let [existing] = await pool.query(
            'SELECT * FROM `Favorites & Rated` WHERE `User Id` = ? AND `Recipe Id` = ?',
            [userID, recipeId]
        );

        if (existing.length > 0) {
            return res.json({
                successful: true,
                favorited: true
            });
        }

        let sql = `
            INSERT INTO \`Favorites & Rated\`
            (\`User Id\`, \`Recipe Id\`, rating)
            VALUES (?, ?, 0)
        `;

        await pool.query(sql, [userID, recipeId]);

        res.json({
            successful: true,
            favorited: true
        });

    } catch (err) {
        console.error(err.message);
        res.status(500).json({ successful: false });
    }

});
//removing recipe from fav's
app.delete('/api/favorites/:id', isUserAuthenticated, async (req, res) => {
    let userID = req.session.userID;
    let recipeId = Number(req.params.id);

    if (
        !Number.isInteger(recipeId) ||
        recipeId <= 0 ||
        recipeId > 2147483647 ||
        !/^\d+$/.test(req.params.id)
    ) {
        return res.status(400).json({
            successful: false,
            error: 'Invalid recipe ID'
        });
    }

    try {
        let sql = `
            DELETE FROM \`Favorites & Rated\`
            WHERE \`User Id\` = ? AND \`Recipe Id\` = ?
        `;
        await pool.query(sql, [userID, recipeId]);

        res.json({
            successful: true,
            favorited: false
        });
    } catch (err) {
        console.error(err.message);
        res.status(500).json({ successful: false });
    }

});

// RETRIEVE FAVORITES WITH OPTIONAL FILTERS

app.get('/api/favorites', isUserAuthenticated, async (req, res) => {

    try {

        let rows = await getFavorites(
            pool,
            req.session.userID,
            {
                name: req.query.name,
                category: req.query.category
            }
        );

        res.json(rows);

    } catch (err) {

        if (err instanceof RecipeInputError) {

            return res.status(400).json({
                error: err.message
            });
        }

        console.error('Favorites error:', err.message);

        res.status(500).json({
            error: 'Unable to retrieve favorites'
        });
    }
});
// RETRIEVE INGREDIENTS FOR A LOCAL RECIPE

app.get('/api/local-recipes/:id/ingredients', isUserAuthenticated, async (req, res) => {

    try {

        let rows = await getRecipeIngredients(
            pool,
            req.params.id
        );

        res.json(rows);

    } catch (err) {

        if (err instanceof RecipeInputError) {
            return res.status(400).json({
                error: err.message
            });
        }

        console.error('Recipe ingredients error:', err.message);

        res.status(500).json({
            error: 'Unable to retrieve recipe ingredients'
        });
    }
});
// RETRIEVE RECIPE FOR EDITING

app.get('/api/local-recipes/:id/edit', isUserAuthenticated, async (req, res) => {

    try {

        let recipe = await getRecipeForEdit(
            pool,
            req.params.id,
            req.session.userID
        );

        if (!recipe) {
            return res.status(404).json({
                error: 'Recipe not found or not owned by you'
            });
        }

        res.json(recipe);

    } catch (err) {

        if (err instanceof RecipeInputError) {
            return res.status(400).json({
                error: err.message
            });
        }

        console.error('Recipe edit error:', err.message);

        res.status(500).json({
            error: 'Unable to retrieve recipe'
        });
    }
});


// UPDATE AN EXISTING RECIPE

app.put('/api/local-recipes/:id', isUserAuthenticated, async (req, res) => {

    try {

        let recipe = await updateRecipe(
            pool,
            req.params.id,
            req.session.userID,
            req.body
        );

        if (!recipe) {
            return res.status(404).json({
                error: 'Recipe not found or not owned by you'
            });
        }

        res.json({
            successful: true,
            recipe: recipe
        });

    } catch (err) {

        if (err instanceof RecipeInputError) {
            return res.status(400).json({
                error: err.message
            });
        }

        console.error('Recipe update error:', err.message);

        res.status(500).json({
            error: 'Unable to update recipe'
        });
    }
});
// GET FULL LOCAL RECIPE DETAILS

app.get('/api/local-recipes/:id', isUserAuthenticated, async (req, res) => {

    try {

        let id = Number(req.params.id);

        if (!Number.isSafeInteger(id) || id <= 0) {
            return res.status(400).json({
                error: 'Invalid recipe ID'
            });
        }

        let [rows] = await pool.query(
            'SELECT * FROM Recipes WHERE `Recipe Id` = ?',
            [id]
        );

        if (rows.length === 0) {
            return res.status(404).json({
                error: 'Recipe not found'
            });
        }

        let recipe = rows[0];

        let ingredients = await getRecipeIngredients(pool, id);

        res.json({
            id: recipe['Recipe Id'],
            name: recipe['Recipe Name'],
            category: recipe['Recipe Category'],
            image: recipe['Image URL'],
            instructions: recipe['Instructions'],
            ingredients: ingredients.map(item => ({
                name: item['Ingredient Name'],
                measure: item['Quantity']
            })),
            canEdit: Number(recipe['User Id']) === Number(req.session.userID)
        });

    } catch (err) {

        console.error('Recipe details error:', err.message);

        res.status(500).json({
            error: 'Unable to retrieve recipe details'
        });
    }
});
// INDEPENDENT BACKEND TESTING PAGE

app.get('/backend-test', isUserAuthenticated, (req, res) => {

    res.sendFile(
        fileURLToPath(new URL('./backend-test.html', import.meta.url))
    );
});


// EXTERNAL API HELPER

async function fetchMeals(endpoint, params = {}) {

    let url = new URL(
        `https://www.themealdb.com/api/json/v1/1/${endpoint}`
    );

    url.search = new URLSearchParams(params).toString();

    let response = await fetch(url, {
        signal: AbortSignal.timeout(10000)
    });

    if (!response.ok) {

        throw new Error(`TheMealDB returned ${response.status}`);
    }

    let data = await response.json();

    // Verify the external API returned the expected data
    if (
        !data ||
        !Object.hasOwn(data, 'meals') ||
        (data.meals !== null && !Array.isArray(data.meals))
    ) {
        throw new Error('Unexpected TheMealDB response');
    }

    return data;
}


// EXTERNAL API ERROR HANDLING

function apiError(res, err) {

    console.error('TheMealDB error:', err.message);

    res.status(502).json({
        error: 'Unable to retrieve recipes from TheMealDB'
    });
}


// FORMAT BASIC RECIPE INFORMATION

function formatSummary(meal) {

    return {
        id: meal.idMeal,
        name: meal.strMeal,
        image: meal.strMealThumb
    };
}


// FORMAT FULL RECIPE INFORMATION

function formatRecipe(meal) {

    let ingredients = [];

    for (let i = 1; i <= 20; i++) {

        let ingredient = meal[`strIngredient${i}`];
        let measure = meal[`strMeasure${i}`];

        if (ingredient && ingredient.trim()) {

            ingredients.push({
                name: ingredient.trim(),
                measure: measure ? measure.trim() : ''
            });
        }
    }

    return {
        id: meal.idMeal,
        name: meal.strMeal,
        category: meal.strCategory,
        area: meal.strArea,
        image: meal.strMealThumb,
        instructions: meal.strInstructions,
        ingredients: ingredients
    };
}


// SEARCH EXTERNAL RECIPES BY NAME

app.get('/api/recipes', isUserAuthenticated, async (req, res) => {

    let search = req.query.search ?? '';

    if (typeof search !== 'string' || search.length > 200) {

        return res.status(400).json({
            error: 'Invalid search'
        });
    }

    try {

        let data = await fetchMeals('search.php', {
            s: search.trim()
        });

        let recipes = (data.meals || []).map(formatRecipe);

        res.json(recipes);

    } catch (err) {

        apiError(res, err);
    }
});


// REUSABLE RECIPE FILTER FUNCTION

async function filterRecipes(req, res, queryName, apiParam) {

    let value = req.query[queryName];

    if (
        typeof value !== 'string' ||
        !value.trim() ||
        value.length > 200
    ) {

        return res.status(400).json({
            error: `${queryName[0].toUpperCase()}${queryName.slice(1)} is required`
        });
    }

    try {

        value = value.trim();

        // Format ingredients containing spaces
        if (queryName === 'ingredient') {

            value = value.replace(/\s+/g, '_');
        }

        let data = await fetchMeals('filter.php', {
            [apiParam]: value
        });

        let recipes = (data.meals || []).map(formatSummary);

        res.json(recipes);

    } catch (err) {

        apiError(res, err);
    }
}


// FILTER BY CATEGORY

app.get('/api/recipes/category', isUserAuthenticated, (req, res) => {

    return filterRecipes(req, res, 'category', 'c');
});


// FILTER BY INGREDIENT

app.get('/api/recipes/ingredient', isUserAuthenticated, (req, res) => {

    return filterRecipes(req, res, 'ingredient', 'i');
});


// FILTER BY COUNTRY OR REGION

app.get('/api/recipes/area', isUserAuthenticated, (req, res) => {

    return filterRecipes(req, res, 'area', 'a');
});


// GET AVAILABLE CATEGORIES

app.get('/api/categories', isUserAuthenticated, async (req, res) => {

    try {

        let data = await fetchMeals('list.php', {
            c: 'list'
        });

        let categories = (data.meals || []).map(meal => meal.strCategory);

        res.json(categories);

    } catch (err) {

        apiError(res, err);
    }
});


// GET AVAILABLE INGREDIENTS

app.get('/api/ingredients', isUserAuthenticated, async (req, res) => {

    try {

        let data = await fetchMeals('list.php', {
            i: 'list'
        });

        let ingredients = (data.meals || []).map(meal => meal.strIngredient);

        res.json(ingredients);

    } catch (err) {

        apiError(res, err);
    }
});


// GET AVAILABLE COUNTRIES OR REGIONS

app.get('/api/areas', isUserAuthenticated, async (req, res) => {

    try {

        let data = await fetchMeals('list.php', {
            a: 'list'
        });

        let areas = (data.meals || []).map(meal => meal.strArea);

        res.json(areas);

    } catch (err) {

        apiError(res, err);
    }
});


// GET RANDOM RECIPE

app.get('/api/recipes/random', isUserAuthenticated, async (req, res) => {

    try {

        let data = await fetchMeals('random.php');

        if (!data.meals?.length) {

            return res.status(404).json({
                error: 'Recipe not found'
            });
        }

        res.json(formatRecipe(data.meals[0]));

    } catch (err) {

        apiError(res, err);
    }
});


// GET INDIVIDUAL RECIPE BY ID
// Keep below all other recipe API routes

app.get('/api/recipes/:id', isUserAuthenticated, async (req, res) => {

    let id = req.params.id;

    if (!/^\d+$/.test(id)) {

        return res.status(400).json({
            error: 'Invalid recipe ID'
        });
    }

    try {

        let data = await fetchMeals('lookup.php', {
            i: id
        });

        if (!data.meals?.length) {

            return res.status(404).json({
                error: 'Recipe not found'
            });
        }

        res.json(formatRecipe(data.meals[0]));

    } catch (err) {

        apiError(res, err);
    }
});


// LOGOUT

app.get('/logout', isUserAuthenticated, (req, res) => {

    req.session.destroy(err => {

        if (err) {

            return res.status(500).send('Unable to log out');
        }

        res.clearCookie('connect.sid');

        res.redirect('/login');
    });
});


// HANDLE INVALID API ROUTES

app.use('/api', (req, res) => {

    res.status(404).json({
        error: 'API endpoint not found'
    });
});


// AUTHENTICATION MIDDLEWARE

function isUserAuthenticated(req, res, next) {

    if (req.session.authenticated) {

        next();

    } else if (req.path.startsWith('/api/')) {

        res.status(401).json({
            error: 'Login required'
        });

    } else {

        res.redirect('/login');
    }
}


// START SERVER

app.listen(3000, () => {

    console.log('Express server running');
});
