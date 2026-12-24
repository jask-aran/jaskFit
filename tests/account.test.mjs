import assert from "node:assert/strict";
import { test } from "node:test";
import { existsSync, readFileSync } from "node:fs";
const theirs = new URL("../../jask-accounts/client/crypto.js", import.meta.url);
test("the account's encryption is the shared project's, as it is", { skip: !existsSync(theirs) }, () => {
  assert.equal(readFileSync(new URL("../src/services/accountCrypto.js", import.meta.url), "utf8"), readFileSync(theirs, "utf8"), "copy it again: cp ../jask-accounts/client/crypto.js src/services/accountCrypto.js");
});
