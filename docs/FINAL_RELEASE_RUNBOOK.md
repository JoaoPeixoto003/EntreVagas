# Preparação final da v1.0

A preparação é local. O ensaio privado, a implantação em produção, a abertura do catálogo e a abertura do GitHub são aprovações separadas.

## Produção localmente preparada

```bash
umask 077
VITE_CATALOG_API_ORIGIN= npm run build -w @entrevagas/web
node scripts/prepare-publication-pages.mjs
# Só após confirmar no painel o UUID do D1 de produção e o namespace de rate limit.
node scripts/configure-production.mjs
```

O gerador lê `ENTREVAGAS_PRODUCTION_D1_ID` e `ENTREVAGAS_RATE_LIMIT_NAMESPACE` do ambiente e escreve uma configuração privada ignorada pelo Git. Reutilizar o Pages `entrevagas` e os recursos de produção dedicados que forem identificados no painel. O D1 e o Worker do ensaio têm dados sintéticos e devem permanecer separados. A existência de D1 e Worker próprios de produção ainda não foi confirmada. Se faltarem, pedir autorização para provisionar apenas esses recursos Free.

O Pages serve `https://entrevagas.app` e encaminha a API na mesma origem pelo binding `CATALOG` para o Worker de produção indicado no registo privado. Manter `workers.dev`, previews diretos, rotas públicas do Worker e cron desativados. Aplicar todas as migrações até `0011` antes de apontar o Pages ao Worker e confirmar um D1 vazio ou com proveniência autorizada. Verificar pesquisa, CSP, previews, domínio alternativo Pages e cache. O perímetro limita as páginas a 150 ofertas, usa cursores opacos e aplica limitação por IP. Respostas de catálogo seguem `no-store`, incluindo consultas livres e vagas temporárias. CORS e limites por IP reduzem abuso e não equivalem a impedir extração.

Após autorização, usar o prompt interativo do Wrangler para instalar `PUBLIC_CURSOR_SECRET` (pelo menos 32 caracteres aleatórios) e, só se ITJobs puder ser ativada, `ITJOBS_API_KEY`. Usar `wrangler secret put NOME --config apps/worker/wrangler.production.local.json` com o binário Wrangler do projeto e a conta verificada. Guardar referências à evidência de cada fonte separadamente das chaves e do texto da autorização. O importador automático fica desligado até o ciclo manual inicial ser medido. O workflow CI já existente faz apenas validação.

## Importação e quotas

| Fonte                        | Arranque proposto                                                                                                                                                                                                                                                              |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| OkEmprego                    | Um único dump PT validado para o primeiro import. Após validar o custo, um ciclo por dia, orientado pelo índice de dumps e só quando a geração mudar. Aumentos sujeitos a dados medidos.                                                                                       |
| Jobicy                       | Cron `17 */4 * * *` UTC após ativação. Uma passagem a cada quatro horas, com verificação de estado e exclusão de ofertas conhecidas como encerradas.                                                                                                                           |
| ITJobs                       | Cron `31 */4 * * *` UTC e `ITJOBS_INTERVAL_MINUTES=240`. Uma página por ciclo, com checkpoint existente e sem acelerar a importação. Definir `ITJOBS_ACTIVE_HOURS` apenas se a cache ativa, atraso da limpeza e sete dias recuperáveis forem compatíveis com o prazo acordado. |
| Bons Empregos                | Cron `*/30 * * * *` após validação. Um pedido por ciclo, nunca mais de um por minuto. Cache volátil com idade a montante descontada e validade máxima de uma hora; em falha, expirar sem expor conteúdo antigo.                                                                |
| Jooble, Remote OK, IEFP, BEP | Mantêm-se desligadas. Jooble opcional apenas em direto, sem persistência e com teto global de 100 pedidos/dia. Remote OK opcional se houver evidência suficiente de retenção e atribuição.                                                                                     |

