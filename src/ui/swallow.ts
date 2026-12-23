/** Eats the click that ends the touch under way: what closed or opened something as the finger landed is not also a tap
    on whatever is under it when the finger lifts. */
export function swallowClick() {
  const eat = (c: Event) => { c.stopPropagation(); c.preventDefault(); };
  addEventListener("click", eat, { capture: true, once: true });
  addEventListener("pointerdown", () => removeEventListener("click", eat, { capture: true }), { capture: true, once: true });
}
