# FOAM grammar, standalone

FOAM's PEG grammar library (`foam.parse`) plus the smallest slice of
`foam/lang` it needs. No POMs, DAOs, views, or server. Runs on Bun and Node.

```bash
bun test.js          # smoke tests (also: node test.js)
bun build.js         # writes dist/foam-grammar.bundle.js and .min.js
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
`FOAM_GRAMMAR_BUNDLE=0` to force loading from source even when `dist/` exists.
