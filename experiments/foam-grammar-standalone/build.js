/**
 * Concatenates the grammar slice into dist/foam-grammar.bundle.js and a
 * minified copy, dist/foam-grammar.min.js. Identifier mangling is deliberately off: FOAM
 * reads function source at runtime (argument and method names), so a
 * mangling minifier (bun build --minify, esbuild, terser) breaks it.
 *
 *   bun build.js
 */

const fs   = require('fs');
const path = require('path');
const zlib = require('zlib');

const FOAM_SRC = process.env.FOAM_SRC || path.resolve(__dirname, '../../foam3/src');
const files = fs.readFileSync(path.join(__dirname, 'files.txt'), 'utf8')
  .split('\n').map(s => s.trim()).filter(s => s && ! s.startsWith('#'));

const src = files.map(f =>
  `// ---- ${f}.js ----\n` + fs.readFileSync(path.join(FOAM_SRC, f + '.js'), 'utf8')
).join('\n;\n');

// Minify with the same uglify-js settings FOAM's own JSMaker uses:
// no compress, no mangle. Only whitespace and comments go.
const uglify = require(path.resolve(FOAM_SRC, '../node_modules/uglify-js'));
const min = uglify.minify({ 'foam-grammar.js': src }, {
  compress: false, mangle: false, module: false, output: { semicolons: false }
});
if ( min.error ) throw min.error;

const out = path.join(__dirname, 'dist');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'foam-grammar.bundle.js'), src);
fs.writeFileSync(path.join(out, 'foam-grammar.min.js'),    min.code);

for ( const name of ['foam-grammar.bundle.js', 'foam-grammar.min.js'] ) {
  const buf = fs.readFileSync(path.join(out, name));
  const gz  = zlib.gzipSync(buf, { level: 9 }).length;
  console.log(`${name.padEnd(26)} ${(buf.length / 1024).toFixed(1).padStart(6)} KB  gzip ${(gz / 1024).toFixed(1).padStart(5)} KB`);
}
console.log(`${files.length} files from ${FOAM_SRC}`);
