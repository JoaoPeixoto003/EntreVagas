import { ContactEmail, projectController } from "../../app/contact";
import { Database, ExternalLink, ShieldCheck } from "lucide-react";
import { Link } from "react-router";
import { Button } from "../../components/ui/button";
import {
  Empty,
  formatCount,
  formatDate,
  PageHeading,
} from "../../components/ui/page";
import { useSources } from "../catalog/context";
import { portugalDivisions } from "@entrevagas/shared";
import type { Source } from "@entrevagas/shared";

const syncLabels = {
  never: "A aguardar sincronização",
  success: "Atualização concluída",
  partial: "Atualização parcial",
  failed: "Atualização indisponível",
  running: "A atualizar",
};

const sourceLabels: Record<NonNullable<Source["status"]>, string> = {
  ACTIVE: "Ativa",
  READY_AWAITING_CREDENTIALS: "Aguarda credenciais",
  PENDING_PERMISSION: "Aguarda autorização",
  PENDING_TECHNICAL_VERIFICATION: "Em validação",
  RESTRICTED: "Restrita",
  DISABLED: "Desativada",
  STALE: "Atualização em atraso",
  ERROR: "Indisponível",
};
export function Sources() {
  const {
    sources,
    stats,
    sourcesFailed,
    statsFailed,
    retrySources,
    retryStats,
  } = useSources();
  return (
    <div className="prose-page">
      <PageHeading title="Fontes" />
      {sourcesFailed && (
        <Empty
          icon={Database}
          title="Estado das fontes indisponível"
          action={
            <Button variant="outline" onClick={retrySources}>
              Tentar novamente
            </Button>
          }
        >
          Não foi possível obter informação sobre as fontes.
        </Empty>
      )}
      {!sourcesFailed && !sources && (
        <p role="status" className="collection-caption">
          A carregar fontes…
        </p>
      )}
      {statsFailed && (
        <Empty
          icon={Database}
          title="Contagens do catálogo indisponíveis"
          action={
            <Button variant="outline" onClick={retryStats}>
              Tentar obter contagens
            </Button>
          }
        />
      )}
      {stats && (
        <section className="settings-section">
          <h2>Cobertura atual</h2>
          <dl className="summary-details details-grid">
            {[
              ...(sources
                ? [
                    [
                      "Fontes ativas",
                      sources.filter((source) => source.status === "ACTIVE")
                        .length,
                    ],
                  ]
                : []),
              ["Vagas únicas disponíveis", stats.active],
              ["Vagas em Portugal", stats.domestic],
              ["Remoto internacional elegível", stats.international],
              ["Presenciais em Portugal", stats.onsite],
              ["Híbridas em Portugal", stats.hybrid],
              ["Remotas em Portugal", stats.domesticRemote],
              ["Setor público identificado", stats.publicSector],
              ["Setor privado identificado", stats.privateSector],
              ["Empresas representadas", stats.companies],
            ].map(([label, count]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{formatCount(Number(count))}</dd>
              </div>
            ))}
          </dl>
          <p>
            Esta amostra cobre as fontes apresentadas abaixo. O OkEmprego
            concentra a maior parte das vagas. As contagens por setor, área e
            distrito incluem apenas a informação identificada nos anúncios.
          </p>
          <details className="source-breakdown">
            <summary>Vagas por distrito e região autónoma</summary>
            <dl className="summary-details details-grid">
              {Object.keys(portugalDivisions).map((area) => (
                <div key={area}>
                  <dt>{area}</dt>
                  <dd>{formatCount(stats.districts[area] ?? 0)}</dd>
                </div>
              ))}
            </dl>
          </details>
          <details className="source-breakdown">
            <summary>Vagas por área profissional</summary>
            <dl className="summary-details details-grid">
              {Object.entries(stats.categories).map(([category, count]) => (
                <div key={category}>
                  <dt>{category}</dt>
                  <dd>{formatCount(count)}</dd>
                </div>
              ))}
            </dl>
          </details>
        </section>
      )}
      {sources?.map((source) => (
        <section className="source-panel" key={source.id}>
          <div className="section-heading">
            <div>
              <h2>{source.name}</h2>
              <p>{source.coverage}</p>
            </div>
            <a
              className="text-link"
              href={source.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              Visitar fonte <ExternalLink size={15} />
            </a>
          </div>
          <dl className="summary-details details-grid">
            <div>
              <dt>Integração</dt>
              <dd>
                {
                  sourceLabels[
                    source.status ?? "PENDING_TECHNICAL_VERIFICATION"
                  ]
                }
              </dd>
            </div>
            <div>
              <dt>Vagas ativas</dt>
              <dd>{formatCount(source.active ?? 0)}</dd>
            </div>
            <div>
              <dt>Última sincronização concluída</dt>
              <dd>
                {source.lastSuccessfulAt
                  ? formatDate(source.lastSuccessfulAt, true)
                  : "Por concluir"}
              </dd>
            </div>
            <div>
              <dt>Última tentativa</dt>
              <dd>
                {source.lastAttemptAt
                  ? formatDate(source.lastAttemptAt, true)
                  : "Por iniciar"}
              </dd>
            </div>
            {source.cacheExpiresAt && (
              <div>
                <dt>Cache válida até</dt>
                <dd>{formatDate(source.cacheExpiresAt, true)}</dd>
              </div>
            )}
            {source.generatedAt && (
              <div>
                <dt>Snapshot da fonte</dt>
                <dd>{formatDate(source.generatedAt, true)}</dd>
              </div>
            )}
            {source.state !== "never" && (
              <div>
                <dt>Estado da atualização</dt>
                <dd>{syncLabels[source.state]}</dd>
              </div>
            )}
          </dl>
          {source.ownerAction && (
            <p className="backup-note muted">{source.ownerAction}</p>
          )}
        </section>
      ))}
      <section className="settings-section">
        <h2>Comunicar um problema num anúncio</h2>
        <p>
          Para pedir a remoção de um anúncio ou comunicar uma oferta expirada,
          incorreta ou fraudulenta, envia a ligação original e uma breve
          descrição para <ContactEmail />.
        </p>
      </section>
    </div>
  );
}

export function About() {
  return (
    <div className="prose-page">
      <PageHeading title="Sobre o EntreVagas" />
      <section className="settings-section">
        <h2>Um espaço para a tua procura de emprego</h2>
        <p>
          O EntreVagas é um projeto pessoal e independente. É gratuito e podes
          usá-lo sem criar uma conta.
        </p>
        <p>
          A disponibilidade de vagas depende das{" "}
          <Link className="text-link" to="/fontes">
            fontes integradas
          </Link>
          . As candidaturas são feitas nos sites externos de cada anúncio. Podes
          registar aqui o progresso depois de te candidatares.
        </p>
        <p>
          Para contactar o projeto ou comunicar um problema de segurança,
          escreve para <ContactEmail />.
        </p>
      </section>
    </div>
  );
}

export function Privacy() {
  return (
    <div className="prose-page">
      <PageHeading
        title="Privacidade"
        intro="O teu espaço de trabalho fica neste navegador."
      />
      <section className="settings-section">
        <h2>Responsável pelo tratamento</h2>
        <p>
          <strong>{projectController}</strong> é o responsável pelo tratamento
          no EntreVagas, um projeto pessoal, independente, gratuito e sem fins
          comerciais. Escreve para <ContactEmail /> para exercer os teus
          direitos, esclarecer questões de privacidade ou pedir a remoção de
          anúncios.
        </p>
      </section>
      <section className="settings-section">
        <h2>
          <ShieldCheck size={21} /> Dados guardados no dispositivo
        </h2>
        <p>
          O IndexedDB guarda o perfil, as preferências, as pesquisas guardadas,
          os favoritos, as candidaturas, as entrevistas, as notas e o histórico.
          O servidor processa os termos e os filtros de catálogo que introduzes
          em Explorar. Os termos livres, as competências pesquisadas e os
          filtros personalizados ficam fora da cache partilhada. O cálculo das
          recomendações permanece no navegador. O armazenamento local guarda o
          tema e o modo de descoberta quando os escolhes. O EntreVagas usa este
          armazenamento para prestar as funções que pedes e manter as tuas
          escolhas. O projeto não instala ferramentas de análise de utilização
          ou publicidade.
        </p>
        <p>
          O espaço de trabalho fica no dispositivo até o eliminares nas{" "}
          <Link className="text-link" to="/definicoes">
            definições
          </Link>{" "}
          ou limpares os dados do site no navegador. Para apagar também as
          preferências de interface, limpa os dados do site no navegador. Os
          ficheiros JSON e CSV são gerados no dispositivo e podem conter
          informação pessoal. Conservas e apagas essas cópias onde as guardaste.
        </p>
      </section>
      <section className="settings-section">
        <h2>Alojamento e contacto</h2>
        <p>
          A Cloudflare pode tratar dados técnicos de ligação, incluindo endereço
          IP, data do pedido e URL solicitado, com os parâmetros de pesquisa e
          filtros entregues à API. Estes dados servem para entregar a aplicação,
          proteger o serviço e diagnosticar falhas. A abertura de alguns
          detalhes pede à API o identificador do anúncio. O perfil, os filtros
          pessoais, as notas e o histórico permanecem no teu dispositivo. O
          Email Routing da Cloudflare encaminha as mensagens para a caixa
          pessoal Gmail usada pelo EntreVagas. A Google trata esses dados
          segundo os termos e a política de privacidade do serviço de consumo.
          Evita enviar currículos, palavras-passe ou documentos de identificação
          por este canal.
        </p>
        <p>
          Servir e proteger o site, responder a pedidos e gerir a integridade
          dos anúncios assenta no interesse legítimo em operar o projeto, quando
          prevalece na ponderação aplicável. Para dar seguimento aos pedidos de
          exercício de direitos, tratamos os dados necessários ao cumprimento
          das obrigações do RGPD. Os dados podem ser comunicados a autoridades
          quando exista uma obrigação legal.
        </p>
        <p>
          A correspondência é conservada enquanto o pedido estiver em curso e
          durante 90 dias após o encerramento. O projeto elimina depois as
          cópias da caixa de correio que controla. A Google pode reter dados
          residuais nos seus sistemas de recuperação segundo a sua política. Se
          existir obrigação legal ou um litígio, conserva-se apenas o necessário
          durante o prazo aplicável. O EntreVagas mantém a observabilidade
          detalhada do Worker desligada. A Cloudflare pode conservar dados
          técnicos conforme as condições do serviço e as suas obrigações.
        </p>
        <p>
          O catálogo recebe metadados factuais das{" "}
          <Link className="text-link" to="/fontes">
            fontes identificadas
          </Link>
          . Títulos, nomes de empregadores e localizações podem identificar
          pessoas singulares no contexto profissional. O catálogo público
          apresenta apenas os metadados autorizados, com atribuição e ligação à
          fonte. Excertos e descrições dos anúncios ficam fora das respostas
          públicas. Anúncios indisponíveis deixam de aparecer no catálogo ativo.
          Pode subsistir um registo técnico para verificar fechos e evitar a
          republicação, dentro dos limites da fonte. Em caso de retirada
          definitiva, conservam-se os identificadores mínimos necessários para
          impedir a republicação. Podes pedir a revisão de um anúncio pelo mesmo
          contacto.
        </p>
        <p>
          Quando disponibilizado, o catálogo Bons Empregos tem cache de até uma
          hora, inclusive se a atualização falhar. Os favoritos e as cópias
          guardam uma referência genérica à vaga. As tuas notas e o teu
          histórico podem permanecer no dispositivo depois de expirar.
        </p>
        <p>
          A Cloudflare e a Google podem tratar dados fora do Espaço Económico
          Europeu. Os fornecedores indicam o Quadro de Privacidade de Dados
          UE–EUA para transferências abrangidas e cláusulas contratuais-tipo
          quando aplicáveis. Consulta as informações da{" "}
          <a
            className="text-link"
            href="https://www.cloudflare.com/cloudflare-customer-dpa/"
            target="_blank"
            rel="noopener noreferrer"
          >
            Cloudflare
          </a>{" "}
          e da{" "}
          <a
            className="text-link"
            href="https://policies.google.com/privacy/frameworks?hl=pt-PT"
            target="_blank"
            rel="noopener noreferrer"
          >
            Google
          </a>
          . Podes também pedir informação sobre essas garantias pelo contacto do
          projeto. As ligações encaminham para a página indicada pela fonte
          original. O destino pode ser um portal de emprego ou outra página
          intermediária, que aplica as suas próprias políticas.
        </p>
      </section>
      <section className="settings-section">
        <h2>Os teus direitos</h2>
        <p>
          Podes pedir acesso, retificação, eliminação, limitação, oposição ou
          portabilidade, conforme aplicável, através de <ContactEmail />.
          Respondemos sem demora injustificada e no máximo um mês após receber o
          pedido. Se a complexidade ou o número de pedidos exigir, esse prazo
          pode ser prorrogado até dois meses adicionais. Nesse caso, informamos
          da prorrogação e do motivo dentro do primeiro mês.
        </p>
        <p>
          Se decidirmos não dar seguimento ao pedido, informamos do motivo no
          máximo um mês após a receção. Podes recorrer a tribunal ou apresentar
          reclamação à{" "}
          <a
            className="text-link"
            href="https://www.cnpd.pt/cidadaos/participacoes/"
            target="_blank"
            rel="noopener noreferrer"
          >
            CNPD
          </a>
          .
        </p>
      </section>
    </div>
  );
}

export function Terms() {
  return (
    <div className="prose-page">
      <PageHeading
        title="Termos de utilização"
        intro="Descoberta e organização de emprego em Portugal."
      />
      <section className="settings-section">
        <h2>O serviço</h2>
        <p>
          O EntreVagas é um projeto pessoal, independente, gratuito e sem fins
          comerciais, operado por <strong>{projectController}</strong>. Reúne
          referências de fontes externas e dá-te ferramentas para acompanhares a
          tua procura. Funciona sem conta, subscrições ou comissões. O contacto
          oficial é <ContactEmail />.
        </p>
        <p>
          O empregador indicado na oferta é responsável pelo recrutamento. O
          EntreVagas encaminha para a página indicada pela fonte original. O
          destino pode ser um portal de emprego ou outra página intermediária. O
          EntreVagas não representa os empregadores, não recebe currículos e não
          envia candidaturas em teu nome. O registo que guardas no dispositivo
          serve para acompanhares a candidatura.
        </p>
      </section>
      <section className="settings-section">
        <h2>Utilização do serviço</h2>
        <p>
          É proibido interferir com o funcionamento do serviço, contornar
          controlos de acesso ou extrair dados de forma automatizada sem
          autorização aplicável. Podemos limitar ou bloquear os pedidos abusivos
          na medida necessária para proteger o serviço. Mantêm-se a consulta
          normal, a exportação dos teus dados e as utilizações permitidas por
          lei ou por uma licença aplicável.
        </p>
      </section>
      <section className="settings-section">
        <h2>Disponibilidade e correções</h2>
        <p>
          Confirma prazos, requisitos e disponibilidade na origem. Os anúncios
          podem ser alterados ou retirados. O EntreVagas não garante a
          disponibilidade permanente de uma oferta nem um resultado de
          contratação. Mantêm-se os direitos atribuídos pela legislação
          aplicável.
        </p>
        <p>
          Para comunicar erros, suspeitas de fraude, dados pessoais indevidos ou
          pedir a remoção de um anúncio, envia a ligação original e uma breve
          descrição para <ContactEmail />.
        </p>
      </section>
    </div>
  );
}
