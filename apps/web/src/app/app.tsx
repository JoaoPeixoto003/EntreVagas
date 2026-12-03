import {
  BrowserRouter,
  Link,
  Navigate,
  Outlet,
  Route,
  Routes,
} from "react-router";
import { PageHeading } from "../components/ui/page";
import { Landing } from "../features/landing";
import { Shell } from "./shell";
import { useTheme } from "./theme";
import { WorkspaceProvider, useWorkspace } from "../storage/context";

import { lazy } from "react";

const Onboarding = lazy(() =>
  import("../features/workspace/onboarding").then((module) => ({
    default: module.Onboarding,
  })),
);
const CatalogProvider = lazy(() =>
  import("../features/catalog/context").then((module) => ({
    default: module.CatalogProvider,
  })),
);
const Dashboard = lazy(() =>
  import("../features/workspace/dashboard").then((module) => ({
    default: module.Dashboard,
  })),
);
const Collection = lazy(() =>
  import("../features/catalog/collection").then((module) => ({
    default: module.Collection,
  })),
);
const Applications = lazy(() =>
  import("../features/applications/applications").then((module) => ({
    default: module.Applications,
  })),
);
const Settings = lazy(() =>
  import("../features/settings/settings").then((module) => ({
    default: module.Settings,
  })),
);
const About = lazy(() =>
  import("../features/settings/information").then((module) => ({
    default: module.About,
  })),
);
const Privacy = lazy(() =>
  import("../features/settings/information").then((module) => ({
    default: module.Privacy,
  })),
);
const Terms = lazy(() =>
  import("../features/settings/information").then((module) => ({
    default: module.Terms,
  })),
);

const Sources = lazy(() =>
  import("../features/settings/information").then((module) => ({
    default: module.Sources,
  })),
);

function WorkspaceRoutes() {
  return (
    <WorkspaceProvider>
      <Outlet />
    </WorkspaceProvider>
  );
}

function RequireProfile() {
  const { profile } = useWorkspace();
  return profile ? <Outlet /> : <Navigate to="/inicio" replace />;
}

function CatalogRoutes() {
  return (
    <CatalogProvider>
      <Outlet />
    </CatalogProvider>
  );
}

function Home() {
  const { profile } = useWorkspace();
  return profile ? <Navigate to="/visao-geral" replace /> : <Landing />;
}

function NewWorkspace() {
  const { profile } = useWorkspace();
  return profile ? <Navigate to="/visao-geral" replace /> : <Onboarding />;
}

export function App() {
  const theme = useTheme();
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Shell theme={theme} />}>
          <Route path="/sobre" element={<About />} />
          <Route path="/privacidade" element={<Privacy />} />
          <Route path="/termos" element={<Terms />} />
          <Route path="/fontes" element={<Sources />} />
          <Route element={<WorkspaceRoutes />}>
            <Route index element={<Home />} />
            <Route path="/inicio" element={<NewWorkspace />} />
            <Route path="/definicoes" element={<Settings theme={theme} />} />
            <Route element={<CatalogRoutes />}>
              <Route path="/explorar" element={<Collection key="explore" />} />
              <Route element={<RequireProfile />}>
                <Route path="/visao-geral" element={<Dashboard />} />
                <Route
                  path="/favoritos"
                  element={<Collection key="saved" saved />}
                />
              </Route>
            </Route>
            <Route element={<RequireProfile />}>
              <Route path="/candidaturas" element={<Applications />} />
            </Route>
          </Route>
          <Route
            path="*"
            element={
              <div className="prose-page">
                <PageHeading
                  title="Página não encontrada"
                  intro="Verifica o endereço ou regressa ao início."
                />
                <Link className="text-link" to="/">
                  Ir para o início
                </Link>
              </div>
            }
          />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
