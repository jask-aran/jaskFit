# jaskFit catalog Worker

Takes custom exercises the app sends for review. Not deployed yet; see the comment at the top of `wrangler.jsonc`.

- `POST /v1/submissions` stores name, body part, equipment and a random install id. No read route.
- Review happens in chat: an agent with access to the D1 database looks at `submissions WHERE status = 'new'`,
  accepts, merges into an existing variant or rejects each, and records the decision.
- Publishing: write `jaskfit/exercises.json` to the update bucket as `{ "version": N, "exercises": [{ name, part, equip, cardio?, replaces? }] }`
  with a higher version than before, and add a row to `catalog_versions`. The app fetches it on launch; `replaces`
  lets an official name stand for names people typed, so their history follows without rewriting any workout.
