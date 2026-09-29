# FOAM grammar, standalone

FOAM's PEG grammar library (`foam.parse`) plus the smallest slice of
`foam/lang` it needs. No POMs, DAOs, views, or server. Runs on Bun and Node.

```bash
bun test.js          # smoke tests (also: node test.js)
bun build.js         # writes dist/foam-grammar.bundle.js and .min.js
bun bench.js         # Node vs Bun benchmark (needs both on PATH)
```

```js
const foam = require('./foam-grammar.js');

const g = foam.parse.Grammar.create({
  symbols: function(seq, sym, plus, range, repeat, chars) {
    return {
      START: seq(sym('num'), repeat(seq(chars('+'), sym('num')))),
      num:   plus(range('0', '9'))
    };
  }
});
g.addActions({
  num:   a => +a.join(''),
  START: a => a[1].reduce((s, [, n]) => s + n, a[0])
});
g.parseString('1+2+39'); // 42
```

## Size

| File | Size | gzip |
|---|---|---|
| `dist/foam-grammar.bundle.js` | 289 KB | 68 KB |
| `dist/foam-grammar.min.js` | 143 KB | 36 KB |

`files.txt` lists the 23 source files, relative to `foam3/src`. The list was
found by removing files one at a time while the tests still passed. A grammar
feature the tests don't cover may need a file added back, such as
`foam/parse/ErrorReportingPStream` for better error positions.

## Node vs Bun

Node 24.12.0 vs Bun 1.2.18 on an Apple M1 Max. Medians in ms, two runs,
results within 5% of each other. Lower is better.

| Measurement | Node | Bun | Winner |
|---|---|---|---|
| Empty process start | 25.5 | 10.7 | Bun 2.4x |
| Cold start: load FOAM, parse, exit | 42.5 | 31.2 | Bun 1.4x |
| FOAM load inside the process | 12.9 | 17.5 | Node 1.4x |
| Grammar setup (2 grammars) | 0.10 | 0.06 | Bun 1.7x |
| Parse 2,000-term arithmetic | 1.00 | 1.39 | Node 1.4x |
| Parse 59 KB JSON with a FOAM grammar | 8.5 | 12.9 | Node 1.5x |
| Same JSON with native `JSON.parse` | 0.13 | 0.13 | Tie |

- **Bun wins short-lived processes.** Its faster boot outweighs everything
  else, so a CLI or lint run that parses a few files finishes sooner.
- **Node wins sustained parsing.** V8 runs FOAM's parser code about 1.5x
  faster than JavaScriptCore once warmed up.
- **Loading FOAM itself is a tie.** Evaluating the bundle takes about 13 ms
  on both. Bun's extra ~4 ms above comes from loading the CommonJS wrapper
  module, not from `vm.runInThisContext`.
- **A FOAM grammar is ~65x slower than native `JSON.parse`.** Expected for a
  combinator parser with no memoization. It is not a Bun-vs-Node issue.

## Gotchas

- **Bun loads plain `.js` files as strict ES modules.** FOAM files are
  classic sloppy-mode scripts, so `require()`ing them directly throws
  `ReferenceError: i is not defined`. The loader runs each one with
  `vm.runInThisContext`, like a browser `<script>` tag.
- **Don't mangle.** FOAM reads function source at runtime to get argument
  and method names. `bun build --minify`, esbuild, and terser break it.
  `build.js` uses FOAM's own uglify settings: no compress, no mangle.
- **It owns `globalThis.foam`** and adds `$UID` to `Object.prototype`.
  Don't load it next to a full FOAM runtime.

Set `FOAM_SRC` to load from a different FOAM checkout. Set
`FOAM_GRAMMAR_BUNDLE=0` to force loading from source even when `dist/` exists,
or to a file path to load a specific bundle.
