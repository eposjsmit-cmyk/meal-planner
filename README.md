# Our Dinners

A shared weekly dinner planner for the household, behind a password. Works on phones and computers.

- **Week:** seven dinners at a glance. One tap suggests a week with or without Exodus, and dinners chosen by hand stay. Swap single nights, move dinners around,
  mark leftovers or eating out, and plan weeks or the whole year ahead.
- **How strict:** Off, Light, Medium or Strict, for every week or just one. Nights off, and own rules per food.
- **Ingredients:** tap any ingredient for alternatives that fit, for one dinner or for every dinner.
- **Cooking:** short steps for every dinner, also without internet, with a button to the full recipe on its own website and room for our own notes.
- **Shopping:** the week's list by aisle, scaled to the number of people, with stand-ins already applied.

## How it's built

Static site, no build step: `index.html`, `app.js` (screens), `logic.js` (rules, picking, shopping),
`store.js` (password, sync), `styles.css`, `sw.js` (opens without signal).

- **Recipes** are in `recipes.bin`, locked with AES-256. The key is not in this repository. The database
  hands it out after the right password.
- **Plans** live in Supabase (the bible-guesser project, `config.js`), in the private schema `meals`.
  The site only calls `public.meals_unlock` and `public.meals_sync` from `supabase/setup.sql`.

Never commit the recipe data, `planner.key` or `supabase-setup.local.sql`. They stay in the folder above this one.

## Setting up the database

`supabase-setup.local.sql` (in the folder above this one, made by `lock_recipes.py`) is `supabase/setup.sql`
with the recipe key filled in.

1. Open it, put the household password in line 4.
2. Paste it all into Supabase > SQL Editor > Run.

Running it again keeps the plans. A different password signs every device out.

## Working on it

```
npm install
npm test       # database checks in PGlite, then the planner's rules on the real recipes
npm run dev    # http://localhost:8790, password: LOCAL_PASSWORD in dev/server.mjs
```

On localhost the site uses an in-memory database that forgets everything when it stops.

After changing recipes, food groups or alternatives in the folder above: `python app_data.py`, then
`python lock_recipes.py`, then commit `recipes.bin`.
