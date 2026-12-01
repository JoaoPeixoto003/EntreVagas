import { useState } from "react";
import { Bookmark } from "lucide-react";
import { Button } from "../../components/ui/button";
import { Dialog } from "../../components/ui/dialog";
import { useWorkspace, useWorkspaceActions } from "../../storage/context";
import { filtersSchema } from "../../storage/search-schema";
import type { SavedSearch, SearchFilters } from "../../storage/search-schema";
import { jobStatuses } from "../../storage/schema";
import { removeSearch, saveSearch } from "../../storage/workspace";
import { Field } from "../workspace/profile-fields";

export function sameFilters(a: SearchFilters, b: SearchFilters) {
  return (
    JSON.stringify(filtersSchema.safeParse(a).data) ===
    JSON.stringify(filtersSchema.safeParse(b).data)
  );
}

function filterSummary(filters: SearchFilters) {
  const values = [
    filters.query && `«${filters.query}»`,
    ...(filters.categories?.length ? filters.categories : [filters.category]),
    filters.district &&
      [filters.district, filters.municipality].filter(Boolean).join(" / "),
    ...(filters.models?.length ? filters.models : [filters.model]),
    ...(filters.experienceLevels?.length
      ? filters.experienceLevels
      : [filters.experience]),
    ...(filters.employmentTypes?.length
      ? filters.employmentTypes
      : [filters.employment]),
    filters.skill && "Competências · " + filters.skill,
    filters.contract,
    filters.sector,
    filters.sources?.length ? filters.sources.join(", ") : filters.source,
    filters.salary && "Desde " + filters.salary + " €/ano",
    filters.days && "Publicadas nos últimos " + filters.days + " dias",
    filters.deadline &&
      "Candidaturas nos próximos " + filters.deadline + " dias",
    filters.match && "Afinidade mínima de " + filters.match + "%",
    ...(filters.states ?? []).map((state) =>
      state === "SAVED" ? "Guardadas" : jobStatuses[state],
    ),
    filters.sort === "recent"
      ? "Mais recentes"
      : filters.sort === "match"
        ? "Maior afinidade"
        : filters.sort === "salary"
          ? "Salário"
          : "Empresa",
  ]
    .filter(Boolean)
    .map((value) => (value === "unknown" ? "Não especificado" : value));
  return (
    (filters.international
      ? "Portugal e remoto internacional elegível"
      : "Portugal") +
    " · " +
    values.join(" · ")
  );
}

