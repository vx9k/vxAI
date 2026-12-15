import assert from "node:assert/strict";
import { test } from "node:test";
import type { FetchedUserWithProfile } from "@fluxerjs/core";
import { formatUserProfile } from "../src/profiles.js";

function profile(overrides: Partial<FetchedUserWithProfile> = {}): FetchedUserWithProfile {
  return {
    user: {
      id: "u1",
      username: "ada",
      globalName: "Ada",
      bot: false,
      createdAt: new Date("2025-01-02T03:04:05.000Z"),
    },
    userData: {} as FetchedUserWithProfile["userData"],
    globalProfile: null,
    serverProfile: null,
    member: null,
    memberData: null,
    ...overrides,
  } as FetchedUserWithProfile;
}

test("formats a guild member with roles, join date and a server bio", () => {
  const text = formatUserProfile(
    profile({
      member: {
        displayName: "ada (she/her)",
        joinedAt: new Date("2025-02-03T00:00:00.000Z"),
        roles: {
          cache: new Map([
            ["r1", { name: "@everyone" }],
            ["r2", { name: "mods" }],
            ["r3", { name: "regulars" }],
          ]),
        },
      },
      serverProfile: { userProfile: { bio: "builds tiny robots", pronouns: "she/her" } },
    } as unknown as Partial<FetchedUserWithProfile>),
  );

  assert.match(text, /\*\*ada \(she\/her\)\*\*/);
  assert.match(text, /@ada/);
  assert.match(text, /account created: 2025-01-02/);
  assert.match(text, /joined this server: 2025-02-03/);
  assert.match(text, /roles: mods, regulars/);
  assert.doesNotMatch(text, /@everyone/);
  assert.match(text, /bio: builds tiny robots/);
  assert.match(text, /pronouns: she\/her/);
});

test("formats a bare user without inventing member fields", () => {
  const text = formatUserProfile(profile());

  assert.match(text, /\*\*Ada\*\* \(@ada\)/);
  assert.doesNotMatch(text, /joined this server/);
  assert.doesNotMatch(text, /roles:/);
  assert.doesNotMatch(text, /bio:/);
});

test("marks bots, truncates long bios and falls back to the global profile", () => {
  const text = formatUserProfile(
    profile({
      user: {
        id: "b1",
        username: "helper",
        globalName: null,
        bot: true,
        createdAt: new Date("2024-06-07T00:00:00.000Z"),
      },
      globalProfile: { userProfile: { bio: "x".repeat(500) } },
    } as unknown as Partial<FetchedUserWithProfile>),
  );

  assert.match(text, /\(bot\)/);
  assert.match(text, /@helper/);
  assert.match(text, /bio: x{300}/);
  assert.doesNotMatch(text, /x{301}/);
});
