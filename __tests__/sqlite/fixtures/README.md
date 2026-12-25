# Frozen schema files

Each file is the SQL a fresh install of one release ran (`encodeSchema` of that release's own
`schema.ts`, WatermelonDB 0.28.0), written once and never edited. `schemaUpgradePaths.bun.test.ts`
checks every md5 and starts every upgrade test from these, never from today's code.

| File                           | Schema | From (read-only `git show "<ref>:<path>"`)                                                                                                                                                |
| ------------------------------ | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `schema-v1-2.0.sql`            | 1      | commit `30feea9`, `src/watermelondb/schema.ts`. No tag: the last commit before the bump to 2 (package 2.0, versionCode 2); the file is unchanged since `8be70ad`, where it first appears. |
| `schema-v2-2.4.2.sql`          | 2      | tag `v2.4.2`, `src/watermelondb/schema.ts`                                                                                                                                                |
| `schema-v3-2.6.7.sql`          | 3      | tag `v2.6.7`, `src/watermelondb/schema.ts`                                                                                                                                                |
| `schema-v4-2.7.1.sql`          | 4      | tag `v2.7.1`, `src/watermelondb/schema.ts` + `indexes.ts`                                                                                                                                 |
| `schema-v5-2.8.0.sql`          | 5      | tag `v2.8.0`, `src/data/database/{schema,indexes,v5Tables}.ts`                                                                                                                            |
| `schema-v6-3.0.0.sql`          | 6      | 3.0.0 (`src/data/database/schema.ts` at `c634b6c`). Schema 6 is closed.                                                                                                                   |
| `migration-v5-to-v6-3.0.0.sql` | 5 → 6  | 3.0.0: `encodeMigrationSteps` of the `toVersion: 6` block at `c634b6c`.                                                                                                                   |

Re-derive and compare (writes nothing unless a file is missing and `--write-missing` is given):
`bun references/qa/launch-3.0/A-09/rederive.ts`. `references/` is not in git; the method is the
table above: print the file from the ref, `encodeSchema` it, compare with the fixture below its
three comment lines.

A new schema version adds a new file here, and a new migration block. It never changes one of these.
