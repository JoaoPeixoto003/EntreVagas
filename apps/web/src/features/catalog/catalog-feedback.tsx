import { CircleAlert } from "lucide-react";
import { Button } from "../../components/ui/button";
import { useCatalog } from "./context";

export function CatalogFeedback({ includeTemporary = true } = {}) {
  const catalog = useCatalog();
  if (catalog.failed)
    return (
      <div className="catalog-feedback" role="alert">
        <CircleAlert size={18} />
        <span>
          {catalog.jobs.length > 0
            ? "Não foi possível carregar o resto do catálogo."
            : "Não foi possível carregar o catálogo."}
        </span>
        <Button variant="outline" size="small" onClick={catalog.loadMore}>
          Tentar novamente
        </Button>
      </div>
    );
  if (catalog.busy)
    return (
      <p className="collection-caption" role="status">
        {catalog.loaded
          ? `A carregar mais vagas · ${catalog.jobs.length} disponíveis`
          : "A carregar o catálogo…"}
      </p>
    );
  if (catalog.more)
    return (
      <div className="catalog-feedback">
        <span>
          {catalog.jobs.length} vagas carregadas. A pesquisa abrange as vagas
          carregadas.
        </span>
        <Button variant="outline" size="small" onClick={catalog.loadMore}>
          Carregar mais
        </Button>
      </div>
    );
  if (includeTemporary && catalog.temporaryPending)
    return (
      <p className="collection-caption" role="status">
        A carregar Bons Empregos…
      </p>
    );
  if (includeTemporary && catalog.temporaryFailed)
    return (
      <p className="collection-caption" role="status">
        O Bons Empregos está temporariamente indisponível.
      </p>
    );
  return null;
}
