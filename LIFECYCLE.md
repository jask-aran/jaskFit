# jaskFit core lifecycle (UI-independent)

The app is a **single-snapshot, single-writer event log**. Everything a
screen shows is either (a) the one published immutable snapshot, (b) an
editor-owned draft/selection that has not been committed, or (c) a pure
derivation recomputed from the snapshot. There is no second editable copy
of saved data, and no code outside the session may write storage.

Vocabulary used below, deliberately without UI names:

| Term | Meaning |
| --- | --- |
| Durable record | Plain JSON: `Food`, `Recipe` (template), `Preset`, `Settings`, or an `Event` (tagged union: Meal, Cook, Discard, WeighIn, GoalPeriod, IntakeStatus, Workout). Identity is `id`; a record may also own a *day slot* (goal/intake). |
| Entry | An amount of something inside a meal/cook/recipe. Carries `src` (food/recipe/cook/quick) **plus a snapshot of the source macros at entry time** (`per`, `amt`, `base`, named-unit conversion). Editing a source never rewrites history. |
| Draft / editor | Transient, owned by one editor instance. Holds staged edits, the revision it opened (`expected`), and pre-allocated ids for records it may create. Discarding a draft = dropping it; nothing was written. |
| Snapshot | The validated, frozen, decoded log (`settings, events, foods, recipes, presets`) plus storage metadata (document origins, blocked recipes). The only readable state. Unchanged collections keep identity so derivations don't recompute needlessly. |
| Document partition | Storage unit: `root` (settings, presets, a `goals` list, `day-YYYY-MM-DD` event buckets), `foods`, `recipes`. A record's diary date always derives from its own timestamp `at`, not from its bucket. |
| Derived | Recomputed from the snapshot on publication: day totals, diary, fridge balances, weight trend, energy/maintenance estimate, goal budgets, training summaries. Never stored, never edited. |

## 1. Overall: boot → snapshot → derive; commands loop back through the writer

```mermaid
flowchart TD
    BOOT["Process start<br/>start store, then render"] --> SEL{"Hosted store<br/>available?"}
    SEL -->|"yes"| HOSTED["Hosted backend<br/>3 collection subscriptions"]
    SEL -->|"no"| LOCAL["Local backend<br/>single JSON value + storage events"]
    HOSTED --> WAIT["loading(starting → backend)<br/>wait: all 3 collections ready"]
    LOCAL --> WAIT
    WAIT --> SNAP["decode + validate + freeze<br/>→ publish immutable Snapshot"]
    SNAP --> DERIVE["Derived views recomputed<br/>diary · fridge · trend · energy · goals · training"]
    DERIVE --> READ["Any caller reads snapshot<br/>or opens an editor on it"]
    READ --> DRAFT["Draft / selection<br/>owns expected revision + new ids"]
    DRAFT --> CMD["Feature command<br/>capture + parse input NOW"]
    CMD --> TX["transact() — single per-connection queue"]
    TX --> PUB{"Write acknowledged<br/>AND new snapshot published?"}
    PUB -->|"yes"| SNAP
    PUB -->|"write failed"| ERRW["error/write<br/>old snapshot kept, retryable"]
    ERRW --> CMD
    PUB -->|"source lost/corrupt"| ERRS["error/source<br/>read-only until valid snapshot"]
    ERRS --> WAIT
```

Food-database loading and app updates are side channels: the bundled food
catalogue loads once after first paint (one shared load, validated once),
and searches are read-only lookups that may *propose* a new `Food` — saving
it still goes through the same command path (`saveScannedFood` re-checks at
the queue head whether the id/barcode was meanwhile saved).

## 2. The universal write lifecycle (every mutation, no exceptions)

