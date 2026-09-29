/**
 * Benchmark for the standalone FOAM grammar slice, Bun vs Node.
 *
 *   bun bench.js            # run everything, print a comparison table
 *   bun bench.js --inner    # (internal) one in-process measurement, JSON out
 *
 * Measures, per runtime and per load mode (source files / bundle / min):
 *   - cold start: wall time to spawn the process, load FOAM, parse once, exit
 *   - load:       time inside the process to evaluate the FOAM files
 * and, per runtime, steady-state throughput for:
 *   - grammar setup: Grammar.create + addActions
 *   - calc:     arithmetic expression with 2,000 terms
 *   - json:     ~60 KB JSON document through a FOAM JSON grammar
 */

const { spawnSync } = require('child_process');
const path = require('path');

const HERE = __dirname;
const now  = () => performance.now();

function inner() {
  const t0   = now();
  const foam = require('./foam-grammar.js');
  const load = now() - t0;

  function makeCalc() {
    const g = foam.parse.Grammar.create({
      symbols: function(seq, sym, repeat, chars, plus, range) {
        return {
          START: sym('expr'),
          expr:  seq(sym('term'), repeat(seq(chars('+-'), sym('term')))),
          term:  seq(sym('num'),  repeat(seq(chars('*/'), sym('num')))),
          num:   plus(range('0', '9'))
        };
      }
    });
    g.addActions({
      num:  a => parseInt(a.join('')),
      term: a => a[1].reduce((v, [op, n]) => op == '*' ? v * n : v / n, a[0]),
      expr: a => a[1].reduce((v, [op, n]) => op == '+' ? v + n : v - n, a[0])
    });
    return g;
  }

  function makeJson() {
    const g = foam.parse.Grammar.create({
      symbols: function(seq, seq1, sym, alt, repeat, literal, chars, notChars, plus, optional, range) {
        return {
          START:  seq1(1, sym('ws'), sym('value'), sym('ws')),
          value:  alt(sym('object'), sym('array'), sym('string'), sym('number'),
                      sym('true'), sym('false'), sym('null')),
          object: seq1(2, literal('{'), sym('ws'),
                    repeat(sym('member'), seq(sym('ws'), literal(','), sym('ws'))),
                    sym('ws'), literal('}')),
          member: seq(sym('string'), sym('ws'), literal(':'), sym('ws'), sym('value')),
          array:  seq1(2, literal('['), sym('ws'),
                    repeat(sym('value'), seq(sym('ws'), literal(','), sym('ws'))),
                    sym('ws'), literal(']')),
          string: seq1(1, literal('"'), repeat(alt(sym('escape'), notChars('"\\'))), literal('"')),
          escape: seq(literal('\\'), chars('"\\/bfnrt')),
          number: seq(optional(literal('-')), plus(range('0', '9')),
                    optional(seq(literal('.'), plus(range('0', '9'))))),
          true:   literal('true'),
          false:  literal('false'),
          null:   literal('null'),
          ws:     repeat(chars(' \t\r\n'))
        };
      }
    });
    const ESC = { b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };
    g.addActions({
      object: a => Object.fromEntries(a.map(m => [m[0], m[4]])),
      string: a => a.join(''),
      escape: a => ESC[a[1]] || a[1],
      number: a => parseFloat((a[0] || '') + a[1].join('') + (a[2] ? '.' + a[2][1].join('') : '')),
      true:   () => true,
      false:  () => false,
      null:   () => null
    });
    return g;
  }

  // Inputs
  const calcSrc = Array.from({ length: 2000 }, (_, i) => (i % 97) + 1)
    .map((n, i) => (i ? '+-*'[i % 3] : '') + n).join('');
  const jsonObj = {
    items: Array.from({ length: 400 }, (_, i) => ({
      id: i, name: 'item \"' + i + '\"', price: i * 1.25, tags: ['a', 'b', 'c'],
      active: i % 2 == 0, parent: null
    }))
  };
  const jsonSrc = JSON.stringify(jsonObj, null, 1);

  // Correctness before timing
  const calc = makeCalc(), json = makeJson();
  const expected = Function('return ' + calcSrc)();
  if ( Math.abs(calc.parseString(calcSrc) - expected) > 1e-6 ) throw new Error('calc wrong');
  if ( JSON.stringify(json.parseString(jsonSrc)) !== JSON.stringify(jsonObj) ) throw new Error('json wrong');

  // Run fn repeatedly for ~budget ms after warmup; report median ms per op.
  function bench(fn, budget = 1500, warm = 300) {
    let end = now() + warm; while ( now() < end ) fn();
    const samples = [];
    end = now() + budget;
    while ( now() < end ) { const s = now(); fn(); samples.push(now() - s); }
    samples.sort((a, b) => a - b);
    return { median: samples[samples.length >> 1], n: samples.length };
  }

  const result = {
    runtime: typeof Bun !== 'undefined' ? 'bun ' + Bun.version : 'node ' + process.version,
    load,
    jsonBytes: jsonSrc.length,
    setup: bench(() => { makeCalc(); makeJson(); }).median,
    calc:  bench(() => calc.parseString(calcSrc)).median,
    json:  bench(() => json.parseString(jsonSrc)).median,
    nativeJson: bench(() => JSON.parse(jsonSrc)).median
  };
  process.stdout.write(JSON.stringify(result));
}

