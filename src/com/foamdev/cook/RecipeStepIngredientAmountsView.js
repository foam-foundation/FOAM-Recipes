/**
 * @license
 * Copyright 2025 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'com.foamdev.cook',
  name: 'RecipeStepIngredientAmountsView',
  extends: 'foam.u2.View',

  documentation: `Property view for a RecipeStep's 'ingredientAmounts' (*:* to
    IngredientAmount). Renders a compact list of the amounts linked to this step in
    ALL controller modes; the editing affordances light up only when the property is
    read-write (create / edit), driven by 'this.mode' (fed by PropertyBorder from the
    controllerMode).

    Interactions:
      - Click a row  -> details popup. Read-only in VIEW; in edit it edits a CLONE and
        saves on demand, so cancelling discards cleanly.
      - Remove (RW)  -> removes the ingredient from this step by deleting the *:*
        junction row only; the IngredientAmount itself is kept (reusable across steps).
      - Attach (RW)  -> a searchable dropdown to link an EXISTING amount to this step.
      - New (RW)     -> creates a brand-new IngredientAmount in place and links it.

    The searchable dropdown points RichChoiceView at the client-cached ingredientAmountDAO
    with searchBy: [ IngredientAmount.SUMMARY ]. Because the DAO is client-side cached,
    the CONTAINS_IC predicate runs in memory against the local MDAO — no server round-trip,
    and summary resolves from the transient factory on each record.

    The *:* junction stores the step's id, so amounts can only be linked once the step
    is persisted. We reach the step via the detail view's exported 'objData' and, for a
    still-unsaved step, save it first (adopting the assigned id in place so the
    surrounding create/Save flow just updates the same record) before creating a
    junction. Re-access 'step.ingredientAmounts' for each op so the relationship impl is
    bound to the step's current id, and bump 'invalidate' to re-render the list.`,

  requires: [
    'com.foamdev.cook.IngredientAmount',
    'foam.u2.ControllerMode',
    'foam.u2.dialog.Popup',
    'foam.u2.view.RichChoiceView'
  ],

  imports: [
    { name: 'ingredientAmountDAO', key: 'ingredientAmountDAO', type: 'foam.dao.DAO', of: 'com.foamdev.cook.IngredientAmount' },
    { name: 'recipeStepDAO', key: 'recipeStepDAO', type: 'foam.dao.DAO', of: 'com.foamdev.cook.RecipeStep' }
  ],

  properties: [
    {
      class: 'Int',
      name: 'selectedId',
      documentation: 'Scratch selection for the attach dropdown; reset to 0 after use.'
    },
    {
      class: 'Boolean',
      name: 'invalidate',
      // Hand-rolled slot dependency: toggled to re-render the list. Add/remove mutate the
      // *:* junctionDAO, but we render the relationship's target DAO, which never sees
      // that change — so there's no DAO event to bind to. Alternative: subscribe to
      // step.ingredientAmounts.junctionDAO.on and rebuild; we signal ourselves instead
      // since this view owns every mutation.
      documentation: 'Set to true after add/remove/edit to trigger a re-render; resets itself to false via postSet.',
      postSet: function(_, newValue) {
        if ( newValue ) this.invalidate = false;
      }
    }
  ],

  css: `
    ^ { display: flex; flex-direction: column; gap: 8px; align-items: stretch; }
    ^empty { color: #888; font-style: italic; }
    ^row {
      display: flex; align-items: center; justify-content: space-between;
      gap: 8px; padding: 8px 12px; background: #f9f9f9; border-radius: 4px;
      cursor: pointer;
    }
    ^row:hover { background: #f0f0f0; }
    ^row-label { color: #333; }
    ^add-row { display: flex; align-items: center; gap: 8px; margin-top: 4px; }
    ^popup { display: flex; flex-direction: column; gap: 12px; padding: 24px; min-width: 360px; }
    ^popup-title { font-size: 18px; font-weight: bold; }
    ^popup-actions { display: flex; gap: 8px; margin-top: 8px; justify-content: flex-end; }
    ^btn { padding: 8px 16px; border: none; border-radius: 4px; cursor: pointer; }
    ^btn-primary { background: #0066cc; color: white; }
    ^btn-secondary { background: #666; color: white; }
    ^btn-remove { background: #cc0000; color: white; padding: 4px 10px; }
  `,

  messages: [
    { name: 'EMPTY_MESSAGE', message: 'No ingredients yet.' }
  ],

  actions: [
    {
      name: 'newIngredientAmount',
      label: 'New ingredient amount',
      toolTip: 'Create a new ingredient amount and attach it to this step',
      code: function() { this.createIngredientAmount(); }
    }
  ],

  methods: [
    function render() {
      this.SUPER();
      var self = this;
      var DisplayMode = foam.u2.DisplayMode;

      // Attach the selection as soon as one is picked from the dropdown, then
      // reset the dropdown (which re-fires this listener with 0 — guarded below).
      this.selectedId$.sub(() => (self.selectedId != 0) && self.attachExisting(self.selectedId));

      this.addClass()
        // dynamic() re-runs whenever 'invalidate' changes (add / remove / edit).
        .add(this.dynamic(function(invalidate) {
          var step = self.__context__.objData;

          // Step not yet saved — no DAO to query.
          if ( ! step || ! step.id ) {
            this.start().addClass(self.myClass('empty')).add(self.EMPTY_MESSAGE).end();
            return;
          }

          this.select(step.ingredientAmounts.dao, function(ia) {
            this.start().addClass(self.myClass('row'))
              .on('click', () => self.openDetails(ia))
              .start().addClass(self.myClass('row-label'))
                // 'summary' is a self-populating expression — bind its slot for a label
                // that fills in once the referenced Ingredient resolves.
                .add(ia.summary$)
              .end()
              .callIf(self.mode === DisplayMode.RW, function() {
                this.start('button')
                  .addClass(self.myClass('btn')).addClass(self.myClass('btn-remove'))
                  .add('Remove')
                  .on('click', function(evt) {
                    evt.stopPropagation();   // don't also open the details popup
                    self.removeAmount(ia);
                  })
                .end();
              })
            .end();
          }, {
            // Step saved but all amounts removed.
            onEmpty: function() {
              this.start().addClass(self.myClass('empty')).add(self.EMPTY_MESSAGE).end();
            }
          });
        }))

        // Attach existing (searchable dropdown) or create a new one in place — RW only.
        .callIf(this.mode === DisplayMode.RW, function() {
          this.start('div').addClass(self.myClass('add-row'))
            .startContext({ data: self })
              .tag(self.RichChoiceView, {
                search: true,
                searchPlaceholder: 'Search ingredient amounts',
                sections: [ { dao: self.ingredientAmountDAO, searchBy: [ self.IngredientAmount.SUMMARY ] } ],
                data$: self.selectedId$
              })
              .add(self.NEW_INGREDIENT_AMOUNT)
            .endContext()
          .end();
        });
    },

    // Details / edit popup for a single amount. In VIEW mode it's read-only; in edit
    // mode we edit a clone and only write it back on Save, so Cancel discards changes.
    {
      name: 'openDetails',
      args: 'com.foamdev.cook.IngredientAmount ia',
      code: function(ia) {
        var self = this;
        var editing = this.mode === foam.u2.DisplayMode.RW;
        var obj = editing ? ia.clone(this) : ia;
        var popup = this.Popup.create({}, this);

        popup
          .start().addClass(this.myClass('popup'))
            .start().addClass(this.myClass('popup-title'))
              .add(editing ? 'Edit Ingredient Amount' : 'Ingredient Amount')
            .end()
            .startContext({
              data: obj,
              controllerMode: editing ? this.ControllerMode.EDIT : this.ControllerMode.VIEW
            })
              .tag({
                class: 'foam.u2.detail.TabbedDetailView',
                data: obj
              })
            .endContext()
            .start().addClass(this.myClass('popup-actions'))
              .callIf(editing, function() {
                this.start('button')
                  .addClass(self.myClass('btn')).addClass(self.myClass('btn-primary'))
                  .add('Save')
                  .on('click', async function() {
                    if ( obj.errors_ ) return;   // amount > 0 + ingredient required
                    await self.ingredientAmountDAO.put(obj);
                    self.invalidate = true;           // refresh the row label
                    popup.close();
                  })
                .end();
              })
              .start('button')
                .addClass(this.myClass('btn')).addClass(this.myClass('btn-secondary'))
                .add(editing ? 'Cancel' : 'Close')
                .on('click', () => popup.close())
              .end()
            .end()
          .end();

        popup.open();
      }
    },

    {
      name: 'attachExisting',
      args: 'Long id',
      async: true,
      code: async function(id) {
        var step = this.__context__.objData;
        if ( ! step ) throw new Error('RecipeStepIngredientAmountsView: objData not in context');
        var ia = await this.ingredientAmountDAO.find(id);
        this.selectedId = 0;   // reset the dropdown for the next pick
        if ( ! ia ) return;

        await this.ensureStepSaved(step);
        await step.ingredientAmounts.add(ia);   // create the junction row
        this.invalidate = true;
      }
    },

    {
      name: 'removeAmount',
      args: 'com.foamdev.cook.IngredientAmount ia',
      async: true,
      code: async function(ia) {
        var step = this.__context__.objData;
        if ( ! step ) throw new Error('RecipeStepIngredientAmountsView: objData not in context');
        // Deletes the *:* junction row only — the IngredientAmount is left intact so it
        // can still be used by other steps.
        await step.ingredientAmounts.remove(ia);
        this.invalidate = true;
      }
    },

    // Persist the step if it hasn't been yet, adopting the assigned id in place so the
    // surrounding create/Save flow just updates this same record. Returns the step, now
    // guaranteed to have an id the junction can reference.
    {
      name: 'ensureStepSaved',
      args: 'com.foamdev.cook.RecipeStep step',
      async: true,
      code: async function(step) {
        if ( ! step.id ) {
          var saved = await this.recipeStepDAO.put(step);
          step.id = saved.id;
        }
        return step;
      }
    },

    function createIngredientAmount() {
      var self = this;
      var step = this.__context__.objData;
      if ( ! step ) throw new Error('RecipeStepIngredientAmountsView: objData not in context');

      var draft = this.IngredientAmount.create({}, this);
      var popup = this.Popup.create({}, this);

      popup
        .start().addClass(this.myClass('popup'))
          .start().addClass(this.myClass('popup-title')).add('New Ingredient Amount').end()
          // Reuse IngredientAmount's own 'main' section form (amount / unit /
          // ingredient), which brings the ingredient picker + validation along for free.
          .startContext({ data: draft })
            .tag({
              class: 'foam.u2.detail.VerticalDetailView',
              data: draft,
              useSections: [ 'main' ]
            })
          .endContext()
          .start().addClass(this.myClass('popup-actions'))
            .start('button')
              .addClass(this.myClass('btn')).addClass(this.myClass('btn-primary'))
              .add('Add')
              .on('click', async function() {
                if ( draft.errors_ ) return;   // amount > 0 + ingredient required
                var savedIA = await self.ingredientAmountDAO.put(draft);
                await self.ensureStepSaved(step);
                // add() creates the junction row linking the amount to this step.
                await step.ingredientAmounts.add(savedIA);
                self.invalidate = true;      // re-render the list
                popup.close();
              })
            .end()
            .start('button')
              .addClass(this.myClass('btn')).addClass(this.myClass('btn-secondary'))
              .add('Cancel')
              .on('click', () => popup.close())
            .end()
          .end()
        .end();
      // this.add(popup);
      popup.open();
    }
  ]
});
