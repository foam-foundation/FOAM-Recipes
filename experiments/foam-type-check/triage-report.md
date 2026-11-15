# Triage of the FOAM type-check errors (foam3/src)

Date: 2026-11-14. Read-only on the repo. All helper files are in this scratchpad.

## How to read the numbers

- "verified" = I opened the source line (and usually the declaration), or checked live FOAM in Node.
- "script" = a script read the source at every site and tested one fact (for example "does this method object have a `code:` key").
- "est" = extrapolated from a sample. Sample size is given.
- Runtime checks were done by loading full FOAM + the app in Node the same way `gen-types.js` does (`load.js`, `q*.js` here). Nothing was written to the repo.

Input files: `foam3.before.txt` (2,134 errors), `foam3.current.txt` (2,696 errors). The text files have more lines (2,243 / 2,827) because some errors have continuation lines. I merged those first (`errs.py`).

Diff result (`new.txt`, `gone.txt`):

- 574 errors are new. 12 baseline errors are gone. Net +562.
- 6 of the 574 are old errors at the same site with a new message (the type got more precise): `Boot.js:232`, `core/u2/navigation/Stack.js:235`, `net/web/HTTPRequest.js:153`, `u2/crunch/lab/SequenceReference.js:76`, `IsClassOf.js:48`, `IsInstanceOf.js:50` (were :51 / :53, "string is not `$Fn`").

---

## Key FOAM fact (contradicts the README)

`create({...})` with an unknown key: FOAM **drops the key**. It does not set it on the object.

- `FObject.create` -> `initArgs` -> `copyFrom(args, true)` (foam/lang/EndBoot.js:174).
- `copyFrom` with a plain map (foam/lang/FObject.js:983-1010): for each key, look up an axiom by name (a trailing `$` is stripped first).
  - Property -> `this[key] = value` (so `data$: slot` binds the slot).
  - Import -> defines `key$` as a ConstantSlot (so an import name is a valid create key).
  - Anything else, or no axiom -> `unknownArg(key, value)`, which is a NOP (EndBoot.js:183; the debug.js version has its body commented out).
- Classes that override `initArgs` (for example `foam.parse.StringPStream`) read their own keys.

So a wrong create key is a silent no-op. That makes most "unknown key" findings real (dead) mistakes, unless one of the three exceptions above applies.

Other FOAM facts checked at runtime:

- `FObjectProperty` with no `of:` defaults to `of: 'foam.lang.FObject'` (foam/lang/types.js:1163). The generator types those as `FObject`.
- Message names are constantized: `messages: [{ name: 'title' }]` installs `TITLE`, not `title` (checked on 5 classes).
- Enum values compare equal to their name with `==` (`ControllerMode.EDIT == 'EDIT'` is true; Enum.toString returns the name).
- `obj[propertyAxiom]` uses the key `"<class id>.<name>"`, not the property name. Writing it creates a junk field (checked on `foam.core.theme.Theme`).
- The Node load has `foam.flags.java = true` and `web = true`, but the `foam/java/*` files are flag `genjava`, so Java refinements (`javaThrows`, `javaCode`, `foam.java.*`) are NOT in the generated types.

---

## Task 1: the 574 new errors

### Summary per class

| Class | Count | Verified | Extrapolated |
|---|---|---|---|
| REAL BUG | 55 | 55 | 0 |
| FALSE ALARM | 511 | 391 (incl. 207 by script) | 120 |
| UNCLEAR | 8 | 8 | 0 |
| Total | 574 | 454 | 120 |

Of the 55 real: 28 change behaviour, 27 have no runtime effect (ignored argument, dead key, wrong declaration).

The 120 extrapolated false alarms: 54 unopened `name$` slot keys (G2), 58 `FObject` receivers whose declaration I did not confirm one by one (G4), about 8 interface-receiver sites in G5 that I did not open (I live-checked the members of the rest).

### Groups

G1. Method object in `methods: [...]` rejected by the `$Methods` union (TS2353 "`name` does not exist in type `$Fn<X>`"). 209 errors.

