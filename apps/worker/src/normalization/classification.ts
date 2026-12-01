export { inferExperience as classifyExperience } from "@entrevagas/shared";
import { normalizeText, wholeTermPattern } from "@entrevagas/shared";
import type { JobContent } from "@entrevagas/shared";

const dictionary = [
  "Java",
  "JavaScript",
  "TypeScript",
  "Python",
  "React",
  "Angular",
  "Vue",
  "SQL",
  "Docker",
  "Kubernetes",
  "AWS",
  "Azure",
  "GCP",
  "Go",
  "Rust",
  "PHP",
  "C++",
  "C#",
  ".NET",
  "Excel",
  "Contabilidade",
  "Gestão de projetos",
  "Atendimento ao cliente",
  "Vendas",
  "Gestão de equipas",
  "Comunicação",
  "Logística",
  "Figma",
  "SEO",
  "Power BI",
  "Salesforce",
];

const aliases: Record<string, string[]> = {
  "Gestão de projetos": ["project management"],
  "Atendimento ao cliente": ["customer service", "customer support"],
  Contabilidade: ["accounting"],
  "Gestão de equipas": ["team management"],
  Comunicação: ["communication"],
  Vendas: ["sales"],
  Logística: ["logistics"],
};

const skillPatterns = dictionary.map((name) => ({
  name,
  patterns: (name === "Go" ? ["golang"] : [name, ...(aliases[name] ?? [])]).map(
    wholeTermPattern,
  ),
}));

export function extractSkills(value: string, explicit: string[] = []) {
  const text = normalizeText(value);
  const tags = new Set(explicit.map(normalizeText));
  return skillPatterns
    .filter(
      ({ name, patterns }) =>
        (name === "Go" && tags.has("go")) ||
        patterns.some((pattern) => pattern.test(text)),
    )
    .map(({ name }) => name);
}

type Category = NonNullable<JobContent["category"]>;

const roleRules: [Category, RegExp][] = [
  [
    "Recursos humanos",
    /\b(human resources|recursos humanos|recruiter|recruiting|talent acquisition|people operations|remuneracao e beneficios|parceiro de rh|ciclo de vida do colaborador)\b/,
  ],
  [
    "Tecnologia e IT",
    /\b(?:software (?:developer|engineer|architect|development engineer)|engenheir[oa] de software|(?:java|python|react|php|pl\/sql|\.net) developer|(?:front[ -]?end|back[ -]?end|full[ -]?stack)(?: developer| engineer)?|programador(?:a)?|devops|data (?:engineer|scientist|architect)|arquiteto de dados|engenheir[oa] de dados|cybersecurity|ciberseguranca|penetration tester|soc engineer|engenheir[oa] de automacao de (?:qa|testes)|qa engineer|suporte (?:rpa|informatico)|(?:IT|TI) (?:support|specialist|project manager)|gestor de projetos de (?:ti|it))\b/i,
  ],
  [
    "Saúde",
    /\b(enfermeir\w*|nurs(?:e|ing)|medical doctor|medic[oa]s?|clinician|fisioterapeut\w*|physiotherapist|optometrist\w*|ortopti\w*|higienista oral|audiologi\w*|farmaceutic\w*|pharmacist|terapeuta)\b/,
  ],
  [
    "Finanças e contabilidade",
    /\b(financ\w*|accountan\w*|accounting|contabil\w*|auditor\w*|contas a pagar|accounts payable|credit analyst|analista de credito|credito de habitacao|fiscal|economist\w*|trading|m&a)\b/,
  ],
  [
    "Educação",
    /\b(educador\w*|educacao|educativ\w*|teacher|professor\w*|tutor|instructional designer|formador\w*)\b/,
  ],
  [
    "Hotelaria e turismo",
    /\b(hotel\w*|turismo|tourism|hospitality|restauracao|restaurant\w*|cozinheir\w*|cozinha|chef|barista)\b/,
  ],
  [
    "Logística e transportes",
    /\b(logistic\w*|transport\w*|warehouse|supply chain|cadeia de abastecimento|motorista\w*|gestor de trafego|estafeta)\b/,
  ],
  [
    "Retalho",
    /\b(?:vendedor(?:a)? de loja|assistente de loja|retail|retalho|lojista|operador de loja)\b/,
  ],
  [
    "Comercial e vendas",
    /\b(sales|vendas|vendedor\w*|gestor comercial|promotor comercial|customer (?:support|success|service)|servico ao cliente|account (?:manager|executive)|business development)\b/,
  ],
  [
    "Marketing e comunicação",
    /\b(marketing|comunicacao|copywriting|seo|social media|redes sociais)\b/,
  ],
  [
    "Design e criatividade",
    /\b(designer|creative director|video editor|illustrat\w*)\b/,
  ],
  [
    "Indústria e produção",
    /\b(manufacturing|operador de producao|operador de maquina|linha de pintura)\b/,
  ],
  [
    "Administração",
    /\b(administrativ\w*|office (?:assistant|manager)|assistente de escritorio|secretari\w*)\b/,
  ],
  [
    "Engenharia",
    /\b(engenheir\w*|engineer(?:ing)?|avac|hvac|instalacoes hidraulicas)\b/,
  ],
  ["Setor público", /\b(setor publico|public sector|funcao publica)\b/],
];

export function classifyRoleCategory(
  title: string,
  fallback: JobContent["category"] = null,
) {
  const role = roleRules.find(([, rule]) =>
    rule.test(normalizeText(title)),
  )?.[0];
  return role ?? (fallback === "Outras áreas" ? null : fallback);
}

export function classifyCategory(title: string, industry: string[]) {
  const label = normalizeText(industry.join(" "));
  const techIndustry =
    /^(it|information technology|tecnologias da informacao|software development)$/;
  return classifyRoleCategory(
    title,
    techIndustry.test(label) ? "Tecnologia e IT" : classifyRoleCategory(label),
  );
}

const regions =
  /\b(europe|europa|european union|\beu\b|emea|european economic area|eea)\b/;
const global = /^(anywhere|worldwide|global|mundo|qualquer local)$/;

export function resolveEligibility(
  location: string | null,
): JobContent["geographicEligibility"] {
  const text = normalizeText(location ?? "");
  if (
    !text ||
    /^(remote|remoto|unknown|unspecified|n\/a|other|other locations)$/.test(
      text,
    )
  )
    return "UNKNOWN";
  if (/\b(?:excluding|except|excluindo|exceto)\s+portugal\b/.test(text))
    return "RESTRICTED";
  if (
    /\b(?:except|excluding|exceto|excluindo|only|apenas)\b/.test(text) &&
    !/^portugal(?: only)?$/.test(text)
  )
    return "POSSIBLE";
  if (
    /\bportugal\b/.test(text) ||
    text.split(/[,;/]/).some((location) => global.test(location.trim()))
  )
    return "CONFIRMED";
  if (regions.test(text)) return "POSSIBLE";
  return "RESTRICTED";
}

export function cleanText(value: string, max: number) {
  return value
    .replace(/<[^>]{0,512}>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max)
    .trim();
}

export function parsePublication(value: string | undefined) {
  if (!value || !/^\d{4}-\d{2}-\d{2}(?:[ T].*)?$/.test(value)) return null;
  const timestamp = Date.parse(value.replace(" ", "T"));
  return Number.isNaN(timestamp) ? null : new Date(timestamp).toISOString();
}
