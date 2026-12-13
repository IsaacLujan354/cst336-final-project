-- Structure only, based on the December 3 schema and checked against the live schema December 10, 2026.
-- Contains no original accounts, recipe records, credentials, or hostnames.
-- Select a disposable database named cst336_sql_test before import.

CREATE TABLE `Account_Information` (
  `User Id` int NOT NULL,
  `User Name` varchar(100) NOT NULL,
  `Password` varchar(100) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `Favorites & Rated` (
  `Favorite Id` int NOT NULL,
  `User Id` int NOT NULL,
  `Recipe Id` int NOT NULL,
  `rating` int NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `Ingredients` (
  `Ingredient Id` int NOT NULL,
  `Ingredient Name` varchar(150) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `Recipes` (
  `Recipe Id` int NOT NULL,
  `Recipe Name` varchar(200) NOT NULL,
  `Recipe Category` varchar(200) NOT NULL,
  `Image URL` varchar(500) DEFAULT NULL,
  `Instructions` text NOT NULL,
  `User Id` int DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `Recipe_Ingredients` (
  `Recipe Id` int NOT NULL,
  `Ingredient Id` int NOT NULL,
  `Quantity` varchar(100) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

ALTER TABLE `Account_Information`
  ADD PRIMARY KEY (`User Id`),
  ADD UNIQUE KEY `User Name` (`User Name`);

ALTER TABLE `Favorites & Rated`
  ADD PRIMARY KEY (`Favorite Id`),
  ADD KEY `fk_favorites_user` (`User Id`),
  ADD KEY `fk_favorites_recipe` (`Recipe Id`);

ALTER TABLE `Ingredients`
  ADD PRIMARY KEY (`Ingredient Id`),
  ADD UNIQUE KEY `Ingredient Name` (`Ingredient Name`);

ALTER TABLE `Recipes`
  ADD PRIMARY KEY (`Recipe Id`),
  ADD KEY `User` (`User Id`);

ALTER TABLE `Recipe_Ingredients`
  ADD PRIMARY KEY (`Recipe Id`,`Ingredient Id`),
  ADD KEY `fk_recipe_ingredients_ingredient` (`Ingredient Id`);

ALTER TABLE `Account_Information`
  MODIFY `User Id` int NOT NULL AUTO_INCREMENT;

ALTER TABLE `Favorites & Rated`
  MODIFY `Favorite Id` int NOT NULL AUTO_INCREMENT;

ALTER TABLE `Ingredients`
  MODIFY `Ingredient Id` int NOT NULL AUTO_INCREMENT;

ALTER TABLE `Recipes`
  MODIFY `Recipe Id` int NOT NULL AUTO_INCREMENT;

ALTER TABLE `Favorites & Rated`
  ADD CONSTRAINT `fk_favorites_recipe` FOREIGN KEY (`Recipe Id`) REFERENCES `Recipes` (`Recipe Id`),
  ADD CONSTRAINT `fk_favorites_user` FOREIGN KEY (`User Id`) REFERENCES `Account_Information` (`User Id`);

ALTER TABLE `Recipes`
  ADD CONSTRAINT `fk_recipes_user` FOREIGN KEY (`User Id`) REFERENCES `Account_Information` (`User Id`);

ALTER TABLE `Recipe_Ingredients`
  ADD CONSTRAINT `fk_recipe_ingredients_ingredient` FOREIGN KEY (`Ingredient Id`) REFERENCES `Ingredients` (`Ingredient Id`),
  ADD CONSTRAINT `fk_recipe_ingredients_recipe` FOREIGN KEY (`Recipe Id`) REFERENCES `Recipes` (`Recipe Id`);
