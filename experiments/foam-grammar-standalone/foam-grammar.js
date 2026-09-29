/**
 * Standalone loader for FOAM's grammar library (foam.parse) plus the minimal
 * slice of foam/lang it depends on. Runs under Bun and Node.
 *
 *   const foam = require('./foam-grammar.js');
 *
 * FOAM files are classic scripts: they rely on sloppy mode (implicit globals)
 * and write to globalThis.foam. Bun treats a plain .js file with no CommonJS
 * markers as a strict ES module, which breaks them. So each file is run with
 * vm.runInThisContext, the same way a browser <script> tag would run it.
 */

const fs   = require('fs');
const path = require('path');
const vm   = require('vm');

const FOAM_SRC = process.env.FOAM_SRC ||
  path.resolve(__dirname, '../../foam3/src');

function installFoamStub() {
  // The subset of foam.js bootstrap state the core files expect.
  globalThis.foam = {
    isServer: true,
    flags: { js: true, node: true, debug: false, dev: false, java: false, swift: false, web: false },
    FILES: [], CUR_FILES: [], stages: {}, defaultStage: 0,
    POM() {}, require() {}, loadJSLibs() {},
    checkFlags() { return true; },
    loaded: {}, seen() { return false; },
    core: {},
    util: {
      path(root, p, opt_ensure) {
        const a = p.split('.');
        for ( let i = 0 ; i < a.length ; i++ ) {
          let next = root[a[i]];
          if ( next === undefined ) {
            if ( ! opt_ensure ) return;
            next = root[a[i]] = {};
          }
          root = next;
        }
        return root;
      }
    },
    locale: 'en',
    language: 'en',
    next$UID: (() => { let id = 1; return () => id++; })(),
    SCRIPT(m) { m.code(); },
    assert: console.assert.bind(console)
  };
}

function fileList() {
  return fs.readFileSync(path.join(__dirname, 'files.txt'), 'utf8')
    .split('\n').map(s => s.trim()).filter(s => s && ! s.startsWith('#'));
}

function load() {
  if ( globalThis.foam && globalThis.foam.parse && globalThis.foam.parse.Grammar ) {
    return globalThis.foam;
  }

  // FOAM_GRAMMAR_BUNDLE: unset = dist bundle if built, '0' = load from source,
  // anything else = path to a bundle file (e.g. dist/foam-grammar.min.js).
  const env    = process.env.FOAM_GRAMMAR_BUNDLE;
  const bundle = env && env !== '0'
    ? path.resolve(env)
    : path.join(__dirname, 'dist', 'foam-grammar.bundle.js');
  if ( env !== '0' && fs.existsSync(bundle) ) {
    installFoamStub();
    vm.runInThisContext(fs.readFileSync(bundle, 'utf8'), { filename: bundle });
    return globalThis.foam;
  }

  installFoamStub();
  for ( const f of fileList() ) {
    const file = path.join(FOAM_SRC, f + '.js');
    vm.runInThisContext(fs.readFileSync(file, 'utf8'), { filename: file });
  }
  return globalThis.foam;
}

module.exports = load();
module.exports.fileList = fileList;
module.exports.FOAM_SRC = FOAM_SRC;
