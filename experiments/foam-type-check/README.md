# FOAM type check

A type checker for FOAM model code. It uses the TypeScript checker on your plain
`.js` files. It rewrites nothing and needs no change to foam3.

Status: an experiment. Tested on one small app (this repo).

## Use it on your app

What you need:

- Node.
- A FOAM app with foam3 at `<app>/foam3` and a `pom.js` at `<app>/pom.js`.
- No Java, no build, no running server.

Set up:

1. Copy this folder into your app (any place).
2. Run `npm install` in it (this installs TypeScript).
3. Edit `foam-check.config.json`:
   - `app`: the app folder, relative to this folder.
   - `package`: the package prefix the style rules apply to.
   - `sources`: the folders to check, relative to the app folder.
4. Run `node check.js`.

What `node check.js` does (about 5 seconds here):

1. Loads FOAM and your app in Node and writes `app.d.ts`, one file of types for every class.
2. Reports failed FOAM assertions and broken style rules for your package.
3. Runs the TypeScript checker on your sources. Check only.

Exit code 0 means no problems. Exit code 1 means problems, printed.

The four style rules (they are what makes the check useful):

- Every property has a `class`.
- A method that takes arguments uses the object form:
  `{ name: 'f', args: 'String a, Int b', code: function(a, b) { ... } }`.
- An import says its type and has a `key`:
  `{ name: 'notify', key: 'notify', type: 'Function' }`.
- A DAO import says what it holds:
  `{ name: 'recipeDAO', key: 'recipeDAO', type: 'foam.dao.DAO', of: 'com.foamdev.cook.Recipe' }`.

Expect many errors on old code that does not follow the rules. Convert bit by bit.

Not checked: null values, the context, relationship properties, `dynamic(...)`
arguments, listener and action arguments, classes with `refines:` or no package,
Java, CSS, journals.

Run it after each edit in Claude Code: see "Check after each edit" at the end.

The rest of this file is the log of the experiment, oldest first.

# Experiment log

Question: can the TypeScript checker catch FOAM mistakes without rewriting any FOAM code?

Answer: yes, for the 23-file grammar slice.

## How it works

1. `gen-types.js` loads FOAM and asks the live models for every class, property and method.
2. It writes `foam.d.ts` (115 classes).
3. `tsc` reads `foam.d.ts` plus your `.js` files. Check only. It writes nothing.

## Run

    bun install
    node gen-types.js models/Counter.js   # your own model files go here
    ./node_modules/.bin/tsc               # 9 errors, all planted on purpose
    ./node_modules/.bin/tsc -p tsconfig.real.json   # real FOAM source

## Results

- `good.js`: 0 errors.
- `bad.js`: 4 planted mistakes, 4 caught (code that USES a class).
- `models/Counter.js`: 5 planted mistakes, 5 caught (code INSIDE a class body).
- Real FOAM source (6 files in `foam3/src/foam/parse`, 2,259 lines):
  - first run: 72 errors
  - after generator fixes only: 10 errors
  - after `foam-standards.patch` as well: 2 errors

## How `this` gets a type inside a class body

`foam.CLASS` is declared so that `package` + `name` pick the instance type from a
generated map (`$Instances`). Functions in `methods`, `listeners`, `actions` and
property `factory`/`getter`/... get that type as `this`. Unknown class -> `any`.

## FOAM mechanisms are NOT a problem

`installInProto`, `installInClass`, `requires`, `constants`, `implements`, slots:
the checker never reads them. The generator runs FOAM first, then reads the
finished class and prototype. Whatever FOAM installed is in the types.

## foam-standards.patch (NOT applied to foam3)

Four small changes to `src/foam/parse/parse.js`. Apply with `git -C foam3 apply`.

1. Declare the `parser` cache field on `Symbol` (it was set without being declared).
2. Fix two type names in a doc comment (`{Parser}`, `{Msg}`).
3. Stop re-declaring `var ps` / `var str` inside `getLastError`.
4. Replace `with(language) { eval(...) }` with named arguments. NEEDS REVIEW:
   this is the default path for every grammar with a no-argument `symbols` function.

