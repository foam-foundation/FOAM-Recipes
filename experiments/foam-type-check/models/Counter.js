// @ts-check
// A normal FOAM class. The marked lines are mistakes INSIDE the class body.
foam.CLASS({
  package: 'demo',
  name: 'Counter',

  properties: [
    { class: 'Int',    name: 'count' },
    { class: 'String', name: 'label' },
    {
      name: 'doubled',
      // BAD 1: "cuont" does not exist.
      getter: function() { return this.cuont * 2; }
    }
  ],

  methods: [
    function inc() {
      this.count++;                       // fine
      return this.label.toUpperCase();    // fine
    },

    function broken() {
      this.cuont++;                       // BAD 2: wrong property name
      this.label.toFixed(2);              // BAD 3: label is a string, not a number
      this.rest();                        // BAD 4: no such method (it is "reset")
    },

    function reset() { this.count = 0; },

    {
      name: 'describe',
      code: function() {
        return this.lable + this.count;   // BAD 5: wrong property name
      }
    }
  ]
});
