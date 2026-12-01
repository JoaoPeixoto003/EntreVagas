import { normalizeText } from "./text";

export function inferExperience(value: string) {
  const title = normalizeText(value);
  if (/\b(intern|internship|estagiari[oa]|estagio|trainee)\b/.test(title))
    return "Estágio";
  if (
    /\b(head of|director|diretor[a]?|lead|lider|chefia|supervisor[a]?)\b/.test(
      title,
    )
  )
    return "Liderança";
  if (/\b(senior|sr|staff|principal)\b/.test(title)) return "Sénior";
  if (
    /\b(junior|jr|entry[- ]level|nivel inicial|recem[- ]licenciad[oa])\b/.test(
      title,
    )
  )
    return "Júnior";
  if (/\b(mid[- ]level|intermedi[oa]|intermediate|pleno)\b/.test(title))
    return "Intermédio";
  return null;
}

export function documentedExperienceYears(value: string) {
  const match =
    /\b(\d{1,2})\s*(?:\+|a|to|–|-)?\s*(?:\d{1,2}\s*)?(?:years? of experience|anos? de experiencia)\b/.exec(
      normalizeText(value),
    );
  return match && Number(match[1]) <= 40 ? Number(match[1]) : null;
}
