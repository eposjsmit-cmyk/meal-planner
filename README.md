# Our Dinners

A shared weekly meal planner for the household, behind a password. Works on phones and computers.

- **Week:** breakfast, lunch and dinner for every day. Tick which of the three to suggest, then one tap fills the week with or without Exodus. Meals chosen by hand stay.
  Swap or move single meals, mark leftovers or eating out, and plan weeks or the whole year ahead.
- **How strict:** Off, Light, Medium or Strict, for every week, just one, or just its breakfasts. Nights off, and own rules per food.
- **Ingredients:** tap any ingredient for alternatives that fit, for one meal or for every meal.
- **Cooking:** short steps for every breakfast, lunch, dinner and smoothie, also without internet, with a button to the full recipe on its own website and room for our own notes.
- **People:** how many to cook for, for every week, one week or one meal. Recipes and the shopping list follow.
- **Shopping:** the week's list by aisle, for that many people, with stand-ins already applied. Something ticked off comes back when more is needed.

## How it's built

Static site, no build step: `index.html`, `app.js` (screens), `logic.js` (rules, picking, shopping),
`store.js` (password, sync), `styles.css`, `sw.js` (keeps the app on the phone), `update.js` (new versions).

- **New versions** reach every phone by themselves. `sw.js` lists a fingerprint of every file; when that list changes,
  phones fetch the new version in the background and switch once all of it is there and nobody is busy.
  The list is written before every commit (`dev/hooks/pre-commit`, switched on by `npm install`). A new file that the
  app needs must be added to `NAMES` in `dev/stamp.mjs`. After pushing, `npm run live` checks the website.

- **Recipes** are in `recipes.bin`, locked with AES-256. The key is not in this repository. The database
  hands it out after the right password.
- **Plans** live in Supabase (the bible-guesser project, `config.js`), in the private schema `meals`.
  Meals are saved as `b/`, `l/` and `d/` plus the date; the full list of keys is at the top of `logic.js`.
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
npm run live   # after pushing: does the website serve the version here, complete?
```

On localhost the site uses an in-memory database that forgets everything when it stops.

After changing recipes, food groups or alternatives in the folder above: `python app_data.py`, then
`python lock_recipes.py`, then commit `recipes.bin`.
