import { portugalLocation } from "@entrevagas/shared";
import type { Job } from "@entrevagas/shared";
import type { Preferences, Profile } from "../../storage/schema";
import { profileExclusions } from "../matching/match";
import { defaultFilters, filterJobs, visibleInPortugal } from "./filters";
import type { Filters } from "./filters";

export function hasDiscoveryProfile(
  profile: Profile | null,
  preferences: Preferences,
) {
  return (
    !!profile &&
    !!(
      profile.areas.length ||
      profile.roles.length ||
      profile.skills.length ||
      preferences.location ||
      preferences.models.length ||
      preferences.experience ||
      preferences.exclusions.length ||
      preferences.internationalRemote
    )
  );
}

export function profileFilters(
  profile: Profile | null,
  preferences: Preferences,
): Filters {
  const { district, city } = portugalLocation({
    locality: preferences.location,
  });
  return {
    ...defaultFilters,
    categories: profile?.areas.length ? profile.areas : undefined,
    district: district ?? "",
    municipality: city && city !== district ? city : "",
    models: preferences.models.length ? preferences.models : undefined,
    experience: preferences.strictExperience
      ? (preferences.experience ?? "")
      : "",
    international: preferences.internationalRemote ?? false,
    allowUnknownLocation: !!district,
    allowUnknownModel: !!preferences.models.length,
    allowUnknownExperience: !!preferences.strictExperience,
    sort: "match",
  };
}

export function profileCatalog(
  jobs: Job[],
  profile: Profile | null,
  preferences: Preferences,
) {
  const filters = profileFilters(profile, preferences);
  const scope = hasDiscoveryProfile(profile, preferences)
    ? filters
    : defaultFilters;
  const excluded = profileExclusions(preferences);
  const eligible = jobs.filter(
    (job) => visibleInPortugal(job, scope.international) && !excluded(job),
  );
  return filterJobs(
    eligible.map((job) => ({ job, snapshot: job })),
    { ...scope, sort: "recent" },
  ).map(({ job }) => job);
}
