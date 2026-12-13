import { test } from "node:test";
import assert from "node:assert/strict";
import { isIgnored, preferencesSchema } from "../shared/schemas.js";

test("isIgnored matches any part of the name, ignoring case", () => {
  const ignore = [{ pattern: "transfer to" }, { pattern: "PAYNOW" }];
  assert.equal(isIgnored("Transfer to savings", ignore), true);
  assert.equal(isIgnored("paynow from mum", ignore), true);
  assert.equal(isIgnored("Lunch", ignore), false);
  assert.equal(isIgnored("Lunch", []), false);
  assert.equal(isIgnored(null, ignore), false);
});

test("preferences default to no ignore rules and reject tiny patterns", () => {
  assert.deepEqual(preferencesSchema.parse({}).ignore, []);
  assert.equal(preferencesSchema.safeParse({ ignore: [{ pattern: "a" }] }).success, false);
  assert.deepEqual(preferencesSchema.parse({ ignore: [{ pattern: "  rent  " }] }).ignore, [{ pattern: "rent" }]);
});