```mermaid
flowchart TD
    A["1. Capture & parse<br/>clone/validate caller input<br/>before queueing"] --> B["2. Enqueue on connection tail<br/>later ops see earlier results"]
    B --> C{"3. Writable?<br/>same connection owner<br/>mode ≠ error/source"}
    C -->|"no"| X1["Reject:<br/>not connected / unavailable"]
    C -->|"yes"| D["4. Prepare against LATEST snapshot<br/>resolve target at commit time<br/>checkRevision(expected)"]
    D -->|"stale"| X2["Reject: 'changed — reopen'<br/>queue is NOT poisoned"]
    D -->|"ok"| E["5. plan() — pure<br/>barcode & day-slot uniqueness<br/>recipe graph acyclicity<br/>≤1 active workout · fridge inventory<br/>event-kind immutable per id"]
    E -->|"invalid"| X2
    E --> F{"6. Writes planned?"}
    F -->|"none"| RET["Return result<br/>no state change"]
    F -->|"yes"| G["7. phase = saving<br/>(snapshot still readable)"]
    G --> H["8. backend.commit(writes)<br/>local: one atomic replace, Web-Lock + revision CAS<br/>hosted: sequential per-document set/delete<br/>CAS per document vs planned revision"]
    H -->|"failure"| W["phase = error/write<br/>publish latest snapshot, keep for retry"]
    H -->|"ok, snapshot advanced"| I["9. ready<br/>publish new snapshot → derivations recompute"]
    H -->|"ok, but no new snapshot"| W2["phase = error/source<br/>'could not reload' — read-only"]
```

Invariants that make this safe:

- **Validate before the first write.** `plan()` fails on a broken recipe
  graph, a negative pot balance, a second active workout, a duplicate
  barcode/day-slot, or a kind change — before any document is touched.
- **Optimistic revision checks inside the queue.** Editors pass the exact
  revision they opened (or `"absent"` for insert-only/undo). The check runs
  against the newest snapshot, after any concurrent write or subscription
  update — a stale editor fails loudly instead of overwriting.
- **Pre-allocated ids make retries idempotent.** An editor owns its new
  record ids up front. If a hosted multi-document save partially succeeds
  (`"only x of y documents saved"`), retrying with the same editor reuses
  the same ids and recognises its own already-saved parts.
- **Failure never poisons the queue.** The tail always settles; the next
  operation prepares against whatever the latest snapshot is.
- **Publication requires a new snapshot.** A commit only counts as success
  when a snapshot different from the pre-write one is published; otherwise
  the session degrades to read-only rather than pretending.
- **Old connections are dead.** Restarting the store (or a reconnect)
  invalidates the previous owner token; its late callbacks and queued
  writes are rejected.

## 3. Session (connection) lifecycle

```mermaid
stateDiagram-v2
    [*] --> loading_starting: startStore()
    loading_starting --> loading_backend: backend chosen<br/>(hosted else local)
    loading_backend --> ready: first complete snapshot decoded
    ready --> saving: transact with ≥1 write
    saving --> ready: new snapshot published<br/>(interim snapshots keep 'saving')
    saving --> error_write: commit failed<br/>(snapshot kept, writable)
    error_write --> saving: retry command
    ready --> error_source: source error / corrupt doc<br/>(snapshot kept, READ-ONLY)
    saving --> error_source: no reload after commit
    error_write --> error_source: source error
    error_source --> ready: next valid complete snapshot
    ready --> loading_starting: stopStore()<br/>(unsubscribe, timers cleared)
    error_write --> loading_starting: stopStore()
    error_source --> loading_starting: stopStore()
    loading_starting --> [*]: stopped
```

Access policy derived from the phase: `loading` without snapshot =
unavailable; `error/source` = read-only (commands rejected, snapshot still
shown); everything else with a snapshot = writable. A legacy recipe cycle
surfaces as a non-blocking warning on `ready` (`blockedRecipes`), never as
a write failure.

## 4. Entity lifecycles

### 4a. Food and Recipe (templates)