- Cause: `gen-types.js` puts a method name in the union only if `typeof m.code === 'function'`. Java-only methods (`javaCode` only) and abstract methods have no JS code, so their object fails every union member.
- Script check of all 209: 204 have no `code:` and have `javaCode`/`javaType`; 3 are `abstract: true` with no code (SystemOutageTask:56, :66, Formula:93); 2 have `code:` as a STRING (IsClassOf:48, IsInstanceOf:50: `code: 'return this.f(n);'`).
- Opened by hand: 9 (HTTPBox:297, :316, SystemOutageTask:56, Formula:93, IsClassOf:48, IsInstanceOf:50, True.js:19, Days.js:37, Group.js:217, All.js:18).
- FALSE 207 (FOAM mechanism: Java-only / abstract method axioms). REAL 2: the string `code`. It is a JS mistake (a string is not callable), but `ruleF` is only called from Java (`Rule.js:359`), so no runtime effect in JS.
- 16 of the 209 report a different key (`type:` or `documentation:`) because that key comes first in the object. Same cause.

G2. Slot-binding keys `name$` in `create({...})` (TS2561 59, TS2353 6). 65 errors. All FALSE.

- FOAM mechanism: `copyFrom` strips the `$` and assigns the slot, which binds it.
- Opened 11: DAOPrompt:249, Pong:100, ButtonGroup:206, MDDatePicker:301, ColumnConfigView:602, DAGView:294/317/349, Slot.js:196/200/204. Every target property exists (checked live for `foam.lang.internal.And/Or/Not.a`, `foam.u2.svg.Position.x/y`).

G3. Other unknown `create()` keys (TS2353 22, TS2561 1). 23 errors. All 23 opened, all checked against live FOAM.

- FALSE 10:
  - `StringPStream.create({apply})` x5 (parse.js:206/1632/1650, CSSParserTest x2): StringPStream overrides `initArgs` and reads `args.apply` (StringPStream.js:63).
  - `PropertyParser.create({of})` x2 (PropertyListView:301, FromParser:145), `MenuView.create({menu})` x1 (test): the key is an import, so FOAM makes a ConstantSlot.
  - `ProxiedMethod.create({javaThrows})` x2 (Proxy.js:163/175): `javaThrows` comes from `foam/java/refinements.js` (flag `genjava`), not loaded in the generator's run. Dropped in JS, used in Java codegen.
- REAL 13 (key silently dropped):
  - SupportMenu.js:33 `openNewTab` on a Menu (it is a LinkMenu property; belongs in `handler`).
  - VerifyEmail.js:96, 111, 146, 152 `transient` (NotificationMessage has no such property).
  - CMBar.js:29 `options` (Bar2 has `chartJSOptions`; the "hide legend" setting is lost).
  - EasyDAO.js:1338 `name` (RequestResponseClientDAO has none). Harmless.
  - SessionClientDAO.js:67 `authorizationType` (HTTPBox has none; BEARER is never set).
  - SessionClientDAO.js:72 `name` (ClientDAO has none). Harmless.
  - MDPopup.js:154 `autoSetData` (MenuElement has none).
  - QAWizardView.js:243 `rankedOutcomes` (QAOutcomeLog has none; the ranking is never logged).
  - FilterController.js:221 `keywordSearch` (TextSearchView has none).
  - ClientLoginService.js:199 `usernameRequired` (the property is `usernameRequired_`; line 59 reads `usernameRequired_`).

G4. Member read on a receiver typed `FObject` / `FObject[]` (TS2339). 66 errors.

- Cause: `FObjectProperty` with no `of:` defaults to `foam.lang.FObject`; FObjectArray `of: 'FObject'`; args typed `FObject`.
- Source line of all 66 seen in a listing; declaration confirmed live for 8 (AbstractDAOAgent.sink, Console.mementoMgr, v3/DetailView.data, CopyPayloadsLoader.capableLoader, EasyLoader.loaders_, Sequence.errorAgent, Menu.handler, PhoneNumberInputView.countryObject, TreeGraph.nodePlacementPlan).
- FALSE 65 (FOAM mechanism: `of` default is "any FObject"). REAL 1: SequenceReference.js:76 `this.changes.apply(seq)` calls `.apply` on an array -> TypeError.

