import { useMemo, useState } from "react";
import { Search, SlidersHorizontal } from "lucide-react";
import {
  categories,
  portugalDivisions,
  employmentTypes,
  experiences,
  sectors,
  workModels,
} from "@entrevagas/shared";
import type { WorkspaceSnapshot } from "../../storage/opportunity";
import { Button } from "../../components/ui/button";
import { Dialog } from "../../components/ui/dialog";
import { Field } from "../workspace/profile-fields";
import { jobStatuses } from "../../storage/schema";
import { searchStates } from "../../storage/search-schema";
import { defaultFilters } from "./filters";
import type { Filters } from "./filters";

type Option = string | readonly [string, string];
const unknown = ["unknown", "Não especificado"] as const;
function Select({
  options,
  value,
  update,
  all = "Todas as opções",
}: {
  options: readonly Option[];
  value: string;
  update: (value: string) => void;
  all?: string;
}) {
  return (
    <select value={value} onChange={(event) => update(event.target.value)}>
      <option value="">{all}</option>
      {options.map((option) => {
        const [key, label] =
          typeof option === "string" ? [option, option] : option;
        return (
          <option key={key} value={key}>
            {label}
          </option>
        );
      })}
    </select>
  );
}

const advanced = {
  experience: "Experiência",
  employment: "Tipo de vínculo",
  sector: "Setor",
  source: "Fonte",
  days: "Publicada nos últimos",
  salary: "Salário bruto anual mínimo (€)",
  match: "Afinidade mínima",
  deadline: "Candidaturas até",
  skill: "Competência",
  contract: "Contrato",
} as const;