The slice tests pass with the patch on Node and Bun.

## The 2 errors left

- `TrapPStream.js:46` copies `this.report`, but `TrapPStream` has no `report`.
  Looks like a line copied from `ErrorReportingPStream`. Needs a FOAM decision.
- `parse.js` `Grammar` reads `this.grammar`, an optional method a subclass may add.
  Needs a FOAM convention for optional hooks.

## Bugs the checker found in the standalone slice

The slice was missing 6 files that the grammar code uses. Now added (23 -> 29 files):
`Constant`, `Implements`, `JSPStream`, `ErrorReportingPStream`, `TrapPStream`, `InvalidPStream`.
Before this, `Symbol` debug mode and `Grammar.getLastError` could not work in the slice.

## Limits

- A new property is unknown until `gen-types.js` runs again.
- Only property classes with a clear type are typed. The rest are `any`.
- Method arguments and return values are `any`.
- Classes with no `package`, and `refines:` models, get `this: any` (no checking).
- Only tested on the grammar slice, not on full FOAM.

## App-wide run (2026-11-14)

The generator can now load full FOAM plus an app, not only the grammar slice.

```
FOAM_APP=../.. FOAM_DTS_OUT=app.d.ts node gen-types.js   # 3,222 classes, about 1 s
./node_modules/.bin/tsc -p tsconfig.app.json             # the tutorial app
./node_modules/.bin/tsc -p tsconfig.foam3.json           # all of foam3/src
```

`FOAM_APP` is the folder that holds `pom.js` and `foam3/`. `app.d.ts` is git-ignored.

Results:

- Tutorial app (`src/com/foamdev/cook`, 21 files, 2,293 lines): **0 errors**. About 1 s.
- 3 mistakes planted in a copy of `RecipeCreateView3.js`: 3 of 3 caught.
- All of `foam3/src` (3,166 files, about 400,000 lines): **2,134 errors in 471 files**.
  It started at 3,931. Two generator fixes removed 1,797.

What the 2,134 are (not each one verified):

- 821 "cannot find name". 358 of them are grammar names (`sym`, `seq`, `alt`): the `with` problem that `foam-standards.patch` fixes.
- 760 "property does not exist". A mix: `foam.swift` (68, not loaded in Node), members the generator does not see, and some that look like real typos (`masking_key` vs `MASKING_KEY`).
- 81 Node names (`Buffer`, `crypto`). Fixed by adding `@types/node`.
- 65 object literals with the same key twice. These are real: the second value silently wins (`CronSchedule.js:140`).
- 398 of the 2,134 are in demos, tests, Swift, Java or Google code.

Generator changes for this run:

- `FOAM_APP` mode and `FOAM_DTS_OUT`.
- Package names that are reserved words (`foam.core.export`) become `$export`. Code that writes `foam.core.export.X` gets a false alarm.
- Bootstrapped classes (`FObject`, `Property`, `Method`, `Model`) are found by walking the package objects.
- Non-class package members (`foam.util.equals`) are typed `any`.
- A member that reuses a parent's name for another kind of thing is typed `any`.
- Functions in a property or method object that are not in the checked list get `this: any`.

Two files in `foam3/src` end in `.js` but hold Java: `foam/core/auth/GlobalCreateAuthorizer.js` and `foam/core/auth/validators/GlobalCreateAuthorizer.js`. They are excluded in `tsconfig.foam3.json`.

## Step 1: use what FOAM already knows (2026-11-14)

No source or style changes. The generator now also types:

- **`of:` properties** (852): `FObjectProperty`, `Enum`, `FObjectArray` with an `of:` are typed as that class when read. Writing stays `any`, because FOAM adapts what you assign.
- **`requires`** (2,990): `this.Recipe` is the class `com.foamdev.cook.Recipe`, so `this.Recipe.create({...})` is checked and returns a typed object.
- **Method signatures**: the number of arguments comes from the function. Declared argument types and return types are used (about 370 and 350 methods). All arguments are optional. A method that reads `arguments`, or has rest or default arguments, takes any number.
- `Void` is treated as unknown: it is FOAM's default when a method declares no return type.

