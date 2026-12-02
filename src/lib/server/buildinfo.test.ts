import { test } from "node:test";
import assert from "node:assert/strict";
import { deployCommit } from "./buildinfo";

test("deploy commit is labelled as the private deploy repository", () => {
  const c = deployCommit({ VERCEL_GIT_COMMIT_SHA: "819A1147aabbccddeeff00112233445566778899" });
  assert.ok(c);
  assert.equal(c.sha, "819a1147aabbccddeeff00112233445566778899");
  assert.equal(c.repository, "private");
  assert.match(c.note, /not a commit of the public source repository/);
});

test("no commit, or a malformed one, gives null instead of a misleading value", () => {
  assert.equal(deployCommit({}), null);
  assert.equal(deployCommit({ NEXT_PUBLIC_COMMIT: "main" }), null);
  assert.equal(deployCommit({ NEXT_PUBLIC_COMMIT: "abc1234" })?.sha, "abc1234");
});
