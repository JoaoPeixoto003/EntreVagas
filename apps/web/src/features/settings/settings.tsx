import { useState } from "react";
import { Link } from "react-router";
import { Button } from "../../components/ui/button";
import { PageHeading } from "../../components/ui/page";
import type { Theme, useTheme } from "../../app/theme";
import { useWorkspace, useWorkspaceActions } from "../../storage/context";
import type { Preferences, Profile } from "../../storage/schema";
import {
  defaultProfile,
  preferencesSchema,
  profileSchema,
} from "../../storage/schema";
import { saveProfile } from "../../storage/workspace";
import {
  AreaFields,
  Field,
  PreferenceFields,
  SkillFields,
} from "../workspace/profile-fields";
import { DataManagement } from "./data-management";

function ProfileSettings({
  initialProfile,
  initialPreferences,
}: {
  initialProfile: Profile;
  initialPreferences: Preferences;
}) {
  const [profile, setProfile] = useState(initialProfile);
  const [preferences, setPreferences] = useState(initialPreferences);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const actions = useWorkspaceActions();
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (
          !profileSchema.safeParse(profile).success ||
          !preferencesSchema.safeParse(preferences).success
        ) {
          setError("Revê os valores preenchidos.");
          return;
        }
        setError("");
        setBusy(true);
        void actions
          .run(
            () => saveProfile(profile, preferences),
            () => actions.notify({ text: "Preferências guardadas." }),
          )
          .finally(() => setBusy(false));
      }}
    >
      <section className="settings-section">
        <div>
          <h2>Perfil profissional</h2>
          <p>
            As áreas escolhidas filtram o modo Para ti. As funções e
            competências ajudam a ordenar os resultados.
          </p>
        </div>
        <AreaFields profile={profile} update={setProfile} />
        <SkillFields profile={profile} update={setProfile} />
      </section>
      <section className="settings-section">
        <div>
          <h2>Preferências de trabalho</h2>
        </div>
        <PreferenceFields values={preferences} update={setPreferences} />
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div>
          <Button type="submit" disabled={busy}>
            Guardar preferências
          </Button>
        </div>
      </section>
    </form>
  );
}

export function Settings({ theme }: { theme: ReturnType<typeof useTheme> }) {
  const { profile, preferences } = useWorkspace();
  const [nativeCursor, setNativeCursor] = useState(() =>
    document.documentElement.hasAttribute("data-native-cursor"),
  );
  return (
    <div className="settings">
      <PageHeading title="Definições" />
      {profile ? (
        <ProfileSettings
          key={JSON.stringify([profile, preferences])}
          initialProfile={profile ?? defaultProfile}
          initialPreferences={preferences}
        />
      ) : (
        <section className="settings-section">
          <h2>Perfil profissional</h2>
          <div>
            <Button asChild>
              <Link to="/inicio">Configurar o meu espaço</Link>
            </Button>
          </div>
        </section>
      )}
      <section className="settings-section">
        <div>
          <h2>Aparência</h2>
        </div>
        <div className="theme-field">
          <Field label="Tema">
            <select
              value={theme.theme}
              onChange={(event) => theme.setTheme(event.target.value as Theme)}
            >
              <option value="system">Seguir o sistema</option>
              <option value="light">Claro</option>
              <option value="dark">Escuro</option>
            </select>
          </Field>
        </div>
        <label className="scope-check">
          <input
            type="checkbox"
            checked={nativeCursor}
            onChange={(event) => {
              const checked = event.target.checked;
              setNativeCursor(checked);
              document.documentElement.toggleAttribute(
                "data-native-cursor",
                checked,
              );
              try {
                localStorage.setItem(
                  "entrevagas-native-cursor",
                  String(checked),
                );
              } catch {
                // The cursor preference still applies in the current page.
              }
            }}
          />
          Usar cursor do sistema
        </label>
      </section>
      <DataManagement />
      <section className="settings-section">
        <div>
          <h2>Fontes do catálogo</h2>
        </div>
        <div>
          <Button asChild variant="outline">
            <Link to="/fontes">Consultar fontes</Link>
          </Button>
        </div>
      </section>
    </div>
  );
}
