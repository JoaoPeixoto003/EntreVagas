import {
  documentedExperienceYears,
  geographicScope,
  inferExperience,
  normalizeText,
  portugalLocation,
  wholeTermPattern,
} from "@entrevagas/shared";
import type { Job } from "@entrevagas/shared";
import type { Preferences, Profile } from "../../storage/schema";

type Outcome = "match" | "conflict" | "unknown";
type Evidence = {
  outcome: Outcome;
  weight: number;
  relevance: number;
  explanation: string;
};

const weights = {
  role: 25,
  category: 15,
  skills: 25,
  experience: 15,
  location: 10,
  model: 10,
  employment: 5,
  sector: 5,
};
const roleAliases = [
  [
    "software developer",
    "backend developer",
    "frontend developer",
    "full stack developer",
    "java developer",
    "programador java",
    "software engineer",
    "programador",
    "desenvolvedor",
    "engenheiro de software",
  ],
  ["contabilista", "contabilidade", "accountant", "accounting"],
  ["recursos humanos", "rh", "human resources", "hr"],
  ["enfermeiro", "enfermeira", "nurse", "registered nurse"],
  [
    "assistente de loja",
    "operador de loja",
    "retail assistant",
    "sales assistant",
  ],
  [
    "operador logístico",
    "operadora logística",
    "operador de armazém",
    "warehouse operator",
  ],
  ["engenheiro civil", "engenheira civil", "civil engineer"],
  ["especialista de marketing", "marketing specialist", "técnico de marketing"],
];
const skillAliases = [
  ["javascript", "js"],
  ["typescript", "ts"],
  ["postgresql", "postgres"],
  ["microsoft excel", "excel"],
  ["gestão de stocks", "gestão de inventário", "inventory management"],
  ["suporte básico de vida", "basic life support", "sbv", "bls"],
  ["otimização para motores de pesquisa", "seo"],
  ["solidworks", "solid works"],
  ["microsoft office", "ms office"],
  ["atendimento ao cliente", "customer service"],
];

const roleWords = (value: string) =>
  normalizeText(value).replace(/[-_/]+/g, " ");
function aliasesFor(term: string, aliases: string[][]) {
  const key = roleWords(term);
  return (
    aliases.find((group) => group.some((item) => roleWords(item) === key)) ?? [
      term,
    ]
  );
}
function item(weight: number, result: boolean | null, label: string): Evidence {
  return {
    weight,
    outcome: result === null ? "unknown" : result ? "match" : "conflict",
    relevance: result ? 1 : 0,
    explanation: `${label} ${result === null ? "por indicar" : result ? "de acordo com o teu perfil" : "fora da tua preferência"}.`,
  };
}

export function experience(job: Job) {
  const explicit = job.experienceLevel ?? inferExperience(job.title);
  if (explicit) return explicit;
  const years =
    documentedExperienceYears(job.title) ??
    (job.descriptionExcerpt
      ? documentedExperienceYears(job.descriptionExcerpt)
      : null);
  return years === null
    ? null
    : years < 2
      ? "Júnior"
      : years < 5
        ? "Intermédio"
        : "Sénior";
}

export function profileExclusions(preferences: Preferences) {
  const exclusions = preferences.exclusions.map((term) => ({
    term,
    pattern: wholeTermPattern(term),
  }));
  return (job: Job) => {
    const searchable = exclusions.length
      ? normalizeText(
          [
            job.title,
            job.companyName,
            job.descriptionExcerpt ?? "",
            ...job.skills,
          ].join(" "),
        )
      : "";
    return (
      exclusions.find(({ pattern }) => pattern.test(searchable))?.term ?? null
    );
  };
}