export function CatalogToolbar({
  filters,
  setFilters,
  jobs,
  saved = false,
  onReset,
}: {
  filters: Filters;
  setFilters: (filters: Filters) => void;
  jobs: WorkspaceSnapshot[];
  saved?: boolean;
  onReset: () => void;
}) {
  const [trigger, setTrigger] = useState<HTMLElement>();
  const multis = [
    filters.categories,
    filters.models,
    filters.experienceLevels,
    filters.employmentTypes,
    filters.sources,
    (filters.states?.length ?? 0) > 1 ? filters.states : undefined,
  ];
  const count =
    Object.keys(advanced).filter((key) => filters[key as keyof typeof advanced])
      .length + multis.filter((values) => values?.length).length;
  const availableSources = useMemo(() => {
    const values = new Map<string, string>();
    for (const job of jobs)
      for (const source of job.sourceReferences)
        values.set(source.sourceId, source.sourceName);
    return values;
  }, [jobs]);
  const sourcesMap = new Map(availableSources);
  for (const id of filters.sources ?? (filters.source ? [filters.source] : []))
    if (!sourcesMap.has(id)) sourcesMap.set(id, id);
  const sources = [...sourcesMap.entries()];
  const primary = [
    ["Pesquisa", filters.query],
    [
      "Área",
      filters.category === "unknown" ? "Não especificada" : filters.category,
    ],
    [
      "Localização",
      [
        filters.district,
        filters.municipality !== filters.district && filters.municipality,
      ]
        .filter(Boolean)
        .join(" / "),
    ],
    [
      "Regime",
      filters.model === "unknown" ? "Não especificado" : filters.model,
    ],
    [
      "Âmbito",
      filters.international ? "Inclui remoto internacional elegível" : "",
    ],
  ].filter(([, value]) => value);
  return (
    <>
      {!saved && (
        <fieldset className="geographic-toolbar">
          <legend>Vagas em Portugal</legend>
          <div className="geographic-controls">
            <Field label="Distrito ou região autónoma">
              <Select
                all="Todo o país"
                options={Object.keys(portugalDivisions)}
                value={filters.district}
                update={(district) =>
                  setFilters({ ...filters, district, municipality: "" })
                }
              />
            </Field>
            <Field label="Concelho">
              <select
                disabled={!filters.district}
                value={filters.municipality}
                onChange={(event) =>
                  setFilters({ ...filters, municipality: event.target.value })
                }
              >
                <option value="">Todos os concelhos</option>
                {(portugalDivisions[filters.district] ?? []).map((city) => (
                  <option key={city}>{city}</option>
                ))}
              </select>
            </Field>
            <label className="scope-check">
              <input
                type="checkbox"
                checked={filters.international}
                onChange={(event) =>
                  setFilters({
                    ...filters,
                    international: event.target.checked,
                  })
                }
              />
              Remoto internacional disponível em Portugal
            </label>
          </div>
        </fieldset>
      )}
      <div className="catalog-toolbar">
        <label className="search-box">
          <Search size={19} />
          <span className="sr-only">
            {saved ? "Pesquisar favoritos" : "Pesquisar vagas"}
          </span>
          <input
            type="search"
            value={filters.query}
            maxLength={180}
            placeholder={
              saved ? "Pesquisar favoritos…" : "Função, empresa ou competência…"
            }
            onChange={(event) =>
              setFilters({ ...filters, query: event.target.value })
            }
          />
        </label>
        <label className="toolbar-select">
          <span className="sr-only">Área profissional</span>
          <Select
            all="Área"
            options={[...categories, unknown]}
            value={filters.category}
            update={(category) =>
              setFilters({ ...filters, category, categories: undefined })
            }
          />
        </label>
        <label className="toolbar-select">
          <span className="sr-only">Modelo de trabalho</span>
          <Select
            all="Modelo"
            options={[...workModels, unknown]}
            value={filters.model}
            update={(model) =>
              setFilters({ ...filters, model, models: undefined })
            }
          />
        </label>
        <Button
          variant="outline"
          onClick={(event) => setTrigger(event.currentTarget)}
        >
          <SlidersHorizontal size={17} />
          Filtros{count ? ` (${count})` : ""}
        </Button>
      </div>
      {count > 0 || primary.length > 0 || filters.states?.length ? (
        <div className="filter-summary">
          <div className="active-catalog-filters" aria-label="Filtros ativos">
            {primary.map(([label, value]) => (
              <button
                type="button"
                className="editable-filter"
                key={label}
                aria-label={`Remover filtro ${label}: ${value}`}
                onClick={() => {
                  const reset: Record<string, Partial<Filters>> = {
                    Pesquisa: { query: "" },
                    Área: { category: "" },
                    Localização: { district: "", municipality: "" },
                    Regime: { model: "" },
                    Âmbito: { international: false },
                  };
                  setFilters({ ...filters, ...reset[label] });
                }}
              >
                {label} · {value}
              </button>
            ))}
            {[
              ["Áreas", filters.categories],
              ["Modelos", filters.models],
              ["Experiência", filters.experienceLevels],
              ["Vínculos", filters.employmentTypes],
              ["Fontes", filters.sources],
              [
                "Estados",
                (filters.states?.length ?? 0) > 1 ? filters.states : undefined,
              ],
            ].flatMap(([label, values]) =>
              !Array.isArray(values) || !values.length ? (
                []
              ) : (
                <button
                  type="button"
                  className="editable-filter"
                  key={String(label)}
                  onClick={(event) => setTrigger(event.currentTarget)}
                >
                  {label} ·{" "}
                  {values
                    .map(
                      (value) =>
                        sources.find(([id]) => id === value)?.[1] ??
                        (value === "unknown"
                          ? "Não especificado"
                          : value === "SAVED"
                            ? "Guardadas"
                            : (jobStatuses[value as keyof typeof jobStatuses] ??
                              value)),
                    )
                    .join(", ")}
                </button>
              ),
            )}
            {(Object.keys(advanced) as (keyof typeof advanced)[])
              .filter((key) => filters[key])
              .map((key) => (
                <button
                  className="editable-filter"
                  type="button"
                  key={key}
                  onClick={(event) => setTrigger(event.currentTarget)}
                >
                  {advanced[key]} ·{" "}
                  {sources.find(([id]) => id === filters[key])?.[1] ??
                    (filters[key] === "unknown"
                      ? "Não especificado"
                      : filters[key])}
                </button>
              ))}
          </div>
          <Button size="small" variant="ghost" onClick={onReset}>
            Limpar filtros
          </Button>
        </div>
      ) : null}
      {trigger && (
        <AdvancedFilters
          key={count}
          filters={filters}
          sources={sources}
          trigger={trigger}
          onClose={() => setTrigger(undefined)}
          onApply={setFilters}
        />
      )}
    </>
  );
}