export function SavedSearchControls({
  filters,
  active,
  onApply,
  onClear,
  openInitially = false,
}: {
  filters: SearchFilters;
  active?: SavedSearch;
  onApply: (item: SavedSearch) => void;
  onClear: () => void;
  openInitially?: boolean;
}) {
  const { savedSearches } = useWorkspace();
  const { run, notify } = useWorkspaceActions();
  const [dialog, setDialog] = useState<
    | {
        trigger?: HTMLElement;
        mode: "list" | "new" | "rename" | "update" | "delete";
        item?: SavedSearch;
      }
    | undefined
  >(openInitially ? { mode: "list" } : undefined);
  const [busy, setBusy] = useState(false);
  const close = () => setDialog(undefined);
  const modified = !!active && !sameFilters(active.filters, filters);
  const currentFilters =
    dialog?.mode === "rename" || dialog?.mode === "delete"
      ? (dialog.item?.filters ?? filters)
      : filters;

  return (
    <div className="saved-search-controls">
      <Button
        variant="outline"
        size="small"
        onClick={(event) =>
          setDialog({ trigger: event.currentTarget, mode: "new" })
        }
      >
        <Bookmark size={16} /> Guardar pesquisa
      </Button>
      <Button
        variant="ghost"
        size="small"
        onClick={(event) =>
          setDialog({ trigger: event.currentTarget, mode: "list" })
        }
      >
        Pesquisas guardadas
      </Button>
      {active && (
        <span className="active-search" aria-live="polite">
          <strong>{active.name}</strong>
          {modified && " · Alterada"}
          {modified && (
            <Button
              variant="ghost"
              size="small"
              onClick={(event) =>
                setDialog({
                  trigger: event.currentTarget,
                  mode: "update",
                  item: active,
                })
              }
            >
              Atualizar filtros
            </Button>
          )}
          <Button variant="ghost" size="small" onClick={onClear}>
            Desassociar
          </Button>
        </span>
      )}
      {dialog && (
        <Dialog
          title={
            dialog.mode === "list"
              ? "Pesquisas guardadas"
              : dialog.mode === "delete"
                ? "Eliminar pesquisa"
                : dialog.mode === "rename"
                  ? "Mudar nome"
                  : dialog.mode === "update"
                    ? "Atualizar pesquisa guardada"
                    : "Guardar pesquisa"
          }
          description={
            dialog.mode === "list"
              ? "Aplica uma pesquisa ao catálogo atual ou gere as pesquisas guardadas."
              : filterSummary(currentFilters)
          }
          onClose={close}
          trigger={dialog.trigger}
        >
          {dialog.mode === "list" ? (
            savedSearches.length ? (
              <ul className="saved-search-list">
                {savedSearches.map((item) => (
                  <li key={item.id}>
                    <div>
                      <strong>{item.name}</strong>
                      <p>{filterSummary(item.filters)}</p>
                    </div>
                    <div className="form-actions">
                      <Button
                        size="small"
                        onClick={() => {
                          onApply(item);
                          close();
                        }}
                      >
                        Aplicar
                      </Button>
                      <Button
                        size="small"
                        variant="outline"
                        onClick={() =>
                          setDialog({ ...dialog, mode: "rename", item })
                        }
                      >
                        Mudar nome
                      </Button>
                      <Button
                        size="small"
                        variant="outline"
                        disabled={busy}
                        onClick={() => {
                          setBusy(true);
                          const name = `${item.name.slice(0, 71)} (cópia)`;
                          void run(
                            () => saveSearch(name, item.filters),
                            () => notify({ text: "Pesquisa duplicada." }),
                          ).finally(() => setBusy(false));
                        }}
                      >
                        Duplicar
                      </Button>
                      <Button
                        size="small"
                        variant="ghost"
                        onClick={() =>
                          setDialog({ ...dialog, mode: "delete", item })
                        }
                      >
                        Eliminar
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p>Ainda não tens pesquisas guardadas.</p>
            )
          ) : (
            <form
              key={dialog.mode + (dialog.item?.id ?? "")}
              className="form-stack"
              onSubmit={(event) => {
                event.preventDefault();
                const name = String(
                  new FormData(event.currentTarget).get("name") ??
                    dialog.item?.name ??
                    "",
                ).trim();
                if (
                  dialog.mode !== "delete" &&
                  (!name || !filtersSchema.safeParse(currentFilters).success)
                ) {
                  notify({
                    text: "Indica um nome e verifica os filtros da pesquisa.",
                    error: true,
                  });
                  return;
                }
                setBusy(true);
                if (dialog.mode === "delete" && dialog.item) {
                  void run(
                    () => removeSearch(dialog.item!.id),
                    () => {
                      notify({ text: "Pesquisa eliminada." });
                      close();
                    },
                  ).finally(() => setBusy(false));
                } else {
                  void run(
                    () => saveSearch(name, currentFilters, dialog.item),
                    (item) => {
                      if (dialog.mode !== "rename") onApply(item);
                      notify({ text: "Pesquisa guardada." });
                      close();
                    },
                  ).finally(() => setBusy(false));
                }
              }}
            >
              {(dialog.mode === "new" || dialog.mode === "rename") && (
                <Field label="Nome da pesquisa">
                  <input
                    name="name"
                    required
                    maxLength={80}
                    defaultValue={dialog.item?.name}
                  />
                </Field>
              )}
              {dialog.mode === "delete" && (
                <p>Eliminar «{dialog.item?.name}»?</p>
              )}
              <div className="form-actions">
                <Button variant="outline" disabled={busy} onClick={close}>
                  Cancelar
                </Button>
                <Button
                  variant={dialog.mode === "delete" ? "danger" : "primary"}
                  type="submit"
                  disabled={busy}
                >
                  {dialog.mode === "delete"
                    ? "Confirmar eliminação"
                    : dialog.mode === "update"
                      ? "Confirmar atualização"
                      : "Guardar"}
                </Button>
              </div>
            </form>
          )}
        </Dialog>
      )}
    </div>
  );
}
