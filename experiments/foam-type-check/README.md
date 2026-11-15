# FOAM type-check experiment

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
