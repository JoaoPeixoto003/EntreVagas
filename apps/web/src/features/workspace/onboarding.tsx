import { Check, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { Button } from "../../components/ui/button";
import { useWorkspaceActions } from "../../storage/context";
import {
  defaultPreferences,
  defaultProfile,
  preferencesSchema,
} from "../../storage/schema";
import { saveProfile } from "../../storage/workspace";
import { AreaFields, PreferenceFields, SkillFields } from "./profile-fields";

const steps = [
  "Área profissional",
  "Competências",
  "Preferências",
  "Confirmação",
];
const titles = [
  "O que procuras?",
  "O que sabes fazer?",
  "Como gostarias de trabalhar?",
  "O teu espaço está quase pronto.",
];
const intros = [
  "Escolhe as áreas e funções que queres explorar ou continua para veres o catálogo geral.",
  "Acrescenta competências para melhorar as recomendações.",
  "Preenche apenas o que for importante para ti.",
  "Confirma o que escolheste. Podes alterar tudo mais tarde nas definições.",
];

export function Onboarding() {
  const [step, setStep] = useState(0);
  const [profile, setProfile] = useState(defaultProfile);
  const [preferences, setPreferences] = useState(defaultPreferences);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const actions = useWorkspaceActions();

  useEffect(() => {
    heading.current?.focus();
    window.scrollTo(0, 0);
  }, [step]);

  function next() {
    if (step === 2 && !preferencesSchema.safeParse(preferences).success) {
      setError("Revê os valores das preferências.");
      return;
    }
    setError("");
    setStep(step + 1);
  }

  return (
    <section className="onboarding">
      <ol className="stepper" aria-label="Etapas de configuração">
        {steps.map((label, index) => (
          <li
            key={label}
            aria-current={index === step ? "step" : undefined}
            data-done={index < step}
          >
            <span className="step-number">
              {index < step ? <Check size={14} /> : index + 1}
            </span>
            <span>{label}</span>
          </li>
        ))}
      </ol>
      <div className="onboarding-card">
        <h1 ref={heading} tabIndex={-1}>
          {titles[step]}
        </h1>
        <p className="lead">{intros[step]}</p>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (step < 3) {
              next();
              return;
            }
            setSaving(true);
            void actions
              .run(() => saveProfile(profile, preferences))
              .finally(() => setSaving(false));
          }}
        >
          <div className="onboarding-content" key={step}>
            {step === 0 && <AreaFields profile={profile} update={setProfile} />}
            {step === 1 && (
              <SkillFields profile={profile} update={setProfile} />
            )}
            {step === 2 && (
              <PreferenceFields values={preferences} update={setPreferences} />
            )}
            {step === 3 && (
              <>
                <dl className="summary-details">
                  <div>
                    <dt>Áreas profissionais</dt>
                    <dd>{profile.areas.join(", ")}</dd>
                  </div>
                  <div>
                    <dt>Funções</dt>
                    <dd>{profile.roles.join(", ") || "Sem preferência"}</dd>
                  </div>
                  <div>
                    <dt>Competências</dt>
                    <dd>{profile.skills.join(", ") || "Por preencher"}</dd>
                  </div>
                  <div>
                    <dt>Preferências</dt>
                    <dd>
                      {[
                        preferences.experience,
                        preferences.location,
                        ...preferences.models,
                        preferences.employment,
                        ...preferences.sectors,
                        preferences.salary !== null
                          ? `${preferences.salary.toLocaleString("pt-PT")} €/ano`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ") || "Sem preferência"}
                    </dd>
                  </div>
                  {preferences.exclusions.length > 0 && (
                    <div>
                      <dt>Exclusões</dt>
                      <dd>{preferences.exclusions.join(", ")}</dd>
                    </div>
                  )}
                </dl>
                <p className="inline-info">
                  <ShieldCheck size={20} />
                  Os teus dados ficam guardados neste navegador. Podes
                  exportá-los ou eliminá-los quando quiseres.
                </p>
              </>
            )}
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
          </div>
          <div className="form-actions">
            {step === 0 ? (
              <Button asChild variant="ghost">
                <Link to="/">Voltar</Link>
              </Button>
            ) : (
              <Button
                variant="outline"
                onClick={() => {
                  setError("");
                  setStep(step - 1);
                }}
              >
                Anterior
              </Button>
            )}
            <Button type="submit" disabled={saving}>
              {step === 3 ? "Criar o meu espaço" : "Continuar"}
            </Button>
          </div>
        </form>
      </div>
    </section>
  );
}
