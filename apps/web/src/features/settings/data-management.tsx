import { useMemo, useRef, useState } from "react";
import { Download, Upload, Trash2 } from "lucide-react";
import { useNavigate } from "react-router";
import { Button } from "../../components/ui/button";
import { Dialog } from "../../components/ui/dialog";
import { formatDate } from "../../components/ui/page";
import { useWorkspace, useWorkspaceActions } from "../../storage/context";
import { downloadFile } from "../../storage/download";
import { mergeWorkspace, previewMerge } from "../../storage/backup-merge";
import type { MergeOptions } from "../../storage/backup-merge";
import type { Backup, Workspace } from "../../storage/schema";
import {
  makeBackup,
  maxBackupBytes,
  readBackup,
  restoreWorkspace,
} from "../../storage/workspace";
import { CsvExport } from "../applications/csv-export";
import { Field } from "../workspace/profile-fields";

type Action =
  | { kind: "export" | "reset"; trigger: HTMLElement }
  | {
      kind: "import";
      data: Backup;
      originalVersion: 1 | 2;
      trigger: HTMLElement;
    };

async function exportBackup() {
  const data = await makeBackup();
  const file = new Blob([JSON.stringify(data)], { type: "application/json" });
  if (file.size > maxBackupBytes)
    throw new Error("A cópia excede o limite de 5 MB.");
  downloadFile(file, `entrevagas-${data.exportedAt.slice(0, 10)}.json`);
}

function configurationLines({ profile, preferences }: Workspace) {
  return [
    profile ? profile.areas.join(", ") : "Sem perfil",
    profile?.roles.length ? "Funções · " + profile.roles.join(", ") : "",
    profile?.skills.length ? "Competências · " + profile.skills.join(", ") : "",
    [
      preferences.location,
      preferences.experience,
      ...preferences.models,
      preferences.employment,
      ...preferences.sectors,
    ]
      .filter(Boolean)
      .join(" · "),
    preferences.salary !== null
      ? "Salário pretendido · " + preferences.salary + " €/ano"
      : "",
    preferences.exclusions.length
      ? "Exclusões · " + preferences.exclusions.join(", ")
      : "",
    preferences.internationalRemote
      ? "Remoto internacional incluído"
      : "Âmbito Portugal",
  ].filter(Boolean);
}

