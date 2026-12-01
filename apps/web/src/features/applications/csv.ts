import { nextInterview } from "../../storage/application-history";
import {
  isTemporaryReference,
  reusableApplicationMetadata,
} from "../../storage/job-reference";
import type { ManualOpportunity } from "../../storage/opportunity";
import { applicationStatuses } from "../../storage/schema";
import type { Application } from "../../storage/schema";

const headings = [
  "Cargo",
  "Empresa",
  "Área profissional",
  "Localização",
  "Regime de trabalho",
  "Tipo de vínculo",
  "Estado da candidatura",
  "Data da candidatura",
  "Última atualização",
  "Próxima entrevista",
  "Salário mínimo",
  "Salário máximo",
  "Moeda",
  "Período salarial",
  "Fonte",
  "URL do anúncio",
];
const date = new Intl.DateTimeFormat("pt-PT", {
  dateStyle: "short",
  timeStyle: "short",
});

export function csvCell(value: string | number | null | undefined) {
  let text = String(value ?? "");
  if (
    typeof value === "string" &&
    (/^[\t\r\n]/.test(text) || /^[\s\p{Cf}]*[=+\-@＝＋－＠]/u.test(text))
  )
    text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

export function applicationsCsv(
  applications: Application[],
  manualJobs: ManualOpportunity[],
  includeNotes: boolean,
  now = new Date().toISOString(),
) {
  const manual = new Map(manualJobs.map((item) => [item.id, item]));
  const rows = applications.map((application) => {
    const { snapshot } = application;
    const local = manual.get(application.jobId);
    const temporary = isTemporaryReference(snapshot);
    const permitted = reusableApplicationMetadata(snapshot);
    const details = permitted ? application.details : undefined;
    const interview = nextInterview(application, now);
    const values = [
      permitted || temporary ? snapshot.title : "",
      permitted || temporary ? snapshot.companyName : "",
      local?.category ?? details?.category,
      local
        ? local.location ||
          [local.municipality, local.district].filter(Boolean).join(", ")
        : details?.locationLabel,
      local?.workModel ?? details?.workModel,
      local?.contractType ?? details?.contractType,
      applicationStatuses[application.status] +
        (application.archived ? " (arquivada)" : ""),
      date.format(new Date(application.createdAt)),
      date.format(new Date(application.updatedAt)),
      interview && interview >= now ? date.format(new Date(interview)) : "",
      local?.salaryMin ?? details?.salaryMin,
      local?.salaryMax ?? details?.salaryMax,
      local
        ? local.salaryMin !== null || local.salaryMax !== null
          ? "EUR"
          : ""
        : details?.salaryCurrency,
      local
        ? local.salaryMin !== null || local.salaryMax !== null
          ? local.salaryPeriod
          : ""
        : details?.salaryPeriod,
      local
        ? "Adicionada manualmente"
        : snapshot.sourceReferences
            .map(({ sourceName }) => sourceName)
            .join(", "),
      permitted ? snapshot.sourceUrl : "",
    ];
    if (includeNotes)
      values.push([application.note, local?.note].filter(Boolean).join("\n"));
    return values;
  });
  return (
    "\uFEFF" +
    [includeNotes ? [...headings, "Notas pessoais"] : headings, ...rows]
      .map((row) => row.map(csvCell).join(";"))
      .join("\r\n") +
    "\r\n"
  );
}
