import { errors } from "./learning.mjs";

const cases = {
  steady: {}, sparseWeights: { skipWeight: 0.65 }, missingDays: { skip: 0.1, skipWeight: 0.25 },
  higherAfterDay84: { jump: 450 }, lowerAfterDay84: { jump: -450 },
  noisyScale: { sigma: 0.75 }, underRecorded: { under: 0.15 },
};
console.log("Mean absolute error in kcal/day, 40 synthetic logs per row. Later averages days 56, 84, 126, 140 and 168.");
console.table(Object.fromEntries(Object.entries(cases).map(([name, options]) => [name, errors(options)])));
