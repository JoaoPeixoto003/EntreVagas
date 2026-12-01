import { describe, expect, it } from "vitest";
import { alpha, beta, remote } from "../../../../../tests/fixtures/jobs";
import { defaultFilters, filterJobs, visibleInPortugal } from "./filters";

const list = [alpha, beta].map((job) => ({ job, snapshot: job }));

describe("catalog filters", () => {
  it("matches multiple terms locally across accent-folded title, skills and company", () => {
    expect(
      filterJobs(list, {
        ...defaultFilters,
        query: "beta contábilidade excel",
      }).map((item) => item.job.id),
    ).toEqual([beta.id]);
  });
  it("includes unknown salary by default and only compares like-for-like amounts", () => {
    expect(filterJobs(list, defaultFilters)).toHaveLength(2);
    expect(
      filterJobs(list, { ...defaultFilters, salary: "30000" }).map(
        (item) => item.job.id,
      ),
    ).toEqual([alpha.id]);
    expect(
      filterJobs(list, { ...defaultFilters, experience: "unknown" }).map(
        (item) => item.job.id,
      ),
    ).toEqual([beta.id]);
  });
});

describe("Portugal-first discovery", () => {
  it("only admits domestic and explicitly opted-in internationally eligible jobs", () => {
    expect(
      visibleInPortugal({ ...alpha, workModel: "Presencial" }, false),
    ).toBe(true);
    expect(visibleInPortugal(beta, false)).toBe(true);
    expect(
      visibleInPortugal(
        { ...alpha, country: "BG", workModel: "Presencial" },
        true,
      ),
    ).toBe(false);
    expect(
      visibleInPortugal(
        { ...alpha, country: "ES", workModel: "Presencial" },
        true,
      ),
    ).toBe(false);
    expect(visibleInPortugal({ ...alpha, country: null }, true)).toBe(false);
    expect(visibleInPortugal(remote, false)).toBe(false);
    expect(visibleInPortugal(remote, true)).toBe(true);
    expect(
      visibleInPortugal(
        {
          ...remote,
          geography: {
            ...remote.geography!,
            scope: "INTERNATIONAL_REMOTE_UNCONFIRMED",
          },
        },
        true,
      ),
    ).toBe(false);
  });

  it("filters by Portuguese workplace, work arrangement and a known future deadline", () => {
    const entries = [
      { ...alpha, expiresAt: "2026-12-03T00:00:00.000Z" },
      beta,
      remote,
    ].map((job) => ({ job, snapshot: job }));
    expect(
      filterJobs(entries, { ...defaultFilters, district: "Lisboa" }).map(
        (entry) => entry.job.id,
      ),
    ).toEqual([alpha.id]);
    expect(
      filterJobs(entries, {
        ...defaultFilters,
        district: "Porto",
        municipality: "Porto",
        model: "Híbrido",
      }).map((entry) => entry.job.id),
    ).toEqual([beta.id]);
    expect(
      filterJobs(
        entries,
        {
          ...defaultFilters,
          district: "Lisboa",
          model: "Remoto",
          deadline: "7",
        },
        Date.parse("2026-11-30"),
      ).map((entry) => entry.job.id),
    ).toEqual([alpha.id]);
  });
});
