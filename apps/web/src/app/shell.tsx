import {
  Compass,
  Heart,
  LayoutGrid,
  Moon,
  Settings2,
  Sun,
  BriefcaseBusiness,
} from "lucide-react";
import { Link, NavLink, Outlet, useLocation } from "react-router";
import { Suspense, useEffect } from "react";
import { Button } from "../components/ui/button";
import { projectOrigin } from "./contact";
import type { useTheme } from "./theme";

const navigation = [
  { to: "/visao-geral", label: "Visão geral", icon: LayoutGrid },
  { to: "/explorar", label: "Explorar", icon: Compass },
  { to: "/candidaturas", label: "Candidaturas", icon: BriefcaseBusiness },
  { to: "/favoritos", label: "Favoritos", icon: Heart },
];
const publicPaths = new Set([
  "/",
  "/explorar",
  "/fontes",
  "/sobre",
  "/privacidade",
  "/termos",
]);

export function Shell({ theme }: { theme: ReturnType<typeof useTheme> }) {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return (
    <>
      {publicPaths.has(pathname) ? (
        <link rel="canonical" href={new URL(pathname, projectOrigin).href} />
      ) : (
        <meta name="robots" content="noindex" />
      )}
      <a href="#main-content" className="skip-link">
        Saltar para o conteúdo
      </a>
      <header className="shell-header">
        <div className="brand-bar">
          <Button
            size="icon"
            variant="outline"
            aria-label={theme.dark ? "Ativar tema claro" : "Ativar tema escuro"}
            onClick={() => theme.setTheme(theme.dark ? "light" : "dark")}
          >
            {theme.dark ? <Sun size={19} /> : <Moon size={19} />}
          </Button>
          <Link to="/" className="brand" aria-label="EntreVagas, início">
            <img
              src="/branding/logo.png"
              alt="EntreVagas"
              width="171"
              height="30"
            />
          </Link>
          <Button asChild size="icon" variant="outline">
            <Link to="/definicoes" aria-label="Definições">
              <Settings2 size={19} />
            </Link>
          </Button>
        </div>
        <nav aria-label="Navegação principal" className="shell-nav">
          {navigation.map(({ to, label, icon: Icon }) => (
            <NavLink end key={to} to={to}>
              <Icon size={17} aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
      </header>
      <main className="layout" id="main-content" tabIndex={-1}>
        <Suspense
          fallback={
            <p className="collection-caption" role="status">
              A carregar…
            </p>
          }
        >
          <Outlet />
        </Suspense>
      </main>
      <footer className="shell-footer">
        <div className="footer-inner">
          <span>
            EntreVagas{" "}
            <span className="footer-tagline">
              · Descobre. Organiza. Avança.
            </span>
          </span>
          <nav aria-label="Informação do projeto">
            <Link to="/sobre">Sobre</Link>
            <Link to="/privacidade">Privacidade</Link>
            <Link to="/fontes">Fontes</Link>
            <Link to="/termos">Termos</Link>
          </nav>
        </div>
      </footer>
    </>
  );
}
