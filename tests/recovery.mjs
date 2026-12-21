import { runChrome } from "./chrome.mjs";

// A separate empty browser origin for malformed, partial and conflicting
// snapshots. No fixture is allowed to touch a real diary.
function seed() {
  const oats = {
    id: "oats", name: "Oats", base: "g", src: { kind: "quick" },
    amt: 100, per: { kcal: 350, p: 13, c: 58, f: 7 },
  };
  const recipe = { id: "bowl", name: "Bowl", ingredients: [oats], serves: 2 };
  localStorage.setItem("cal.v1", JSON.stringify({
    root: { settings: { onboarded: true } }, foods: {}, recipes: { bowl: recipe },
  }));
}

function helpers() {
  const assert = (ok, message) => { if (!ok) throw new Error(message); };
  const until = (test, description) => new Promise((resolve, reject) => {
    const observer = new MutationObserver(check);
    const timer = setTimeout(() => {
      observer.disconnect();
      if (test()) { resolve(); return; }
      reject(new Error("Missing " + description + " in " + document.body.innerText.slice(-280)));
    }, 3000);
    function check() {
      if (!test()) return;
      clearTimeout(timer);
      observer.disconnect();
      resolve();
    }
    observer.observe(document, { childList: true, subtree: true, characterData: true, attributes: true });
    check();
  });
  const top = () => [...document.querySelectorAll(".sheet-host:not([data-leaving])")].at(-1);
  const field = name => top()?.querySelector('[aria-label="' + name + '"]');
  const type = (name, value) => {
    const el = field(name);
    assert(el, "Missing field " + name);
    el.value = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const button = text => [...top().querySelectorAll("button")].find(b => b.textContent.trim().startsWith(text));
  const click = text => {
    const b = button(text);
    assert(b && !b.disabled, "Missing or disabled " + text);
    b.click();
  };
  const read = () => JSON.parse(localStorage.getItem("cal.v1"));
  const sync = edit => {
    const data = read();
    edit(data);
    const newValue = JSON.stringify(data);
    localStorage.setItem("cal.v1", newValue);
    window.dispatchEvent(new StorageEvent("storage", { key: "cal.v1", newValue }));
  };
  window.fixture = { assert, until, top, field, type, button, click, read, sync };
  return until(() => window.__app && document.querySelector(".dayscreen"), "Home");
}

async function recipes() {
  const { assert, until, field, type, button, click, read, sync } = fixture;
  window.__app.send({ type: "OPEN", sheet: { name: "recipe", recipeId: "bowl" } });
  await until(() => field("Recipe name")?.value === "Bowl", "recipe");
  for (const text of ["0", "not a number", "-20"]) {
    type("Cooked weight", text);
    assert(button("Save")?.disabled, "Invalid yield accepted as blank");
  }
  type("Cooked weight", "125.5");
  for (const name of ["Hot bowl", "Warm bowl"]) {
    type("Recipe name", name);
    await until(() => button("Save") && !button("Save").disabled, "editable recipe");
    click("Save");
    await until(() => read().recipes.bowl.name === name && button("Cook it"), "saved recipe");
  }
  assert(read().recipes.bowl.yieldG === 125.5, "Valid fractional yield was lost");
  type("Recipe name", "My edit");
  await until(() => button("Save") && !button("Save").disabled, "ready before second tab");
  sync(log => { log.recipes.bowl.name = "Changed elsewhere"; });
  click("Save");
  await until(() => read().recipes.bowl.name === "My edit" || document.body.innerText.includes("recipe has changed"), "conflict");
  assert(read().recipes.bowl.name === "Changed elsewhere", "Recipe Save overwrote a newer version from another tab");
  assert(field("Recipe name")?.value === "My edit", "Lost the unsaved recipe");
  return "Two consecutive recipe saves worked. A later stale edit preserved the other tab's version and the draft.";
}

async function tabFields() {
  const { assert, until, read } = fixture;
  const view = view => window.__app.send({ type: "VIEW", view });
  view("settings");
  window.__app.send({ type: "OPEN", sheet: { name: "settingsPart", part: "you" } });
  const field = name => document.querySelector('.set-part [aria-label="' + name + '"]');
  await until(() => field("Height"), "settings fields");
  const type = (el, text) => {
    el.value = text;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const height = field("Height");
  let blurred = false;
  height.addEventListener("blur", () => { blurred = true; });
  assert(document.hasFocus(), "The Settings tab needs browser focus for a real blur");
  height.focus();
  assert(document.activeElement === height, "Height input did not acquire focus");
  for (const n of ["1", "18", "182"]) type(height, n);
  await new Promise(resolve => setTimeout(resolve, 30));
  assert(read().root.settings.heightCm !== 182, "Settings wrote unconfirmed digits");
  height.blur();
  assert(blurred, "Height did not receive blur");
  await until(() => read().root.settings.heightCm === 182, "height on blur");
  const age = field("Age");
  age.focus();
  type(age, "48");
  age.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  await until(() => read().root.settings.age === 48, "age on Enter");
  type(field("Height"), "183");
  window.__app.send({ type: "BACK" });
  await until(() => read().root.settings.heightCm === 183, "height on leaving");
  return "Profile fields committed once on blur, Enter or leaving About you.";
}

async function restoredProfile() {
  const { assert, until, field, type, click, read, sync } = fixture;
  const today = new Date();
  today.setHours(7, 5, 0, 0);
  const prior = new Date(today);
  prior.setDate(prior.getDate() - 1);
  const row = { id: "today", kind: "weigh", at: today.getTime(), kg: 81.25, photos: ["local-photo:existing"] };
  sync(log => {
    log.root.settings.onboarded = false;
    log.root["day-restored"] = { events: [{ ...row, id: "old", at: prior.getTime(), kg: 78 }, row] };
  });
  await until(() => field("Weight"), "welcome after restore");
  assert(field("Weight").value === "81.25", "Profile displayed a trend instead of the latest reading");
  type("Age", "3");
  type("Age", "32");
  type("Weight", "80.75");
  assert(read().root.settings.age === undefined, "Profile draft wrote intermediate edits");
  click("Next");
  await until(() => field("New goal"), "goal after profile");
  const saved = read();
  assert(saved.root.settings.onboarded && saved.root.settings.age === 32, "Profile did not commit");
  const readings = Object.values(saved.root).flatMap(doc => doc.events ?? []).filter(e => e.kind === "weigh");
  const corrected = readings.find(e => e.id === row.id);
  assert(readings.length === 2 && corrected.kg === 80.75, "Lost or duplicated a restored measurement");
  assert(corrected.at === row.at && corrected.photos[0] === row.photos[0], "Correction dropped the original time or photo");
  window.__app.send({ type: "CLOSE" });
  sync(log => { log.root.settings.onboarded = false; });
  await until(() => field("Weight"), "second welcome in the same app");
  field("Close").click();
  await until(() => read().root.settings.onboarded && !fixture.top(), "closing the profile");
  return "Restoring twice reopened onboarding. A corrected reading retained its timestamp and photo reference.";
}

await runChrome(async ({ navigate, evaluate }) => {
  await evaluate(seed);
  await navigate();
  await evaluate(helpers);
  console.log(await evaluate(recipes));
  await navigate();
  await evaluate(helpers);
  console.log(await evaluate(restoredProfile));
  console.log(await evaluate(tabFields));
});
