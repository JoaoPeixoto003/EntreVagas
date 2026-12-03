import { remoteOkMetadata } from "./adapters/remoteok";
import type { Source } from "@entrevagas/shared";
import { jobicy } from "./adapters/jobicy";
import { okempregoMetadata } from "./adapters/okemprego";
import { bonsEmpregosMetadata } from "./adapters/bonsempregos";

type Entry = Pick<
  Source,
  "id" | "name" | "url" | "coverage" | "status" | "ownerAction"
>;
export const sourceRegistry: Entry[] = [
  { ...okempregoMetadata, status: "ACTIVE" },
  { ...bonsEmpregosMetadata, status: "ACTIVE" },
  {
    id: "jooble",
    name: "Jooble Portugal",
    url: "https://pt.jooble.org/api/about",
    coverage: "Pesquisa regional em várias áreas.",
    status: "PENDING_PERMISSION",
    ownerAction:
      "Acesso à API confirmado, com 100 pedidos por dia. Falta confirmar armazenamento, retenção e redistribuição. Disponível apenas para validação local.",
  },
  {
    id: "itjobs",
    name: "ITJobs",
    url: "https://www.itjobs.pt/api/",
    coverage: "Emprego tecnológico em Portugal.",
    status: "READY_AWAITING_CREDENTIALS",
    ownerAction:
      "Autorização de cache recebida em 02/12/2026. A configurar a sincronização local.",
  },
  {
    id: "bep",
    name: "BEP",
    url: "https://www.bep.gov.pt/",
    coverage: "Concursos do setor público.",
    status: "PENDING_PERMISSION",
    ownerAction:
      "Pedido enviado à DGAEP. Aguardar resposta sobre acesso e reutilização.",
  },
  {
    id: "iefp",
    name: "IEFP",
    url: "https://iefponline.iefp.pt/",
    coverage: "Ofertas, estágios e programas de emprego em Portugal.",
    status: "PENDING_PERMISSION",
    ownerAction: "Contacto institucional com o IEFP ainda pendente.",
  },
  { ...jobicy.metadata, status: "ACTIVE" },
  {
    ...remoteOkMetadata,
    status: "PENDING_TECHNICAL_VERIFICATION",
    ownerAction:
      "API gratuita para agregadores confirmada. Aguardar confirmação de cache, retenção e frequência antes de ativar.",
  },
];
