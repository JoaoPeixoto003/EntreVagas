import { expect, it } from "vitest";
import { alpha, remote } from "../../../../../tests/fixtures/jobs";
import { documentedExperienceYears, inferExperience } from "@entrevagas/shared";
import { defaultPreferences } from "../../storage/schema";
import type { Application, Profile } from "../../storage/schema";
import {
  newlyDiscovered,
  nextActions,
  recommendJobs,
} from "../workspace/recommendations";
import { toDateInput, toInstant } from "../applications/interview-fields";
import { createMatcher, matchJob } from "./match";

const profiles = [
  [
    "Tecnologia e IT",
    "Software Engineer",
    "Programador Júnior",
    "Java",
    "JavaScript",
  ],
  [
    "Finanças e contabilidade",
    "Accountant",
    "Contabilista Júnior",
    "Microsoft Excel",
    "Excel",
  ],
  [
    "Marketing e comunicação",
    "Marketing Specialist",
    "Técnico de marketing júnior",
    "SEO",
    "Otimização para motores de pesquisa",
  ],
  ["Saúde", "Nurse", "Enfermeira Júnior", "BLS", "Suporte básico de vida"],
  [
    "Logística e transportes",
    "Warehouse operator",
    "Operadora logística júnior",
    "Gestão de stocks",
    "Inventory Management",
  ],
  [
    "Retalho",
    "Retail Assistant",
    "Assistente de loja júnior",
    "Atendimento ao cliente",
    "Customer Service",
  ],
  [
    "Engenharia",
    "Civil Engineer",
    "Engenheira civil júnior",
    "SolidWorks",
    "Solid Works",
  ],
] as const;

for (const [area, role, title, skill, provided] of profiles) {
  it(`prioritizes relevant ${area} roles over same-category and higher-experience listings`, () => {
    const profile: Profile = { areas: [area], roles: [role], skills: [skill] };
    const scorer = createMatcher(profile, {
      ...defaultPreferences,
      experience: "Júnior",
    });
    const good = {
      ...alpha,
      title,
      category: area,
      experienceLevel: null,
      skills: [provided],
      descriptionExcerpt: null,
    };
    expect(scorer(good)).toMatchObject({
      titleMatch: true,
      categoryMatch: true,
      score: area === "Tecnologia e IT" ? 69 : 100,
    });
    const generic = {
      ...good,
      id: "same-area",
      title: "Gestão geral",
      skills: [],
      experienceLevel: "Júnior" as const,
    };
    const senior = {
      ...good,
      id: "senior",
      title: title + " Staff",
      experienceLevel: "Sénior" as const,
    };
    expect(scorer(generic).titleMatch).toBe(false);
    expect(scorer(senior).experienceConflict).toBe(true);
    expect(recommendJobs([generic, senior, good], scorer)[0].snapshot.id).toBe(
      good.id,
    );
    expect(recommendJobs([senior], scorer)).toHaveLength(0);
  });
}

it("enforces geography and exclusions before ranking and supports an undefined area", () => {
  const scorer = createMatcher(
    { areas: [], roles: ["Frontend Developer"], skills: ["TypeScript"] },
    { ...defaultPreferences, exclusions: ["Empresa X"] },
  );
  expect(scorer(alpha).score).toBe(100);
  expect(
    scorer({ ...alpha, country: "ES", geographicEligibility: "RESTRICTED" }),
  ).toMatchObject({ score: null, geographyExcluded: true });
  expect(scorer({ ...alpha, companyName: "Empresa XYZ" }).excluded).toBeNull();
  expect(scorer({ ...alpha, companyName: "Vagas da Empresa X" }).excluded).toBe(
    "Empresa X",
  );
  expect(scorer(remote).score).toBeNull();
  const enabled = createMatcher(null, {
    ...defaultPreferences,
    internationalRemote: true,
  });
  expect(enabled(remote).geographyExcluded).toBe(false);
  expect(
    enabled({ ...remote, geographicEligibility: "POSSIBLE" }).geographyExcluded,
  ).toBe(true);
  expect(
    enabled({
      ...remote,
      geography: {
        ...remote.geography!,
        scope: "INTERNATIONAL_REMOTE_UNCONFIRMED",
      },
    }).geographyExcluded,
  ).toBe(true);
});

