export const projectController = "João Miguel Maneta Peixoto";
export const projectEmail = "contacto@entrevagas.app";
export const projectOrigin = "https://entrevagas.app";

export function ContactEmail() {
  return (
    <a className="text-link" href={`mailto:${projectEmail}`}>
      {projectEmail}
    </a>
  );
}
