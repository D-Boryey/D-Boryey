import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const username = "D-Boryey";
const api = "https://api.github.com";
const activityStart = "<!-- recent-activity:start -->";
const activityEnd = "<!-- recent-activity:end -->";
const contributionEventTypes = new Set([
  "CommitCommentEvent",
  "CreateEvent",
  "DiscussionCommentEvent",
  "DiscussionEvent",
  "IssueCommentEvent",
  "IssuesEvent",
  "PullRequestEvent",
  "PullRequestReviewEvent",
  "PushEvent",
]);

async function getJson(path) {
  const response = await fetch(`${api}${path}`, {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      "X-GitHub-Api-Version": "2022-11-28",
    },
  });

  if (!response.ok) {
    throw new Error(`GitHub API request failed (${response.status}): ${path}`);
  }

  return response.json();
}

function escapeXml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function getActivityDescription(event) {
  const commitCount = event.payload?.size ?? 1;
  const action = event.payload?.action;
  const descriptions = {
    CommitCommentEvent: "Commented on a commit in",
    CreateEvent: event.payload?.ref_type === "branch" ? "Created a branch in" : "Created in",
    DiscussionCommentEvent: "Commented in a discussion in",
    DiscussionEvent: "Started a discussion in",
    IssueCommentEvent: "Commented on an issue in",
    IssuesEvent: `${action === "closed" ? "Closed" : action === "reopened" ? "Reopened" : action === "opened" ? "Opened" : "Updated"} an issue in`,
    PullRequestEvent: `${action === "opened" ? "Opened" : action === "reopened" ? "Reopened" : "Updated"} a pull request in`,
    PullRequestReviewEvent: "Reviewed a pull request in",
    PushEvent: `Pushed ${commitCount} commit${commitCount === 1 ? "" : "s"} to`,
  };

  return descriptions[event.type];
}

function getRecentActivity(events) {
  const entries = events
    .filter((event) => contributionEventTypes.has(event.type) && event.actor?.login === username)
    .filter((event) => /^[\w.-]+\/[\w.-]+$/.test(event.repo?.name ?? ""))
    .slice(0, 5)
    .map((event) => {
      const date = new Date(event.created_at).toISOString().slice(0, 10);
      const repository = event.repo.name;
      const description = getActivityDescription(event);
      return `- ${date} · ${description} [\`${repository}\`](https://github.com/${repository})`;
    });

  if (entries.length === 0) {
    return "_No recent public contribution events were returned by GitHub._";
  }

  return entries.join("\n");
}

function getPublicStreak(events, now = new Date()) {
  const activityDays = new Set(
    events
      .filter((event) => contributionEventTypes.has(event.type) && event.actor?.login === username)
      .map((event) => new Date(event.created_at).toISOString().slice(0, 10)),
  );
  const cursor = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const today = cursor.toISOString().slice(0, 10);
  if (!activityDays.has(today)) {
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }

  let streak = 0;
  while (activityDays.has(cursor.toISOString().slice(0, 10))) {
    streak += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }

  return streak;
}