Configurar limites operacionais de **4 M leituras, 80 mil escritas e 80 mil pedidos Worker/dia** para reservar 20% das quotas Free documentadas. Rever consumo real no painel antes de cada passo, incluir índices, estatísticas, retiradas e recuperação, e deixar escrituras e restauro para outra janela se a margem for insuficiente. Usar métricas agregadas e excluir URLs de pesquisas, dados dos anúncios e credenciais dos registos. [D1 Free](https://developers.cloudflare.com/d1/platform/pricing/) · [Workers Free](https://developers.cloudflare.com/workers/platform/limits/)

### OkEmprego em tranches

Após autorização para consultar a fonte, preparar um snapshot único num diretório privado. Este comando descarrega o catálogo PT e prepara ficheiros locais; não escreve no D1.

```bash
umask 077
mkdir -p artifacts/imports
npm run sync:okemprego -- --prepare-staged "artifacts/imports/okemprego-$(date -u +%Y%m%dT%H%M%SZ)"
```

1. Guardar o manifest com token técnico, digest, geração e total esperado. Inspecionar os dados segundo o critério aprovado para dados pessoais. Se o snapshot tiver dados incompatíveis sem exclusão verificada, manter a fonte desligada.
2. Num primeiro import, manter o domínio fechado, `PUBLIC_OKEMPREGO_APPROVAL` ausente e os restantes agendamentos suspensos. Confirmar que o D1 é o de produção e ainda não aceitou um snapshot OkEmprego. Guardar um bookmark. No primeiro dia com quota suficiente, executar os `stage-*.sql` por ordem com `wrangler d1 execute DB --remote --config apps/worker/wrangler.production.local.json --file FICHEIRO --json --yes`. Usar os mesmos ficheiros e token em todas as tranches.
3. Aplicar os `bootstrap-*.sql` em dias UTC distintos, com o mesmo comando e contabilização por tranche. Estes ficheiros preenchem jobs, referências e índices sem aceitar o snapshot. Podem ser repetidos sem reescrever linhas. O guard do SQL desativa o bootstrap depois de aceite qualquer snapshot OkEmprego. Registar o último ficheiro aplicado e o orçamento usado. A fonte e o catálogo público continuam fechados durante todo o bootstrap.
4. Antes da publicação, comparar contagem total e IDs distintos em staging com o manifest. Se a geração já não for suficientemente fresca, preparar um snapshot mais recente com outro token para a reconciliação final; medir o delta contra o catálogo pré-carregado. Executar só o `publish.sql` da geração mais recente numa única operação com orçamento suficiente. É este passo que aceita o digest, reconcilia retiradas e publica estatísticas. A contagem `inserted` da publicação final exclui as vagas materializadas nas tranches; comparar o total ativo com a linha de base.
5. Confirmar digest, contagens, idade e ausência de dados sintéticos e campos incompatíveis antes de ativar a fonte por referência de evidência. Manter as atualizações seguintes pelo caminho incremental normal e medir primeiro um snapshot alterado. Se o processo for cancelado, restaurar a partir do bookmark inicial enquanto estiver disponível, ou manter o catálogo fechado e validar a limpeza da carga incompleta. Limpar staging abandonado por token e eliminar os ficheiros locais quando deixarem de ser necessários.

### Custo medido localmente

Workerd/D1 local com migrações até `0011`, dados sintéticos e delta de cerca de 5% mais uma retirada. As contagens incluem os índices e a publicação das estatísticas.

| Vagas no snapshot inicial | Staging inicial · escritas | Publicação inicial · leituras / escritas | Staging do delta · escritas | Publicação do delta · leituras / escritas |
| ------------------------- | -------------------------: | ---------------------------------------: | --------------------------: | ----------------------------------------: |
| 1 500                     |                        150 |                          60 019 / 31 760 |                         150 |                              53 023 / 325 |
| 10 000                    |                      1 000 |                        386 418 / 198 081 |                       1 000 |                           385 787 / 2 067 |

Para 10 000 vagas, o bootstrap faseado consumiu **165 173 escritas** repartíveis. Repetir todas as tranches consumiu **zero escritas** e 41 098 leituras. A publicação final consumiu **32 908 escritas** e 346 075 leituras, face a 198 081 escritas numa única transação sem pré-carga. Com teto operacional de 80 mil escritas por dia, reservar pelo menos três janelas UTC para a amostra e verificar o custo e a frescura da geração real antes de iniciar. A pré-carga distribui o mesmo trabalho ao longo de dias. A validação remota e o custo de uma geração mais recente após vários dias continuam pendentes.

A projeção anterior para 500 utilizadores a duas sessões diárias usa 3 807 728 leituras, incluindo Jobicy e ITJobs, e deixa 192 272 abaixo do teto operacional de 4 milhões. Acrescentar um delta OkEmprego de 10 000 vagas elevaria a projeção a **4 193 515 leituras/dia**, antes de verificações adicionais. A cadência combinada ou o custo do snapshot precisam de ajuste para demonstrar 20% de margem. [Projeção e percursos](FREE_TIER_VALIDATION.md#paginação-a-pedido--cenário-de-500-utilizadores)

## Último ensaio privado

Aguardar 00h00 UTC e autorização expressa. Confirmar no painel o plano Free e quotas disponíveis, o nome da conta, proteção Owner Only da raiz, alias e endereço com hash, e ausência de rotas públicas do Worker. Confirmar que os recursos existentes são exclusivamente do ensaio EntreVagas. Guardar versão do Worker, deployment Pages, bookmark D1 e uma hora limite de restauro. Manter fontes e crons desligados e preparar o mesmo ramo protegido da execução precedente. Usar o [procedimento de autenticação privada](CONTROLLED_TRIAL.md#execução-remota-após-autorização), incluindo o ficheiro JWKS do Access.

Orçamento inicial proposto após renovação: **60 mil escritas e 1 milhão de leituras disponíveis**, com limite de operação de **40 mil escritas, 350 mil leituras e 60 GET autenticados**. Inclui migrações, carga, delta e verificações; manter margem separada para recuperação. Medir a SQL de referência primeiro em D1 local com as mesmas migrations e interromper antes de cada fase se os contadores reais ou a medição local tornarem o próximo passo incompatível com o orçamento. Um snapshot de 1 500 vagas demonstra o custo relativo de alterações, não qualifica por si só o custo do catálogo completo.

```bash
# Preparação local. --configure-remote apenas gera ficheiros.
umask 077
VITE_CATALOG_API_ORIGIN= npm run build -w @entrevagas/web
WRANGLER="$PWD/node_modules/.bin/wrangler"
PACK=$(node scripts/prepare-controlled.mjs --configure-remote --publication)
mkdir -p artifacts/release-controlled
RUN=$(mktemp -d "$PWD/artifacts/release-controlled/final-XXXXXX")
./node_modules/.bin/tsx scripts/benchmark-worker-catalog.ts --publication-snapshots 1500 "$RUN/sql"
"$WRANGLER" deploy --dry-run --config "$PACK/worker.json"

# Daqui em diante apenas após autorização e preflight.
PILOT_D1_NAME='<nome da base D1 de ensaio>'
PILOT_PAGES_PROJECT='<nome do projeto Pages de ensaio>'
"$WRANGLER" d1 time-travel info "$PILOT_D1_NAME" --config "$PACK/worker.json"
"$WRANGLER" versions list --config "$PACK/worker.json"
"$WRANGLER" d1 migrations apply DB --remote --config "$PACK/worker.json"
"$WRANGLER" deploy --config "$PACK/worker.json"
"$WRANGLER" secret put PUBLIC_CURSOR_SECRET --config "$PACK/worker.json"
(cd "$PACK" && "$WRANGLER" pages deploy site --project-name="$PILOT_PAGES_PROJECT" --branch=controlled)
# Executar uma vez para cada fase, com revisão da quota e dos resultados entre comandos.
# PHASE: initial-stage, initial-bootstrap, initial-publish, delta-stage, delta-publish.
"$WRANGLER" d1 execute DB --remote --config "$PACK/worker.json" --file "$RUN/sql/$PHASE.sql" --json --yes
```

- Após `initial-publish`, correr uma vez [a sonda de 55 GET](../scripts/benchmark-worker-browser.mjs) no Firefox autenticado. Os lotes têm apenas URLs `example.invalid`. Medir p50/p95/p99/máximo de CPU e HTTP, erros, 1102 e leituras e escritas D1 por fase. Isolar o intervalo de cada rota nas métricas para evitar atribuir operações de carga aos GET. A sonda cobre fontes, a recusa dos totais fora do perímetro, primeira página de 75, continuação de 150, pesquisa, cache privada, listagem temporária desativada e recusa de exportação. Confirmar no navegador que as páginas não se repetem e que os filtros aplicam o âmbito esperado. As ofertas temporárias continuam desativadas no ensaio remoto para impedir pedidos a fontes. Verificar expiração, isolamento e ausência de persistência com as fixtures locais.
- Executar o delta só depois de confirmar orçamento. A fixture altera cerca de 5% dos títulos e retira uma oferta. Confirmar o novo digest, retirada, contagens e estabilidade dos IDs. Comparar baseline e delta, incluindo custos de staging, merge, índices e agregados. Calibrar a projeção de um snapshot real com uma carga representativa em D1 local. Se o modelo deixar margem insuficiente, manter a fonte desligada ou rever a cadência sob autorização.
- **GO técnico** exige Access sem bypass, Worker privado, zero escritas por GET, zero 1102, CPU máxima inferior a 10 ms e p99 desejado inferior a 7 ms, filtros e cursores estáveis, recuperação confirmada e projeção de 200 utilizadores/dia dentro dos tetos operacionais incluindo fontes e retiradas. **NO-GO** perante exposição, dados reais, custo adicional, falha de privacidade/frescura/restauro ou margem insuficiente. Com amostras curtas, o p99 é um indicador do máximo observado.
- Restaurar o deployment Pages protegido anterior e a versão Worker compatível antes do D1. Executar `"$WRANGLER" d1 time-travel restore "$PILOT_D1_NAME" --bookmark="$BOOKMARK" --config "$PACK/worker.json"` com o bookmark registado. Confirmar os registos originais, crons desligados, Access ativo em todos os endereços e ausência de custos adicionais. A quota já utilizada não é recuperada. Em produção, reaplicar retiradas confirmadas antes de reabrir após um rollback.

[Checklist de decisão](RELEASE_CHECKLIST.md) · [Retirada e privacidade](PRIVACY_OPERATIONS.md) · [Histórico Git e licenças](REPOSITORY_PUBLICATION.md)

## Controlo diário e margem de CPU

O cenário inicial comporta 200 utilizadores e duas sessões diárias por pessoa. O limite configurado da API é de 60 pedidos por minuto por IP e localização. Antes de ativar agendamentos, validar alarmes ou verificação manual no painel aos 3,5 M de leituras, 65 mil escritas ou 65 mil pedidos Worker. Estes valores são margens operacionais, não franquias. Projetar também o pior próximo lote. Suspender novos imports e crons se ultrapassarem 4 M de leituras, 80 mil escritas ou 80 mil pedidos no dia UTC. Um lote não deve começar se comprometer a reserva de rollback ou a janela de recuperação.

Se o catálogo estiver a comprometer a reserva, definir `CATALOG_PAUSED=true` no Worker privado através da configuração aprovada e confirmar 503 sem cache, `Retry-After` e health 200. O mesmo interruptor bloqueia ingestão agendada. Suspender separadamente os importadores externos. Preservar a reserva de escritas para executar purgas obrigatórias antes dos prazos, incluindo ITJobs quando ativa. Bons Empregos continua a expirar em memória. Se o consumo for de invocações, restringir temporariamente a rota pública no gateway/controlo de acesso existente ou retirar o alias público em decisão operacional autorizada. Pedidos recusados dentro do Worker ainda podem contar. Restaurar o serviço após confirmar quotas e frescura. [Modelo de consumo](FREE_TIER_VALIDATION.md#cenário-inicial-de-200-utilizadores)

### Ensaio de margem de CPU em 10 000 vagas

Reutilizar exclusivamente o piloto privado existente e uma nova autorização expressa. A carga representativa são 10 000 vagas sintéticas. O último saldo observado de 67 522 escritas (4 de dezembro às 00h13 UTC) não suporta o ensaio completo num dia. Usar até 60 mil escritas por tranche/janela, sem consumir a reserva destinada a produção. Confirmar quotas atuais por dia UTC, a identidade do D1 de controlo, Access sobre raiz, alias e hash, crons desligados e o bookmark anterior com validade de sete dias. Aguardar uma janela com margem se a reserva de produção e a carga do ensaio coincidirem.

A carga local de referência mediu 1 000 escritas de staging, 165 173 escritas repartíveis e 32 908 na publicação integral. Isto exige pelo menos três dias UTC mesmo com teto de 80 mil, ou quatro janelas se os lotes efetivos forem limitados a 60 mil e a publicação ficar para uma janela própria. Registar os ficheiros concluídos e o custo real de cada tranche antes de avançar. Confirmar o estado de staging se uma resposta for interrompida. Usar o [procedimento e comandos do piloto](#último-ensaio-privado), com a seguinte preparação local:

```bash
umask 077
mkdir -p artifacts/release-controlled
RUN=$(mktemp -d "$PWD/artifacts/release-controlled/cpu-XXXXXX")
./node_modules/.bin/tsx scripts/benchmark-worker-catalog.ts --publication-snapshots 10000 "$RUN/sql"
sed 's/const comparePageSizes = false;/const comparePageSizes = true;/' \
  scripts/benchmark-worker-browser.mjs > "$RUN/firefox.mjs"
```

- Aplicar primeiro `initial-stage.sql`. O piloto pode já ter um snapshot sintético aceite, que impede o bootstrap. Depois de confirmar o bookmark e que a origem é integralmente sintética, suspender o preview durante a preparação e limpar apenas o estado de sincronização OkEmprego no D1 de ensaio para permitir as tranches. Manter as vagas e o marcador iniciais recuperáveis via Time Travel. Aplicar `bootstrap-tranches/bootstrap-*.sql` por ordem com o comando `d1 execute --file` do piloto. Publicar `initial-publish.sql` numa única operação, reconfirmar a lista sintética e só então disponibilizar o candidato no preview Owner Only. Nenhum destes passos se aplica ao D1 de produção.
- Efetuar uma execução de `firefox.mjs`, limitada a 59 GET. A comparação alterna blocos de 75/50/75 e mede também continuação, pesquisa, fontes e recusa de exportação. Recolher CPU p50/p95/p99/máximo, erros 1102 e leituras/escritas atribuídas por fase. O critério para fechar a margem é p99 de CPU inferior a 7 ms na primeira página, máximo abaixo de 10 ms em todos os grupos e ausência de erros 1102. A amostra curta não prova um p99 populacional. Se apenas as 50 vagas cumprirem o objetivo com consistência e a sessão equivalente mantiver margem, rever o tamanho inicial.
- Restaurar a versão anterior do Worker, o D1 pelo bookmark e os ficheiros do preview anterior. Confirmar Access, dados iniciais e zero cron. O teste não altera o veredicto jurídico ou de abertura pública.

### Ensaio compacto para o arranque

Por decisão do responsável, a próxima validação usa **1 500 vagas sintéticas**, num único dia UTC. Este ensaio substitui a carga de 10 000 como condição para avaliar o arranque. O crescimento subsequente deve ser acompanhado com métricas de produção e projeções de sessões equivalentes.

O último saldo consultado, a 4 de dezembro às 00h24 UTC, foi de **4 862 004 leituras e 67 522 escritas**. Autorizar um teto de **200 000 leituras e 36 000 escritas** para a operação, incluindo migrações, carga, delta e recuperação. Mantêm-se pelo menos **20 000 escritas reservadas para recuperação**. Antes de escrever, confirmar no mínimo **1 200 000 leituras e 56 000 escritas restantes**. Com o saldo observado, o teto deixaria **31 522 escritas**. A operação anterior de igual volume consumiu 137 996 leituras e 32 478 escritas no total. Rever a margem após cada operação e parar antes de iniciar uma fase que possa infringir o teto.

Preparar a mesma comparação 75/50/75 de 59 GET, usando `--publication-snapshots 1500` no comando anterior. Após autorização expressa, usar a sequência remota do [piloto](#último-ensaio-privado). Guardar bookmark, versões e prova de que o D1 contém apenas dados sintéticos. Aplicar `initial-stage.sql` e `initial-publish.sql` diretamente, sem pré-carga repartida. Recolher CPU e D1 por rota, confirmar paginação estável, fontes isoladas, `no-store`, rejeição da descarga integral e zero escritas nos GET. Executar o delta apenas se couber no saldo e restaurar ainda na janela. Manter Worker privado, Access Owner Only, fontes externas e crons desligados, produção fechada.

**Critério técnico de arranque.** Exigir máximo observado abaixo de 10 ms em todos os grupos, ausência de erros 1102 e rollback confirmado. O p99 abaixo de 7 ms é margem pretendida. Registar e submeter uma margem estreita entre 7 e 10 ms à decisão do responsável. O p99 de uma amostra curta aproxima-se do máximo observado. Se só a alternativa de 50 cumprir a margem, decidir a dimensão inicial com base na sessão equivalente previamente medida. O resultado a 1 500 vagas qualifica a amostra de arranque e não demonstra o mesmo comportamento com 10 000 vagas.

### Lançamento progressivo

1. Obter aprovação expressa para publicar após o GO técnico e fechar as pendências materiais de privacidade, enquadramento, direitos e retiradas descritas na [checklist](RELEASE_CHECKLIST.md). Confirmar a proveniência do D1 de produção e excluir os dados e recursos do piloto.
2. Ativar uma fonte de cada vez com evidência registada. Jobicy e a publicação de metadados factuais OkEmprego têm base documental. Ativar Bons Empregos quando estiverem demonstradas as condições de retenção e retirada. Ativar ITJobs se a autorização for compatível com a retenção efetiva e a recuperação D1. A importação OkEmprego usa tranches privadas e só torna visível um snapshot completo. Manter Jooble, Remote OK, IEFP e BEP desligadas no arranque.
3. Depois de confirmar o primeiro ciclo, divulgar apenas no LinkedIn. Usar **200 utilizadores/dia** como cenário inicial e controlar CPU, utilização diária D1, erros, frescura e custo por fonte desde a primeira publicação. Revalidar o próximo lote antes de ampliar catálogo ou cadência.
4. Aplicar os [limiares e a pausa operacional](#controlo-diário-e-margem-de-cpu). Suspender primeiro importações e sincronizações. Preservar purgas e retiradas urgentes na reserva. Em pressão sobre leituras, devolver 503 sem consulta a D1, com `Retry-After`, e manter o espaço pessoal disponível. Em pressão sobre invocações, restringir a rota no perímetro pois recusas dentro do Worker também podem consumir quota. Retomar após confirmar margem e frescura.

### Sonda fria de quatro pedidos

Para testar a alternativa de 50 vagas, preparar `--publication-snapshots 128` e uma cópia da sonda com `const coldStart = true;`. Pedir nova autorização expressa. Exigir pelo menos 1 030 000 leituras e 28 000 escritas D1 antes de escrever. Teto de 30 000 leituras e 8 000 escritas, com reserva separada de 20 000 escritas. Reutilizar o Pages protegido e a binding existentes, com o Worker privado, sem cron nem fontes externas. Guardar o bookmark e aplicar `initial-stage.sql` e `initial-publish.sql` diretamente. Verificar os 128 anúncios exclusivamente sintéticos no D1 e só fazer o deploy do Worker candidato nesse recurso privado. Evitar qualquer chamada autenticada à API antes da sonda.

O proprietário abre um asset estático no preview autenticado e corre a sonda uma vez. Pedir 50 vagas, continuar até esgotar as 78 restantes, executar uma pesquisa e pedir novamente a primeira página para controlo. Cada pedido valida `private, no-store`, âmbito sintético e, quando aplicável, ausência de duplicados. Confirmar no Analytics a inicialização na primeira fase e CPU dessa invocação. Uma observação fria não mede a distribuição. Para adotar 50 vagas, exigir CPU fria abaixo de 7 ms, máximo abaixo de 10 ms nos quatro pedidos, zero erros 1102 e rollback do Worker e D1 confirmado. [Custo da sessão equivalente](FREE_TIER_VALIDATION.md#alternativa-de-50-vagas-na-primeira-página)

Para testar a candidata TrieRouter, usar o mesmo lote de 128 da sonda fria e configurar também `const coldPageSize = 75;`. A continuação deve devolver 53 vagas distintas. Conservar Pages, Worker e D1 de controlo existentes e repor o Worker e D1 após recolher métricas. O primeiro GET deve atingir um isolate frio, confirmado por inicialização reportada separadamente. Registar o limite de aceitação de 10 ms e a margem desejável de 7 ms separadamente.

## Candidata final da Beta

### Validação privada da versão a publicar

Preparar 128 vagas sintéticas e uma cópia de `scripts/benchmark-worker-browser.mjs` com `coldStart = true` e `coldPageSize = 75`. No pacote de controlo, apontar o `main` do Worker para `apps/worker/src/index.ts`, o mesmo entrypoint do pacote de produção. Manter `workers_dev=false`, `preview_urls=false`, zero crons e Bons Empregos desligado. O Pages protegido serve de gateway. A autenticação fica no preview. O D1 do piloto recebe exclusivamente a fixture. Regenerar o SQL no início da janela para manter as datas da amostra atuais. Para cada bloco no Firefox autenticado, abrir apenas `/branding/favicon.png` no preview antes de executar a sonda.

Após autorização, confirmar saldo mínimo de 1 030 000 leituras e 28 000 escritas no dia UTC, Access e conta Free. Guardar versão do Worker, bookmark D1, contagens iniciais e hora de restauro. Reservar até **30 000 leituras e 8 000 escritas, incluindo rollback**. Fazer uma carga única e até **oito GET autenticados**: dois blocos idênticos de quatro, em versões privadas novas com o mesmo código, para observar dois arranques. Cada bloco valida a lista de 75, continuação de 53 sem duplicados, pesquisa e repetição da primeira página. Se um pedido falhar ou a carga ameaçar o orçamento, interromper e restaurar. Manter todas as fontes externas desligadas e verificar o restauro antes de fechar a janela.

Separar Analytics do gateway e do Worker, CPU de inicialização e CPU do pedido. Para aceitar o ensaio, confirmar os arranques nas métricas, respostas completas, zero falhas de recursos, zero escritas nos GET, quota e controles de Access e rollback. CPU acima de 10 ms é um sinal de risco para acompanhar; verificar os estados de execução e as respostas. O alvo de 7 ms é margem operacional. A amostra serve para uma decisão de Beta gradual, sem extrapolar a taxa de falhas para todo o catálogo. Monitorizar o arranque com os [limiares e a pausa operacional](#controlo-diário-e-margem-de-cpu).

### Lote real mantido fora do piloto

1. **Âmbito.** Testar Jobicy e a descoberta por metadados factuais OkEmprego, cada uma separadamente e sem cron automático. Manter as restantes desligadas. Usar D1 local isolado e ignorado pelo Git, com o perímetro de publicação e apenas a aprovação da fonte em avaliação. Não copiar ofertas reais para o piloto remoto. Consultas novas às fontes aguardam autorização.
2. **Carga.** Para Jobicy, executar só um ciclo do Cron Jobicy documentado em `scripts/sync-local.mjs`, em Wrangler local com `--test-scheduled`; o comando completo desse script também chama Bons Empregos. Para OkEmprego, gerar o plano `npm run sync:okemprego -- --prepare-staged DIRETÓRIO_PRIVADO` para PT. Validar o digest e a contagem, executar tranches sem expor o catálogo e reconciliar apenas um snapshot completo. Registar o custo D1 e limpar os ficheiros privados já desnecessários.
3. **Prova antes de ativar.** Verificar no lote final, por fonte, a atribuição, existência da ligação canónica e frescura. Comparar a página e o detalhe à lista permitida de campos. Exigir ausência de excertos públicos e de excertos Jobicy persistidos, incluindo após refresh. Procurar contactos e parâmetros identificativos e rever amostras de títulos, empregadores e destinos para nomes reconhecíveis por contexto. Reter fora da divulgação qualquer oferta cuja minimização, base ou informação ao titular continue inconclusiva.
4. **Retirada e evidência.** Usar um caso de teste criado localmente para comprovar retirada do detalhe, lista e pesquisa, bloqueio da reimportação e reaplicação após restauro. Conservar apenas resultados agregados, orçamento e decisão por fonte. O D1 de produção autorizado deve estar separado do ensaio e só recebe o lote real após verificação e aprovação explícitas.

### Intervenção do responsável

- **Gmail e Email Routing.** Quando a Google desbloquear as definições, verificar a autenticação em dois passos, dispositivos/sessões, recuperação e acesso à caixa dedicada. Enviar e responder a uma mensagem sintética pelo endereço oficial. Seguir o [procedimento de eliminação](PRIVACY_OPERATIONS.md) com duas conversas sintéticas, uma com prazo simulado atingido e outra em curso. Eliminar definitivamente apenas a primeira e os anexos controlados. Registar a data e o resultado, sem copiar mensagens ou dados de terceiros.
- **Fornecedores.** No painel e nos termos aplicáveis à conta, confirmar o destino e os registos do Email Routing, retenção efetiva, entidade Google, âmbito do DPA Cloudflare e garantias de transferência por percurso. Registar a evidência sem publicar IDs, emails internos ou capturas privadas.
- **Enquadramento.** Enviar a [minuta ao IEFP](RELEASE_EMAILS.md#iefp--enquadramento-da-atividade) e obter indicação da norma, da sua aplicabilidade ao fluxo concreto e de eventual procedimento prévio. Confirmar separadamente o âmbito do comércio eletrónico para o serviço gratuito, sem receitas ou intermediação, conforme as [questões já delimitadas](LEGAL_PRIVACY_REVIEW.md#questões-por-esclarecer-antes-da-abertura). Autorizações adicionais de Bons Empregos e ITJobs só são necessárias para as condições materiais por esclarecer se forem ativadas.
- **Aprovações.** Autorizar separadamente ensaio privado, consulta nova das fontes, push privado e eventual implantação/abertura. Confirmar D1 de produção distinto, secrets por prompt e HTTPS antes de publicar. A revisão para GitHub público continua independente.
