import {
  eligibility,
  geographicScope,
  internationalRemoteLabel,
  portugueseLocationLabel,
} from "@entrevagas/shared";
import type { WorkspaceSnapshot } from "../../storage/opportunity";
import {
  Heart,
  MapPin,
  BriefcaseBusiness,
  Clock3,
  ChevronRight,
} from "lucide-react";
import { Button } from "../../components/ui/button";
import { formatDate } from "../../components/ui/page";
import { useJobActions } from "./use-job-actions";
import { useCatalog } from "./context";
import {
  isTemporaryReference,
  persistentJobReference,
} from "../../storage/job-reference";
import type { JobEntry } from "./job-entry";

export type Selection = { snapshot: WorkspaceSnapshot; trigger: HTMLElement };

export function JobList({
  items,
  onOpen,
}: {
  items: JobEntry[];
  onOpen: (item: Selection) => void;
}) {
  return (
    <ul className="job-list" aria-label="Vagas">
      {items.map((item) => (
        <JobRow key={item.snapshot.id} item={item} onOpen={onOpen} />
      ))}
    </ul>
  );
}

function JobRow({
  item,
  onOpen,
}: {
  item: JobEntry;
  onOpen: (item: Selection) => void;
}) {
  const { snapshot, job, match } = item;
  const manual = snapshot.id.startsWith("manual-");
  const actions = useJobActions(snapshot);
  const safeSelection = isTemporaryReference(snapshot)
    ? persistentJobReference(snapshot)
    : snapshot;
  const international =
    job && geographicScope(job) === "INTERNATIONAL_REMOTE_PT_ELIGIBLE";
  const catalog = useCatalog();
  const unavailable =
    !job && catalog.loaded && !catalog.more && !catalog.failed && !catalog.busy;
  const initials = snapshot.companyName
    .split(/\s+/)
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <li className="job-row">
      <span className="company-mark" aria-hidden="true">
        {initials}
      </span>
      <div className="job-row-main">
        <h3>
          <button
            type="button"
            onClick={(event) =>
              onOpen({ snapshot: safeSelection, trigger: event.currentTarget })
            }
          >
            {snapshot.title}
          </button>
        </h3>
        <p className="company-name">{snapshot.companyName}</p>
        <div className="job-meta">
          {!manual && (
            <span>
              <MapPin size={14} />
              {international
                ? internationalRemoteLabel
                : job?.country === "PT"
                  ? portugueseLocationLabel(job)
                  : (job?.locationLabel ?? "Localização por indicar")}
            </span>
          )}
          {!international && job?.workModel && (
            <span>
              <BriefcaseBusiness size={14} />
              {job.workModel}
            </span>
          )}
          {job && geographicScope(job) === "UNKNOWN" && (
            <span className="geo-label">
              {eligibility[job.geographicEligibility]}
            </span>
          )}
          {job?.publishedAt && (
            <span>
              <Clock3 size={14} />
              {formatDate(job.publishedAt)}
            </span>
          )}
          {manual ? (
            <span>Adicionada manualmente</span>
          ) : (
            snapshot.sourceUrl && (
              <span className="source-credit">
                Fonte:{" "}
                {snapshot.sourceReferences.map((source, index) => (
                  <span key={`${source.sourceId}:${source.externalId}`}>
                    {index > 0 && ", "}
                    <a
                      rel="noopener noreferrer"
                      target="_blank"
                      href={source.url}
                    >
                      {source.sourceName}
                    </a>
                  </span>
                ))}
              </span>
            )
          )}
        </div>
        {job?.skills.length ? (
          <div className="job-skills">
            {job.skills.slice(0, 4).map((skill) => (
              <span key={skill}>{skill}</span>
            ))}
          </div>
        ) : null}
        {!job && !manual && (
          <span className="status-label status-neutral">
            {catalog.closedIds.has(snapshot.id)
              ? "Expirada"
              : unavailable
                ? "Indisponível"
                : "Fora da lista carregada"}
          </span>
        )}
        {actions.status === "DISCARDED" && (
          <span className="status-label status-neutral">Descartada</span>
        )}
        {actions.status === "COMPLETED" && (
          <span className="status-label status-neutral">Concluída</span>
        )}
        {actions.status === "IN_PROGRESS" && (
          <span className="status-label status-information">Em curso</span>
        )}
      </div>
      <div className="job-row-actions">
        {match?.excluded ? (
          <span className="match-mark match-unknown">Excluída pelo perfil</span>
        ) : match?.score != null ? (
          <span
            className="match-mark"
            data-qualified={match.coverage < 100}
            title={`Cobertura da informação: ${match.coverage}%`}
          >
            {match.score}% de afinidade
          </span>
        ) : null}
        <Button
          variant="ghost"
          size="icon"
          aria-label={
            actions.favorite ? "Remover dos favoritos" : "Guardar nos favoritos"
          }
          aria-pressed={actions.favorite}
          onClick={actions.toggle}
        >
          <Heart size={19} fill={actions.favorite ? "currentColor" : "none"} />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Detalhes de ${snapshot.title}`}
          className="job-open-icon"
          onClick={(event) =>
            onOpen({ snapshot: safeSelection, trigger: event.currentTarget })
          }
        >
          <ChevronRight size={19} />
        </Button>
      </div>
    </li>
  );
}
