import { describe, expect, it } from "vitest";
import { normalizeJobicy } from "../src/sources/adapters/jobicy";
import { canonicalKey, stableId } from "../src/deduplication/identity";
import {
  classifyCategory,
  extractSkills,
  resolveEligibility,
} from "../src/normalization/classification";

const sample = {
  id: 12,
  url: "https://jobicy.com/jobs/12-example",
  jobTitle: "  <b>Senior Python Developer</b> ",
  companyName: " Test Co  ",
  jobGeo: "Portugal, Spain",
  jobType: ["Full-Time"],
  jobLevel: "Senior",
  jobExcerpt: "<p>Python, SQL and Docker</p>",
  pubDate: "2026-11-29 09:30:00+00:00",
};

describe("normalization", () => {
  it("maps known values, canonical attribution and unknown fields", () => {
    const job = normalizeJobicy(sample);
    expect(job?.reference).toEqual({
      sourceId: "jobicy",
      sourceName: "Jobicy",
      externalId: "12",
      url: sample.url,
    });
    expect(job?.content).toMatchObject({
      title: "Senior Python Developer",
      companyName: "Test Co",
      category: "Tecnologia e IT",
      country: null,
      geographicEligibility: "CONFIRMED",
      experienceLevel: "Sénior",
      workModel: "Remoto",
      employmentType: "Tempo inteiro",
      skills: ["Python", "SQL", "Docker"],
      descriptionExcerpt: "Python, SQL and Docker",
      publishedAt: "2026-11-29T09:30:00.000Z",
      salaryMin: null,
      expiresAt: null,
      applicationUrl: sample.url,
    });
  });
  it.each([
    [null, "UNKNOWN"],
    ["Remote", "UNKNOWN"],
    ["Portugal", "CONFIRMED"],
    ["Worldwide", "CONFIRMED"],
    ["Spain, Portugal", "CONFIRMED"],
    ["Europe", "POSSIBLE"],
    ["EMEA", "POSSIBLE"],
    ["Europe excluding Portugal", "RESTRICTED"],
    ["United States, Canada", "RESTRICTED"],
  ])("classifies geographic scope %s as %s", (location, expected) =>
    expect(resolveEligibility(location)).toBe(expected),
  );
  it("rejects unsafe or unrelated canonical URLs and unknown source identity", () => {
    expect(
      normalizeJobicy({
        ...sample,
        url: "https://jobicy.com.evil.example/jobs/12-example",
      }),
    ).toBeNull();
    expect(
      normalizeJobicy({
        ...sample,
        url: "https://user:pass@jobicy.com/jobs/12-example",
      }),
    ).toBeNull();
    expect(
      normalizeJobicy({ ...sample, url: "https://jobicy.com/jobs/100-other" }),
    ).toBeNull();
    expect(
      normalizeJobicy({ ...sample, pubDate: "yesterday" })?.content.publishedAt,
    ).toBeNull();
  });
  it("recognizes non-technology work and extracts skills without substring collisions", () => {
    expect(classifyCategory("Técnico de Contabilidade", [])).toBe(
      "Finanças e contabilidade",
    );
    expect(classifyCategory("Enfermeiro", [])).toBe("Saúde");
    expect(classifyCategory("Função sem informação", [])).toBeNull();
    expect(
      extractSkills(
        "JavaScript, C++, Excel, gestão de projetos e atendimento ao cliente. Go anywhere.",
      ),
    ).toEqual([
      "JavaScript",
      "C++",
      "Excel",
      "Gestão de projetos",
      "Atendimento ao cliente",
    ]);
  });
  it("drops tracking parameters but preserves functional URL parameters and stable source identity", () => {
    expect(
      canonicalKey("https://example.org/jobs/?job=12&utm_source=x#details"),
    ).toBe("https://example.org/jobs?job=12");
    const reference = normalizeJobicy(sample)!.reference;
    expect(stableId(reference)).toBe(
      stableId({ ...reference, url: "https://jobicy.com/jobs/12-new-slug" }),
    );
    expect(stableId(reference)).not.toBe(
      stableId({ ...reference, externalId: "13" }),
    );
  });
});
