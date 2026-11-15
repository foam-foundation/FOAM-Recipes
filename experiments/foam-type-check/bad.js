// @ts-check
// Wrong code. The checker must report each line marked BAD.

// BAD 1: wrong property name ("valeu" instead of "value").
const badLit = foam.parse.Literal.create({ s: 'hello', valeu: 1 });

// BAD 2: wrong type (minimum is an Int, not a string).
const badRep = foam.parse.Repeat.create({ p: badLit, minimum: 'two' });

// BAD 3: method that does not exist.
badLit.pasre(null);

// BAD 4: class that does not exist.
foam.parse.Litteral.create({});
