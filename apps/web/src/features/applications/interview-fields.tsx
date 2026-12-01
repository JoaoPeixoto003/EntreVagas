import { Button } from "../../components/ui/button";
import { formatDate } from "../../components/ui/page";
import { interviewStatuses, interviewTypes } from "../../storage/schema";
import type { Interview } from "../../storage/schema";
import { Field } from "../workspace/profile-fields";

export function toDateInput(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

export function toInstant(value: string) {
  const date = new Date(value);
  if (
    !Number.isFinite(date.getTime()) ||
    toDateInput(date.toISOString()) !== value
  )
    throw new Error("Escolhe uma data e hora locais válidas.");
  return date.toISOString();
}

export function InterviewFields({
  items,
  set,
}: {
  items: Interview[];
  set: (items: Interview[]) => void;
}) {
  const update = (id: string, changes: Partial<Interview>) =>
    set(items.map((item) => (item.id === id ? { ...item, ...changes } : item)));
  return (
    <section className="work-section interview-fields">
      <div className="section-heading">
        <h3>Entrevistas e avaliações</h3>
        <Button
          variant="outline"
          size="small"
          disabled={items.length >= 50}
          onClick={() =>
            set([
              ...items,
              {
                id: crypto.randomUUID(),
                at: "",
                type: "Entrevista inicial",
                title: "",
                note: "",
                status: "SCHEDULED",
                updatedAt: "",
              },
            ])
          }
        >
          Adicionar entrevista
        </Button>
      </div>
      {items.map((item, index) => (
        <details
          className="interview-editor"
          key={item.id}
          open={item.updatedAt ? undefined : true}
        >
          <summary>
            {item.title || item.type}
            {item.at &&
            /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(item.at) &&
            Number.isFinite(Date.parse(item.at))
              ? " · " + formatDate(item.at, true)
              : ""}{" "}
            · {interviewStatuses[item.status]}
          </summary>
          <div className="form-grid">
            <Field label={`Data e hora da entrevista ${index + 1}`}>
              <input
                type="datetime-local"
                value={item.at.endsWith("Z") ? toDateInput(item.at) : item.at}
                required
                onChange={(event) =>
                  update(item.id, { at: event.target.value })
                }
              />
            </Field>
            <Field label={`Tipo da entrevista ${index + 1}`}>
              <select
                value={item.type}
                onChange={(event) =>
                  update(item.id, {
                    type: event.target.value as Interview["type"],
                  })
                }
              >
                {interviewTypes.map((type) => (
                  <option key={type}>{type}</option>
                ))}
              </select>
            </Field>
            <Field label={`Título da entrevista ${index + 1}`}>
              <input
                value={item.title}
                maxLength={120}
                onChange={(event) =>
                  update(item.id, { title: event.target.value })
                }
              />
            </Field>
            <Field label={`Estado da entrevista ${index + 1}`}>
              <select
                value={item.status}
                onChange={(event) =>
                  update(item.id, {
                    status: event.target.value as Interview["status"],
                  })
                }
              >
                {Object.entries(interviewStatuses).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label={`Notas da entrevista ${index + 1}`}>
            <textarea
              value={item.note}
              maxLength={2000}
              rows={2}
              onChange={(event) =>
                update(item.id, { note: event.target.value })
              }
            />
          </Field>
          {!item.updatedAt && (
            <Button
              variant="ghost"
              size="small"
              onClick={() => set(items.filter(({ id }) => id !== item.id))}
            >
              Retirar entrevista
            </Button>
          )}
        </details>
      ))}
    </section>
  );
}