G5. Receiver is a FOAM interface (InterfaceModel) (TS2339/2551). 71 errors.

- Types: Wizardlet 31, PlacementPlan 12, Sink 8, Comparator 7, GridPlacementPlan 5, UserFeedbackAware 4, Blob 2, WizardletAware 1, Schedule 1.
- Cause: a FOAM interface lists only some members; code reads members of the implementing class. Live check: `sections, isCurrent, capability, __subSubContext__, wizardController, isHidden, handleException, indicator, wao, getDataUpdateSub, loadingLevel, load` are on BaseWizardlet; `isAvailablePromise` on CapabilityWizardlet; `toIndex, orderDirection` on Desc and Property; `size` on all Blob classes; `userFeedback` on UserFeedbackException (the interface uses Java-style `getUserFeedback`/`setUserFeedback`); `customUpdateSlot` on AbstractWizardletAware.
- Opened about 22 sites.
- FALSE 62.
- REAL 5: GridPlacementPlan interface declares `getGridPlacement`, but nobody implements or calls it; implementations and callers use `getPlacement` (ArrowDisplaceCellsPlacementPlan:71, DAGView:277, 278, 370, 371). Runtime works; the interface is wrong. One-line fix in GridPlacementPlan.js:26.
- UNCLEAR 4: WizardletSearchController.js:120, 120, 121 `w.delegates` (no wizardlet in foam3 has `delegates`; maybe a downstream app does); Schedulable.js:143 `this.schedule.name` (only SimpleIntervalSchedule has `name`).

G6. Receiver is a concrete class (TS2339/2551). 57 errors. All 57 opened.

- REAL 10 (member does not exist anywhere on that class, checked live):
  - DAOBrowseControllerView.js:204, 206, 207 (x2), 217, 221: `config.createPopup`, `config.createControllerView`, `config.menu` do not exist on DAOControllerConfig. Always undefined; the `createControllerView` branch is dead. Looks copied from the v1 DAOControllerView.
  - SendNotificationView.js:88 `this.data.created = new Date()` sets a plain field; BroadcastNotificationFacade has no `created`.
  - AddFacadeWizardlet.js:242 `altAction.canSkipData`: `canSkipData` is on AlternateFlow, not AlternateFlowAction. AlternateFlowWizardlet.js:54 does it right.
  - DocBrowser.js:588 `browser.outerHTML`: Element2.js:24 says "innerHTML and outerHTML have been removed".
  - MDAO.js:218 `sink.arg1`: Explain extends ProxySink, which has `delegate`, not `arg1`. `plan()` gets `undefined`.
- FALSE 47:
  - 39 declared supertype, actual subclass: `of: 'foam.u2.Element'` with a factory that returns an OverlayDropdown (RichChoiceView, EditColumnsView, OverlayActionListView, SmartView, SuggestedTextField, PropertyFilterView, FilterConfigView), MultiBoxInputView `elements`, AddressCompleterField `autocompleter` (actual AddressAutocompleter). 9 declarations opened.
  - 3 `never`: the `isInstance` type predicate narrows the else-branch to `never` (core/u2/navigation/Stack.js:241, ClientDAO.js:83, 86).
  - 2 `Slot.get/set` (Slot.js:785, 791): the Slot base class does not declare abstract `get`/`set`.
  - 2 DAOControllerView.js:237/238 `this.data.dblclick`: guarded optional hook.
  - 1 FunctionTest.js:79 `script.value === undefined`: the test checks on purpose that the member is absent.

G7. Argument count (TS2554 20, TS2556 1). 21 errors. All opened.

