# Acesso a fontes de emprego

Atualizado em 3 de dezembro de 2026. A [matriz de conformidade](SOURCE_COMPLIANCE.md) cobre as fontes existentes. As [minutas](SOURCE_ACCESS_REQUESTS.md) destinam-se ao proprietário do projeto.

| Fonte                             | Estado                                          | Registo, canal e ação do proprietário                                                                                                                                                                                                                                                                                                                                                                                                          |
| --------------------------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Jooble Portugal                   | Acesso confirmado, apenas ensaio local               | A mensagem confirma 100 pedidos/dia. Confirmar condições de cache, persistência e distribuição junto do [suporte](https://help.jooble.org/en/support/tickets/new).                                                                                                                                                                                                                                                                                                                  |
| ITJobs                            | Cache autorizada em 02/12/2026                  | Configurar a chave local e validar a sincronização incremental. Conservar a autorização escrita no arquivo privado do projeto. [API oficial](https://www.itjobs.pt/api/)                                                                                                                                                                                                                                                                       |
| BEP                               | Pedido enviado                                  | Aguardar resposta da DGAEP sobre o canal autorizado e a reutilização. [Contacto oficial](https://www.bep.gov.pt/pages/GestorConteudo/VersaoDois/ContactsShow.aspx?d=noCookie)                                                                                                                                                                                                                                                                  |
| IEFP                              | Contacto institucional pendente                 | Solicitar um canal autorizado via [e-Balcão](https://iefponline.iefp.pt/IEFP/contactos2.jsp).                                                                                                                                                                                                                                                                                                                                                  |
| Remote OK                         | Aguarda confirmação técnica e de retenção       | O feed [JSON](https://remoteok.com/api) é gratuito e sem chave. A [FAQ oficial](https://remoteok.com/faq) confirma a utilização por agregadores com atribuição e ligação canónica. Usar o contacto publicado na FAQ para confirmar cache, retenção e limites, além de uma fonte de elegibilidade explícita.                                                                                                                                    |
| EURES                             | Canal para membros ou parceiros em investigação | Contactar o Gabinete Nacional de Coordenação através do [IEFP](https://iefp.pt/eures). A [Comissão Europeia](https://eures.europa.eu/eures-services/how-become-eures-partner-member_en) documenta a adesão e a partilha de ofertas na rede. A documentação consultada não confirmou redistribuição por agregadores terceiros.                                                                                                                  |
| Feeds de recrutamento de empresas | Via potencial com alcance por empregador        | O [Lever Postings API](https://github.com/lever/postings-api) permite ler anúncios publicados e admite recolha por terceiros. A [documentação Workable](https://help.workable.com/hc/en-us/articles/115012771647-Using-the-Workable-API-to-create-a-careers-page) descreve feeds publicados por conta. Confirmar empresas portuguesas, a autoridade de quem publica, condições de republicação e atualização antes de ativar um feed concreto. |

## Quotas, armazenamento e ativação

- **Jooble Portugal.** POST no domínio regional, com chave e paginação. O limite é de 100 pedidos por dia UTC. O ensaio admite dois pedidos por execução e quatro por dia UTC neste workspace, sem repetição de transporte, agendamento, cache de anúncios ou publicação. Só emite contagens e guarda marcadores de quota. [Documentação REST](https://help.jooble.org/pt-PT/support/solutions/articles/60001448238-documentac%C3%A3o-da-api-rest)
- **ITJobs.** GET autenticado por parâmetro `api_key`. A autorização escrita recebida pelo proprietário em 02/12/2026 permite cache das listas e anúncios com uso razoável, atribuição e ligação original. Usa uma página de até 25 por ciclo de pelo menos quatro horas, alternando entre retomar o cursor e voltar à primeira página. Verifica no máximo uma referência antiga via GET de detalhe por ciclo. O limite público de pedidos não está indicado. [Documentação de empregos](https://www.itjobs.pt/api/docs/job)
- **BEP e IEFP.** Ainda sem credenciais, limites ou esquema atribuídos ao projeto. A [Lei n.º 68/2021](https://diariodarepublica.pt/dr/detalhe/lei/68-2021-170221042) estabelece o enquadramento de reutilização. Pedir a licença e procedimento aplicável aos anúncios concretos. Os conjuntos de emprego do IEFP encontrados no [catálogo de dados abertos](https://dados.gov.pt/pt/datasets/?tag=ofertas) são estatísticas, sem um feed confirmado de anúncios individuais.
- **Remote OK.** Atribuir pelo nome e ligar diretamente ao anúncio sem `nofollow`. A leitura local confirmou o formato do feed, mas a amostra de 100 anúncios teve zero elegíveis para Portugal. Os termos consultados deixam cache, retenção e cadência por confirmar. [Ensaio e condições](REMOTE_OK.md)

Antes de ativar o Bons Empregos num ensaio remoto, verificar a renovação com cache vazia, falha de upstream, perda da memória do objeto e expiração dentro de separadores abertos. O catálogo pode continuar com cobertura parcial durante estas falhas. O procedimento define como medir CPU e cadência gratuitas sem partilhar metadados temporários em cache de borda. [Procedimento de publicação](DEPLOYMENT_RUNBOOK.md)

## Credenciais e ensaios locais

A partir da raiz do projeto:

```bash
umask 077
touch apps/worker/.dev.vars
chmod 600 apps/worker/.dev.vars
nano apps/worker/.dev.vars
```

Guardar as chaves nas variáveis `ITJOBS_API_KEY` e `JOOBLE_API_KEY`, uma por linha no formato `NOME=valor`. O ficheiro está ignorado pelo Git. Manter as chaves fora do histórico da consola, da conversa e de variáveis `VITE_*`. As APIs recebem a credencial pelo URL segundo os contratos oficiais. Evitar logs de URLs de subpedidos, dumps de respostas e modo de depuração ao testar.

**ITJobs.** No mesmo ficheiro, associar a referência privada à autorização e definir a cadência. Para este ensaio local, usar `ITJOBS_APPROVAL_REF=2026-12-02-local-cache` e `ITJOBS_INTERVAL_MINUTES=240`. O Worker aplica as migrações locais no arranque. Simular somente o ciclo ITJobs. Os pedidos seguintes respeitam a janela já registada no D1.

```bash
WRANGLER_LOG=warn npm run dev -w @entrevagas/worker
```

Noutro terminal:

```bash
curl -fsS 'http://127.0.0.1:8787/__scheduled?cron=31%20%2A%2F4%20%2A%20%2A%20%2A'
curl -fsS 'http://127.0.0.1:8787/api/sources'
```

Na página Fontes, a ITJobs passa a ativa após uma sincronização com sucesso. A aplicação conserva metadados normalizados, atribuição e ligação do anúncio. A paginação é por posição e não prova a retirada de uma vaga. A fonte confirma encerramentos na consulta individual ou através da expiração fornecida. Para a abertura pública, validar o alcance concreto da autorização em relação aos endpoints do EntreVagas.

**Jooble.** Executar `npm run probe:jooble`. O segundo pedido é a página seguinte, se disponível, ou outra consulta de teste. Os marcadores em `artifacts/source-integration/jooble/` registam apenas os pedidos reservados por dia UTC. A aquisição da chave não ativa a publicação.

Na validação autenticada de 3 de dezembro, a ITJobs devolveu `Invalid API key` no corpo de uma resposta HTTP 200. O ciclo foi registado como falhado e não recolheu vagas. A Jooble aceitou a chave portuguesa. As duas páginas iniciais devolveram 50 registos com identificadores que excedem a precisão numérica de JavaScript. Depois de preservar os IDs diretamente do JSON, a última chamada autorizada validou 25 vagas elegíveis e únicas, sem rejeições. Incluindo o pedido de diagnóstico, foram usados os quatro pedidos disponíveis no ensaio desse dia. A repetição da paginação com IDs de 64 bits foi validada por teste local.

Com a chave ITJobs substituída, a API aceitou a consulta e indicou 705 vagas no total da origem. A primeira página de 25 foi sincronizada em D1 local com 25 novas, 25 elegíveis, zero duplicadas e zero rejeitadas. A fonte passou a ativa no ambiente local e guardou o cursor da página 2.

### Impacto estimado no Cloudflare Free

ITJobs admite até seis ciclos diários no intervalo de quatro horas, com até 150 posições de lista e seis verificações individuais. São até 12 chamadas de origem por dia sem falhas, ou 24 com a repetição de transporte existente. Os lotes D1 contam como uma consulta por invocação. A migração 0008 publica as estatísticas no lote das alterações e a leitura normal de `/api/catalog` continua a custar uma linha D1. Com um catálogo de 10 mil vagas e a referência local de cerca de 123 mil leituras por republicação, seis a doze republicações representariam cerca de 0,74 a 1,48 milhões de leituras diárias do limite de 5 milhões. A utilização real depende das mudanças e soma-se ao tráfego e às outras fontes. O ITJobs acrescenta escritas de vínculos e anúncios alterados, mais metadados operacionais. O ensaio Jooble tem zero consultas e escritas D1. A CPU remota e o consumo real continuam por medir antes de agendar em produção. [Limites D1](https://developers.cloudflare.com/d1/platform/limits/) · [Plano Free](https://developers.cloudflare.com/d1/platform/pricing/) · [Medição local anterior](PERFORMANCE_REPORT.md#estatísticas-pré-calculadas)

O catálogo de dados abertos apresenta séries estatísticas sobre IEFP e Administração Pública. A revisão não confirmou um feed autorizado de anúncios individuais para BEP ou IEFP. O canal de suporte BEP é o da DGAEP e o canal do IEFP é o e-Balcão. O aviso atual do Remote OK exige atribuição nominal e ligação direta com seguimento permitido. A FAQ oficial no domínio www confirma o feed gratuito, e os termos e o aviso não fixam retenção, cache ou cadência. A fonte continua pendente. [Contacto BEP](https://www.bep.gov.pt/pages/GestorConteudo/VersaoDois/ContactsShow.aspx?d=noCookie) · [Contacto IEFP](https://iefponline.iefp.pt/IEFP/contactos2.jsp) · [Dados IEFP](https://dados.gov.pt/pt/datasets/ofertas-de-emprego-em-centros-de-emprego-do-iefp-movimento-ao-longo-do-mes-n-o/) · [Aviso Remote OK](https://remoteok.com/api)

## Estado da carga inicial ITJobs

Em 3 de dezembro, o D1 local confirmou 25 anúncios ativos distintos da ITJobs, 25 elegíveis, zero duplicados e zero rejeitados no primeiro ciclo. Cursor da página 2, com próxima tentativa elegível às 04h21m56s de Lisboa. O número de 705 correspondia ao total indicado pela API nesse primeiro ciclo. A contagem inicial permanece parcial até completar a primeira passagem com a cadência de quatro horas e a alternância com a primeira página. Em desenvolvimento, executar o Cron simulado apenas quando o ciclo estiver disponível e verificar a mudança de cursor em cada execução. Páginas por posição podem mudar entre recolhas.