function coldStart() {
  // Load FOAM, parse one tiny expression, exit.
  const g = require('./foam-grammar.js').parse.Grammar.create({
    symbols: function(plus, range) { return { START: plus(range('0', '9')) }; }
  });
  if ( ! g.parseString('123') ) process.exit(1);
}

function run(cmd, args, env) {
  const r = spawnSync(cmd, args, { cwd: HERE, env: { ...process.env, ...env }, encoding: 'utf8' });
  if ( r.status !== 0 ) throw new Error(cmd + ' failed: ' + r.stderr);
  return r.stdout;
}

function median(xs) { const s = [...xs].sort((a, b) => a - b); return s[s.length >> 1]; }

function outer() {
  const fs = require('fs');
  if ( ! fs.existsSync(path.join(HERE, 'dist/foam-grammar.min.js')) ) run(process.execPath, ['build.js']);

  const RUNTIMES = [['node', 'node'], ['bun', 'bun']];
  const MODES = [
    ['source (23 files)', '0'],
    ['bundle',            path.join(HERE, 'dist/foam-grammar.bundle.js')],
    ['min',               path.join(HERE, 'dist/foam-grammar.min.js')]
  ];
  const COLD_RUNS = 15;

  // Baseline: empty process startup, to separate runtime boot from FOAM load.
  const emptyStart = {};
  for ( const [name, bin] of RUNTIMES ) {
    const ts = [];
    for ( let i = 0 ; i < COLD_RUNS ; i++ ) {
      const s = now(); run(bin, ['-e', '0']); ts.push(now() - s);
    }
    emptyStart[name] = median(ts);
  }

  const cold = {}, load = {};
  for ( const [label, env] of MODES ) {
    for ( const [name, bin] of RUNTIMES ) {
      const ts = [], ls = [];
      for ( let i = 0 ; i < COLD_RUNS ; i++ ) {
        const s = now();
        run(bin, [__filename, '--cold'], { FOAM_GRAMMAR_BUNDLE: env });
        ts.push(now() - s);
        ls.push(JSON.parse(run(bin, [__filename, '--load'], { FOAM_GRAMMAR_BUNDLE: env })).load);
      }
      cold[label + '|' + name] = median(ts);
      load[label + '|' + name] = median(ls);
    }
  }

  const hot = {};
  for ( const [name, bin] of RUNTIMES ) {
    hot[name] = JSON.parse(run(bin, [__filename, '--inner'],
      { FOAM_GRAMMAR_BUNDLE: path.join(HERE, 'dist/foam-grammar.min.js') }));
  }

  const f  = x => x.toFixed(2).padStart(8);
  const ratio = (n, b) => (n / b).toFixed(2) + 'x';
  const row = (label, n, b) => console.log(label.padEnd(34) + f(n) + f(b) + '   ' + ratio(n, b).padStart(6));

  console.log(`\nFOAM grammar slice: ${hot.node.runtime} vs ${hot.bun.runtime}`);
  console.log(`medians in ms, lower is better. "bun faster by" = node / bun\n`);
  console.log(''.padEnd(34) + '    node     bun   bun faster by');
  console.log('--- startup (' + COLD_RUNS + ' runs each) ---');
  row('empty process', emptyStart.node, emptyStart.bun);
  for ( const [label] of MODES ) row('cold start, ' + label, cold[label + '|node'], cold[label + '|bun']);
  for ( const [label] of MODES ) row('FOAM load only, ' + label, load[label + '|node'], load[label + '|bun']);
  console.log('--- steady state (min bundle, warmed up) ---');
  row('grammar setup (calc + json)', hot.node.setup, hot.bun.setup);
  row('parse calc, 2000 terms', hot.node.calc, hot.bun.calc);
  row(`parse json, ${(hot.node.jsonBytes / 1024).toFixed(0)} KB (FOAM grammar)`, hot.node.json, hot.bun.json);
  row(`parse json, same doc (JSON.parse)`, hot.node.nativeJson, hot.bun.nativeJson);
}

const flag = process.argv[2];
if ( flag === '--inner' )      inner();
else if ( flag === '--cold' )  coldStart();
else if ( flag === '--load' ) {
  const t0 = now(); require('./foam-grammar.js');
  process.stdout.write(JSON.stringify({ load: now() - t0 }));
}
else outer();
