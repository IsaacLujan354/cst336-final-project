# Frontend API

Backend is on `backend-crud`. All `/api` routes use the logged-in session.

Examples below use `api(url, method, body)` as shorthand for a fetch request with a JSON body when needed. Use whatever request helper you already have.

## Search and recipe summary

```js
GET /api/local-recipes?search=Chicken
GET /api/local-recipes/:id
GET /api/recipes?search=Chicken
GET /api/recipes/:id
GET /api/recipes/random
GET /api/recipes/category?category=Chicken
GET /api/recipes/ingredient?ingredient=Chicken
GET /api/recipes/area?area=Italian
GET /api/categories
GET /api/ingredients
GET /api/areas
```

Local search returns `id`, `name`, `category`, `image`. External filter results return `id`, `name`, `image`. Both detail endpoints return `id`, `name`, `category`, `image`, `instructions` and `ingredients` (`{ name, measure }[]`). External details also have `area`; local details have `canEdit`.

Local and TheMealDB IDs are separate. Favorites and editing are local-only.

## Create recipe

```js
await api('/api/local-recipes', 'POST', {
    name: 'Chicken Pasta',
    category: 'Pasta',
    imageUrl: '',
    instructions: 'Cook pasta and chicken.',
    ingredients: [
        { name: 'Pasta', quantity: '200 g' },
        { name: 'Chicken', quantity: '150 g' }
    ]
});
```

Returns `{ successful, recipeId, ingredientCount }` (201). Image URL and quantity are optional; quantity is a string. Images use HTTP/HTTPS URLs. Everything else is required, including at least one ingredient. No duplicate ingredients.

## Favorites

```js
await api('/api/favorites', 'POST', { recipeId: id });
await api(`/api/favorites/${id}`, 'DELETE');
await api('/api/favorites?name=Chicken&category=Pasta');
```

Both filters are optional. GET returns rows with the original DB column names (`Recipe Id`, `Recipe Name`, `Recipe Category`, `Image URL`, `Instructions`, `User Id`, `rating`). POST/DELETE return `{ successful, favorited }`.

## Ingredients and editing

```js
GET /api/local-recipes/:id/ingredients
GET /api/local-recipes/:id/edit
```

Ingredients are also included in the full local recipe response. The separate JOIN endpoint returns rows with `Ingredient Name` and `Quantity` along with recipe and ingredient IDs and recipe name.

Edit GET returns `Recipe Id`, `Recipe Name`, `Recipe Category`, `Image URL`, `Instructions`.

```js
await api(`/api/local-recipes/${id}`, 'PUT', {
    name: 'Updated Chicken Pasta',
    category: 'Chicken',
    imageUrl: '',
    instructions: 'Updated instructions.'
});
```

PUT takes all four fields and returns `{ successful, recipe }`. Editing is owner-only. Ingredients aren't updated by this endpoint.

## Account settings

```js
const user = await api('/api/me'); // { username, userID }

await api('/api/me', 'PUT', {
    username: 'NewUsername',
    currentPassword: currentPassword,
    newPassword: ''
});
```

Returns `{ successful, username }`. Current password is required; blank new password keeps it unchanged. Username max 100 characters, password max 72 UTF-8 bytes.

API errors generally return `{ error }` (400 invalid input, 401 logged out, 403 wrong password, 404 missing/not owned, 409 duplicate username, 500 server error, 502 external API error).

## Rubric stuff

Main things left on the frontend are the two JOIN displays (favorites and ingredients), name/category filters, recipe creation and editing, account settings, and displaying external API data. We also need three input types, POST form validation, 50+ lines of client-side JS, AJAX, header/nav/main/footer, shared partials and custom CSS with at least 15 properties.

Instructor account is already in the shared DB: `admin` / `s3cr3t`.
