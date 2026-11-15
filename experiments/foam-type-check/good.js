// @ts-check
// Correct code. The checker must report NOTHING here.
const lit = foam.parse.Literal.create({ s: 'hello', value: 1 });
lit.parse(null);

const rep = foam.parse.Repeat.create({ p: lit, minimum: 2 });
rep.minimum.toFixed(0);
