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

await runChrome(async ({ navigate, evaluate }) => {
  await evaluate(seed);
  await navigate();
  await evaluate(helpers);
  console.log(await evaluate(recipes));
});
