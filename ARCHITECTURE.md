# jaskFit architecture review

## Scope and method

At `55a369d`, 86 TypeScript modules have 344 static runtime links. `tests/architecture.test.mjs` parses local import and re-export declarations, excluding type-only imports. The counts exclude dynamic imports, package internals and the external Conduit UI library. The scan found no static cycle. It checks for rendering and storage dependencies in the domain and for direct browser API references such as `fetch` or `localStorage`. This is a dependency check. It cannot prove runtime isolation.

The review covers the installed app and the injected hosted adapter. Hosted checks use a test double for the repository's existing methods. No real account or personal diary was used.

## What owns the data

| Responsibility | Source | Invariant |
| --- | --- | --- |
| Navigation | `machines/app.ts`, `ctx.ts`, `App.tsx` | XState owns the selected date, active view and sheet stack. A leaving sheet may still exist in the DOM after it loses ownership. |
| In-progress edits | `sheets/editors.ts`, `sheets/mealDraft.ts`, `sheets/draft.ts`, `sheets/pick.ts` | A picker inherits its editor from the stack. Meals save immediately. Recipes and pots remain drafts until saved. |
| Durable records | `domain/types.ts`, `domain/codec.ts` | Foods, recipe templates, events and settings are JSON. IDs identify records. A timestamp determines the diary date. |
| Storage and consistency | `store/session.ts`, `store/documents.ts`, `store/backend.ts` | Validate and plan before writing. Publish immutable copies after a successful write or a subscription snapshot. |
| Derived data | `store/derived.ts`, `domain/diary.ts`, `domain/fridge.ts`, `domain/goals.ts`, `domain/workout.ts` | Daily totals, inventory, training summaries and reviewed targets are recomputed. They have no second editable copy. |
| Public commands | `store/store.ts`, `store/{events,meals,kitchen,workouts,profile,backup}.ts`, `services/tracker.ts` | Screens call feature commands. Only the session owns document maps. In-page workout and intake commands use the same write queue. |
| Food search | `services/foods.ts`, `domain/foodSearch.ts` | The service validates the bundled tuples and shares one load. The domain ranks and groups foods. A local correction survives another lookup. |
| Media | `services/photos.ts` | The weigh-in contains references. Local image bytes live in IndexedDB. Hosted bytes use the assets service. |

### Record semantics

A food is a reusable nutrition label. An entry gives its source, base amount, nutrient snapshot and optional serving conversion. Meals and actual cooks preserve snapshots. Templates depend on other templates through an acyclic graph. A template explicitly measured in slices or servings follows a corrected serving size. A template measured in grams keeps its grams.

An event is a tagged union. A meal can draw from several cooks. Each cook has a balance derived from the pot, withdrawals and discards. Deleting a cook leaves historical meal snapshots intact. A workout owns its sets and one clock state. Only completed workouts enter training totals. An intake decision has one effective day. A goal period has a start date and either a fixed budget or a weight and deadline. Multiple weigh-ins can exist on one date, and the latest is the observation for that day.

A document is a storage partition. Local `cal.v1` writes replace one JSON value. Hosted storage supports single-document writes. An event edited on the host retains its original document key even if the diary date changes. Related fridge records can share a document. A recipe and a cook still live in separate collections. A failure between them can leave the recipe saved, and a retry must reuse its ID.

## Findings and changes

1. **Editor ownership.** Two singletons previously served the entire stack. The browser reproduced a switch from Lunch to Dinner that lost Lunch on Back. `EditorContext` now gives each editor its own selection or draft. A picker and a delayed callback retain the correct owner. A new opening of the same route has a distinct identity. Recipe Save and Delete compare against the last revision this editor saved or opened. Back, a second tab and repeated saves have browser regression tests.
2. **Connection state.** The original store handled startup, subscriptions, a write queue and every feature command. `createLogSession` now publishes one model with a phase, snapshot and access policy. A failed write leaves the previous snapshot available for retry. A failed source makes the snapshot read-only until a valid update arrives. The session rejects commands from an old connection. The dependency test checks that only the session imports the adapters or document planner.
3. **Identity and recovery.** New backup merges reject ambiguous decisions for one day, duplicate barcodes and empty meals before writing. Different meals can share the same band. A command naming a saved meal cannot fall through to another one. A legacy recipe cycle keeps its original snapshots and reports affected IDs in `storeStatus().blockedRecipes`. Unrelated recipes continue to refresh. Edits can repair the cycle in stages. New cycles are rejected.
4. **Profile lifetime.** First run uses the saved onboarding flag and sheet stack. The profile sheet stages edits until confirmation. Close skips the unconfirmed changes. The Settings tab commits numeric fields on blur, Enter, navigation or app suspension. An untouched weight field never creates a reading. An explicit correction for the same day retains its timestamp and photos. The profile history keeps formula inputs as of each day.
5. **Cook lifetime.** `createCookFlow` owns the steps from cooking through weighing to portion allocation. It rejects typed zero, refuses to shrink a pot below withdrawals and bounds the portion count after Back. `CookPlan` carries the pot and a possible portion instruction. The save command appends against the latest meal and writes it with the pot, including when the hosted meal moved across dates.
6. **Food database.** The bundled data has 12,456 foods. One tablet rounded to zero grams and prevented the containing food from being saved. The loader retains the usable units and excludes that unknown conversion and a redundant gram unit. All 25,386 remaining named units pass the library reader. The generator preserves very small weights and parses mixed fractions. The original CSV releases were unavailable locally. The generator checks used synthetic rows.

## Remaining limits

- The hosted API exposes no conditional write or cross-document transaction. Revision checks catch observed changes. Two independent devices can still race between observation and acknowledgement. A hosted recipe update may succeed before a pot write fails. Retry reuses the original IDs. Locally, Web Locks serialise cooperating tabs when available.
- JSON exports currently contain photo references. A clean device needs the local image bytes as well. A successful upload followed by an unsuccessful diary save may leave an unreferenced asset. Deleting assets safely would require a verified ownership and reference policy.
- The browser checks use synthetic diaries. They do not prove the accuracy of an individual's maintenance estimate. Incomplete intake, systematic omissions and delayed or noisy weigh-ins limit what the estimator can learn.

## Verification

Run `npm test` for domain, transition, dependency and storage checks. Run `npm run test:recovery` for competing changes, onboarding restores and profile edits. Run `npm run test:dom` for flows in a private Chrome profile using an in-memory production build and synthetic data. The browser test checks state and DOM content. It does not verify visual fidelity, a real device, camera hardware or hosted service behaviour.
