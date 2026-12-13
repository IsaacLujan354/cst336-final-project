# SQL verification record

**Recorded December 10, 2026, at 8:35 a.m. Pacific.**

## Result

- **29 of 29 live SQL checks passed** on the project's MySQL **8.4.8** database.
- **15 of 15 JavaScript helper tests passed**, with 0 failures and 0 skipped tests.
- All synthetic database rows were rolled back. The final five SQL checks verified both the original row counts and the absence of the specific test IDs.
- No Git commit, push, merge, website integration test, or Canvas submission is established by these results.

## Live schema check

The live database contained five InnoDB tables with 18 columns and five foreign-key relationships. Names, types, lengths, nullability, primary keys, the unique ingredient-name key, and auto-increment columns matched the saved schema. Text columns use `utf8mb4_0900_ai_ci`.

The live `admin` username count was **0**. Its required password was not tested because that account was absent.

## The 29 SQL checks

| No. | Check | Result |
| --- | --- | --- |
| 1 | Reuse an ingredient ID for a case-equivalent name | PASS |
| 2 | Reuse an ingredient ID for an accent-equivalent name | PASS |
| 3 | Save all five supplied recipe values, including the owner | PASS |
| 4 | Save two ingredient links with their own quantities | PASS |
| 5 | Ingredient JOIN returns both expected ingredients | PASS |
| 6 | The ID used for the missing-recipe check is absent | PASS |
| 7 | Ingredient JOIN returns no rows for the missing recipe | PASS |
| 8 | Favorites without filters returns the test owner's two records | PASS |
| 9 | Name filter alone | PASS |
| 10 | Category filter alone | PASS |
| 11 | Both filters together | PASS |
| 12 | Incompatible filters return no rows | PASS |
| 13 | A name with no match returns no rows | PASS |
| 14 | Percent and underscore are literal name characters | PASS |
| 15 | SQL-looking name input remains a bound value | PASS |
| 16 | SQL-looking category input remains a bound value | PASS |
| 17 | The other user sees only their own Favorite | PASS |
| 18 | Update all four recipe fields | PASS |
| 19 | Unchanged edit still identifies the existing owned recipe | PASS |
| 20 | Another user cannot load the recipe for editing | PASS |
| 21 | Another user cannot update the recipe | PASS |
| 22 | Updating the missing recipe leaves no owned record | PASS |
| 23 | Apostrophes and SQL-looking instructions remain ordinary text | PASS |
| 24 | Rollback removes a partial recipe, new ingredient, and link | PASS |
| 25 | Final rollback restores account count and removes test account IDs | PASS |
| 26 | Final rollback restores recipe count and removes test recipe IDs | PASS |
| 27 | Final rollback restores ingredient count and removes test ingredient IDs | PASS |
| 28 | Final rollback restores link count and removes test links | PASS |
| 29 | Final rollback restores Favorites count and removes test Favorites | PASS |

The successful live message was:

```text
CST336 SQL: 29/29 PASS; cleanup=PASS; checks=11111111111111111111111111111
```

The test script uses `PREPARE`/`EXECUTE` with separate parameter values. For SELECT assertions, a prepared count query wraps the original SELECT so the result can be checked without depending on phpMyAdmin's display of prepared-statement result sets. The original seven templates are also prepared to validate them against the live schema.

phpMyAdmin did not reliably show the final result table for this prepared-statement batch. A deliberate final `SIGNAL` exposed the summary **after rollback**. It displayed as MySQL error `1644`; the expected message above is the test report, not a failed application query. The phpMyAdmin parser also labeled `SIGNAL` unrecognized, although MySQL executed it and returned the summary. A different error must not be counted as a pass.

During preparation, phpMyAdmin's built-in rollback checkbox rejected the mixed statement batch. An earlier assertion also hit a collation mismatch when directly comparing a session variable with a table column. The final script uses explicit transactions and applies the table's collation to those assertion comparisons. The seven application SQL templates were unchanged. Cleanup was checked after the interrupted attempt: 2 accounts, 1 recipe, 2 ingredients, 2 ingredient links, 1 Favorite, and zero test-prefixed account/recipe/ingredient rows.

Auto-increment counters can advance during rolled-back inserts. No test records or schema changes were retained.

## JavaScript helper tests

Command:

```bash
node --test tests/recipe-store.test.mjs
```

The 15 tests check parameter order, one-connection transaction handling, rollback after a later failure, duplicate returned ingredient IDs, connection release, invalid input before connection acquisition, Unicode/byte limits, optional null values, owner-scoped reads/updates, and an unchanged edit.

These tests use a simulated mysql2 pool. They verify JavaScript behavior; they are not a live Node-to-MySQL integration test.

## What remains untested or unfinished

The separate `tests/mysql-integration.mjs` runner has not been executed. A local MySQL server could not start because this environment did not allow its socket. This did not block the live SQL checks through phpMyAdmin.

Eddy still needs to call the queries from his backend, and Isaac needs to connect the forms and result screens. The team must test login, recipe creation, both JOIN displays, both filters, and the four-field edit through the website. The required instructor account also needs creation and a login test.

Student review, Git commit/push, teammate review, merging, and final submission remain separate steps. No time-spent or independent-authorship claim is made by this record.

## Version prepared for sharing

The public test script omits the original database-selection statement. Select the intended database manually before running it. The assertions and the seven application SQL templates are unchanged from the verified batch. Personal commit instructions are kept outside the shared code folder.