```mermaid
flowchart TD
    subgraph FOOD["Food"]
        F0["Absent"] --> F1["Draft editor<br/>(expected = opened revision)"]
        F1 --> F2["Saved (immutable)<br/>macros per 100g / 100ml / serving + named units"]
        F2 -->|"edit / delete"| F1
        F2 -->|"referenced by entries"| F3["Entries keep their own<br/>macro + unit snapshots"]
    end
    subgraph RECIPE["Recipe template — acyclic graph over foods + other recipes"]
        R0["Absent"] --> R1["Draft: ingredients are Entries<br/>+ yieldG / serves"]
        R1 --> R2{"plan: resolveRecipes<br/>topological, after all sources"}
        R2 -->|"new cycle / new link<br/>between blocked recipes"| RX["Reject"]
        R2 -->|"ok"| R3["Saved (resolved)<br/>ingredient snapshots refreshed<br/>from current sources"]
        R2 -->|"legacy cycle"| R4["Saved but BLOCKED<br/>original snapshots kept,<br/>warning shown, repairable in stages"]
        R4 -->|"edit removes links"| R3
        R3 -->|"used as ingredient"| R5["Parent templates refresh<br/>in topological order"]
        R3 -->|"cooked"| COOKREF["Cook may carry recipeId<br/>+ optionally save a new template"]
    end
```

Refresh rules (the subtle part): in a template, an entry measured in a
*named unit* (slice, serving) follows a corrected conversion — amount is
recomputed `amt/unitAmt × newUnitAmt`; a gram-measured entry keeps its
grams; if the source's base changed or vanished, the old snapshot is kept.
Meals and real cooks are **never** refreshed. A template explicitly
measured in slices/servings therefore tracks corrections, while history
stays frozen.

### 4b. Meal — the immediate-save exception

Meals have no draft-copy lifecycle: the editor owns only a *selection*
(day + band, optionally a pinned meal id), never a second copy of the meal.

```mermaid
stateDiagram-v2
    [*] --> NoMealInBand: selection = day+band, none found
    NoMealInBand --> Saved: add item(s)<br/>(creates meal, pre-allocated id,<br/>band time as `at`)
    Saved --> Saved: add / edit / remove item<br/>(revision-checked vs opened items)
    Saved --> Saved: move time<br/>(may cross midnight / day)
    Saved --> [*]: remove last item<br/>(meal deleted)
    NoMealInBand --> Saved: portion appended<br/>by a cook save (same transaction)
```

Commit-time resolution is the key property: adding resolves *the current*
meal in that band when the queued operation runs, so simultaneous
additions merge instead of overwriting. An explicit meal id pins the
operation — if that exact record changed, it conflicts instead of falling
through to another meal that now occupies the band. Different meals may
share a band (older logs); the earliest is the append target.

### 4c. Cook (pot) → fridge → meal / discard

```mermaid
flowchart TD
    C0["Draft<br/>blank · from template · from saved cook<br/>editor owns pot/template/meal/item ids"] --> C1["Cooking<br/>ingredients (Entries)"]
    C1 --> C2{"Weigh<br/>cookedG &gt; 0"}
    C2 -->|"typed value<br/>(typed 0 never accepted;<br/>blank ⇒ raw ingredient grams)"| C3["Portions<br/>new cooks only:<br/>eat-now grams as instruction"]
    C2 -->|"≤ withdrawals already taken"| CX["Reject: cannot shrink pot<br/>below what was eaten/thrown"]
    C3 --> SAVE["One saveCook transaction<br/>[ optional new template ] + pot<br/>+ portion appended to meal<br/>(single hosted document via batchDay)"]
    C2 -->|"editing saved cook"| SAVE2["saveCook without portion composition"]
    SAVE --> FRIDGE["In fridge (derived)<br/>balance = cookedG − meal withdrawals<br/>− discards · shown while balance &gt; 0"]
    SAVE2 --> FRIDGE
    FRIDGE -->|"eat portion"| EAT["Append cook-entry to a meal<br/>inventory-checked at plan time"]
    EAT --> FRIDGE
    FRIDGE -->|"reconcile: weigh actual left"| REC{"allocation(left, actual, choice)"}
    REC -->|"ate"| R1["Meal event today (or chosen day)"]
    REC -->|"threw"| R2["Discard event"]
    REC -->|"split"| R3["Meal + Discard events"]
    R1 --> DONE["One reconcileCook transaction<br/>rechecks balance unchanged<br/>since editor opened"]
    R2 --> DONE
    R3 --> DONE
    DONE --> FRIDGE
    FRIDGE -->|"delete cook"| DEL["Cook gone<br/>historical meal snapshots remain;<br/>new withdrawals rejected"]
    SAVE -.->|"hosted partial failure"| RETRY["Retry reuses SAME ids<br/>already-saved template recognised"]
    RETRY --> SAVE
```

