/**
 * Smoke tests for the standalone grammar slice. Plain asserts so the same
 * file runs under both runtimes:
 *
 *   bun test.js        node test.js
 *   FOAM_GRAMMAR_BUNDLE=0 bun test.js   # force per-file load from foam3/src
 */

const assert = require('assert');
const foam   = require('./foam-grammar.js');

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('ok  ', name); }
  catch (e) { console.log('FAIL', name, '\n    ', e.message); process.exitCode = 1; }
}

test('grammars: axiom on a foam.CLASS', () => {
  foam.CLASS({
    name: 'Calc',
    grammars: [{
      name: 'calc',
      symbols: function() {
        return {
          START: sym('expr'),
          expr:  seq(sym('term'), repeat(seq(chars('+-'), sym('term')))),
          term:  seq(sym('num'),  repeat(seq(chars('*/'), sym('num')))),
          num:   plus(range('0', '9'))
        };
      },
      actions: {
        num:  a => parseInt(a.join('')),
        term: a => a[1].reduce((v, [op, n]) => op == '*' ? v * n : v / n, a[0]),
        expr: a => a[1].reduce((v, [op, n]) => op == '+' ? v + n : v - n, a[0])
      }
    }]
  });
  assert.strictEqual(Calc.create().calc.parseString('2+3*4-1'), 13);
});

test('Grammar.create + addActions', () => {
  const g = foam.parse.Grammar.create({
    symbols: function(seq, sym, optional, literal, plus, alt, range) {
      return {
        START: seq(sym('word'), optional(seq(literal(','), sym('word')))),
        word:  plus(alt(range('a', 'z'), range('A', 'Z')))
      };
    }
  });
  g.addActions({ word: a => a.join('').toUpperCase() });
  assert.deepStrictEqual(g.parseString('foo,bar'), ['FOO', [',', 'BAR']]);
});

test('parse failure returns undefined', () => {
  const g = foam.parse.Grammar.create({
    symbols: function(plus, range) { return { START: plus(range('a', 'z')) }; }
  });
  assert.strictEqual(g.parseString('123'), undefined);
});

test('named entry symbol', () => {
  const g = foam.parse.Grammar.create({
    symbols: function(seq, sym, plus, range, literal) {
      return { START: seq(sym('n'), literal('!')), n: plus(range('0', '9')) };
    }
  });
  g.addActions({ n: a => +a.join('') });
  assert.strictEqual(g.parseString('42', 'n'), 42);
});

console.log(`\n${passed} passed on ${typeof Bun !== 'undefined' ? 'Bun ' + Bun.version : 'Node ' + process.version}`);
