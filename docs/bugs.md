# Bugs

Bugs found in day-to-day use. Remove an entry once it's fixed; git history is the record.

Each entry: symptom → root cause → affected code → suggested fix.

---

## Fresh clone answers 500 until `data/` exists
- **Symptom**: `npm run dev` on a new clone fails with "Cannot open database because the directory does not exist".
- **Root cause**: nothing creates the data directory before SQLite opens the file.
- **Affected code**: `initDb()` in `src/lib/db/index.ts`.
- **Suggested fix**: `fs.mkdirSync(path.dirname(DB_PATH), { recursive: true })` before `new Database()`.
