import { useState } from "react";
import { Button } from "../../components/ui/button";
import { Dialog } from "../../components/ui/dialog";
import { useWorkspace, useWorkspaceActions } from "../../storage/context";
import { downloadFile } from "../../storage/download";
import type { Application } from "../../storage/schema";
import { Field } from "../workspace/profile-fields";
import { applicationFilters, filterApplications } from "./application-list";
import { applicationsCsv } from "./csv";

export function CsvExport({ current }: { current?: Application[] }) {
  const { applications, manualJobs } = useWorkspace();
  const { notify } = useWorkspaceActions();
  const [trigger, setTrigger] = useState<HTMLElement>();
  const [scope, setScope] = useState("");
  const [filter, setFilter] = useState("interviews");
  const [notes, setNotes] = useState(false);
  const selected =
    scope === "filtered"
      ? (current ?? filterApplications(applications, filter))
      : filterApplications(applications, scope);

  return (
    <>
      <Button
        variant="outline"
        onClick={(event) => {
          setTrigger(event.currentTarget);
          setScope("");
          setNotes(false);
        }}
      >
        Exportar candidaturas (CSV)
      </Button>
      {trigger && (
        <Dialog
          title="Exportar candidaturas (CSV)"
          description="Escolhe as candidaturas a incluir no ficheiro."
          trigger={trigger}
          onClose={() => setTrigger(undefined)}
        >
          <form
            className="form-stack"
            onSubmit={(event) => {
              event.preventDefault();
              try {
                const day = new Intl.DateTimeFormat("sv-SE", {
                  dateStyle: "short",
                }).format(new Date());
                downloadFile(
                  new Blob([applicationsCsv(selected, manualJobs, notes)], {
                    type: "text/csv;charset=utf-8",
                  }),
                  "entrevagas-candidaturas-" + day + ".csv",
                );
                setTrigger(undefined);
                notify({ text: "Candidaturas exportadas." });
              } catch {
                notify({ text: "Não foi possível gerar o CSV.", error: true });
              }
            }}
          >
            <Field label="Candidaturas a exportar">
              <select
                value={scope}
                onChange={(event) => setScope(event.target.value)}
              >
                <option value="">Todas</option>
                <option value="open">Ativas</option>
                <option value="closed">Concluídas</option>
                <option value="filtered">Filtradas</option>
              </select>
            </Field>
            {scope === "filtered" && !current && (
              <Field label="Filtro das candidaturas">
                <select
                  value={filter}
                  onChange={(event) => setFilter(event.target.value)}
                >
                  {applicationFilters.map(([value, name]) => (
                    <option key={value} value={value}>
                      {name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <label className="scope-check">
              <input
                type="checkbox"
                checked={notes}
                onChange={(event) => setNotes(event.target.checked)}
              />
              Incluir notas pessoais
            </label>
            <p role="status">
              {selected.length}{" "}
              {selected.length === 1
                ? "candidatura a exportar"
                : "candidaturas a exportar"}
            </p>
            <div className="form-actions">
              <Button variant="outline" onClick={() => setTrigger(undefined)}>
                Cancelar
              </Button>
              <Button type="submit">Descarregar CSV</Button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  );
}
