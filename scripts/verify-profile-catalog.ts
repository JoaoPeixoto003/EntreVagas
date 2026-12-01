import {
  catalogPage,
  geographicScope,
  sourcesResponse,
  temporaryCatalog,
} from "@entrevagas/shared";
import type { Job } from "@entrevagas/shared";
import { profileCatalog } from "../apps/web/src/features/catalog/profile-discovery";
import { createMatcher } from "../apps/web/src/features/matching/match";
import { recommendJobs } from "../apps/web/src/features/workspace/recommendations";
import { defaultPreferences } from "../apps/web/src/storage/schema";
import type { Profile, Preferences } from "../apps/web/src/storage/schema";

async function read(path: string): Promise<unknown> {
  const response = await fetch("http://127.0.0.1:8787" + path);
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return response.json();
}
const jobs: Job[] = [];
let cursor: string | null = null;
const cursors = new Set<string>();
do {
  const suffix = cursor ? `&cursor=${encodeURIComponent(cursor)}` : "";
  const result = catalogPage.parse(
    await read(`/api/jobs?view=index&limit=500${suffix}`),
  );
  jobs.push(...result.jobs);
  cursor = result.nextCursor;
  if (cursor && cursors.has(cursor)) throw new Error("Cursor repetido");
  if (cursor) cursors.add(cursor);
} while (cursor);
const temporary = temporaryCatalog.parse(await read("/api/temporary"));
jobs.push(...temporary.jobs);
const unique = [...new Map(jobs.map((job) => [job.id, job])).values()];
const domestic = unique.filter(
  (job) => geographicScope(job) === "PORTUGAL_DOMESTIC",
);
const categoryCounts = new Map<string, number>();
for (const job of domestic) {
  const key = job.category ?? "Sem área identificada";
  categoryCounts.set(key, (categoryCounts.get(key) ?? 0) + 1);
}
const profiles: [string, Profile | null, Preferences][] = [
  [
    "A",
    {
      areas: ["Tecnologia e IT"],
      roles: ["Software Developer", "Programador"],
      skills: ["Java", "Spring Boot", "React", "SQL"],
    },
    {
      ...defaultPreferences,
      experience: "Júnior",
      location: "Lisboa",
      models: ["Híbrido", "Remoto"],
    },
  ],
  [
    "B",
    { areas: ["Finanças e contabilidade"], roles: [], skills: [] },
    defaultPreferences,
  ],
  ["C", { areas: ["Saúde"], roles: [], skills: [] }, defaultPreferences],
  [
    "D",
    { areas: ["Tecnologia e IT", "Saúde"], roles: [], skills: [] },
    defaultPreferences,
  ],
  ["E", null, defaultPreferences],
];
const results = profiles.map(([name, profile, preferences]) => {
  const matches = profileCatalog(unique, profile, preferences);
  return {
    name,
    count: matches.length,
    strictCount:
      name === "A"
        ? profileCatalog(unique, profile, {
            ...preferences,
            strictExperience: true,
          }).length
        : undefined,
    recommended: recommendJobs(
      matches,
      createMatcher(profile, preferences),
    ).map(({ job, match }) => ({
      title: job?.title,
      category: job?.category,
      score: match?.score,
    })),
  };
});
const { sources } = sourcesResponse.parse(await read("/api/sources"));
console.log(
  JSON.stringify(
    {
      domestic: domestic.length,
      international: unique.length - domestic.length,
      categoryCounts: Object.fromEntries([...categoryCounts.entries()].sort()),
      profiles: results,
      sources: sources.map(({ id, status, active, lastSuccessfulAt }) => ({
        id,
        status,
        active,
        lastSuccessfulAt,
      })),
      temporaryExpiresAt: temporary.expiresAt,
    },
    null,
    2,
  ),
);
