import { describe, expect, it } from "vitest";
import { alpha } from "../../../../../tests/fixtures/jobs";
import { defaultPreferences } from "../../storage/schema";
import type { Profile } from "../../storage/schema";
import { matchJob } from "./match";

const profile: Profile = {
  areas: ["Tecnologia e IT"],
  roles: ["Developer"],
  skills: ["React", "Java"],
};

describe("browser-only affinity", () => {
  it("scores confirmed role, partial skills and preferences with weighted evidence", () => {
    const preferences = {
      ...defaultPreferences,
      experience: "Júnior",
      location: "Lísboa",
      models: ["Remoto"],
      employment: "Tempo inteiro",
      sectors: ["Privado"],
    } as const;
    const result = matchJob(alpha, profile, {
      ...preferences,
      models: [...preferences.models],
      sectors: [...preferences.sectors],
    });
    expect(result).toMatchObject({ score: 89, coverage: 100, excluded: null });
    expect(
      result.evidence.find((item) =>
        item.explanation.startsWith("Identificadas"),
      )?.explanation,
    ).toContain("1 de 2");
  });

  it("distinguishes unknown information from conflicting preferences", () => {
    const result = matchJob(
      {
        ...alpha,
        category: null,
        skills: [],
        descriptionExcerpt: null,
        experienceLevel: null,
        workModel: "Híbrido",
      },
      {
        ...profile,
        roles: [],
      },
      { ...defaultPreferences, experience: "Júnior", models: ["Remoto"] },
    );
    expect(result.score).toBeNull();
    expect(result.evidence.map((item) => item.outcome)).toEqual([
      "unknown",
      "unknown",
      "unknown",
      "conflict",
    ]);
  });

  it("handles accents, whole skills, explicit exclusions and remote geographies separately", () => {
    const result = matchJob(
      {
        ...alpha,
        title: "JavaScript Developer",
        skills: ["JavaScript"],
        locationLabel: "Worldwide",
        district: null,
        city: null,
      },
      { ...profile, skills: ["Java"] },
      {
        ...defaultPreferences,
        location: "Porto",
        exclusions: ["Fíxture Alpha"],
      },
    );
    expect(result.excluded).toBe("Fíxture Alpha");
    expect(result.evidence.map((item) => item.outcome)).toEqual([
      "match",
      "match",
      "conflict",
      "unknown",
    ]);
  });
});

it("does not show a percentage when only the area is known", () => {
  const result = matchJob(
    alpha,
    { areas: ["Tecnologia e IT"], skills: [], roles: [] },
    defaultPreferences,
  );
  expect(result).toMatchObject({ score: null, coverage: 100, roleMatch: true });
});

it("distinguishes textual mentions from listed competencies in the estimate", () => {
  const selected = { ...profile, skills: ["React"] };
  const withoutListedSkills = { ...alpha, skills: [] };
  const mentioned = matchJob(withoutListedSkills, selected, defaultPreferences);
  expect(mentioned).toMatchObject({
    score: 81,
    coverage: 100,
    selectedSkills: 1,
    listedSkills: [],
    mentionedSkills: ["React"],
  });
  expect(matchJob(alpha, selected, defaultPreferences)).toMatchObject({
    score: 100,
    listedSkills: ["React"],
    mentionedSkills: [],
  });
  expect(
    matchJob(
      { ...withoutListedSkills, descriptionExcerpt: null },
      selected,
      defaultPreferences,
    ),
  ).toMatchObject({
    score: 62,
    coverage: 62,
    listedSkills: [],
    mentionedSkills: [],
  });
});

it("keeps a nearly complete estimate below 100 when one skill is only mentioned", () => {
  const skills = Array.from(
    { length: 30 },
    (_, index) => `Competência ${index}`,
  );
  const result = matchJob(
    { ...alpha, skills: skills.slice(1), descriptionExcerpt: skills[0] },
    { ...profile, skills },
    {
      ...defaultPreferences,
      experience: "Júnior",
      location: "Lisboa",
      models: ["Remoto"],
      employment: "Tempo inteiro",
      sectors: ["Privado"],
    },
  );
  expect(result).toMatchObject({
    score: 99,
    mentionedSkills: [skills[0]],
  });
});