A portion in a cook plan is only an *instruction* (`meal target + grams +
item id`) resolved against the latest meal at commit time — it never
embeds a stale copy of the meal. The pot, an optional new template, and
the appended portion are planned together and anchored to one hosted
document (`batchDay`) so a midnight-crossing meal can't split the batch.

### 4d. Workout

```mermaid
stateDiagram-v2
    [*] --> Running: start (new id)<br/>or start from preset/history<br/>(seeds planned sets)
    Running --> Paused: pause<br/>(bank activeMs at `since`)
    Paused --> Running: resume<br/>(new `since`, monotonic)
    Running --> Completed: finish<br/>(bank activeMs, endedAt,<br/>optional reportedKcal)
    Paused --> Completed: finish
    Running --> [*]: cancel<br/>(event deleted)
    Paused --> [*]: cancel
    [*] --> Completed: manual record<br/>(durationSec ⇒ activeMs,<br/>start backdated; sets optional)
    Completed --> Completed: correct sets / notes<br/>(clock can NOT reopen)
```

Invariants: at most **one** non-completed workout in the whole log
(enforced in decode *and* plan); the clock is a single boundary
(`since` xor `pausedAt` xor `endedAt` — conflicting states are rejected,
never merged); `activeMs` is banked time, so no timer needs to survive
reload or suspension (live duration = banked + `now − since`); only
**completed** workouts enter training totals, history, and records.
Presets are separate reusable templates (unique by name — saving a
same-named preset replaces it); starting one creates a brand-new workout.

### 4e. Weigh-in, profile/settings, goal, intake

```mermaid
flowchart TD
    subgraph W["WeighIn"]
        W0["Editing<br/>(one fixed day & id;<br/>photos staged as blobs)"] --> W1["Saving<br/>upload photos first,<br/>cache id per blob"]
        W1 --> W2["Saved<br/>latest reading of its day<br/>= that day's observation"]
        W2 -->|"correct same day"| W0
    end
    subgraph P["Profile / Settings"]
        P0["Opened: original snapshot<br/>+ patch of only touched fields<br/>+ maybe edited weight"] --> P1{"Confirm or close?"}
        P1 -->|"close / skip"| PX["Discarded<br/>untouched weight creates NO reading"]
        P1 -->|"confirm"| P2["One transaction:<br/>revised settings<br/>+ optional same-day WeighIn"]
        P2 --> P3["Saved with profileHistory<br/>previous formula inputs kept<br/>per effective date, same-day edits coalesce"]
    end
    subgraph G["GoalPeriod + IntakeStatus"]
        G0["Draft anchored to<br/>one effective day, stable ids,<br/>expected goal+weight revisions"] --> G1{"Project<br/>by-intake: fixed kcal<br/>by-date: weight+date or rate"}
        G1 -->|"invalid"| GX["Reject"]
        G1 -->|"valid"| G2["Save transaction<br/>[ optional WeighIn ] + Goal"]
        G2 --> G3["Active from `from` until next goal<br/>daily budget DERIVED:<br/>fixed, or weekly-reviewed<br/>(floors, ±weekly-change cap;<br/>initial goal never rewritten)"]
        G4["IntakeStatus: one per day<br/>complete / partial / auto(=none)"] --> G5["Overrides inference;<br/>absent ⇒ inferred from<br/>meals (total + time spread vs formula)"]
    end
    W2 -.->|"anchors"| EST["Energy estimate<br/>(see §5)"]
    P3 -.->|"formula inputs as of each day"| EST
    G4 -.-> EST
```

