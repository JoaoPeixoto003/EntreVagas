import { useState } from "react";
import { ExternalLink } from "lucide-react";
import {
  categories,
  experiences,
  portugalDivisions,
  sectors,
  workModels,
} from "@entrevagas/shared";
import { Button } from "../../components/ui/button";
import { Dialog } from "../../components/ui/dialog";
import { useWorkspace, useWorkspaceActions } from "../../storage/context";
import { manualFields, manualSnapshot } from "../../storage/opportunity";
import type { ManualOpportunity } from "../../storage/opportunity";
import {
  removeManualOpportunity,
  saveManualOpportunity,
} from "../../storage/workspace";
import { useJobActions } from "../catalog/use-job-actions";
import { Field } from "../workspace/profile-fields";
import { ApplicationForm } from "./application-form";

export const manualLabel = "Adicionada manualmente";

export function ManualOpportunityDialog({
  item,
  trigger,
  onClose,
}: {
  item?: ManualOpportunity;
  trigger: HTMLElement;
  onClose: () => void;
}) {
  const { run, notify } = useWorkspaceActions();
  const [view, setView] = useState<
    "form" | "details" | "application" | "remove"
  >(item ? "details" : "form");
  const [busy, setBusy] = useState(false);
  return (
    <Dialog
      title={
        view === "form"
          ? item
            ? "Editar oportunidade"
            : "Adicionar oportunidade"
          : (item?.title ?? manualLabel)
      }
      description={
        item
          ? item.companyName + " · " + manualLabel
          : "Guarda uma oportunidade encontrada fora do EntreVagas."
      }
      trigger={trigger}
      onClose={onClose}
    >
      {view === "form" && (
        <ManualForm
          item={item}
          onCancel={() => (item ? setView("details") : onClose())}
          onClose={onClose}
        />
      )}
      {item && view === "details" && (
        <ManualDetails
          item={item}
          onEdit={() => setView("form")}
          onApply={() => setView("application")}
          onRemove={() => setView("remove")}
        />
      )}
      {item && view === "application" && (
        <ManualApplication item={item} onDone={() => setView("details")} />
      )}
      {item && view === "remove" && (
        <div className="form-stack">
          <h3>Remover esta oportunidade?</h3>
          <p>
            As notas, os favoritos e a candidatura associada, incluindo o
            histórico, serão eliminados.
          </p>
          <div className="form-actions">
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => setView("details")}
            >
              Voltar
            </Button>
            <Button
              variant="danger"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void run(
                  () => removeManualOpportunity(item.id),
                  () => {
                    notify({ text: "Oportunidade removida." });
                    onClose();
                  },
                ).finally(() => setBusy(false));
              }}
            >
              Confirmar remoção da oportunidade
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}

function ManualApplication({
  item,
  onDone,
}: {
  item: ManualOpportunity;
  onDone: () => void;
}) {
  const { applications } = useWorkspace();
  return (
    <ApplicationForm
      job={manualSnapshot(item)}
      application={applications.find(
        (application) => application.jobId === item.id,
      )}
      onDone={onDone}
      onCancel={onDone}
    />
  );
}

