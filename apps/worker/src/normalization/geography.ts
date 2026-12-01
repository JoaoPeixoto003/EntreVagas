import { geoScopes, placeKey } from "@entrevagas/shared";
import type { JobContent } from "@entrevagas/shared";

type Geography = NonNullable<JobContent["geography"]>;
export const domesticGeography: Geography = {
  scope: geoScopes[0],
  employerCountry: null,
  applicantCountries: null,
  worldwide: false,
  restrictions: null,
};

const globalTerms = new Set([
  "anywhere",
  "worldwide",
  "global",
  "mundo",
  "qualquer local",
]);
const broadTerms = new Set([
  "europe",
  "europa",
  "european union",
  "eu",
  "emea",
  "eea",
  "european economic area",
  "apac",
  "latam",
  "north america",
  "south america",
]);
const countryCodes =
  "PT ES FR DE IT UK US CA AU NZ BE NL LU AT CH PL RO SE FI DK NO GR BG CZ HU IE LT LV EE SI SK HR CY MT UA TR IL AE MA BR MX AR CO CL ZA IN PK CN JP KR PH SG ID MY VN TH HK NG KE EG RS CR".split(
    " ",
  );
const names = new Map<string, string>([
  ["uk", "GB"],
  ["usa", "US"],
  ["united states of america", "US"],
  ["espanha", "ES"],
  ["reino unido", "GB"],
]);
const regions = new Intl.DisplayNames(["en"], { type: "region" });
for (const code of countryCodes) {
  const iso = code === "UK" ? "GB" : code;
  names.set(placeKey(code), iso);
  names.set(placeKey(regions.of(iso) ?? iso), iso);
}

export function remoteGeography(location: string | null): Geography {
  const restrictions = location?.slice(0, 500) || null;
  const base = {
    employerCountry: null,
    applicantCountries: null,
    worldwide: false,
    restrictions,
  };
  const raw = placeKey(location ?? "");
  if (!raw || ["remote", "remoto", "unknown", "n/a"].includes(raw))
    return { ...base, scope: "UNKNOWN" };
  if (
    /\b(?:except|exclud(?:e|es|ing)|exceto|excluindo)\s+(?:portugal|pt)\b/.test(
      raw,
    )
  )
    return { ...base, scope: "NOT_ELIGIBLE_IN_PORTUGAL" };
  const tokens = raw
    .split(/[,;|/]/)
    .map((token) => token.trim())
    .filter(Boolean);
  const singleCountry =
    tokens.length === 1 ? tokens[0].replace(/\s+only$/, "") : null;
  const countries = [
    ...new Set(
      tokens
        .map((token) =>
          names.get(
            token === tokens[0] && singleCountry ? singleCountry : token,
          ),
        )
        .filter((code): code is string => !!code),
    ),
  ];
  const known = tokens.every(
    (token) =>
      names.has(token) ||
      (singleCountry && names.has(singleCountry)) ||
      broadTerms.has(token) ||
      globalTerms.has(token),
  );
  const worldwide = tokens.length === 1 && globalTerms.has(tokens[0]);
  const scope = !known
    ? "INTERNATIONAL_REMOTE_UNCONFIRMED"
    : worldwide || countries.includes("PT")
      ? "INTERNATIONAL_REMOTE_PT_ELIGIBLE"
      : countries.length
        ? "NOT_ELIGIBLE_IN_PORTUGAL"
        : "INTERNATIONAL_REMOTE_UNCONFIRMED";
  return {
    ...base,
    scope,
    applicantCountries: countries.length ? countries : null,
    worldwide,
  };
}

export function displayEligibility(geo: Geography) {
  if (
    geo.scope === "PORTUGAL_DOMESTIC" ||
    geo.scope === "INTERNATIONAL_REMOTE_PT_ELIGIBLE"
  )
    return "CONFIRMED";
  if (geo.scope === "NOT_ELIGIBLE_IN_PORTUGAL") return "RESTRICTED";
  if (geo.scope === "INTERNATIONAL_REMOTE_UNCONFIRMED") return "POSSIBLE";
  return "UNKNOWN";
}