Settings-tab fields without a confirm button commit per-field on
blur/Enter/suspension (`idle → editing → saving → idle`, sharing one
in-flight save); the profile sheet stages everything until confirmation.
Both paths land in the same `saveProfile`/`saveSettings` transaction shape
and compare only the fields being changed, so a second tab's newer
measurement is detected rather than clobbered. On a hosted retry, an
already-committed identical reading (same id, timestamp, photos) is
recognised as this editor's own partial success.

### 4f. Backup

```mermaid
flowchart TD
    EXP["Export<br/>snapshot → JSON v1<br/>(photo references only, not bytes)"] --> FILE["File"]
    FILE --> IMP["Import<br/>parse EVERYTHING first<br/>(readBackup)"]
    IMP --> CHK{"restoring-mode checks<br/>duplicate day-slots,<br/>barcode collisions, empty meals"}
    CHK -->|"invalid"| REJ["Reject before any write"]
    CHK -->|"valid"| MERGE["Same transact + plan pipeline<br/>merge (never blind replace)"]
```

## 5. Derived state — recomputed, never stored

```mermaid
flowchart TD
    S["New snapshot published"] --> D1["Diary<br/>events grouped by dateKey(at):<br/>meal totals from entry snapshots,<br/>latest weigh-in per day,<br/>active goal + daily target"]
    S --> D2["Fridge listing<br/>cooks with balance &gt; 0 + age"]
    S --> D3["Weight trend<br/>latest reading per day,<br/>Holt smoothing level"]
    D3 --> D4["Energy / maintenance estimate<br/>chronological pass:<br/>coverage per day → matched intake/weight pairs<br/>→ Theil–Sen slope → confidence<br/>(decays, half-life 42d;<br/>only anchored by a LATER weigh-in)"]
    D4 --> D5["Goal budgets<br/>weekly review against estimate"]
    S --> D6["Training summaries<br/>completed workouts only"]
    D1 & D4 & D5 --> VIEWS["Day / week / month / trends / fridge<br/>— pure functions of the snapshot"]
```

Because derivations are pure functions of the frozen snapshot (plus
per-memo caches keyed on collection identity), backfilling a past meal or
weigh-in correctly re-derives every affected day — nothing downstream
needs invalidation logic, and nothing derived can drift from the log.

## 6. Storage partitions and the two backends

```mermaid
flowchart TD
    PLAN["plan() groups changes by document<br/>settings · presets · goals · day-buckets · foods · recipes"]
    PLAN --> LOCAL["Local: ONE JSON replace<br/>of the whole cal.v1 value<br/>(all-or-nothing; revision CAS;<br/>Web Lock across tabs;<br/>storage events sync other tabs)"]
    PLAN --> HOSTED["Hosted: sequential set/delete<br/>per document (no cross-doc transaction)<br/>CAS vs planned revision per doc"]
    HOSTED --> ORIGIN["Edited/moved record keeps its<br/>ORIGINAL document key even across<br/>midnight; diary date from `at`"]
    ORIGIN --> ECHO["Subscription echo<br/>classified as own write vs concurrent"]
```

Consequences: locally, a multi-record change (meal move across midnight,
cook + portion) lands atomically. On the host it cannot — hence batch
anchoring, per-document compare-and-swap, partial-save reporting, and
identical-id retries. Two independent devices can still race between
observation and acknowledgement; the revision checks catch observed
changes, not unobserved ones.

