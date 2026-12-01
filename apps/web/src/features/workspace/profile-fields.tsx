import { Check, Plus, X } from "lucide-react";
import { useId, useState } from "react";
import type { ReactNode } from "react";
import {
  categories,
  employmentTypes,
  experiences,
  normalizeText,
  sectors,
  workModels,
} from "@entrevagas/shared";
import type { Preferences, Profile } from "../../storage/schema";
import { Button } from "../../components/ui/button";

const suggestions: Partial<Record<Profile["areas"][number], string[]>> = {
  "Tecnologia e IT": [
    "Java",
    "Python",
    "React",
    "TypeScript",
    "Angular",
    "SQL",
    "Docker",
    "AWS",
  ],
  Engenharia: ["AutoCAD", "SolidWorks", "Gestão de projetos"],
  Saúde: ["Cuidados ao doente", "Primeiros socorros", "Comunicação"],
  Educação: ["Planeamento de aulas", "Formação", "Comunicação"],
  "Finanças e contabilidade": [
    "Excel",
    "Contabilidade",
    "Power BI",
    "Auditoria",
  ],
  Administração: ["Excel", "Gestão documental", "Gestão de projetos"],
  "Marketing e comunicação": [
    "SEO",
    "Google Analytics",
    "Comunicação",
    "Redação",
  ],
  "Design e criatividade": [
    "Figma",
    "Design gráfico",
    "Investigação com utilizadores",
  ],
  "Comercial e vendas": [
    "Vendas",
    "Negociação",
    "Atendimento ao cliente",
    "Salesforce",
  ],
  "Recursos humanos": ["Recrutamento", "Gestão de equipas", "Formação"],
  "Logística e transportes": ["Logística", "Gestão de inventário", "Excel"],
  "Indústria e produção": [
    "Controlo de qualidade",
    "Lean",
    "Segurança no trabalho",
  ],
  "Hotelaria e turismo": [
    "Atendimento ao cliente",
    "Gestão de reservas",
    "Inglês",
  ],
  Retalho: ["Atendimento ao cliente", "Vendas", "Gestão de inventário"],
  "Setor público": [
    "Gestão documental",
    "Contratação pública",
    "Atendimento ao público",
  ],
};

export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}

