import assert from "node:assert/strict";
import test from "node:test";

import { buildStatsSvg, getPublicStreak, getRecentActivity } from "./update-profile.mjs";

const event = (type, createdAt, actor = "D-Boryey", payload = {}) => ({
  actor: { login: actor },
  created_at: createdAt,
  payload,
  repo: { name: "D-Boryey/42Lisboa" },
  type,
});

test("public streak counts consecutive days and ignores non-contribution events", () => {
  const events = [
    event("PushEvent", "2026-12-30T09:00:00Z"),
    event("IssuesEvent", "2026-12-29T12:00:00Z"),
    event("WatchEvent", "2026-12-28T12:00:00Z"),
    event("PushEvent", "2026-12-28T10:00:00Z", "someone-else"),
  ];

  assert.equal(getPublicStreak(events, new Date("2026-12-30T20:00:00Z")), 2);
});

test("public streak accepts yesterday as the current run's last active day", () => {
  const events = [event("PushEvent", "2026-12-29T12:00:00Z")];

  assert.equal(getPublicStreak(events, new Date("2026-12-30T04:00:00Z")), 1);
});

test("recent activity excludes watches and formats a one-commit push correctly", () => {
  const events = [
    event("WatchEvent", "2026-12-30T09:00:00Z"),
    event("PushEvent", "2026-12-29T12:00:00Z", "D-Boryey", { size: 1 }),
  ];

  assert.equal(
    getRecentActivity(events),
    "- 2026-12-29 · Pushed 1 commit to [`D-Boryey/42Lisboa`](https://github.com/D-Boryey/42Lisboa)",
  );
});

test("recent activity distinguishes reopened issues", () => {
  const events = [
    event("IssuesEvent", "2026-12-29T12:00:00Z", "D-Boryey", { action: "reopened" }),
  ];

  assert.match(getRecentActivity(events), /Reopened an issue in/);
});

test("stats SVG escapes language names and selects the right theme colors", () => {
  const light = buildStatsSvg({
    repoCount: 10,
    languages: { "C<&": 100, HTML: 50 },
    streak: 3,
    theme: "light",
  });
  const dark = buildStatsSvg({
    repoCount: 10,
    languages: { C: 100 },
    streak: 0,
    theme: "dark",
  });

  assert.match(light, /C&lt;&amp;/);
  assert.match(light, /fill="#F7F9FC"/);
  assert.match(dark, /fill="#0B1220"/);
});
