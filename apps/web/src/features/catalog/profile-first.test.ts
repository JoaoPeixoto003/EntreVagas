import { expect, it } from "vitest";
import { alpha, beta } from "../../../../../tests/fixtures/jobs";
import { profileCatalog } from "./profile-discovery";
import { createMatcher } from "../matching/match";
import { defaultPreferences } from "../../storage/schema";
import { recommendJobs } from "../workspace/recommendations";

it("filters by selected categories, handles incomplete metadata and ranks tech roles locally", () => {
  const junior = {
    ...alpha,
    id: "java",
    title: "Junior Java Developer",
    skills: ["Java", "Spring Boot"],
    workModel: "Híbrido" as const,
  };
  const backend = {
    ...alpha,
    id: "backend",
    title: "Junior Backend Developer",
    skills: ["Java", "SQL"],
    workModel: null,
    district: null,
    city: null,
  };
  const full = {
    ...alpha,
    id: "full",
    title: "Junior Full Stack Developer",
    skills: ["React", "SQL"],
  };
  const senior = {
    ...alpha,
    id: "senior",
    title: "Senior Java Developer",
    experienceLevel: "Sénior" as const,
    skills: ["Java", "Spring Boot"],
  };
  const nurse = {
    ...alpha,
    id: "nurse",
    title: "Nurse",
    category: "Saúde" as const,
  };
  const restaurant = {
    ...alpha,
    id: "restaurant",
    title: "Restaurant Manager",
    category: "Hotelaria e turismo" as const,
  };
  const unknown = {
    ...alpha,
    id: "unknown",
    title: "Equipa de operações",
    category: null,
  };
  const jobs = [
    junior,
    backend,
    full,
    senior,
    beta,
    nurse,
    restaurant,
    unknown,
  ];
  const profile = {
    areas: ["Tecnologia e IT"] as ["Tecnologia e IT"],
    roles: ["Software Developer", "Programador"],
    skills: ["Java", "Spring Boot", "React", "SQL"],
  };
  const preferences = {
    ...defaultPreferences,
    location: "Lisboa",
    models: ["Remoto", "Híbrido"] as ["Remoto", "Híbrido"],
    experience: "Júnior" as const,
  };
  const tech = profileCatalog(jobs, profile, preferences);
  expect(tech.map(({ id }) => id).sort()).toEqual([
    "backend",
    "full",
    "java",
    "senior",
  ]);
  const scorer = createMatcher(profile, preferences);
  expect(scorer(junior).score).toBeGreaterThan(scorer(senior).score ?? 0);
  expect(
    recommendJobs(tech, scorer)
      .map(({ snapshot }) => snapshot.id)
      .sort(),
  ).toEqual(["backend", "full", "java"]);
  expect(
    profileCatalog(jobs, profile, {
      ...preferences,
      strictExperience: true,
      exclusions: ["Full Stack"],
    })
      .map(({ id }) => id)
      .sort(),
  ).toEqual(["backend", "java"]);
  expect(
    profileCatalog(
      jobs,
      { areas: ["Saúde", "Finanças e contabilidade"], roles: [], skills: [] },
      defaultPreferences,
    )
      .map(({ id }) => id)
      .sort(),
  ).toEqual([nurse.id, beta.id].sort());
  expect(profileCatalog(jobs, null, defaultPreferences)).toHaveLength(
    jobs.length,
  );
});
