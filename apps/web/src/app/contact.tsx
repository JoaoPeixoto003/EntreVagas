export const projectController = "João Miguel Maneta Peixoto";
export const projectEmail = "entrevagas.contacto@gmail.com";

export function ContactEmail() {
  return (
    <a className="text-link" href={`mailto:${projectEmail}`}>
      {projectEmail}
    </a>
  );
}