function ManualDetails({
  item,
  onEdit,
  onRemove,
  onApply,
}: {
  item: ManualOpportunity;
  onEdit: () => void;
  onRemove: () => void;
  onApply: () => void;
}) {
  const actions = useJobActions(manualSnapshot(item));
  const values = [
    ["Área", item.category],
    ["Setor", item.sector],
    [
      "Localização",
      item.location ||
        [item.municipality, item.district].filter(Boolean).join(", "),
    ],
    ["Regime", item.workModel],
    ["Vínculo", item.contractType],
    ["Experiência", item.experience],
    ["Competências", item.skills.join(", ")],
    [
      "Salário",
      item.salaryMin !== null || item.salaryMax !== null
        ? [item.salaryMin, item.salaryMax]
            .filter((value) => value !== null)
            .join(" – ") +
          " € / " +
          item.salaryPeriod
        : null,
    ],
    ["Prazo de candidatura", item.deadline?.split("-").reverse().join("/")],
  ].filter(([, value]) => value);
  return (
    <div className="details-stack">
      <div className="detail-actions">
        {item.url && (
          <Button asChild variant="outline">
            <a href={item.url} target="_blank" rel="noopener noreferrer">
              Consultar anúncio original <ExternalLink size={16} />
            </a>
          </Button>
        )}
        <Button
          variant="outline"
          aria-pressed={actions.favorite}
          onClick={actions.toggle}
        >
          {actions.favorite
            ? "Retirar dos favoritos"
            : "Adicionar aos favoritos"}
        </Button>
        <Button onClick={onApply}>
          {actions.application ? "Editar candidatura" : "Registar candidatura"}
        </Button>
      </div>
      {!!values.length && (
        <dl className="summary-details details-grid">
          {values.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {item.note && (
        <section>
          <h3>Notas pessoais</h3>
          <p className="personal-note">{item.note}</p>
        </section>
      )}
      <div className="form-actions">
        <Button variant="danger" onClick={onRemove}>
          Remover oportunidade
        </Button>
        <Button variant="outline" onClick={onEdit}>
          Editar oportunidade
        </Button>
      </div>
    </div>
  );
}

function ManualForm({
  item,
  onClose,
  onCancel,
}: {
  item?: ManualOpportunity;
  onClose: () => void;
  onCancel: () => void;
}) {
  const { run, notify } = useWorkspaceActions();
  const [district, setDistrict] = useState(item?.district ?? "");
  const [municipality, setMunicipality] = useState(item?.municipality ?? "");
  const [error, setError] = useState("");
  const [duplicate, setDuplicate] = useState(false);
  const [busy, setBusy] = useState(false);
  const select = (
    name: string,
    label: string,
    options: readonly string[],
    value?: string | null,
  ) => (
    <Field label={label}>
      <select name={name} defaultValue={value ?? ""}>
        <option value="">Não especificado</option>
        {options.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
    </Field>
  );
  return (
    <form
      className="form-stack"
      onChange={() => {
        setError("");
        setDuplicate(false);
      }}
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const get = (name: string) => String(data.get(name) ?? "");
        const min = get("salaryMin");
        const max = get("salaryMax");
        const parsed = manualFields.safeParse({
          title: get("title"),
          companyName: get("companyName"),
          url: get("url").trim() || null,
          category: get("category") || null,
          sector: get("sector") || null,
          district,
          municipality,
          location: get("location"),
          workModel: get("workModel") || null,
          contractType: get("contractType"),
          experience: get("experience") || null,
          skills: get("skills")
            .split(",")
            .map((skill) => skill.trim())
            .filter(Boolean),
          salaryMin: min ? Number(min) : null,
          salaryMax: max ? Number(max) : null,
          salaryPeriod: get("salaryPeriod"),
          deadline: get("deadline") || null,
          note: get("note"),
        });
        if (!parsed.success) {
          setError(
            parsed.error.issues[0]?.path[0] === "url"
              ? "Usa uma ligação HTTP ou HTTPS sem credenciais."
              : "Verifica os campos e os limites de cada valor.",
          );
          return;
        }
        if (
          parsed.data.salaryMin !== null &&
          parsed.data.salaryMax !== null &&
          parsed.data.salaryMin > parsed.data.salaryMax
        ) {
          setError("O salário máximo deve ser igual ou superior ao mínimo.");
          return;
        }
        const selected = get("mode");
        const mode =
          selected === "favorite" || selected === "application"
            ? selected
            : "later";
        setBusy(true);
        void run(
          () => saveManualOpportunity(parsed.data, mode, item, duplicate),
          (result) => {
            if (result.state === "duplicate") {
              setDuplicate(true);
              setError(
                "Já guardaste uma oportunidade com esta ligação. Podes guardá-la em separado.",
              );
            } else if (result.state === "conflict")
              setError(
                "A oportunidade foi alterada noutra janela. Abre-a novamente.",
              );
            else {
              notify({
                text:
                  mode === "application"
                    ? "Candidatura registada."
                    : "Oportunidade guardada.",
              });
              onClose();
            }
          },
        ).finally(() => setBusy(false));
      }}
    >
      <div className="form-grid">
        <Field label="Cargo">
          <input
            name="title"
            defaultValue={item?.title}
            maxLength={180}
            required
          />
        </Field>
        <Field label="Empresa">
          <input
            name="companyName"
            defaultValue={item?.companyName}
            maxLength={140}
            required
          />
        </Field>
      </div>
      <Field label="URL do anúncio (opcional)">
        <input
          name="url"
          inputMode="url"
          defaultValue={item?.url ?? ""}
          maxLength={2048}
        />
      </Field>
      <details className="form-stack">
        <summary>Mais dados da oportunidade</summary>
        <div className="form-grid">
          {select("category", "Área profissional", categories, item?.category)}
          {select("sector", "Setor", sectors, item?.sector)}
          <Field label="Distrito ou região autónoma">
            <select
              name="district"
              value={district}
              onChange={(event) => {
                setDistrict(event.target.value);
                setMunicipality("");
              }}
            >
              <option value="">Não especificado</option>
              {Object.keys(portugalDivisions).map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </Field>
          <Field label="Concelho">
            <select
              name="municipality"
              value={municipality}
              disabled={!district}
              onChange={(event) => setMunicipality(event.target.value)}
            >
              <option value="">Não especificado</option>
              {(portugalDivisions[district] ?? []).map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </Field>
          <Field label="Localização adicional">
            <input
              name="location"
              defaultValue={item?.location}
              maxLength={180}
            />
          </Field>
          {select(
            "workModel",
            "Regime de trabalho",
            workModels,
            item?.workModel,
          )}
          <Field label="Tipo de vínculo">
            <input
              name="contractType"
              defaultValue={item?.contractType}
              maxLength={80}
            />
          </Field>
          {select("experience", "Experiência", experiences, item?.experience)}
          <Field label="Competências, separadas por vírgula">
            <input
              name="skills"
              defaultValue={item?.skills.join(", ")}
              maxLength={1830}
            />
          </Field>
          <Field label="Data limite de candidatura">
            <input
              name="deadline"
              type="date"
              defaultValue={item?.deadline ?? ""}
            />
          </Field>
          <Field label="Salário mínimo (€)">
            <input
              name="salaryMin"
              type="number"
              min="0"
              max="10000000"
              defaultValue={item?.salaryMin ?? ""}
            />
          </Field>
          <Field label="Salário máximo (€)">
            <input
              name="salaryMax"
              type="number"
              min="0"
              max="10000000"
              defaultValue={item?.salaryMax ?? ""}
            />
          </Field>
          <Field label="Período salarial">
            <select
              name="salaryPeriod"
              defaultValue={item?.salaryPeriod ?? "ano"}
            >
              <option>ano</option>
              <option>mês</option>
              <option>hora</option>
            </select>
          </Field>
        </div>
      </details>
      <Field label="Notas pessoais">
        <textarea
          name="note"
          maxLength={10_000}
          rows={3}
          defaultValue={item?.note}
        />
      </Field>
      {!item && (
        <Field label="Ao guardar">
          <select name="mode">
            <option value="later">Guardar para mais tarde</option>
            <option value="favorite">Adicionar aos favoritos</option>
            <option value="application">Registar candidatura</option>
          </select>
        </Field>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="form-actions">
        <Button variant="outline" disabled={busy} onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" disabled={busy}>
          {duplicate
            ? "Guardar em separado"
            : item
              ? "Guardar alterações"
              : "Guardar oportunidade"}
        </Button>
      </div>
    </form>
  );
}