- REAL 17:
  - 1 with effect: ProfilePictureView.js:196 `.enableClass(this.myClass('overlay-dragging', this.isDragging$))`: the slot is passed to `myClass`, not `enableClass`. The class is never turned on. Line 170 shows the correct form.
  - 16 ignored arguments (no effect): PermissionTableView:263, 403, SpidPermissionTableView:51, UserPermissionTableView:102 (`updateGroup(..., self)`), UserLifecycleTicket:205, ApplicationController:741, 745 (`opt_forceReload` never reaches `pushMenu_`), FLOWExportDriver:52, MarkdownExampleTagTest:32, AbstractDAO:466, demos/u2/Item:275, MenuHookNamesJSTest:52 (`write(doc)`: Element2.write takes no argument), HistoryRecordCitationView:30, TreeIndex:473, CView.js:1476 (Canvas.erase), u2/stack/Stack.js:198.
- FALSE 4: Element2.js:2444, 2461 `updateMode_(mode)` and CView.js:678 `initCView(x)` are template methods; the base has no parameters, subclasses do. CopyOnWriteDAO.js:187 spread into fixed parameters.

G8. Type mismatch (TS2322). 28 errors. All opened.

- REAL 4:
  - If.js:40 `toString`: `return` alone on a line, so ASI returns `undefined`.
  - ColumnConfigPropertyValue.js:59: declared `String`, returns an object, and returns `''` when an axiom is missing; the caller TableColumnOutputter.js:181 does `.colPath.join(...)` -> TypeError on that path.
  - TableColumnOutputter.js:175 `getColumnHeaders`: declared `String`, returns an array. Wrong declaration, no JS effect.
  - NotificationClientDAO.js:49: `select_` does `sink && sink.eof;` (no call) and returns the sink, not a Promise.
