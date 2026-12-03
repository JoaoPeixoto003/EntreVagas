import { CircleAlert } from "lucide-react";
import { Button } from "../../components/ui/button";
import { useCatalog } from "./context";

export function PartialCatalog({ includeTemporary = true } = {}) {
  const { busy, failed, more, temporaryFailed, temporaryPending } =
    useCatalog();
  return (
    <details className="partial-catalog">
      <summary>
        Parcial<span className="sr-only"> · Cobertura do catálogo</span>
      </summary>
      {(busy || failed || more) && (
        <p>
          {failed
            ? "Faltam vagas por carregar."
            : busy
              ? "A carregar vagas…"
              : "Mais vagas disponíveis para carregar."}
        </p>
      )}
      {more && <p>A ordenação aplica-se às vagas carregadas.</p>}
      {includeTemporary && (temporaryFailed || temporaryPending) && (
        <p>
          {temporaryFailed
            ? "Bons Empregos indisponível."
            : "A carregar Bons Empregos."}
        </p>
      )}
    </details>
  );
}

export function CatalogFeedback({ showLoading = false, showMore = true } = {}) {
  const catalog = useCatalog();
  if (catalog.failed)
    return (
      <div className="catalog-feedback" role="alert">
        <CircleAlert size={18} />
        <span>
          {catalog.jobs.length > 0
            ? "Faltam vagas por carregar."
            : "Não foi possível carregar o catálogo."}
        </span>
        <Button variant="outline" size="small" onClick={catalog.loadMore}>
          Tentar novamente
        </Button>
      </div>
    );
  if (catalog.busy && !catalog.loaded && showLoading)
    return (
      <p className="collection-caption" role="status">
        A carregar vagas…
      </p>
    );
  if (showMore && !catalog.busy && catalog.more)
    return (
      <div className="catalog-feedback">
        <Button variant="outline" size="small" onClick={catalog.loadMore}>
          Carregar mais
        </Button>
      </div>
    );
  if (catalog.refineRequired)
    return (
      <p className="collection-caption">
        Refina a pesquisa para ver outras vagas.
      </p>
    );
  return null;
}
