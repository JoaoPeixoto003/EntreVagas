# Ensaio Cloudflare privado · v1.0.0-rc.1

**Estado: integração funcional validada.** Na segunda janela, das 18h40m37s às 20h40m37s de 2 de dezembro de 2026, hora de Lisboa, o proprietário autenticou-se no Firefox e obteve as respostas esperadas. O piloto mantém dados sintéticos e Cloudflare Free. A margem de CPU do Worker para abertura pública continua por demonstrar. [Resultado técnico](#resultado-técnico-do-piloto)

## Preparação local

A partir da raiz de EntreVagas, com Node.js 22 e as dependências do lockfile instaladas:

```bash
node --test deploy/controlled/pages-gateway.test.mjs
VITE_CATALOG_API_ORIGIN= npm run build -w @entrevagas/web
PACK=$(node scripts/prepare-controlled.mjs)
WRANGLER="$PWD/node_modules/.bin/wrangler"
"$WRANGLER" deploy --dry-run --config "$PACK/worker.json" --outdir "$PACK/worker-dist"
"$WRANGLER" pages functions build --project-directory "$PACK" \
  --build-output-directory "$PACK/site" --outdir "$PACK/pages-compiled" \
  --compatibility-date 2026-11-30
"$WRANGLER" d1 migrations apply DB --local --config "$PACK/worker.json" \
  --persist-to "$PACK/d1-local"
```

O Worker de ensaio só exporta a API de leitura. Usa D1 próprio, sem rotas públicas, `workers.dev`, URL de preview, Cron ou credenciais dos fornecedores. O código de identidade verifica assinatura, validade, emissor, audiência e endereço autorizado. Aplica-se a HTML, API e recursos estáticos. O Pages encaminha a API na mesma origem exclusivamente pelo service binding e mantém as respostas em `private, no-store`. Use o ensaio apenas com ofertas sintéticas. [Pages advanced mode](https://developers.cloudflare.com/pages/functions/advanced-mode/) · [Bindings](https://developers.cloudflare.com/pages/functions/bindings/) · [Validação de JWT do Access](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/)

O Wrangler compilou os dois componentes e aplicou sete migrações no D1 local. O Pages emulado devolveu 403 sem token para HTML, JavaScript e API, e 200 com um token sintético válido nos caminhos esperados. O encaminhamento local respondeu através do binding, e o catálogo ficou com `private, no-store`. O D1 rejeitou o lote incompleto e a repetição, preservou os IDs, deixou expirar a primeira vaga em tempo real e aceitou o lote seguinte. A cópia SQLite restaurada passou a verificação de integridade. A preparação atual também confirmou, através de uma exportação local D1, que a base de ensaio só contém vagas sintéticas e que `/api/temporary` continua desativado. O piloto remoto ainda tem de comprovar a autenticação Cloudflare Access, as rotas reais, o consumo e o Time Travel.

## Execução remota após autorização

Iniciar sessão no perfil isolado a partir da raiz do projeto. Abrir a ligação de autenticação num navegador com a conta dedicada selecionada. Se o Wrangler listar mais de uma conta, fixar `CLOUDFLARE_ACCOUNT_ID` apenas após identificar inequivocamente a conta EntreVagas no painel. Confirmar o contrato, os planos Free e a ausência de recursos Cuppio na conta.

```bash
install -d -m 700 artifacts/release-controlled/auth
export XDG_CONFIG_HOME="$PWD/artifacts/release-controlled/auth"
unset CLOUDFLARE_API_TOKEN CLOUDFLARE_API_KEY CLOUDFLARE_EMAIL CLOUDFLARE_ACCOUNT_ID
./node_modules/.bin/wrangler login --browser=false
./node_modules/.bin/wrangler whoami
```

A tentativa de reserva de `entrevagas.pages.dev` é independente do piloto. Após confirmar a conta Free, tentar criar um projeto Pages vazio com o nome `entrevagas` e a branch de produção `sealed`. Manter esse projeto sem deploys ou dados. Uma falha de resolução DNS não comprova disponibilidade para reserva. Caso o nome esteja ocupado, registar o resultado e manter o ensaio no endereço dedicado aprovado.

1. Confirmar que está selecionada a conta **dedicada ao EntreVagas**, com Workers, D1, Pages e Zero Trust nos planos gratuitos e margem disponível. O nome Pages tem de estar disponível. Se o nome estiver ocupado, a conta for partilhada com Cuppio, algum recurso homónimo já existir, ou o painel pedir plano pago, parar e voltar ao proprietário. Usar login com permissões para esta conta. Manter a produção e outras contas fora da operação. No painel autorizado, registar termos e DPA aplicáveis, regiões, subprocessadores, garantias de transferência e configuração de conservação. A identidade Access e o IP do participante são tratados mesmo num piloto de ofertas sintéticas. [Verificação de papéis e transferências](PRIVACY_OPERATIONS.md#papéis-e-transferências-internacionais)
2. Criar os recursos dedicados e anotar o UUID de D1.

```bash
WRANGLER="$PWD/node_modules/.bin/wrangler"
export CLOUDFLARE_ACCOUNT_ID='<ID-da-conta-dedicada-aprovada>'
"$WRANGLER" whoami
"$WRANGLER" d1 create entrevagas-rc1-control --jurisdiction=eu
"$WRANGLER" pages project create entrevagas-rc1-control --production-branch sealed --force
```

Com o Wrangler 4.169.1, `--force` abre o fluxo Pages clássico na criação e evita a delegação automática para Workers. O upload de um projeto Pages existente dispensa essa opção.

3. No Pages **Settings → General**, ativar Access para todos os previews. Para proteger também o endereço raiz `entrevagas-rc1-control.pages.dev`, seguir o procedimento oficial de criação de duas aplicações Access, uma para a raiz e outra para o wildcard dos previews. Confirmar os dois endereços e políticas no painel. Limitar a política Allow ao email aprovado com um provedor de identidade aprovado pelo proprietário. Usar sessão curta e confirmar a revogação. Em **Settings → Runtime → Fail open / closed**, selecionar **Fail closed antes do primeiro upload**. Confirmar a branch de produção `sealed` sem deploy, sem domínio próprio e sem ligação ao Git. Se algum destes controlos estiver indisponível, interromper. Antes da autenticação, informar o participante sobre a finalidade, email, dados de ligação, Cloudflare, conservação, transferências e contacto para exercer direitos. Verificar os prazos do plano no painel. Evitar exportações de logs, cabeçalhos e tokens. [Proteção do endereço raiz](https://developers.cloudflare.com/pages/platform/known-issues/#enable-access-on-your-pagesdev-domain) · [Proteção de previews](https://developers.cloudflare.com/pages/configuration/preview-deployments/) · [Fail closed](https://developers.cloudflare.com/pages/functions/routing/#fail-open--closed)
4. Obter no painel Zero Trust a audiência **da aplicação de preview**, o URL da equipa e selecionar um namespace numérico livre na conta. Configurar as variáveis localmente, fora do Git. O JWKS é público e fixa as chaves durante a janela do ensaio. Se a Cloudflare rodar as chaves, atualizar o ficheiro e recriar a configuração mediante o mesmo perímetro aprovado. Os tokens de sessão ficam no navegador do participante.

```bash
export ENTREVAGAS_CONTROL_D1_ID='<UUID do D1 dedicado>'
export ENTREVAGAS_CONTROL_RATE_NAMESPACE='<namespace numérico livre>'
export ENTREVAGAS_ACCESS_ISSUER='https://<equipa>.cloudflareaccess.com'
export ENTREVAGAS_ACCESS_AUD='<AUD hexadecimal da aplicação de preview>'
export ENTREVAGAS_ACCESS_EMAIL='<email aprovado para o ensaio>'
mkdir -p artifacts/release-controlled
export ENTREVAGAS_ACCESS_JWKS_FILE="$PWD/artifacts/release-controlled/access-jwks.json"
curl -fsS "$ENTREVAGAS_ACCESS_ISSUER/cdn-cgi/access/certs" \
  -o "$ENTREVAGAS_ACCESS_JWKS_FILE"
VITE_CATALOG_API_ORIGIN= npm run build -w @entrevagas/web
PACK=$(node scripts/prepare-controlled.mjs --configure-remote)
"$WRANGLER" d1 migrations apply DB --remote --config "$PACK/worker.json"
"$WRANGLER" deploy --dry-run --config "$PACK/worker.json"
"$WRANGLER" deploy --config "$PACK/worker.json"
(cd "$PACK" && "$WRANGLER" pages deploy site \
  --project-name=entrevagas-rc1-control --branch=controlled)
```

5. Verificar no painel do Worker que **Domains & Routes** está vazio e que o acesso `workers.dev` e por versões está desativado. Confirmar no Pages que a aplicação Access cobre o endereço da branch **e o endereço com hash do deploy**. Testar em sessão anónima e com conta fora da lista, para ambos os endereços, a raiz do projeto e quaisquer endereços Worker disponibilizados pela conta. Testar `/`, `/index.html`, um JS real em `/assets/`, `/privacidade`, `/api/health`, `/api/jobs?view=index&limit=2` e `/_worker.js`. Aceitar desafio Access ou recusa, sem corpos HTML da aplicação, recursos ou JSON de catálogo. Suspender o ensaio perante qualquer exposição. Verificar com a conta aprovada que o frontend abre, a API responde no mesmo host, `Cache-Control` contém `private, no-store`, `POST /api/jobs` é recusado e pedidos de catálogo não transportam dados do espaço local. [Deploy direto](https://developers.cloudflare.com/pages/get-started/direct-upload/) · [Configuração Pages](https://developers.cloudflare.com/pages/functions/wrangler-configuration/)

## D1, atualização, expiração e rollback

Gerar o lote inicial imediatamente antes da execução. Aos três minutos a vaga `ensaio1` expira. Guardar o bookmark logo após carregar o lote inicial, antes de enviar o lote incompleto ou o refresh.

```bash
./node_modules/.bin/tsx scripts/prepare-controlled-fixture.ts initial > "$PACK/initial.sql"
"$WRANGLER" d1 execute DB --remote --config "$PACK/worker.json" --file "$PACK/initial.sql"
"$WRANGLER" d1 time-travel info entrevagas-rc1-control --config "$PACK/worker.json"

./node_modules/.bin/tsx scripts/prepare-controlled-fixture.ts incomplete > "$PACK/incomplete.sql"
"$WRANGLER" d1 execute DB --remote --config "$PACK/worker.json" --file "$PACK/incomplete.sql"
# Esperado: falha snapshot incompleto. Inspecionar o catálogo antes e depois do prazo.

./node_modules/.bin/tsx scripts/prepare-controlled-fixture.ts refresh > "$PACK/refresh.sql"
"$WRANGLER" d1 execute DB --remote --config "$PACK/worker.json" --file "$PACK/refresh.sql"
# Repetir o último execute. Esperado: rejeição por token duplicado ou snapshot repetido.
```

No navegador autenticado, confirmar `ensaio1, ensaio2` após o inicial, preservação após rejeição, apenas `ensaio2` após o prazo e `ensaio2, ensaio3` após refresh. Verificar o ID estável de `ensaio2`, estado da fonte, cache privada, status HTTP, `/api/temporary` vazio e as cinco fontes pendentes desativadas. Este teste cobre a publicação atómica de snapshots, expiração de ofertas no D1 e cache HTTP do piloto. Os testes locais cobrem a expiração e recuperação da cache efémera de Bons Empregos, que continua desligada no piloto. Cron, ingestão de fontes reais, disponibilidade do Bons Empregos e desempenho com escala de produção exigem validação própria antes da respetiva ativação.

Para ensaiar o rollback, suspender os testes e escrituras, confirmar o nome do D1 e restaurar o bookmark do lote inicial. Guardar também o bookmark imediatamente anterior ao restauro. Após o restauro `ensaio1` pode continuar expirado no relógio real. Confirmar o conteúdo restaurado em D1 e a filtragem pela data na API. Se for preciso reverter o código, reenviar apenas o artefacto privado verificado para a branch `controlled`, preservando Access e Fail closed. Revogar a sessão e retirar o acesso do participante no final. Qualquer eliminação de recursos necessita de confirmação própria.

```bash
"$WRANGLER" d1 time-travel restore entrevagas-rc1-control \
  --bookmark='<bookmark-do-snapshot-inicial>' --config "$PACK/worker.json"
"$WRANGLER" d1 execute DB --remote --config "$PACK/worker.json" \
  --command="SELECT job_id,status FROM job_sources ORDER BY job_id"
```

[Cloudflare Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) · [Rollback Pages](https://developers.cloudflare.com/pages/configuration/rollbacks/)

## Quotas e evidência a guardar

Executar manualmente com um participante, até 200 pedidos de navegador na janela, sem teste de saturação. Por prudência reservar margem para 400 invocações contabilizadas entre os dois serviços, até 0,4% das 100 000 diárias. Os valores observados devem vir do painel, incluindo CPU Pages e Worker, pedidos, linhas lidas e escritas, dimensão D1, erros e frescura. O Free tem 10 ms de CPU por pedido, 5 milhões de leituras e 100 mil escritas D1 por dia, 500 MB por base, 10 bases por conta e 500 builds Pages mensais. Zero Trust Free permite até 50 utilizadores. Para o ensaio estima-se custo incremental de €0 dentro do plano. Interromper perante erros de CPU, quota, exposição, utilização de produtos pagos ou alterações fora dos recursos dedicados. O ensaio sintético comprova o percurso técnico à escala ensaiada. Durante o restauro, conferir que a base mantém exclusivamente o conjunto sintético e que o cache Bons Empregos permanece desativado. A auditoria de retenção deste fornecedor continua pré-condição para qualquer ativação real. [Retenção, cópias e recuperação Bons Empregos](SOURCE_COMPLIANCE.md#bons-empregos--retenção-cópias-e-recuperação) [Workers](https://developers.cloudflare.com/workers/platform/limits/) · [D1 quotas](https://developers.cloudflare.com/d1/platform/limits/) · [D1 consumo](https://developers.cloudflare.com/d1/platform/pricing/) · [Pages](https://developers.cloudflare.com/pages/platform/limits/) · [Zero Trust](https://www.cloudflare.com/plans/zero-trust-services/)

Guardar evidência local da matriz anónimo/autorizado, nomes e configurações dos recursos, migrações, contagens por etapa, rejeição de snapshot, expiração, recuperação, consumos e rollback. O Cuppio fica fora da conta e do perímetro operacional do piloto.

## Registo da execução remota

| Recurso            | Resultado                                                                                                                                                                                                                                                                                                                                                                |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Git                | Commit local `6db1e92` sob a tag `pilot/v1.0.0-rc.1-baseline`.                                                                                                                                                                                                                                                                                                           |
| D1                 | `entrevagas-rc1-control`, UUID `c5fab2fc-d506-4fe9-b7fb-d82b542134a7`, jurisdição UE e região EEUR. Sete migrações aplicadas.                                                                                                                                                                                                                                            |
| Worker             | `entrevagas-rc1-control-catalog`, versão `793f7256-01e3-497f-b7fa-7d2e7bd742e9`. A API Cloudflare confirmou `enabled=false`, `previews_enabled=false` e nenhum domínio personalizado. O Wrangler indicou zero alvos publicados. O artefacto não inclui Cron, credenciais de fontes nem Bons Empregos ativo.                                                              |
| Pages de ensaio    | `https://entrevagas-rc1-control.pages.dev` com raiz `sealed` sem deploy. O alias `https://controlled.entrevagas-rc1-control.pages.dev` e o preview `https://bf94af2f.entrevagas-rc1-control.pages.dev` apontam para o deploy `bf94af2f-9fac-4694-99e3-a0d3ef30223d`. Fail closed confirmado nos dois ambientes. A configuração preview liga `CATALOG` ao Worker privado. |
| Endereço reservado | `https://entrevagas.pages.dev`, projeto independente `entrevagas` criado vazio, branch de produção `sealed`.                                                                                                                                                                                                                                                             |
| Custos e perímetro | A API registou o Teams Free do Zero Trust a 0 USD. A capacidade declarada é de 50 utilizadores. Recursos restritos à conta EntreVagas Free. Não houve ativação de serviços pagos nem alteração ao Cuppio.                                                                                                                                                                |

O catálogo permaneceu exclusivamente sintético. No D1 remoto, o lote inicial mostrou `ensaio1` e `ensaio2`. Um lote incompleto foi rejeitado e preservou ambos. Após o prazo real, a consulta filtrada devolveu apenas `ensaio2`. O refresh passou a devolver `ensaio2` e `ensaio3`, com identidade estável, e a repetição do lote foi rejeitada. O D1 Time Travel restaurou o bookmark inicial. Os dois registos iniciais voltaram à base e `ensaio1` manteve-se expirado. Após ativar Access e publicar o preview, 21 pedidos sem sessão à raiz, ao alias e ao endereço com hash devolveram 302 para o login Access. A matriz incluiu HTML, assets, API e o caminho do bundle interno. Um cabeçalho com JWT inválido também foi encaminhado para o login. Os bloqueios de publicação do catálogo real continuam na [checklist](RELEASE_CHECKLIST.md).

A medição preliminar da primeira janela reportou 413 linhas lidas, 105 escritas, 13 consultas de leitura e 37 de escrita. O D1 reportou 143 360 bytes. A consulta GraphQL daquele intervalo não devolveu invocações do Worker. Após a configuração Access, a API confirmou exclusivamente o plano Teams Free a 0 USD. Os valores GraphQL são parciais enquanto houver atraso de agregação.

A autenticação do proprietário foi tentada num Chromium isolado. O Google recusou o início de sessão nesse navegador. O teste não obteve uma sessão autenticada e não produziu evidência do percurso Pages → Worker → D1, da cache HTTP autenticada ou da CPU. A consulta posterior para fechar as métricas da janela recebeu HTTP 401 da API Cloudflare. Mantêm-se as medições já recolhidas de D1.

Em 2 de dezembro, seis pedidos anónimos de verificação à raiz, ao alias e ao endereço com hash, para `/` e `/api/health`, devolveram 302 para o Access. O encerramento não alterou a política, os deploys ou os dados. Não ficaram sincronizações agendadas. A revogação de eventuais sessões do proprietário e a alteração da regra Allow dependem do painel Zero Trust. Retomar após autorização de nova janela e usar um navegador habitual ou o método One-time PIN, se configurado no Access.

### Verificações da segunda janela

- A consulta administrativa foi recuperada depois de uma falha inicial na renovação da sessão Wrangler. O deploy de preview, a ligação ao Worker, Fail closed, os domínios públicos do Worker desativados e a ausência de Cron foram confirmados. O projeto reservado e o endereço raiz de produção continuam sem deploy.
- Os três endereços encaminharam pedidos anónimos de HTML, API e `/_worker.js` para o Access. O `POST /api/jobs` anónimo foi também encaminhado para o login.
- Uma leitura do D1 confirmou os dois registos sintéticos originais, com apenas `ensaio2` elegível. Foram lidas duas linhas e escritas zero. O D1 reportou 143 360 bytes. A faturação confirmou apenas Teams Free a 0 USD.
- A consulta das métricas anteriormente interrompida voltou a executar. Para 1 de dezembro, as métricas agregadas D1 mostram 483 linhas lidas, 127 escritas, 18 consultas de leitura e 38 de escrita. Para o intervalo completo da primeira janela, a métrica de invocações HTTP não devolveu observações para o Pages do piloto ou para o Worker privado.
- A medição das 18h43m45s de Lisboa registou uma consulta D1 na segunda janela, com duas linhas lidas e zero escritas. A Cloudflare ainda não reportava invocações HTTP no Pages do piloto ou no Worker privado. A CPU não tem amostra até haver tráfego autenticado.

### Teste autenticado pelo proprietário

Abre o [preview protegido](https://controlled.entrevagas-rc1-control.pages.dev/) no navegador habitual. Após o login, executa este teste na consola da página e partilha apenas o JSON de resultado. O teste lê estados HTTP, cache e IDs sintéticos.

```js
(async () => {
  async function check(path, method = "GET") {
    const response = await fetch(path, { method, redirect: "manual" });
    const result = {
      status: response.status,
      cache: response.headers.get("cache-control"),
    };
    if (
      method === "GET" &&
      response.ok &&
      response.headers.get("content-type")?.includes("application/json")
    ) {
      const body = await response.json();
      if (body.jobs) {
        result.ids = body.jobs.map((job) => job.id);
        result.synthetic = body.jobs.every((job) =>
          job.sourceUrl.startsWith("https://example.invalid/"),
        );
        result.enabled = body.enabled;
      }
    }
    return result;
  }

  console.log(
    JSON.stringify({
      health: await check("/api/health"),
      head: await check("/api/health", "HEAD"),
      jobs: await check("/api/jobs?view=index&limit=2"),
      temporary: await check("/api/temporary"),
      write: await check("/api/jobs", "POST"),
      internal: await check("/_worker.js"),
    }),
  );
})();
```

### Resultado técnico do piloto

O proprietário autenticou-se no Firefox habitual. O Pages encaminhou pedidos para o Worker privado e este leu do D1 o único registo sintético elegível, `okemprego--ensaio2`. `GET` e `HEAD /api/health`, `GET /api/jobs?view=index&limit=2` e `GET /api/temporary` devolveram 200. Bons Empregos devolveu um conjunto vazio com `enabled: false`. O pedido autenticado `POST /api/jobs` devolveu 405 e `/_worker.js` devolveu 404. Os seis pedidos levaram `Cache-Control: private, no-store`. O Access continuou a bloquear sessões anónimas.

| Medição Cloudflare   | Resultado                                                                        |
| -------------------- | -------------------------------------------------------------------------------- |
| Pages Functions      | 15 invocações, 13 subpedidos, zero erros. CPU p50 de 1,341 ms e p99 de 2,834 ms. |
| Worker privado       | 4 invocações e zero erros. CPU p50 de 1,863 ms e p99 de 11,805 ms.               |
| D1 na segunda janela | 4 consultas de leitura, 10 linhas lidas, zero escritas e 140 KiB.                |
| Faturação            | Apenas Teams Free a 0 USD. Serviços agendados e deploy de produção ausentes.     |

Medição às 18h57m21s de Lisboa. Os dois conjuntos de métricas GraphQL devolvem CPU em microssegundos. O p99 do Worker foi superior à referência nominal de 10 ms do plano Free. A amostra de quatro invocações teve zero erros e não demonstra margem para carga de produção. [Métricas Workers](https://developers.cloudflare.com/analytics/graphql-api/tutorials/querying-workers-metrics/) · [Limite de CPU Workers](https://developers.cloudflare.com/workers/platform/limits/#cpu-time)

**CSP no Firefox.** O bundle publicado contém a sondagem de execução dinâmica do Zod, que chama `Function("")` e captura a exceção de CSP para usar a via sem geração dinâmica. O aviso foi reproduzido em Firefox limpo, com a política do artefacto e a aplicação renderizada. A mesma execução local recebeu `theme.js` com 200, aplicou o tema escuro antes de montar o React e não reproduziu o segundo aviso. Num ensaio local com `theme.js` indisponível, a aplicação arrancou e o React aplicou o tema escuro. Um bloqueio real desse ficheiro pode atrasar a aplicação inicial do tema. A origem do aviso remoto exige o cabeçalho CSP da resposta e o contexto de navegação do Firefox. A política e o deploy foram preservados.