export function DataManagement() {
  const input = useRef<HTMLInputElement>(null);
  const importTrigger = useRef<HTMLButtonElement>(null);
  const [action, setAction] = useState<Action>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"merge" | "replace" | "">("");
  const [options, setOptions] = useState<MergeOptions>({
    profile: "current",
    notes: {},
  });
  const workspace = useWorkspace();
  const { notify } = useWorkspaceActions();
  const navigate = useNavigate();
  const imported = action?.kind === "import" ? action.data : undefined;
  const preview = useMemo(
    () => imported && previewMerge(workspace, imported),
    [workspace, imported],
  );
  const missingChoice = preview?.notes.some(
    (conflict) => !Object.hasOwn(options.notes, conflict.id),
  );

  function close() {
    setError("");
    setAction(undefined);
  }

  async function download(thenClose: boolean) {
    setBusy(true);
    setError("");
    try {
      await exportBackup();
      if (thenClose) close();
      notify({ text: "Cópia de segurança exportada." });
    } catch (failure) {
      setError(
        failure instanceof Error &&
          failure.message === "A cópia excede o limite de 5 MB."
          ? failure.message
          : "Não foi possível exportar a cópia de segurança.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    if (!action) return;
    if (action.kind === "export") {
      await download(true);
      return;
    }
    if (
      action.kind === "import" &&
      (!mode || (mode === "merge" && missingChoice))
    )
      return;
    setBusy(true);
    setError("");
    try {
      let hasProfile = false;
      if (action.kind === "import" && mode === "merge") {
        hasProfile = !!(await mergeWorkspace(action.data, options)).profile;
      } else {
        const data = action.kind === "import" ? action.data : null;
        await restoreWorkspace(data);
        hasProfile = !!data?.profile;
      }
      close();
      notify({
        text:
          action.kind === "reset"
            ? "Espaço de trabalho eliminado."
            : mode === "merge"
              ? "Dados combinados."
              : "Cópia de segurança restaurada.",
      });
      if (!hasProfile) navigate("/inicio", { replace: true });
    } catch {
      setError(
        "Não foi possível concluir a operação. Os dados anteriores foram preservados.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="settings-section" aria-labelledby="dados-heading">
      <div>
        <h2 id="dados-heading">Os teus dados</h2>
        <p>Exporta, combina ou recupera os dados deste navegador.</p>
      </div>
      <div className="detail-actions">
        <Button
          variant="outline"
          onClick={(event) => {
            setError("");
            setAction({ kind: "export", trigger: event.currentTarget });
          }}
        >
          <Download size={17} />
          Exportar JSON
        </Button>
        <Button
          ref={importTrigger}
          variant="outline"
          disabled={busy}
          onClick={() => {
            setError("");
            input.current?.click();
          }}
        >
          <Upload size={17} />
          Importar JSON
        </Button>
        <CsvExport />
        <Button
          variant="danger"
          onClick={(event) => {
            setError("");
            setAction({ kind: "reset", trigger: event.currentTarget });
          }}
        >
          <Trash2 size={17} />
          Repor espaço
        </Button>
      </div>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        aria-label="Ficheiro de cópia de segurança"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          setBusy(true);
          void readBackup(file)
            .then(
              (data) => {
                setMode("");
                setOptions({ profile: "current", notes: {} });
                if (importTrigger.current)
                  setAction({
                    kind: "import",
                    data,
                    originalVersion: data.sourceVersion,
                    trigger: importTrigger.current,
                  });
              },
              (failure) =>
                setError(
                  failure instanceof Error
                    ? failure.message
                    : "Não foi possível ler o ficheiro.",
                ),
            )
            .finally(() => setBusy(false));
        }}
      />
      {error && !action && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {action && (
        <Dialog
          title={
            action.kind === "export"
              ? "Exportar cópia de segurança"
              : action.kind === "reset"
                ? "Repor espaço de trabalho?"
                : "Restaurar cópia de segurança?"
          }
          description={
            action.kind === "export"
              ? "O ficheiro pode conter dados pessoais, incluindo notas e datas de entrevistas. Guarda-o num local seguro."
              : action.kind === "reset"
                ? "Os dados pessoais e todas as oportunidades manuais deste navegador serão eliminados."
                : "Revê o conteúdo do ficheiro e escolhe como o aplicar ao espaço atual."
          }
          trigger={action.trigger}
          onClose={() => {
            if (!busy) close();
          }}
        >
          {action.kind === "import" && preview && (
            <>
              <dl className="summary-details details-grid">
                {[
                  ["Cópia criada em", formatDate(action.data.exportedAt, true)],
                  ["Versão do ficheiro", action.originalVersion],
                  [
                    "Perfil no ficheiro",
                    action.data.profile ? "Incluído" : "Por configurar",
                  ],
                  [
                    "Perfil e preferências",
                    preview.profileDiffers ? "Existem diferenças" : "Iguais",
                  ],
                  ["Candidaturas atuais", workspace.applications.length],
                  ["Candidaturas no ficheiro", action.data.applications.length],
                  ["Novas candidaturas", preview.applications],
                  ["Candidaturas com diferenças", preview.conflicts.length],
                  ["Novos favoritos", preview.favorites],
                  [
                    "Pesquisas guardadas",
                    `${action.data.savedSearches.length} no ficheiro · ${preview.savedSearches} novas`,
                  ],
                  [
                    "Oportunidades manuais",
                    `${action.data.manualJobs.length} no ficheiro · ${preview.manualJobs} novas`,
                  ],
                  [
                    "Eventos do histórico",
                    `${action.data.applicationEvents.length} no ficheiro · ${preview.events} novos`,
                  ],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
              <Field label="Modo de importação">
                <select
                  value={mode}
                  disabled={busy}
                  onChange={(event) =>
                    setMode(event.target.value as typeof mode)
                  }
                >
                  <option value="">Escolher modo…</option>
                  <option value="merge">Combinar dados</option>
                  <option value="replace">Substituir espaço de trabalho</option>
                </select>
              </Field>
              {mode === "replace" && (
                <p className="backup-note">
                  A substituição elimina os dados deste espaço e repõe o
                  conteúdo da cópia.
                </p>
              )}
              {mode === "merge" && (
                <div className="form-stack">
                  <p>
                    As candidaturas distintas e os seus eventos serão
                    combinados. Nas candidaturas com o mesmo identificador,
                    prevalece o estado mais recente. Podes escolher que notas
                    conservar.
                  </p>
                  {action.originalVersion === 1 && (
                    <p>
                      A cópia da versão 1 não registava eliminações. Alguns
                      itens eliminados anteriormente podem reaparecer.
                    </p>
                  )}
                  {preview.profileDiffers && (
                    <>
                      <details className="multi-filters">
                        <summary>Comparar o perfil e as preferências</summary>
                        <div className="form-grid">
                          <div>
                            <strong>Atuais</strong>
                            <ul>
                              {configurationLines(workspace).map(
                                (text, index) => (
                                  <li key={index}>{text}</li>
                                ),
                              )}
                            </ul>
                          </div>
                          <div>
                            <strong>Do ficheiro</strong>
                            <ul>
                              {configurationLines(action.data).map(
                                (text, index) => (
                                  <li key={index}>{text}</li>
                                ),
                              )}
                            </ul>
                          </div>
                        </div>
                      </details>
                      <Field label="Perfil e preferências a utilizar">
                        <select
                          value={options.profile}
                          onChange={(event) =>
                            setOptions({
                              ...options,
                              profile:
                                event.target.value === "imported"
                                  ? "imported"
                                  : "current",
                            })
                          }
                        >
                          <option value="current">Manter o perfil atual</option>
                          <option value="imported">
                            Utilizar o perfil importado
                          </option>
                        </select>
                      </Field>
                    </>
                  )}
                  {preview.notes.map((conflict) => (
                    <fieldset className="merge-conflict" key={conflict.id}>
                      <legend>Notas em conflito · {conflict.label}</legend>
                      <div className="form-grid">
                        <div>
                          <strong>Nota atual</strong>
                          <p className="personal-note">
                            {conflict.current || "Vazia"}
                          </p>
                        </div>
                        <div>
                          <strong>Nota importada</strong>
                          <p className="personal-note">
                            {conflict.imported || "Vazia"}
                          </p>
                        </div>
                      </div>
                      <Field label={`Nota a conservar para ${conflict.label}`}>
                        <select
                          value={options.notes[conflict.id] ?? ""}
                          onChange={(event) => {
                            const notes = { ...options.notes };
                            if (
                              event.target.value === "current" ||
                              event.target.value === "imported"
                            )
                              notes[conflict.id] = event.target.value;
                            else delete notes[conflict.id];
                            setOptions({ ...options, notes });
                          }}
                        >
                          <option value="">Escolher nota…</option>
                          <option value="current">Nota atual</option>
                          <option value="imported">Nota importada</option>
                        </select>
                      </Field>
                    </fieldset>
                  ))}
                </div>
              )}
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => void download(false)}
              >
                <Download size={17} />
                Exportar dados atuais
              </Button>
            </>
          )}
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="form-actions">
            <Button variant="outline" disabled={busy} onClick={close}>
              Cancelar
            </Button>
            <Button
              variant={
                action.kind === "reset" || mode === "replace"
                  ? "danger"
                  : "primary"
              }
              disabled={
                busy ||
                (action.kind === "import" &&
                  (!mode || (mode === "merge" && missingChoice)))
              }
              onClick={() => void confirm()}
            >
              {action.kind === "export"
                ? "Descarregar JSON"
                : action.kind === "reset"
                  ? "Eliminar dados deste navegador"
                  : mode === "merge"
                    ? "Confirmar combinação"
                    : mode === "replace"
                      ? "Confirmar substituição"
                      : "Confirmar importação"}
            </Button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