export function createMatcher(
  profile: Profile | null,
  preferences: Preferences,
) {
  const roles = (profile?.roles ?? []).flatMap((role) =>
    aliasesFor(role, roleAliases).map((term) =>
      wholeTermPattern(roleWords(term)),
    ),
  );
  const areas = new Set(profile?.areas ?? []);
  const skills = (profile?.skills ?? []).map((skill) => {
    const aliases = aliasesFor(skill, skillAliases);
    return {
      skill,
      terms: aliases.map(normalizeText),
      patterns: aliases.map(wholeTermPattern),
    };
  });
  const excludedByProfile = profileExclusions(preferences);
  const place = portugalLocation({ locality: preferences.location });
  const wanted = normalizeText(
    place.city ?? place.district ?? preferences.location,
  );
  const knownModels = new Set(preferences.models);
  const sectors = new Set(preferences.sectors);
  const requestedRoles = profile?.roles ?? [];
  const softwareRequested = requestedRoles.some((term) =>
    roleAliases[0].some((alias) => roleWords(alias) === roleWords(term)),
  );
  const hardwareRequested = requestedRoles.some((term) =>
    /\bhardware\b/.test(roleWords(term)),
  );
  const scoreJob = (job: Job) => {
    const scope = geographicScope(job);
    const geoAllowed =
      job.geographicEligibility !== "RESTRICTED" &&
      (scope === "PORTUGAL_DOMESTIC" ||
        (scope === "INTERNATIONAL_REMOTE_PT_ELIGIBLE" &&
          job.geographicEligibility === "CONFIRMED" &&
          preferences.internationalRemote));
    const excluded = !geoAllowed
      ? scope === "INTERNATIONAL_REMOTE_PT_ELIGIBLE"
        ? "Remoto internacional desativado"
        : "Elegibilidade em Portugal por confirmar ou incompatível"
      : excludedByProfile(job);
    const evidence: Evidence[] = [];
    const title = roleWords(job.title);
    const hardwareOnly =
      /\bhardware\b/.test(title) &&
      !/\b(?:software|firmware|embedded)\b/.test(title);
    const titleMatch =
      !(softwareRequested && !hardwareRequested && hardwareOnly) &&
      roles.some((pattern) => pattern.test(title));
    const categoryMatch = !!job.category && areas.has(job.category);
    if (roles.length) evidence.push(item(weights.role, titleMatch, "Função"));
    if (areas.size)
      evidence.push(
        item(
          weights.category,
          job.category ? categoryMatch : null,
          "Área profissional",
        ),
      );
    let skillsMatch = false;
    const listedSkills = [];
    const mentionedSkills = [];
    if (skills.length) {
      const knownSkills = new Set(job.skills.map(normalizeText));
      const text = normalizeText(
        [job.title, job.descriptionExcerpt ?? ""].join(" "),
      );
      for (const { skill, terms, patterns } of skills) {
        if (terms.some((term) => knownSkills.has(term)))
          listedSkills.push(skill);
        else if (patterns.some((pattern) => pattern.test(text)))
          mentionedSkills.push(skill);
      }
      const selectedMatches = listedSkills.length + mentionedSkills.length;
      skillsMatch = selectedMatches > 0;
      evidence.push(
        skillsMatch
          ? {
              weight: weights.skills,
              outcome: "match",
              relevance:
                (listedSkills.length + mentionedSkills.length * 0.5) /
                skills.length,
              explanation: `Identificadas ${selectedMatches} de ${skills.length} competências.`,
            }
          : item(
              weights.skills,
              job.skills.length ? false : null,
              "Competências",
            ),
      );
    }
    const level = preferences.experience && experience(job);
    if (preferences.experience)
      evidence.push(
        item(
          weights.experience,
          level ? level === preferences.experience : null,
          "Experiência",
        ),
      );
    if (wanted) {
      const result =
        scope === "PORTUGAL_DOMESTIC" && (job.city || job.district)
          ? [job.city, job.district].some(
              (value) => !!value && normalizeText(value) === wanted,
            )
          : null;
      evidence.push(item(weights.location, result, "Localização"));
    }
    if (knownModels.size)
      evidence.push(
        item(
          weights.model,
          job.workModel ? knownModels.has(job.workModel) : null,
          "Regime de trabalho",
        ),
      );
    if (preferences.employment)
      evidence.push(
        item(
          weights.employment,
          job.employmentType
            ? job.employmentType === preferences.employment
            : null,
          "Vínculo",
        ),
      );
    if (sectors.size)
      evidence.push(
        item(
          weights.sector,
          job.sector ? sectors.has(job.sector) : null,
          "Setor",
        ),
      );

    let comparable = 0,
      known = 0,
      total = 0,
      relevance = 0;
    for (const criterion of evidence) {
      if (criterion.outcome !== "unknown") {
        comparable++;
        known += criterion.weight;
      }
      total += criterion.weight;
      relevance += criterion.weight * criterion.relevance;
    }
    const coverage = total ? Math.round((100 * known) / total) : 0;
    const score =
      !excluded && comparable >= 2 && known >= 25 && coverage >= 60
        ? Math.min(
            relevance < total ? 99 : 100,
            Math.round((100 * relevance) / total),
          )
        : null;
    return {
      score,
      coverage,
      excluded,
      geographyExcluded: !geoAllowed,
      evidence,
      roleMatch: titleMatch || categoryMatch,
      titleMatch,
      categoryMatch,
      roleRequested: roles.length > 0,
      skillsMatch,
      selectedSkills: skills.length,
      listedSkills,
      mentionedSkills,
      experienceMatch:
        !!preferences.experience && level === preferences.experience,
      experienceConflict:
        !!preferences.experience && !!level && level !== preferences.experience,
    };
  };
  const evaluated = new WeakMap<Job, ReturnType<typeof scoreJob>>();
  return (job: Job) => {
    const previous = evaluated.get(job);
    if (previous) return previous;
    const match = scoreJob(job);
    evaluated.set(job, match);
    return match;
  };
}

export function matchJob(
  job: Job,
  profile: Profile | null,
  preferences: Preferences,
) {
  return createMatcher(profile, preferences)(job);
}
export type Match = ReturnType<typeof matchJob>;
