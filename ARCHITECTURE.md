# jaskFit architecture review

## Scope and method

At `c3896d7`, the TypeScript syntax tree contains 66 source modules and 260 static runtime links between them. `tests/architecture.test.mjs` parses local import and re-export declarations, excluding type-only imports. The counts exclude dynamic imports, package internals and the external Conduit UI library. No static cycle was found. The domain imports neither a rendering framework nor a storage adapter.

The review covers the installed app and the injected hosted adapter. Hosted checks use a test double for the repository's existing methods. No real account or personal diary was used.

## What owns the data

| Responsibility | Source | Invariant |
| --- | --- | --- |
| Navigation | `machines/app.ts`, `ctx.ts`, `App.tsx` | XState owns the selected date, active view and sheet stack. A leaving sheet may still exist in the DOM after it loses ownership. |
| In-progress edits | `sheets/mealDraft.ts`, `sheets/draft.ts`, `sheets/pick.ts` | The picker must append to its originating editor. A cancelled draft must leave no diary entry. |
| Durable records | `domain/types.ts`, `domain/codec.ts` | Foods, recipe templates, events and settings are JSON. IDs identify records. A timestamp determines the diary date. |
| Storage and consistency | `store/store.ts`, `store/documents.ts`, `store/backend.ts` | Validate and plan before writing. Publish immutable copies after a successful write or a subscription snapshot. |
| Derived data | `store/derived.ts`, `domain/diary.ts`, `domain/fridge.ts`, `domain/goals.ts`, `domain/workout.ts` | Daily totals, inventory, training summaries and reviewed targets are recomputed. They have no second editable copy. |
| Media | `services/photos.ts` | The weigh-in contains references. Local image bytes live in IndexedDB. Hosted bytes use the assets service. |

### Record semantics

A food is a reusable nutrition label. An entry gives its source, base amount, nutrient snapshot and optional serving conversion. Meals and actual cooks preserve snapshots. Templates depend on other templates through an acyclic graph. A template explicitly measured in slices or servings follows a corrected serving size. A template measured in grams keeps its grams.

An event is a tagged union. A meal can draw from several cooks. Each cook has a balance derived from the pot, withdrawals and discards. Deleting a cook leaves historical meal snapshots intact. A workout owns its sets and one clock state. Only completed workouts enter training totals. An intake decision has one effective day. A goal period has a start date and either a fixed budget or a weight and deadline. Multiple weigh-ins can exist on one date, and the latest is the observation for that day.

A document is a storage partition. Local `cal.v1` writes replace one JSON value. Hosted storage supports single-document writes. An event edited on the host retains its original document key even if the diary date changes. Related fridge records can share a document. A recipe and a cook still live in separate collections. A failure between them can leave the recipe saved, and a retry must reuse its ID.

## Findings at the review checkpoint

1. **Draft ownership can cross editors.** `appMachine` can stack editors. `mealDraft.ts` has one module-level store with five direct importers. `draft.ts` has another shared by recipe and cook, with four direct importers. A second mount calls `resetMeal` or `resetDraft` even while an older editor remains mounted. The submission guard protects completion callbacks but cannot restore overwritten draft content. Verify nested editors, Back, picker targeting and delayed results.
2. **Connection state has several writers.** Twenty modules import `store/store.ts`. The same module owns startup, subscription callbacks, readiness, the save queue, conflict checks, imports and feature commands. `state.loaded` can remain true when `session.current` is unavailable following a subscription error. Preserve the last readable snapshot while stating explicitly whether a write can proceed. Separate connection and transaction ownership from feature commands.
3. **Import identity and recovery need explicit policies.** A unique ID check alone misses two goals or intake decisions for one effective date. A merge can accept both and keep only the last. A legacy recipe cycle can block loading otherwise valid records. Reject ambiguous new imports before writing and preserve access to recoverable historical data without rewriting it on startup.
4. **Settings have two edit lifecycles.** Profile fields write on each keystroke. Weight stays in a local signal until Done, while `completeOnboarding` skips a reading if one already exists. The Settings sheet can show a weight edit that is ignored when a reading already exists. The ordinary Settings page omits the weight field. Exercise an onboarding restore with existing readings separately from a first run.
5. **The hosted API cannot guarantee a cross-device transaction.** Revision checks catch observed changes, and Web Locks serialise cooperating local tabs. The injected hosted API exposes no conditional write or cross-document transaction in this repository. Simultaneous remote writes between observation and acknowledgement remain a risk.
6. **A JSON export is incomplete for photos.** It contains photo references. A restore on a clean device does not carry local image bytes. A successful image upload followed by an unsuccessful diary save can also leave an unreferenced asset. Avoid deleting assets automatically without a verified ownership and reference policy.

## Verification

Run `npm test` for domain, transition, dependency and storage checks. Run `npm run test:dom` for flows in a private Chrome profile using an in-memory production build and synthetic data. The browser test checks state and DOM content. It does not verify visual fidelity, a real device, camera hardware or hosted service behaviour.