## 7. Navigation / editor-stack lifecycle (the only host-coupled part)

```mermaid
stateDiagram-v2
    [*] --> Base: view ∈ {day, week, month, fridge,<br/>recipes, foods, trends, workouts, settings}
    Base --> Stack: OPEN sheet (push)
    Stack --> Stack: OPEN (push nested)<br/>REPLACE (swap top)
    Stack --> Stack: BACK (pop one)
    Stack --> Base: BACK_TO_EDITOR (pop to<br/>nearest meal/cook/recipe)<br/>CLOSE (drop all)
    Base --> Base: DATE / SHIFT selected day
    Base --> Base: TODAY (midnight)<br/>selected day advances ONLY<br/>if it was 'today'
```

View selection, selected date, and the sheet stack are three independent
axes. Each stack entry gets its **own editor instance**; a nested picker
inherits the editor of the entry beneath it (so Lunch → Dinner → Back
never loses Lunch), and reopening the same route is a fresh identity.
Dropping a stack entry drops its draft — except meals, which already
saved each change. Any host (web, native shell, tests, an in-page API)
can drive the same commands; nothing in §§1–6 depends on which host that
is. First-run is just a state of the log: `loaded && !onboarded` opens
onboarding, and a restored log with `onboarded=false` requires it again.

## 8. Failure & retry matrix

| Failure | Published state | Draft/editor state | Recovery |
| --- | --- | --- | --- |
| Stale revision (another tab/device wrote first) | Unchanged (newer snapshot) | Kept; ids retained | Reopen / re-confirm against latest |
| Validation failed in `plan()` | Unchanged | Kept | Fix input, resubmit |
| Backend write failed (none written) | `error/write`, old snapshot writable | Kept | Retry same command |
| Hosted partial write (x of y docs) | `error/write`; saved docs visible via subscription | Kept, same ids | Retry — own saved parts recognised |
| Source lost / corrupt / undecodable | `error/source`, snapshot read-only or unavailable | Commands rejected | Valid complete snapshot from source resumes `ready` |
| Commit ok but no new snapshot | `error/source` ("could not reload") | Kept | Source recovers |
| Recipe cycle (legacy data) | `ready` + `blockedRecipes` warning | — | Repair links in stages; new cycles rejected |
| Photo upload ok, diary save fails | Orphan asset possible (references only policy) | Blob→id cached per editor | Retry reuses uploaded ids |

## Appendix: where each abstract box lives in this codebase

| Abstract concept | Code |
| --- | --- |
| Session phases, write queue, publication gate | `src/store/session.ts` |
| Document partitioning, pure `plan()` validation, snapshot decode | `src/store/documents.ts`, `src/domain/codec.ts` |
| Local / hosted backends, CAS, subscription echoes | `src/store/backend.ts` |
| Public commands (meals, kitchen, workouts, profile, backup) | `src/store/{meals,kitchen,workouts,profile,backup,events}.ts`, re-exported by `src/store/store.ts` |
| Record & graph semantics (fridge inventory, recipe resolution, entry snapshots) | `src/domain/{types,entry,fridge,recipes,meals,identity}.ts` |
| Workout clock transitions | `src/machines/workout.ts` |
| Cook draft flow (cook → weigh → portions, plan ids) | `src/machines/cook.ts` |
| Weigh-in / profile / goal draft lifecycles | `src/machines/{weigh,profile,goal}.ts` |
| Editor ownership per stack entry; meal immediate-save selection | `src/sheets/{editors,mealDraft,draft}.ts` |
| Derived diary, trend, energy estimate, goal budgets | `src/domain/{diary,weight,energy,goals}.ts`, `src/store/derived.ts` |
| Photo bytes vs references | `src/services/photos.ts` (bytes: IndexedDB locally / assets service hosted; records hold references) |
| Navigation axes (view / date / stack) | `src/machines/app.ts`, `src/ctx.ts` |