export function ChoiceSet<T extends string>({
  label,
  hint,
  options,
  selected,
  onChange,
  area = false,
}: {
  label: string;
  hint?: string;
  options: readonly T[];
  selected: T[];
  onChange: (value: T[]) => void;
  area?: boolean;
}) {
  return (
    <fieldset className="choice-set">
      <legend>{label}</legend>
      {hint && <p className="muted">{hint}</p>}
      <div className={area ? "choice-grid" : "choices"}>
        {options.map((option) => {
          const checked = selected.includes(option);
          return (
            <button
              type="button"
              className="choice"
              key={option}
              aria-pressed={checked}
              onClick={() =>
                onChange(
                  checked
                    ? selected.filter((value) => value !== option)
                    : [...selected, option],
                )
              }
            >
              {area && (
                <span className="choice-indicator">
                  {checked && <Check size={13} />}
                </span>
              )}
              {option}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export function TagsField({
  label,
  values,
  onChange,
  placeholder,
}: {
  label: string;
  values: string[];
  onChange: (values: string[]) => void;
  placeholder?: string;
}) {
  const id = useId();
  const [draft, setDraft] = useState("");
  function add() {
    const unique = [...values];
    for (const token of draft
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean)) {
      if (
        unique.length < 30 &&
        !unique.some((value) => normalizeText(value) === normalizeText(token))
      )
        unique.push(token);
    }
    onChange(unique);
    setDraft("");
  }
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="tag-input">
        <input
          id={id}
          value={draft}
          maxLength={80}
          placeholder={placeholder}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && draft.trim()) {
              event.preventDefault();
              add();
            }
          }}
        />
        <Button
          variant="outline"
          onClick={add}
          disabled={!draft.trim() || values.length >= 30}
        >
          <Plus size={16} />
          Adicionar
        </Button>
      </div>
      {values.length > 0 && (
        <ul className="tokens">
          {values.map((value) => (
            <li key={value}>
              <button
                type="button"
                aria-label={`Remover ${value}`}
                onClick={() =>
                  onChange(values.filter((item) => item !== value))
                }
              >
                {value}
                <X size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function AreaFields({
  profile,
  update,
}: {
  profile: Profile;
  update: (profile: Profile) => void;
}) {
  return (
    <div className="form-stack">
      <ChoiceSet
        label="Áreas profissionais"
        hint="Seleciona uma ou mais áreas."
        options={categories}
        selected={profile.areas}
        onChange={(areas) => update({ ...profile, areas })}
        area
      />
      <TagsField
        label="Funções que procuras (opcional)"
        values={profile.roles}
        placeholder="Ex.: Analista de dados"
        onChange={(roles) => update({ ...profile, roles })}
      />
    </div>
  );
}

export function SkillFields({
  profile,
  update,
}: {
  profile: Profile;
  update: (profile: Profile) => void;
}) {
  const options = [
    ...new Set(
      profile.areas.flatMap(
        (area) =>
          suggestions[area] ?? ["Comunicação", "Gestão de projetos", "Excel"],
      ),
    ),
  ];
  const picked = options.filter((skill) => profile.skills.includes(skill));
  return (
    <div className="form-stack">
      {options.length > 0 && (
        <ChoiceSet
          label="Competências sugeridas"
          options={options}
          selected={picked}
          onChange={(selected) =>
            update({
              ...profile,
              skills: [
                ...profile.skills.filter((skill) => !options.includes(skill)),
                ...selected,
              ].slice(0, 30),
            })
          }
        />
      )}
      <TagsField
        label="As tuas competências (opcional)"
        values={profile.skills}
        placeholder="Ex.: Gestão de projetos"
        onChange={(skills) => update({ ...profile, skills })}
      />
    </div>
  );
}

export function PreferenceFields({
  values,
  update,
}: {
  values: Preferences;
  update: (preferences: Preferences) => void;
}) {
  return (
    <div className="form-stack">
      <div className="form-grid">
        <Field label="Experiência">
          <select
            value={values.experience ?? ""}
            onChange={(event) =>
              update({
                ...values,
                experience:
                  experiences.find((item) => item === event.target.value) ??
                  null,
              })
            }
          >
            <option value="">Sem preferência</option>
            {experiences.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </Field>
        {values.experience && (
          <label className="scope-check">
            <input
              type="checkbox"
              checked={values.strictExperience ?? false}
              onChange={(event) =>
                update({ ...values, strictExperience: event.target.checked })
              }
            />
            Excluir níveis de experiência incompatíveis
          </label>
        )}
        <Field label="Distrito ou cidade">
          <input
            value={values.location}
            maxLength={80}
            placeholder="Ex.: Lisboa"
            onChange={(event) =>
              update({ ...values, location: event.target.value })
            }
          />
        </Field>
        <Field label="Tipo de vínculo">
          <select
            value={values.employment ?? ""}
            onChange={(event) =>
              update({
                ...values,
                employment:
                  employmentTypes.find((item) => item === event.target.value) ??
                  null,
              })
            }
          >
            <option value="">Sem preferência</option>
            {employmentTypes.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </Field>
        <Field label="Salário bruto anual desejado (€)">
          <input
            type="number"
            min="0"
            max="10000000"
            step="1"
            value={values.salary ?? ""}
            placeholder="Sem preferência"
            onChange={(event) =>
              update({
                ...values,
                salary: event.target.value ? event.target.valueAsNumber : null,
              })
            }
          />
        </Field>
      </div>
      <ChoiceSet
        label="Modelo de trabalho"
        options={workModels}
        selected={values.models}
        onChange={(models) => update({ ...values, models })}
      />
      <ChoiceSet
        label="Setores preferidos"
        options={sectors}
        selected={values.sectors}
        onChange={(next) => update({ ...values, sectors: next })}
      />
      <label className="scope-check">
        <input
          type="checkbox"
          checked={values.internationalRemote ?? false}
          onChange={(event) =>
            update({ ...values, internationalRemote: event.target.checked })
          }
        />
        Incluir remoto internacional elegível nas recomendações
      </label>
      <TagsField
        label="Empresas ou palavras a excluir"
        values={values.exclusions}
        onChange={(exclusions) => update({ ...values, exclusions })}
        placeholder="Ex.: estágio"
      />
    </div>
  );
}