Results:

- Tutorial app: still **0 errors**.
- 5 new kinds of mistake planted in a copy of `RecipeCreateView3.js`: **5 of 5 caught** (wrong key in `this.RecipeStep.create`, wrong member on an array item, on an enum value, wrong method on a created object, too many arguments). All five were typed `any` before.
- All of `foam3/src`: 2,134 -> **2,471** errors in 556 files. The 337 new ones are not sorted into real bugs and false alarms. The largest new group: `create({...})` given a key that is not a property (FOAM accepts this and sets the key on the object).
- Grammar slice, real source: 10 -> 14 for the same reason (`StringPStream.create({ apply: ... })`).

Still `any`: properties with no `class:`, `Reference`, `Map`, `DAOProperty`, imports, most method arguments and return values.

## Step 2: stricter style rules, tested locally (2026-11-14)

Two rules were tested on a copy of `RecipeCreateView3.js`. The real app is not changed.
The first one-file example had a bug (an import with no `key`), found only by running the app. See the next section.

- **An import says its type:** `{ name: 'recipeDAO', key: 'recipeDAO', type: 'foam.dao.DAO' }`. The `key` is required in this form.
- **A method that takes arguments declares them:** object form with `args: 'com.foamdev.cook.RecipeStep step'`.
  FOAM ignores `/* Type */` comments in the argument list, so the object form is the only way FOAM itself learns the types.

Generator support:

- A typed import is typed on `this`.
- A method that declares types has its **body** checked against the declaration (`$Methods` in the generated file).
- `FOAM_STYLE=<package prefix>` lists rule gaps. Tutorial app: 39 (24 untyped arguments, 15 untyped imports, 0 properties with no class).

Result, 3 mistakes planted (wrong name on an argument, wrong method on an imported DAO, wrong argument type):

- Original file: 0 of 3 caught.
- File that follows the rules: **3 of 3 caught**. 0 false alarms on the whole app copy.

Limits:

- FOAM loaded the changed model and the checker passed. The app was not run in a browser.
- In a class with typed methods, regenerate before checking: a new object-form method is an error until the generated file knows its name.
- All of `foam3/src`: 2,471 -> 2,696, because method bodies are now checked against 415 classes' declarations. Not sorted.

## Step 2 on the whole tutorial app, and a real run (2026-11-14)

Both rules were applied to every file of a scratch copy of the app. The change is `step2-app.patch` (not applied to the real app).

- 16 methods moved to the object form with `args`. 15 imports typed.
- 560 changed lines. Most are method bodies moved 2 spaces right.
- Style report: 36 gaps -> 0. Checker: 0 errors.

The copy was built with `./build.sh -Jdemo -W8095` and used in a browser:

- FOAM loaded it, Java compiled, the server started.
- Create-recipe screen: add step, remove step, save. The save message and the recipe list appeared. No console errors.
- Not tried: the ingredient screens, the unit conversion page, the app's own tests.

What the run taught:

- **An object-form import needs `key`.** `{ name, type }` alone loads, the checker passes, and the import is broken. FOAM only prints a failed assertion. The generator now prints failed assertions for the package in `FOAM_STYLE`.
- The checker caught two mistakes I made while applying the rules: a wrong argument type (`category` is a name, not an enum value) and a mangled import.
- The style report only counts methods written in the class's own file, not ones FOAM generates (relationship getters, client stubs).

## Gaps 2, 3 and 5 (2026-11-14, local test)

Generator only, plus one new rule for gap 2.

- **Gap 2, what a DAO holds.** New rule: a DAO import says `of`:
  `{ name: 'recipeDAO', key: 'recipeDAO', type: 'foam.dao.DAO', of: 'com.foamdev.cook.Recipe' }`.
  It is typed `foam.$DAO<Recipe>`: `find()`, `put()`, `remove()` give a Recipe, `select()` gives a sink whose `array` is `Recipe[]`. A `DAOProperty` with `of:` gets the same.
