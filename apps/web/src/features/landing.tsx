import {
  ArrowRight,
  BriefcaseBusiness,
  MapPin,
  ShieldCheck,
} from "lucide-react";
import { Link } from "react-router";
import { Button } from "../components/ui/button";

const benefits = [
  {
    icon: MapPin,
    title: "Emprego em Portugal",
    detail:
      "Encontra oportunidades por área, localidade ou regime de trabalho.",
  },
  {
    icon: BriefcaseBusiness,
    title: "Candidaturas organizadas",
    detail: "Reúne vagas, entrevistas e próximos passos no mesmo espaço.",
  },
  {
    icon: ShieldCheck,
    title: "Sem conta",
    detail: "O teu perfil, as notas e o acompanhamento ficam no navegador.",
  },
];

export function Landing() {
  return (
    <section className="landing">
      <div className="landing-copy">
        <p className="landing-tagline">Descobre. Organiza. Avança.</p>
        <h1>A tua procura de emprego, num único lugar.</h1>
        <p className="lead">
          Descobre oportunidades em Portugal, acompanha as tuas candidaturas e
          organiza o teu próximo passo profissional.
        </p>
        <div className="landing-actions">
          <Button asChild>
            <Link to="/inicio">
              Começar <ArrowRight size={17} aria-hidden="true" />
            </Link>
          </Button>
          <Link to="/privacidade" className="text-link landing-privacy">
            Como são guardados os teus dados?
          </Link>
        </div>
      </div>
      <div className="landing-guide">
        <ul>
          {benefits.map(({ icon: Icon, title, detail }) => (
            <li key={title}>
              <span className="icon-tile">
                <Icon size={21} />
              </span>
              <div>
                <strong>{title}</strong>
                <p>{detail}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
