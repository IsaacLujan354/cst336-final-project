async function loadMealCategories() {
    const select = document.querySelector('[data-meal-categories]');

    try {
        const response = await fetch('/api/categories');
        
        if (!response.ok) {
            throw new Error('Failed to fetch meal categories');
        }

        const categories = await response.json();

        for (const category of categories) {
            select.add(new Option(category, category));
        }
    } catch (error) {
        console.error(error);
        select.options[0].textContent = 'Unable to load categories';
    }
}

loadMealCategories();