function buildStatsSvg({ repoCount, languages, streak, theme }) {
  const dark = theme === "dark";
  const colors = dark
    ? {
        bg: "#0B1220",
        card: "#121C31",
        border: "#28354D",
        text: "#F7F9FC",
        muted: "#94A3BB",
        track: "#26334A",
        cyan: "#32D6C5",
        violet: "#9370FF",
      }
    : {
        bg: "#F7F9FC",
        card: "#FFFFFF",
        border: "#CCD6E5",
        text: "#152033",
        muted: "#53617A",
        track: "#E5EAF2",
        cyan: "#007F75",
        violet: "#7046C8",
      };
  const sorted = Object.entries(languages)
    .filter(([, bytes]) => bytes > 0)
    .sort((left, right) => right[1] - left[1])
    .slice(0, 5);
  const total = Object.values(languages).reduce((sum, bytes) => sum + bytes, 0) || 1;
  const bars = sorted.map(([name, bytes], index) => {
    const y = 180 + index * 33;
    const percent = Math.round((bytes / total) * 100);
    const width = Math.max(2, Math.round((percent / 100) * 350));
    const color = index % 2 === 0 ? colors.cyan : colors.violet;
    return [
      `<text x="24" y="${y + 4}" fill="${colors.text}" font-size="14">${escapeXml(name)}</text>`,
      `<rect x="140" y="${y - 10}" width="350" height="11" rx="5.5" fill="${colors.track}"/>`,
      `<rect x="140" y="${y - 10}" width="${width}" height="11" rx="5.5" fill="${color}"/>`,
      `<text x="510" y="${y + 4}" fill="${colors.muted}" font-size="13">${percent}%</text>`,
    ].join("\n");
  });
  const language = sorted[0]?.[0] ?? "—";

  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="372" viewBox="0 0 600 372" role="img" aria-labelledby="title desc">
  <title id="title">GitHub profile stats</title>
  <desc id="desc">${repoCount} public repositories. Most-used language: ${escapeXml(language)}. Current public activity streak: ${streak} days.</desc>
  <rect x="1" y="1" width="598" height="370" rx="16" fill="${colors.bg}" stroke="${colors.border}"/>
  <rect x="18" y="18" width="178" height="92" rx="12" fill="${colors.card}" stroke="${colors.border}"/>
  <rect x="211" y="18" width="178" height="92" rx="12" fill="${colors.card}" stroke="${colors.border}"/>
  <rect x="404" y="18" width="178" height="92" rx="12" fill="${colors.card}" stroke="${colors.border}"/>
  <text x="31" y="45" fill="${colors.muted}" font-size="11" letter-spacing="1.1">PUBLIC REPOS</text>
  <text x="31" y="83" fill="${colors.text}" font-size="26" font-weight="700">${repoCount}</text>
  <text x="224" y="45" fill="${colors.muted}" font-size="11" letter-spacing="1.1">MOST USED</text>
  <text x="224" y="83" fill="${colors.cyan}" font-size="20" font-weight="700">${escapeXml(language)}</text>
  <text x="417" y="45" fill="${colors.muted}" font-size="11" letter-spacing="1.1">PUBLIC STREAK</text>
  <text x="417" y="83" fill="${colors.violet}" font-size="20" font-weight="700">${streak} days</text>
  <text x="24" y="145" fill="${colors.muted}" font-size="12" letter-spacing="1.3">LANGUAGE MIX · PUBLIC REPOSITORIES</text>
  ${bars.join("\n  ")}
  <text x="24" y="353" fill="${colors.muted}" font-size="11">Repository language data · streak from public events</text>
</svg>`;
}

async function refreshProfile() {
  if (!process.env.GITHUB_TOKEN) {
    throw new Error("GITHUB_TOKEN is required to refresh public GitHub data.");
  }

  const repos = [];
  for (let page = 1; ; page += 1) {
    const repositoryPage = await getJson(`/users/${username}/repos?per_page=100&page=${page}&type=owner&sort=updated`);
    repos.push(...repositoryPage);
    if (repositoryPage.length < 100) {
      break;
    }
  }
  const eventPages = await Promise.all(
    [1, 2, 3].map((page) => getJson(`/users/${username}/events/public?per_page=100&page=${page}`)),
  );
  const events = eventPages.flat();
  const languageResults = await Promise.all(
    repos.map((repo) => getJson(`/repos/${username}/${repo.name}/languages`)),
  );
  const languages = {};
  for (const result of languageResults) {
    for (const [name, bytes] of Object.entries(result)) {
      languages[name] = (languages[name] ?? 0) + bytes;
    }
  }

  const readme = await readFile(new URL("../README.md", import.meta.url), "utf8");
  const start = readme.indexOf(activityStart);
  const end = readme.indexOf(activityEnd);
  if (start < 0 || end < start) {
    throw new Error("Recent activity markers are missing or out of order in README.md.");
  }

  const activity = getRecentActivity(events);
  const updatedReadme = `${readme.slice(0, start + activityStart.length)}\n${activity}\n${readme.slice(end)}`;
  const streak = getPublicStreak(events);
  const assetDir = new URL("../assets/", import.meta.url);
  await Promise.all([
    writeFile(new URL("profile-stats-light.svg", assetDir), buildStatsSvg({
      repoCount: repos.length,
      languages,
      streak,
      theme: "light",
    })),
    writeFile(new URL("profile-stats-dark.svg", assetDir), buildStatsSvg({
      repoCount: repos.length,
      languages,
      streak,
      theme: "dark",
    })),
    writeFile(new URL("../README.md", import.meta.url), updatedReadme),
  ]);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await refreshProfile();
}

export { buildStatsSvg, getPublicStreak, getRecentActivity };
