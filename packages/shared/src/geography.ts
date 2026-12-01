import { z } from "zod";
import { portugalDivisions } from "./municipalities";

export { portugalDivisions };
export const geoScopes = [
  "PORTUGAL_DOMESTIC",
  "INTERNATIONAL_REMOTE_PT_ELIGIBLE",
  "INTERNATIONAL_REMOTE_UNCONFIRMED",
  "NOT_ELIGIBLE_IN_PORTUGAL",
  "UNKNOWN",
] as const;
export type GeographicScope = (typeof geoScopes)[number];
const country = z.string().regex(/^[A-Z]{2}$/);
export const geographySchema = z.object({
  scope: z.enum(geoScopes),
  employerCountry: country.nullable(),
  applicantCountries: z.array(country).max(250).nullable(),
  worldwide: z.boolean(),
  restrictions: z.string().max(500).nullable(),
});

export function placeKey(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[-_\s]+/g, " ")
    .trim();
}

const aliases = new Map([
  ["lisbon", "lisboa"],
  ["oporto", "porto"],
  ["azores", "regiao autonoma dos acores"],
  ["acores", "regiao autonoma dos acores"],
  ["madeira", "regiao autonoma da madeira"],
  ["sao miguel", "regiao autonoma dos acores"],
  ["terceira", "regiao autonoma dos acores"],
  ["porto santo", "porto santo"],
]);
const areas = new Map(
  Object.keys(portugalDivisions).map((name) => [placeKey(name), name]),
);
const municipalities = new Map<string, { district: string; city: string }[]>();
for (const [district, names] of Object.entries(portugalDivisions)) {
  for (const city of names) {
    const key = placeKey(city);
    municipalities.set(key, [
      ...(municipalities.get(key) ?? []),
      { district, city },
    ]);
  }
}
function keyFor(value: string) {
  const key = placeKey(value);
  return aliases.get(key) ?? key;
}

export function portugalLocation(input: {
  municipality?: string | null;
  district?: string | null;
  locality?: string | null;
  region?: string | null;
}) {
  const district = [input.district, input.region]
    .filter((value): value is string => !!value)
    .map((value) => areas.get(keyFor(value)))
    .find(Boolean);
  const city = input.municipality || input.locality;
  const candidates = city ? (municipalities.get(keyFor(city)) ?? []) : [];
  const matches = district
    ? candidates.filter((place) => place.district === district)
    : candidates;
  if (matches.length === 1) return matches[0];
  return {
    district: district ?? (city ? (areas.get(keyFor(city)) ?? null) : null),
    city: null,
  };
}

export function portugueseLocationLabel(job: {
  district: string | null;
  city: string | null;
}) {
  if (job.city && job.city !== job.district)
    return [job.city, job.district].filter(Boolean).join(", ");
  return job.city ?? job.district ?? "Portugal";
}

export function matchesPortugueseLocation(
  job: { country: string | null; district: string | null; city: string | null },
  district: string,
  municipality: string,
) {
  if (!district && !municipality) return true;
  return (
    job.country === "PT" &&
    (!district || job.district === district) &&
    (!municipality || job.city === municipality)
  );
}