- **Gap 3, more property kinds.** `Reference` is the id type of the other class, and `name$find` is a promise of that class. `Date`/`DateTime` is a JavaScript Date. `Map` is a map. `DAOProperty` is a DAO.
- **Gap 5, values FOAM passes in.** `expression` arguments get the type of the property they are named after. `preSet`/`postSet` get the property's type for old and new value (`$Props` in the generated file).

Test on a scratch copy of the app (10 DAO imports given `of`):

- Clean copy: 0 errors, 0 failed FOAM assertions.
- 7 planted mistakes: **7 of 7 caught**. The generator from before this section catches 0 of 7.
- Real app: still 0 errors.

Not done: relationship properties (`step.ingredientAmounts.dao`), `dynamic(function(steps) {...})`, listener and action arguments. The copy with `of` was not run in a browser.

## Triage of the errors on foam3/src (Opus subagent, 2026-11-14)

Full report: `triage-report.md`. It covers the 2,696 errors from before the section above.

- New errors since the 2,134 baseline: 574. Real bugs 55 (all opened by hand), false alarms 511 (391 verified, 120 extrapolated), unclear 8.
- All 2,696: small generator change 23.9%, style fixes like `foam-standards.patch` 21.0%, exclude non-production folders 15.2%, `@types/node` 3.2%, `of:` naming the real class 1.4%, real bugs 20.9% (151 exact, 413 estimated), hard 9.7%, could not tell 4.6%.
- Largest single fix: list every method in `$Methods`, not only ones with JS code: 205 false alarms.
- Corrections to this README:
  - FOAM does **not** set unknown `create()` keys on the object. It drops them silently, except `name$` keys, import names, and classes that override `initArgs`.
  - "FOAM mechanisms are not a problem" is too strong. The checker misses: interfaces that list only some members, the `of:` default of FObject, `name$` keys, custom `adapt`, and enum `==` string.

## Gap 1: calls into FOAM itself (2026-11-14, local test)

FOAM's own methods rarely declare a return type, so a builder chain was `any` after the first call. Two local stand-ins, both in the generator, no FOAM change:

- **Inferred:** a method whose every `return` is `return this;` (or `return this.other(...)` where `other` also returns this) is typed as returning `this`. 145 methods, among them `add`, `addClass`, `tag`, `style`, `on`, `attrs`, `call`, `forEach`.
- **Hand-written list (`RETURNS`):** `foam.u2.Element.start` and `.end` return an Element. This stands in for return types declared in FOAM.
- Also: every method name is now in `$Methods`, not only ones with JS code (the largest false-alarm group in the triage).

Results:

- 3 mistakes planted in builder chains: **3 of 3 caught**. Before: 0 of 3.
- Real app: still 0 errors. App check: about 3 s (was about 1 s).
- All of `foam3/src`: 2,804 -> 2,615. The FOAM-wide check became much slower (over a minute, not measured exactly).
- Grammar slice unchanged (9 planted, 14 on real source).

Limit: `end()` is typed as a plain Element, not as the real parent. A view's own method called after `end()` would be a false alarm. None in the tutorial app.

## Check after each edit (Claude Code hook)

`.claude/settings.json` in the app runs `node check.js --hook` after every Edit or Write:

    {
      "hooks": {
        "PostToolUse": [
          {
            "matcher": "Edit|Write",
            "hooks": [
              {
                "type": "command",
                "command": "node \"$CLAUDE_PROJECT_DIR\"/experiments/foam-type-check/check.js --hook",
                "timeout": 60,
                "statusMessage": "FOAM type check"
              }
            ]
          }
        ]
      }
    }

- It only acts on `.js` files inside the `sources` folders. Other files: nothing happens.
- Problems go back to Claude as an error, so Claude fixes them in the same turn.
- Tested: a clean file passes; a wrong method name and an import with no `key`/`of`
  were both reported; it fired live on a real edit.
- Turn off: `/hooks` in Claude Code, or delete the entry in `.claude/settings.json`.
