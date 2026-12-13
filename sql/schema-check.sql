-- Read-only schema check. Select the Recipe Finder database first.
SELECT DATABASE() AS selected_database, VERSION() AS mysql_version;
SHOW CREATE TABLE `Account_Information`;
SHOW CREATE TABLE `Recipes`;
SHOW CREATE TABLE `Ingredients`;
SHOW CREATE TABLE `Recipe_Ingredients`;
SHOW CREATE TABLE `Favorites & Rated`;