- UNCLEAR 4: NullSMSService.js:19 and MockSMTPAgent.js:54 (NOP stubs return nothing; depends on callers), NullTranslationService.js:20 (interface says `async: true`, JS callers use it synchronously), DebugWizardletView.js:89 (`path: '%unknown%'` into a StringArray; StringArray adapt keeps the string).
- FALSE 20: FOAM adapts the value (Int from `'4'` x4, String from a number x3, String from an enum x1); grammar `symbols:` given a function (Grammar's custom adapt) x4; method `type:` describes the Java side while JS is async or returns "no index" (File.getText, toIndex x2, AbstractExpr.partialEval); array variance (MinMaxCapabilityWizardlet:217); `string | symbol` key (DebugContextIntercept); tuple inference in a test (CSSTokensJSTest); Boot.js:232 reassigning `foam.CLASS`.

G9. Variable reused with another type, and similar (TS2740 12, TS2739 2). 14 errors. All FALSE, all opened.

- `dao = dao.where(...)`, `box = this.RetryBox.create(...)`, `ps = ps.tail`, `self = self.partialEval()`: JS reuses one variable for related types.
- Grammar `symbols: grammar` x3 (custom adapt), plain object used as a sink (ClientBuilder:179), `orderBy(array)` (LazyScrollManager:503 x2).

G10. Enum compared to a string (TS2367). 9 errors. All FALSE, all opened. Runtime-checked: `ControllerMode.EDIT == 'EDIT'` is true.

G11. Property object used as an index (TS2538). 3 errors. All REAL, runtime-verified.

- ThemeImageUploadView.js:134, 165, 167 `this.data[this.themeProp]`. `themeProp` is a Property axiom (ThemeCustomisationView.js:104 passes `prop`). In Node, `theme[prop] = 'X.png'` leaves `theme.logo` as `''` and creates a field `'foam.core.theme.Theme.logo'`. So `save()` uploads the file but does not set the theme property.

G12. Small groups (TS2403 3, TS2362 2, TS1320 2, TS2345 1). 8 errors. All FALSE, all opened. Re-declared `var`, `await` on a FOAM Latch (thenable), reduce typing (CIDR).

---

## Task 2: all 2,696 errors by root cause

Method: `classify.py` gives each error exactly one bucket. Rules are applied in this order: verified real site; @types/node; non-production path; generator rules; `with`; other grep rules; then a residual that I sampled. Because of the order, for example a `foam.java` error inside `foam/java/` counts as B(iv), not A.

| Bucket | Errors | % | Exact | Estimated |
|---|---|---|---|---|
| A. Small generator change | 644 | 23.9% | 606 | 38 |
| B(i). foam-standards style source fixes | 567 | 21.0% | 460 | 107 |
| B(ii). Step-2 style "say the type" (`of:` names the real class) | 39 | 1.4% | 39 | 0 |
| B(iii). Add @types/node | 86 | 3.2% | 86 | 0 |
| B(iv). Exclude demos, tests, swift, java, com/google | 411 | 15.2% | 411 | 0 |
| C. Real bugs | 564 | 20.9% | 151 | 413 |
| D. Hard (FOAM convention or TypeScript limit) | 261 | 9.7% | 115 | 146 |
| U. Could not tell (probably dead code; if forced, count as D) | 124 | 4.6% | 7 | 117 |
| Total | 2,696 | 100% | 1,875 | 821 |

B in total: 1,103 (40.9%).

### A. Generator changes (644)

Exact by grep, 582:

- 205: put every method name from the model (`cls.model_.methods`, including Java-only and abstract) in the `$Methods` union, with an untyped `code`.
- 81: add `[key: string]: any` to interface types (InterfaceModel), or add the members of `getX`/`setX` pairs as property `x`. Note: this also hides the 5 real GridPlacementPlan errors.
- 81: add `"<name>$"?: any` to every `$Args` interface (slot binding keys).
- 68: type `of: 'foam.lang.FObject'` (the default) and argument type `FObject` as `any`. Note: this hides real bugs like ThemeImageUploadView and SequenceReference.
- 50: emit non-class package members (`foam.locale`, `foam.__context__`, ...) as `let`, not `const` (TS2540).
- 33: other generator gaps: the `foam` object shape in foam.js, `foam.boot`, `foam.animation`, `foam.json2`, reserved-word packages (`foam.core.export` -> `$export`).
- 24: load the `genjava` / swift refinements too, so `javaCode`, `javaThrows`, `foam.java.*` exist in the types.
- 10: type enum reads as `Enum | string`.
- 10: ambient globals for third-party libraries (`Chart` 9, `ace` 1). A hand-written `declare const Chart: any`.
- 7 + 5 + 4 + 4: properties with a custom `adapt` take `any` in `$Args`; classes that override `initArgs` get an open `$Args`; import names allowed as create keys; `isInstance` typed so it does not narrow the else-branch to `never`.

Exact by reading (Task 1 sites and the residual), 24: adapt cases in TS2322 (8), Boot.js `foam.CLASS(m, true)` (2), template-method arity (3), Latch as thenable (3), genjava keys in create args (5), plain-object sink, `sourceCls_` and `class:` as create keys.

Estimated, 38: 13 from the residual property errors (sample 37), 25 from the residual baseline TS2322 (sample 12).

### B(i). foam-standards style source fixes (567)

- 417 exact: the `with` problem. 358 grammar names in `symbols` functions with no arguments (sym, seq, repeat, ...), 29 names inside files that use `with(...)` (for example colorlib.js `colorObj`), 30 `with` statements themselves (TS1101, TS2410, TS1300), TS2693 `string()`/`any()` in grammars.
- 27 exact: re-declared variables (TS2403 and similar) and a variable reused with another type.
- 16 by reading: declare abstract `get`/`set` on Slot (2 new), JSDoc fixes (6), async.js return type in JSDoc (3), SectionAxiom variable type (2), `package` and `arguments` as parameter names (3).
- 107 estimated: undeclared fields that code sets and reads (`this.timer`, `this.feedback_`, `this.delegate_`, PropertySlot `prop`/`obj`, Slot `get`). From the residual property sample: 8 of 37.

### B(ii). Say the real type (39, exact)

`of: 'foam.u2.Element'` where the factory returns an OverlayDropdown (36), and AddressCompleterField `autocompleter` (3). One `of:` line per property, about 8 files. This extends the step-2 rule; it was not tested in the experiment.

### B(iii). @types/node (86, exact)

TS2591 (81), plus `Buffer` reported as TS2552 (4), plus `require('./foam.js')` in foam_node.js (1).

### B(iv). Exclude non-production dirs (411, exact)

Path regex: `/(demos?|test|tests|swift|java)/`, `Test*.js`, `com/google/`, `Demo`. Largest: foam/demos (156), foam/swift (81), foam/java (101), com/google (23), tests.

### C. Real bugs (564)

- 86 verified site by site (Task 1 real sites plus baseline sites I opened). Almost all are one-line fixes.
- 65 duplicate object keys (TS1117), exact by grep. I opened 4 and checked all 45 in parsers/html/lib.js by script: 42 repeat the same value (harmless, cleanup only); 3 change the value: `'#35'` -> `'ť'` (should be `#`), `'#37'` -> `'Ź'` (should be `%`), `'nbsp'` -> `''`. The README's CronSchedule.js:140 example is in this group.
- 265 estimated: "cannot find name" outside `with` files and outside non-production paths. That is an implicit global (assignment with no `var`) or a name that is never defined (ReferenceError). Sample: 28 of 30 real, 2 were `Chart` (now in A). I assume about 95% of the 278 (lower 95% bound for 28/28 is about 88%).
  - Runtime-verified example: `foam.mlang.Month.f()` throws `ReferenceError: numberOfMonths is not defined` (Month.js:37).
- 148 estimated: residual property errors. Sample of 37 (plus the 12 verified in it): 12 real, about 32% (95% margin about +/-15 points).
  - Examples: `property: [` instead of `properties:` (ManyToManyRelationshipPropertyView.js:25), missing requires (LoggingDAO:135 ArraySink, ResetPasswordByCode:210, PrerequisiteLoader:136, CandlestickChartView:250), typos (RichTextView:140 `allowSelection` vs `allowSelections`, AnalyticEventsAgent:69 `traceIdKey` vs `traceIDKey`), `this.title` vs message `TITLE` (TicketSummaryView:77), `this.window` with no import (FooterView:137), removed `outerHTML` (PopupMenu:62).

### D. Hard (261)

- 78 exact: arithmetic on Date or string (TS2362/2363/2365, 51); `new Promise()` needs a JSDoc hint for a `resolve` with no argument (TS2810, 27).
- 37 by reading: DOM and TypeScript library typing (`Intl` options, `localStorage.setItem(number)`, `Array(6).fill()`), optional hooks guarded by `if (this.x)`, method `type:` that describes the Java side, NOP stubs.
- 146 estimated: the D share of the residual property sample (8 of 37, for example `Element.style`, `navigator.standalone`, `document.$UID`, `Date.setYear`, optional hooks), residual TS2322 (5 of 12), and the non-real 5% of "cannot find name".

### U. Could not tell (124)

Mostly reads of members that no class declares (`Select.maxSize`, `Input.dynamicSize`, `TreeGraph.expandIconWidth`, `CardSelectionView.isDisabled`), or that may come from a downstream app. 7 by reading, 117 estimated.

---

## 15 most convincing real bugs

Ranked by evidence and effect. "new" = from the 574; "baseline" = was already in the 2,134.

1. foam/mlang/If.js:40 (new): `return` on its own line, so `toString()` returns `undefined` (ASI).
2. foam/core/auth/ProfilePictureView.js:196 (new): wrong parenthesis; `isDragging$` goes to `myClass()`, so the `overlay-dragging` class never turns on.
3. foam/core/theme/customisation/ThemeImageUploadView.js:165 (also :134, :167) (new): `this.data[this.themeProp]` uses a Property object as the key. It writes a junk field and does not set the theme property (runtime-verified).
4. foam/mlang/Month.js:37 (baseline): `numberOfMonths` with no `this.`; `f()` throws ReferenceError (runtime-verified).
5. foam/dao/NotificationClientDAO.js:52 (new, reported at :49): `sink && sink.eof;` never calls `eof()`, and `select_` returns a sink, not a Promise.
6. foam/dao/MDAO.js:218 (new): `sink.arg1` on an Explain sink (a ProxySink, which has `delegate`); `plan()` gets `undefined`.
7. foam/u2/wizard/wizardflow/AddFacadeWizardlet.js:242 (new): reads `canSkipData` on the action, not on `alternateFlow`; always false. The sibling AlternateFlowWizardlet.js:54 is correct.
8. foam/u2/crunch/lab/SequenceReference.js:76 (new/moved): `this.changes.apply(seq)` on an array -> TypeError.
9. foam/core/column/ColumnConfigPropertyValue.js:81 (new, reported at :59): returns `''` on a missing axiom; the caller TableColumnOutputter.js:181 does `.colPath.join` -> TypeError.
10. foam/core/cm/view/CMBar.js:29 (new): `options:` is dropped (Bar2 uses `chartJSOptions`), so "legend: display false" is ignored.
11. foam/core/app/SupportMenu.js:33 (new): `openNewTab` is set on the Menu (dropped), not on its LinkMenu handler; the email link does not open in a new tab.
12. foam/core/auth/login/ClientLoginService.js:199 (new): `usernameRequired` vs property `usernameRequired_`; the flag is dropped.
13. foam/u2/qa/QAWizardView.js:243 (new): `rankedOutcomes` is not a property of QAOutcomeLog; the ranking is never stored.
14. foam/core/ticket/TicketSummaryView.js:77 (baseline): `this.title`, but the message is installed as `TITLE`; shows nothing (message names runtime-verified).
15. foam/doc/DocBrowser.js:588 (new): `browser.outerHTML` was removed in Element2 (Element2.js:24), so it inserts "undefined".

Close runners-up: ManyToManyRelationshipPropertyView.js:25 `property:` typo (baseline); TicketCitationView.js:13 and AlarmCitationView.js:13 property with no `name` (runtime: `of` is not overridden; baseline); parsers/html/lib.js:276, :317, :478 entity table duplicates; u2/CSS.js:15 `let document = X.document || document` (TDZ ReferenceError when `X.document` is missing); DAOBrowseControllerView.js:204-221 non-existent config members; FooterView.js:137 `this.window` with no import.

---

## Contradictions with the background and README

1. README step 1: "`create({...})` given a key that is not a property (FOAM accepts this and sets the key on the object)". Wrong. FOAM drops the key (`copyFrom` -> `unknownArg`, a NOP). Exceptions: `name$` keys, import names, classes that override `initArgs`.
2. "About 560 new lines": it is 574 new and 12 gone (net +562). 6 of the 574 are old errors re-worded at the same site.
3. Step 2 (+225) is mostly not "method bodies checked". 207 of the new errors are the `$Methods` union rejecting method objects with no JS `code` (Java-only or abstract). All are false alarms, fixed by one generator change.
4. README "FOAM mechanisms are NOT a problem" no longer holds for the new types. The checker misses: interfaces that list only some members (71 new), the `of:` default `FObject` (66), `name$` slot keys (65), imports used as create keys, custom `initArgs`, custom `adapt`, and enum `==` string.
5. README Limits: "Method arguments and return values are any" is out of date since step 1.
6. Flags: the generator's Node load has `java: true` and `web: true`, but `genjava` files are not loaded, so Java refinements are missing from the types.
7. The two error files have 2,243 / 2,827 lines, not 2,134 / 2,696, because of continuation lines. The error counts themselves are correct.

## Files in this scratchpad

- `new.txt`, `gone.txt`, `all.txt`: merged error lists.
- `classify.py`, `buckets.json`, `final_counts.txt`: Task 2 bucketing.
- `load.js`, `q*.js`: runtime checks against live FOAM.
- `ctx.py`, `fnname.py`, `errs.py`: helpers.
