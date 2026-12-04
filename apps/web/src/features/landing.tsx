import { ArrowRight, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { Button } from "../components/ui/button";

const landingSeenKey = "entrevagas.landingSeen";

export function Landing() {
  const navigate = useNavigate();
  const [showIntro, setShowIntro] = useState(() => {
    try {
      return (
        !sessionStorage.getItem(landingSeenKey) &&
        window.matchMedia("(prefers-reduced-motion: no-preference)").matches
      );
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      sessionStorage.setItem(landingSeenKey, "1");
    } catch {
      // The landing page also works when session storage is disabled.
    }
  }, []);

  return (
    <section
      className="landing"
      aria-labelledby="landing-title"
      data-intro={showIntro || undefined}
      onFocus={() => setShowIntro(false)}
      onPointerDown={() => setShowIntro(false)}
    >
      <p className="landing-tagline">Descobre. Organiza. Avança.</p>
      <h1 id="landing-title">
        <span>A tua procura de emprego,</span> <span>num único lugar.</span>
      </h1>
      <form
        className="landing-search"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          const query = String(
            new FormData(event.currentTarget).get("query") ?? "",
          ).trim();
          void navigate("/explorar", { state: { mode: "all", query } });
        }}
      >
        <label className="search-box">
          <Search size={19} aria-hidden="true" />
          <span className="sr-only">Pesquisar vagas</span>
          <input
            type="search"
            name="query"
            maxLength={180}
            placeholder="Função ou empresa"
          />
        </label>
        <Button type="submit">Pesquisar</Button>
      </form>
      <ul className="landing-benefits" aria-label="O que podes fazer">
        <li>Descobrir vagas em Portugal</li>
        <li>Organizar candidaturas</li>
        <li>Gratuito e sem conta</li>
      </ul>
      <div className="landing-actions">
        <Button asChild variant="outline">
          <Link to="/inicio">
            Começar <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </Button>
        <Link to="/privacidade" className="text-link">
          Como são guardados os teus dados?
        </Link>
      </div>
    </section>
  );
}
