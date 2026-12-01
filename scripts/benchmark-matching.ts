import { performance } from "node:perf_hooks";
import type { Job } from "@entrevagas/shared";
import { createMatcher } from "../apps/web/src/features/matching/match";
import { recommendJobs } from "../apps/web/src/features/workspace/recommendations";
import { defaultPreferences } from "../apps/web/src/storage/schema";
import { alpha } from "../tests/fixtures/jobs";

const roles = [
  "Programador",
  "Contabilista",
  "Técnico de marketing",
  "Enfermeiro",
  "Operador logístico",
  "Assistente de loja",
  "Engenheiro civil",
];
const categories = [
  "Tecnologia e IT",
  "Finanças e contabilidade",
  "Marketing e comunicação",
  "Saúde",
  "Logística e transportes",
  "Retalho",
  "Engenharia",
] as const;
const skills = [
  "Java",
  "Microsoft Excel",
  "SEO",
  "Suporte básico de vida",
  "Gestão de stocks",
  "Atendimento ao cliente",
  "SolidWorks",
];
const measured = (ms: number) => Number(ms.toFixed(1));
function bench(jobs: Job[]) {
  const scorer = createMatcher(
    {
      areas: ["Finanças e contabilidade"],
      roles: ["Accountant"],
      skills: ["Excel", "Contabilidade"],
    },
    {
      ...defaultPreferences,
      location: "Lisboa",
      experience: "Júnior",
      models: ["Híbrido", "Presencial"],
      exclusions: ["Estágio"],
    },
  );
  const start = performance.now();
  const scored = jobs.filter((job) => scorer(job).score !== null).length;
  const scoredAt = performance.now();
  const best = recommendJobs(jobs, scorer);
  const rankedAt = performance.now();
  for (const job of jobs) scorer(job);
  return {
    jobs: jobs.length,
    scored,
    recommended: best.length,
    scoreMs: measured(scoredAt - start),
    rankMs: measured(rankedAt - scoredAt),
    cachedMs: measured(performance.now() - rankedAt),
  };
}

const sample: Job[] = Array.from({ length: 50_000 }, (_, i) => {
  const role = i % roles.length;
  return {
    ...alpha,
    id: "bench-" + i,
    companyName: "Empresa " + (i % 350),
    title: roles[role] + (i % 5 === 0 ? " Sénior" : " Júnior"),
    skills: [skills[role]],
    category: categories[role],
    experienceLevel: null,
    workModel: i % 3 === 1 ? "Híbrido" : "Presencial",
    descriptionExcerpt: null,
  };
});
bench(sample.slice(0, 1000));
for (const size of [10_000, 25_000, 50_000]) {
  const jobs = sample.slice(0, size);
  const results = Array.from({ length: 3 }, () => bench(jobs)).sort(
    (a, b) => a.scoreMs - b.scoreMs,
  );
  console.log(JSON.stringify(results[1]));
}