it("uses word boundaries for skills and accounts for unknown evidence", () => {
  const profile: Profile = {
    areas: ["Tecnologia e IT"],
    roles: ["Developer"],
    skills: ["Java", "C", "R", "React", "SQL"],
  };
  const partial = {
    ...alpha,
    title: "Attractive Developer",
    descriptionExcerpt: "JavaScript C++ RStudio ProReactive NoSQL",
    skills: ["NoSQL"],
    experienceLevel: null,
  };
  const result = matchJob(partial, profile, {
    ...defaultPreferences,
    experience: "Júnior",
  });
  expect(result).toMatchObject({ score: 50, coverage: 81 });
  expect(
    result.evidence.find(({ explanation }) =>
      explanation.startsWith("Competências"),
    )?.outcome,
  ).toBe("conflict");
  expect(inferExperience("Engenheira recém-licenciada")).toBe("Júnior");
  expect(inferExperience("Product Lead")).toBe("Liderança");
  expect(inferExperience("Staff Accountant")).toBe("Sénior");
  expect(inferExperience("Técnico de manutenção")).toBeNull();
  expect(documentedExperienceYears("Minimum 3–5 years of experience")).toBe(3);
  expect(
    documentedExperienceYears("Uma empresa com 20 anos de história"),
  ).toBeNull();
});

it("prefers Portuguese vacancies, then diverse employers of similar relevance", () => {
  const matcher = createMatcher(
    {
      areas: ["Tecnologia e IT"],
      roles: ["Frontend Developer"],
      skills: ["React"],
    },
    { ...defaultPreferences, internationalRemote: true },
  );
  const a = { ...alpha, id: "a" };
  const b = { ...alpha, id: "b" };
  const c = { ...alpha, id: "c", companyName: "Outra empresa" };
  const overseas = { ...remote, id: "intl", title: alpha.title };
  expect(
    recommendJobs([overseas, b, a, c], matcher, 3).map(
      (item) => item.snapshot.id,
    ),
  ).toEqual(["a", "c", "b"]);
});

it("uses first discovery instead of publication or last sync for new listings", () => {
  const prior = "2026-11-29T00:00:00.000Z";
  const now = "2026-12-01T00:00:00.000Z";
  const old = {
    ...alpha,
    id: "old",
    firstSeenAt: "2026-11-01T00:00:00.000Z",
    lastSeenAt: now,
  };
  const newDiscovery = {
    ...alpha,
    id: "new",
    publishedAt: "2026-11-01T00:00:00.000Z",
  };
  const expired = { ...alpha, id: "expired", expiresAt: prior };
  const temporary = { ...alpha, id: "temporary", temporaryUntil: now };
  expect(
    newlyDiscovered([old, newDiscovery, expired, temporary], null, now),
  ).toEqual([]);
  expect(
    newlyDiscovered([old, newDiscovery, expired, temporary], prior, now).map(
      ({ id }) => id,
    ),
  ).toEqual(["new"]);
});

it("validates local date values and surfaces only pending actions for active applications", () => {
  const input = "2026-12-12T15:40";
  expect(toDateInput(toInstant(input))).toBe(input);
  expect(() => toInstant("2026-02-31T12:00")).toThrow("válidas");
  const now = "2026-12-07T00:00:00.000Z";
  const application: Application = {
    jobId: alpha.id,
    status: "INTERVIEW",
    snapshot: alpha,
    note: "",
    interviewAt: null,
    createdAt: now,
    updatedAt: now,
    followUp: {
      at: "2026-12-05T00:00:00.000Z",
      title: "Enviar documentos",
      completed: false,
    },
  };
  expect(nextActions([application], now)).toMatchObject([
    { title: "Enviar documentos", at: application.followUp?.at },
  ]);
  expect(nextActions([{ ...application, archived: true }], now)).toEqual([]);
  expect(
    nextActions(
      [
        {
          ...application,
          followUp: { ...application.followUp!, completed: true },
        },
      ],
      now,
    ),
  ).toEqual([]);
});