function AdvancedFilters({
  filters,
  sources,
  trigger,
  onClose,
  onApply,
}: {
  filters: Filters;
  sources: readonly Option[];
  trigger: HTMLElement;
  onClose: () => void;
  onApply: (filters: Filters) => void;
}) {
  const [draft, setDraft] = useState(filters);
  const select = (key: keyof typeof advanced, options: readonly Option[]) => (
    <Field label={advanced[key]}>
      <Select
        options={options}
        value={draft[key]}
        update={(value) =>
          setDraft({
            ...draft,
            [key]: value,
            ...(key === "experience" ? { experienceLevels: undefined } : {}),
            ...(key === "employment" ? { employmentTypes: undefined } : {}),
            ...(key === "source" ? { sources: undefined } : {}),
          })
        }
      />
    </Field>
  );
  return (
    <Dialog
      title="Filtros avançados"
      description="Refina as oportunidades que aparecem na lista."
      onClose={onClose}
      trigger={trigger}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onApply(draft);
          onClose();
        }}
      >
        <div className="form-grid">
          <Field label={advanced.skill}>
            <input
              maxLength={180}
              placeholder="Ex. Java, Spring Boot"
              value={draft.skill}
              onChange={(event) =>
                setDraft({ ...draft, skill: event.target.value })
              }
            />
          </Field>
          {select("deadline", [
            ["7", "Próximos 7 dias"],
            ["30", "Próximos 30 dias"],
          ])}
          {select("contract", [
            "Sem termo",
            "A termo",
            "Temporário",
            "Contrato",
            "Freelance",
            "Estágio",
            "Aprendizagem",
            "Prestação de serviços",
            unknown,
          ])}
          {select("experience", [...experiences, unknown])}
          {select("employment", [...employmentTypes, unknown])}
          {select("sector", [...sectors, unknown])}
          {select("source", sources)}
          {select("days", [
            ["1", "24 horas"],
            ["7", "7 dias"],
            ["30", "30 dias"],
          ])}
          {select("match", [
            ["50", "50% ou mais"],
            ["70", "70% ou mais"],
            ["90", "90% ou mais"],
          ])}
          <Field label={advanced.salary}>
            <input
              type="number"
              min="0"
              max="10000000"
              step="1"
              value={draft.salary}
              onChange={(event) =>
                setDraft({ ...draft, salary: event.target.value })
              }
            />
          </Field>
        </div>
        <details className="multi-filters">
          <summary>Selecionar várias opções</summary>
          <div className="form-grid">
            <MultiSelect
              label="Áreas profissionais"
              options={categories}
              values={
                draft.categories ?? (draft.category ? [draft.category] : [])
              }
              set={(values) =>
                setDraft({ ...draft, category: "", categories: values })
              }
            />
            <MultiSelect
              label="Modelos de trabalho"
              options={workModels}
              values={draft.models ?? (draft.model ? [draft.model] : [])}
              set={(values) =>
                setDraft({ ...draft, model: "", models: values })
              }
            />
            <MultiSelect
              label="Níveis de experiência"
              options={experiences}
              values={
                draft.experienceLevels ??
                (draft.experience ? [draft.experience] : [])
              }
              set={(values) =>
                setDraft({ ...draft, experience: "", experienceLevels: values })
              }
            />
            <MultiSelect
              label="Tipos de vínculo"
              options={employmentTypes}
              values={
                draft.employmentTypes ??
                (draft.employment ? [draft.employment] : [])
              }
              set={(values) =>
                setDraft({ ...draft, employment: "", employmentTypes: values })
              }
            />
            <MultiSelect
              label="Fontes"
              options={sources}
              values={draft.sources ?? (draft.source ? [draft.source] : [])}
              set={(values) =>
                setDraft({ ...draft, source: "", sources: values })
              }
            />
            <MultiSelect
              label="Estados das vagas"
              options={searchStates.map(
                (value) =>
                  [
                    value,
                    value === "SAVED" ? "Guardadas" : jobStatuses[value],
                  ] as const,
              )}
              values={draft.states ?? []}
              set={(values) => setDraft({ ...draft, states: values })}
            />
          </div>
        </details>
        <div className="form-actions">
          <Button
            variant="ghost"
            onClick={() =>
              setDraft({
                ...defaultFilters,
                query: filters.query,
                sort: filters.sort,
                district: filters.district,
                municipality: filters.municipality,
                international: filters.international,
              })
            }
          >
            Limpar filtros
          </Button>
          <Button type="submit">Aplicar filtros</Button>
        </div>
      </form>
    </Dialog>
  );
}

function MultiSelect<T extends string>({
  label,
  options,
  values,
  set,
}: {
  label: string;
  options: readonly (T | readonly [T, string])[];
  values: readonly string[];
  set: (values: T[] | undefined) => void;
}) {
  return (
    <fieldset className="multi-filter">
      <legend>{label}</legend>
      {options.map((option) => {
        const [value, name] =
          typeof option === "string" ? [option, option] : option;
        return (
          <label key={value} className="scope-check">
            <input
              type="checkbox"
              checked={values.includes(value)}
              onChange={(event) => {
                const next = event.target.checked
                  ? [...values, value]
                  : values.filter((item) => item !== value);
                set(next.length ? (next as T[]) : undefined);
              }}
            />
            {name}
          </label>
        );
      })}
    </fieldset>
  );
}
