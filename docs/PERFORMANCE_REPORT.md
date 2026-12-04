# Desempenho · Sprint 4

## Navegador com o catálogo real

Chromium local com o build Vite servido com os headers gerados para Pages e a API Wrangler em 127.0.0.1. Desktop a 1440 px. Telemóvel a 390 px com limitação de CPU ×4. Medição sem latência de Internet, feita uma vez por variante. Os tempos de catálogo começam ao abrir Explorar. "Índice completo" mede o último lote durável recebido pelo navegador. FCP indica a primeira apresentação de conteúdo.

| Métrica                        | Desktop antes | Desktop depois | Telemóvel antes | Telemóvel depois |
| ------------------------------ | ------------: | -------------: | --------------: | ---------------: |
| DOMContentLoaded               |         66 ms |          67 ms |          177 ms |           185 ms |
| FCP                            |        108 ms |         108 ms |          292 ms |           308 ms |
| Primeiros resultados úteis     |        175 ms |         164 ms |          809 ms |           634 ms |
| Índice durável completo        |      2 128 ms |         978 ms |        2 125 ms |         1 884 ms |
| Aplicação de filtro            |         33 ms |          33 ms |           77 ms |            67 ms |
| Pedidos de páginas do índice   |            20 |             20 |              20 |               20 |
| Dados do índice em gzip        |   1 519 144 B |    1 301 901 B |     1 519 144 B |      1 301 901 B |
| Dados do índice descomprimidos |  13 830 738 B |    9 340 526 B |    13 830 738 B |      9 340 526 B |
| Tarefas longas, máximo         |             0 |              0 |       9, 138 ms |        9, 141 ms |
| Heap de JS observado           |         23 MB |          25 MB |           32 MB |            32 MB |

O índice durável transferiu menos 14,3% em gzip e menos 32,5% descomprimido. O ensaio inicial tinha 492 vagas temporárias disponíveis. Durante a medição final o feed temporário estava indisponível e a interface mostrou 9 654 vagas na parte disponível. Os bytes e pedidos acima medem apenas as 20 páginas duráveis. A sincronização real posterior voltou a disponibilizar o feed. A carga inicial móvel, as tarefas longas e a memória de desktop continuam próximas dos valores de referência ou ligeiramente acima.

| Ficheiro JavaScript |     Antes |    Depois | Gzip antes | Gzip depois |
| ------------------- | --------: | --------: | ---------: | ----------: |
| Entrada Vite        | 497,52 kB | 495,80 kB |  156,48 kB |   155,94 kB |
| Diálogos            |  36,42 kB |  24,85 kB |   12,45 kB |     8,49 kB |

A primeira página tem 200 registos e fica disponível imediatamente. As restantes páginas chegam em lotes até 500. O frontend concentra atualizações de estado durante a leitura, abre os detalhes separadamente e adia a pesquisa durante a escrita. Os dados repetidos da ligação canónica e os campos ausentes deixam de ocupar espaço no formato compacto. O cliente valida e restaura a forma normal para a apresentação. A ordenação, paginada por âmbito, data e identificador, permite completar a pesquisa localmente. Os pedidos de detalhes seguem a disponibilidade do anúncio. Nenhuma combinação de filtros pessoais é enviada ao Worker.

As medições brutas estão em `artifacts/sprint4/before/browser-performance.json` e `artifacts/sprint4/after/browser-performance.json`. O ficheiro local `artifacts/sprint4/observe.mjs` contém o ensaio. O Lighthouse e uma rede móvel real ficam por medir.

## Dados sintéticos isolados

Usar `npm run bench:catalog` e `npm run bench:matching`. O ensaio do catálogo usa SQLite isolada e inclui a validação e reconstrução do contrato público. Cada volume tem uma consulta com metade das vagas a corresponder. O ensaio de afinidade calcula as pontuações uma vez e consulta a cache na repetição. As amostras são de execução única no mesmo computador. Os resultados variam com o trabalho concorrente da máquina. Nenhuma vaga sintética foi escrita no D1 de desenvolvimento.

|  Vagas | Índice antes → depois | Pesquisa antes → depois | Repetição depois |     Gzip antes → depois | Primeira página depois |
| -----: | --------------------: | ----------------------: | ---------------: | ----------------------: | ---------------------: |
| 10 000 |      156,9 → 180,3 ms |          20,5 → 22,6 ms |          18,0 ms |     287 432 → 211 196 B |                 2,3 ms |
| 25 000 |      424,9 → 415,0 ms |          47,1 → 42,4 ms |          38,4 ms |     719 018 → 527 320 B |                 2,8 ms |
| 50 000 |      931,0 → 772,2 ms |          59,1 → 86,5 ms |          93,5 ms | 1 438 415 → 1 053 993 B |                 3,8 ms |

|  Vagas | Pontuação antes → depois | Seleção antes → depois | Cache antes → depois | Agregado SQLite depois |
| -----: | -----------------------: | ---------------------: | -------------------: | ---------------------: |
| 10 000 |         106,6 → 130,0 ms |           1,6 → 2,3 ms |         0,8 → 1,3 ms |                37,5 ms |
| 25 000 |         274,3 → 334,9 ms |           3,2 → 4,0 ms |         2,5 → 3,5 ms |                98,0 ms |
| 50 000 |         551,9 → 686,0 ms |           7,0 → 8,4 ms |         3,1 → 4,8 ms |               175,1 ms |

A afinidade ficou mais lenta neste ensaio e continua por medir a 50 mil vagas num telemóvel real. A consulta repetida da cache foi inferior a 5 ms no ensaio final. A afinidade é calculada em lotes no painel. A pesquisa e o carregamento mantêm a indicação de cobertura parcial quando falta um lote ou uma fonte.

## D1 e Worker

O plano de consulta SQLite local usa `jobs_geography_order_idx` para âmbito e aplica também o limite de data nas páginas seguintes. A data e o ID decidem a ordem no caso de empate. As referências de cada vaga usam `job_sources_job_idx`, com leitura coberta pelo índice na verificação de estado. Os agregados de todo o catálogo continuam a percorrer as vagas do âmbito, e alguns agrupamentos usam árvore temporária. Na medição local a base ocupava 9 105 páginas de 4 096 bytes, ou cerca de 37,3 MB incluindo a estrutura existente. É uma medida do ficheiro SQLite local.

O importador usa Node para descomprimir e validar. Na verificação de 1 de dezembro, 4 919 398 bytes comprimidos passaram a 24 579 738 bytes. O resultado de 9 654 vagas teve o mesmo digest e evitou reescrever anúncios. Só a execução que publica alterações completas atualiza vagas e referências. A estimativa anterior para uma primeira carga é da ordem de 87 mil linhas escritas, incluindo staging e índices, com margem limitada para outros trabalhos no mesmo dia. O número efetivo depende do conteúdo e só pode ser confirmado em D1 remoto. [Medição inicial e pressupostos](SPRINT_3A.md)

### Cenários por dia

Assumem-se dois acessos ao catálogo por utilizador, 22 pedidos públicos por acesso e 30 mil linhas lidas num percurso frio do índice. O modelo aproxima uma leitura de vaga, uma prova de origem ativa e uma leitura de referências por vaga. Inclui uma página de métricas em 20% das sessões, com 40 mil linhas como ordem de grandeza por consulta aos dois agregados. A coluna com cache aplica uma taxa hipotética de 80% de acertos nas leituras abrangidas. Os acertos no edge ainda contam como invocações Worker, a menos que também sejam servidos localmente pelo navegador.

| Utilizadores por dia | Pedidos Worker sem cache local | Linhas D1 sem cache | Linhas D1 com 80% de acertos |
| -------------------: | -----------------------------: | ------------------: | ---------------------------: |
|                   10 |                          ≈ 440 |            ≈ 0,76 M |                    ≈ 0,152 M |
|                  100 |                        ≈ 4 400 |            ≈ 7,60 M |                     ≈ 1,52 M |
|                1 000 |                       ≈ 44 000 |           ≈ 76,00 M |                    ≈ 15,20 M |

O orçamento D1 gratuito é de 5 milhões de linhas lidas e 100 mil escritas por dia. As escritas de índices também contam. Neste cenário, mil utilizadores exigiriam cerca de 93,4% de acertos efetivos ou menor amplificação. A cache de borda opcional é local à localização Cloudflare, dura 30 segundos e exclui agregados que incluam Bons Empregos quando ativo. Os 80% são uma variável de planeamento. Medir `rows_read`, `rows_written`, CPU, erros e acertos antes de aumentar tráfego. O resultado local não garante o cumprimento do limite de 10 ms de CPU. [Definições D1](https://developers.cloudflare.com/d1/platform/pricing/) · [Limites Workers](https://developers.cloudflare.com/workers/platform/limits/) · [Procedimento de publicação](DEPLOYMENT_RUNBOOK.md)

## Candidata v1.0.0-rc.1

O catálogo durável real da candidata usou 20 pedidos e 1 298 760 bytes gzip, com 9 313 311 bytes descomprimidos. O ensaio Chromium usou a build de produção, rede local, perfil móvel a 390 px com CPU ×4, e os cabeçalhos gerados para Pages. A validação registou zero erros de CSP e zero pedidos externos no percurso. O feed temporário estava indisponível nesse ensaio, pelo que a interface mostrou 9 578 vagas na parte disponível.

| Métrica                         |  Desktop | Móvel com CPU ×4 |
| ------------------------------- | -------: | ---------------: |
| Primeiros resultados            |   390 ms |         1 933 ms |
| Última página do índice durável | 1 599 ms |         3 700 ms |
| Aplicação de filtro             |    51 ms |           167 ms |
| Heap observado                  |    33 MB |            32 MB |

O host executava verificações concorrentes, pelo que estes tempos são observações locais e não permitem atribuir uma diferença ao código. As conclusões sobre tempo remoto, cache real, CPU e quotas permanecem pendentes. O tamanho do bundle inicial passou para aproximadamente 501 kB, 158 kB gzip. O Vite assinalou o limiar de 500 kB. O ficheiro de medições e capturas está em `artifacts/sprint5/final/`.

O benchmark isolado da candidata mediu 209, 401 e 871 ms para ler os índices simulados de 10 mil, 25 mil e 50 mil vagas. Filtrar demorou 22, 42 e 116 ms. A primeira avaliação da afinidade demorou 120, 274 e 554 ms, e a repetição em cache 1,2, 2,5 e 6,6 ms. Os volumes sintéticos correram fora do catálogo. A descarga, validação e importação do snapshot real OkEmprego demoraram 10,97 s no total local. O ciclo Jobicy e Bons Empregos demorou 2,67 s. [Projeção e limites](FREE_TIER_VALIDATION.md)

## Capacidade do Worker · 2 de dezembro de 2026

### Evidência remota já recolhida

O piloto funcional usou dois registos sintéticos, um elegível. Foram observadas quatro invocações do Worker, sem erros, com CPU p50 de 1,863 ms e p99 de 11,805 ms. O Pages teve 15 invocações, sem erros, com p99 de 2,834 ms. Não houve Error 1102 nas respostas observadas. As séries agregadas recolhidas não distinguem a rota, o máximo individual ou o custo de startup por invocação. Uma amostra de quatro aproxima o p99 do pior resultado e não permite atribuí-lo a uma rota ou fase. Inicialização do isolate, validação do pedido, materialização D1 e construção da resposta continuam hipóteses até medir por fase. [Piloto](CONTROLLED_TRIAL.md#resultado-técnico-do-piloto) · [Error 1102](https://developers.cloudflare.com/support/troubleshooting/http-status-codes/cloudflare-1xxx-errors/error-1102/)

### Node.js e SQLite locais

100 amostras por rota após aquecimento. Cada catálogo contém 10 000, 15 000 ou 50 000 vagas elegíveis, mais 2% encerradas. Existem vagas nacionais e internacionais, distritos, categorias, descrições opcionais, desempates de data e múltiplas referências. Os domínios dos dados são `example.invalid`. O ensaio usa migrações e repositórios reais. SQL inclui preparar, executar e materializar resultados; mapeamento é o tempo residual no repositório, e inclui parsing de JSON e custo da chamada. Construção mede compactação e cursor; serialização inclui `JSON.stringify` e criação de `Response`. A validação da última coluna é a descodificação compacta no cliente simulada no Node. Fica fora do total. Todas as durações são em ms e de parede. O SQL local não representa CPU remota nem leituras faturáveis.

|  Vagas | Rota                 |    Total p50 / p95 / p99 / máximo | SQL p50 | Mapeamento p50 | Construção p50 | Serialização p50 | Cliente p50 |
| -----: | -------------------- | --------------------------------: | ------: | -------------: | -------------: | ---------------: | ----------: |
| 10 000 | `compact-200`        |         3,07 / 3,71 / 4,43 / 4,44 |    1,96 |           0,68 |           0,06 |             0,35 |        2,17 |
| 10 000 | `compact-500-middle` |         5,94 / 7,77 / 7,91 / 8,86 |    3,40 |           1,59 |           0,10 |             0,78 |        5,15 |
| 10 000 | `compact-500-tail`   |         5,67 / 6,88 / 7,24 / 7,72 |    3,44 |           1,30 |           0,06 |             0,78 |        4,45 |
| 10 000 | `index-500`          |         6,88 / 8,15 / 8,69 / 9,62 |    3,94 |           1,62 |           0,01 |             1,21 |        0,00 |
| 10 000 | `detail`             |         0,23 / 0,37 / 0,48 / 0,54 |    0,17 |           0,02 |           0,00 |             0,04 |        0,00 |
| 10 000 | `catalog`            |     29,50 / 31,46 / 33,87 / 34,66 |   29,35 |           0,06 |           0,00 |             0,09 |        0,00 |
| 15 000 | `compact-200`        |         3,23 / 4,47 / 5,59 / 5,89 |    2,07 |           0,69 |           0,06 |             0,39 |        2,18 |
| 15 000 | `compact-500-middle` |         5,99 / 7,13 / 7,52 / 7,69 |    3,41 |           1,58 |           0,10 |             0,90 |        5,23 |
| 15 000 | `compact-500-tail`   |         5,54 / 6,95 / 7,81 / 8,27 |    3,31 |           1,29 |           0,06 |             0,82 |        4,46 |
| 15 000 | `index-500`          |        6,86 / 8,34 / 9,54 / 10,22 |    3,97 |           1,64 |           0,01 |             1,17 |        0,00 |
| 15 000 | `detail`             |         0,23 / 0,36 / 0,39 / 0,40 |    0,18 |           0,02 |           0,00 |             0,04 |        0,00 |
| 15 000 | `catalog`            |     44,97 / 49,92 / 53,97 / 57,80 |   44,84 |           0,05 |           0,00 |             0,08 |        0,00 |
| 50 000 | `compact-200`        |         3,27 / 4,44 / 5,29 / 5,65 |    2,11 |           0,69 |           0,07 |             0,38 |        2,19 |
| 50 000 | `compact-500-middle` |         6,06 / 7,52 / 7,91 / 8,44 |    3,44 |           1,59 |           0,10 |             0,81 |        5,21 |
| 50 000 | `compact-500-tail`   |         5,45 / 6,73 / 7,02 / 8,87 |    3,28 |           1,29 |           0,06 |             0,74 |        4,43 |
| 50 000 | `index-500`          |         6,97 / 8,50 / 9,12 / 9,46 |    4,16 |           1,65 |           0,01 |             1,08 |        0,00 |
| 50 000 | `detail`             |         0,23 / 0,37 / 0,50 / 1,34 |    0,18 |           0,02 |           0,00 |             0,03 |        0,00 |
| 50 000 | `catalog`            | 148,12 / 154,17 / 162,26 / 171,91 |  147,98 |           0,05 |           0,00 |             0,07 |        0,00 |

A paginação por cursor lê páginas limitadas e manteve medianas semelhantes nos três volumes. O p99 local a 50 000 foi 7,91 ms no compacto de 500 a meio do catálogo e 9,12 ms no índice completo de 500. `/api/catalog` cresceu de 29,50 a 148,12 ms na mediana. A agregação SQL materializa as vagas elegíveis, extrai os atributos JSON e agrupa por distrito e categoria. Esta consulta devolve uma linha, mas o trabalho cresce com o catálogo. A primeira página inclui ainda uma consulta independente para encerramentos. O detalhe usa a chave primária e teve p99 de 0,50 ms a 50 000.

Foram comparadas duas variantes de construção do objeto de resposta. A primeira usou atribuição agregada e a segunda escreveu diretamente no objeto descodificado. A escrita direta baixou a mediana do mapeamento no índice de 500 a 50 000 de 1,65 para 1,55 ms, mas o p99 total nessa amostra subiu de 9,12 para 11,45 ms. A mediana do SQL do agregado permaneceu praticamente igual. As variantes foram retiradas por falta de ganho consistente na cauda. A consulta de contagens continua a ser o primeiro candidato a investigar no D1 remoto. O piloto desativa a cache interna de catálogo, e a eventual redução de leituras com a cache de 30 segundos da configuração de produção continua uma projeção.

[Benchmark por fase](../scripts/benchmark-worker-catalog.ts) · [Benchmark do runtime local](../scripts/benchmark-worker-runtime.mjs)

### API HTTP em workerd local

O runtime executou as rotas reais com D1 emulado. Usou 25 amostras sequenciais por rota e seis rondas paralelas de quatro pedidos. As células das rotas são p50 / p95 / p99 / máximo. As rondas mistas apresentam p50 / p95 / máximo. Em ms de parede, incluindo transporte local, SQLite e leitura do JSON. Com 25 amostras, o estimador p99 coincide com o máximo. Nenhuma destas durações é CPU de borda.

|  Vagas |                  Compacto 200 |         Compacto 500 seguinte |                   Detalhe |                          Agregado |                 Misto ×4 |
| -----: | ----------------------------: | ----------------------------: | ------------------------: | --------------------------------: | -----------------------: |
| 10 000 |  9,16 / 13,18 / 19,59 / 19,59 | 14,83 / 16,52 / 17,65 / 17,65 | 2,13 / 2,92 / 3,38 / 3,38 |     33,62 / 35,00 / 37,72 / 37,72 |    54,15 / 58,61 / 59,03 |
| 15 000 | 10,65 / 15,98 / 16,82 / 16,82 | 16,81 / 24,33 / 37,88 / 37,88 | 2,44 / 3,36 / 4,97 / 4,97 |     51,73 / 67,65 / 71,27 / 71,27 |    70,33 / 74,88 / 76,97 |
| 50 000 |  9,72 / 11,37 / 22,00 / 22,00 | 15,18 / 17,91 / 20,12 / 20,12 | 1,67 / 2,44 / 2,65 / 2,65 | 155,99 / 165,82 / 174,79 / 174,79 | 178,79 / 188,02 / 189,35 |

Num controlo workerd separado, sem binding D1, 100 pedidos por rota mediram o middleware e a resposta de validação. `/api/health` teve p50/p95/p99/máximo de 1,21/1,93/2,65/3,71 ms. O limite 501 foi recusado com 400 em 1,08/1,75/3,29/5,20 ms. Um cursor com data inválida foi recusado com 400 em 1,19/1,81/2,43/3,30 ms. Estes tempos incluem o transporte do emulador.

A diferença do misto a 50 000 mostra a espera quando as leituras incluem o agregado. Não representa a mesma distribuição de latência de uma execução Cloudflare. As rondas usaram memória isolada, sem serviços remotos.

Para reproduzir os dois perfis locais:

```bash
mkdir -p artifacts/worker-benchmark
./node_modules/.bin/tsx scripts/benchmark-worker-catalog.ts
for size in 10000 15000 50000; do
  ./node_modules/.bin/tsx scripts/benchmark-worker-catalog.ts --sql "$size" "artifacts/worker-benchmark/catalog-$size.sql"
done
npm run build -w @entrevagas/worker
node scripts/benchmark-worker-runtime.mjs
```

A opção `--sql` cria apenas ficheiros novos. Usar um diretório de artefactos limpo para repetir. Os ficheiros contêm `INSERT` de dados sintéticos e destinam-se a uma base de ensaio migrada.

**Resultado da fase local inicial.** Lint, TypeScript, build, 94 Vitest e 42 Playwright passaram. A execução Playwright isolada emitiu avisos de proxy local para pedidos sem mock em `/api/removals`. Nenhuma suite funcional falhou.

### Verificação de escritas de sincronização

O ensaio workerd de regressão usou as migrações vigentes e registou atualizações nas tabelas `jobs` e `job_sources`. A ingestão da mesma página com data posterior e a publicação de novo snapshot com conteúdo idêntico produziram zero atualizações nessas tabelas. A publicação com título diferente produziu uma atualização e devolveu o título novo. Passaram lint, TypeScript e 95 Vitest, incluindo o novo teste.

O importador OkEmprego também tem um caminho curto para igual data de geração e digest, no qual atualiza apenas o estado da fonte. Um snapshot novo ainda pode escrever dados temporários de staging e metadados. As verificações de frescura podem escrever timestamps e mudanças de estado. Assim, evitar reescrever anúncios inalterados reduz a quota, mas não significa que uma sincronização completa tenha zero escritas.

### Investigação remota do agregado

Na janela de 2 de dezembro, a consulta SQL usada por `/api/catalog` foi executada diretamente no D1 com 9 001 vagas elegíveis e sem dados temporários. O D1 devolveu o agregado em 145,387 ms de SQL, com 62 880 linhas lidas e zero escritas. Esta medição administrativa é separada das janelas HTTP e não mede CPU do Worker nem latência do endpoint. A leitura inclui o trabalho das consultas de elegibilidade e das agregações, apesar de a resposta ter uma única linha. À taxa observada, 79 chamadas frias já representam 4 967 520 linhas, antes da paginação e das outras rotas. É uma projeção sem cache e com o mesmo catálogo.

Ao recuperar a série do piloto mínimo, a Cloudflare confirmou quatro respostas HTTP 200 no Worker e zero erros. A CPU p50 foi 1,863 ms, p95/p99/máximo 11,805 ms. A CPU de arranque do isolate teve máximo de 117,914 ms numa métrica separada. Isto confirma arranque nesse intervalo, mas não permite atribuir o máximo de execução a uma rota ou à mesma invocação.

### Estatísticas pré-calculadas

| Medição                                                    |      Antes |   Depois |
| ---------------------------------------------------------- | ---------: | -------: |
| Linhas lidas no D1 remoto, com 9 001 vagas elegíveis       |     62 880 |        1 |
| Tempo SQL no D1 remoto                                     | 145,387 ms | 0,221 ms |
| Latência HTTP workerd local, p50 com 10 000 vagas          |   33,62 ms |  3,00 ms |
| Latência HTTP workerd local, p95 com 10 000 vagas          |   35,00 ms |  3,58 ms |
| Latência HTTP workerd local, p99 e máximo com 10 000 vagas |   37,72 ms |  4,10 ms |

O D1 remoto devolveu os mesmos totais e grupos e zero escritas por consulta. Os valores SQL são observações únicas de cada versão. As rondas HTTP locais usaram 25 pedidos por rota. A rota executa a leitura normal de um registo enquanto não há expirações a contabilizar nem vagas temporárias. Em caso de expiração, lê apenas os registos do intervalo expirado, os candidatos a deduplicação afetados e as empresas necessárias ao ajuste. Bons Empregos continua temporário, com `no-store` e sem gravação dos anúncios ou das suas contribuições nas tabelas de estatísticas.

A publicação ocorre no mesmo lote que a atualização do catálogo. A primeira publicação em workerd com 10 000 vagas consumiu 122 867 leituras e 2 404 escritas, fora do percurso HTTP. Novas publicações dependem das mudanças de elegibilidade, dos dados dos anúncios e da próxima expiração. A verificação de anúncios inalterados continua a evitar reescritas. Passaram lint, TypeScript, build do Worker e 97 Vitest. Os testes direcionados cobrem equivalência das contagens, rollback, retirada, expiração, substituição de duplicados e contagem de empresas quando há ofertas temporárias.

A sonda de 425 pedidos foi cancelada. O ensaio remoto foi limitado à consulta SQL da versão candidata, seguido de Time Travel e reconfirmação do Access. Ficam por medir CPU por rota, Error 1102 e custos de publicação recorrente com o novo Worker num piloto autorizado. A melhoria de leituras resolve o estrangulamento principal identificado em `/api/catalog`. A sustentabilidade de todas as rotas no plano Free continua pendente. [Janela remota e quotas](FREE_TIER_VALIDATION.md#pré-verificação-e-carga-remota)

## Ensaio remoto final

A versão otimizada foi publicada temporariamente no Worker privado existente, com 8 001 vagas sintéticas ativas, `0008_catalog_statistics.sql` aplicada e Cloudflare Access no frontend. O teste administrativo do agregado leu uma linha, escreveu zero e demorou 0,144 ms de SQL. Nenhum dado de API de origem entrou no piloto. A cache pública e Bons Empregos permaneceram desativados.

O custo incremental foi medido separadamente em workerd local, com o mesmo volume sintético e 25 anúncios por página. Os contadores abaixo cobrem a persistência e publicação de estatísticas. O custo de chamadas de origem, cursor, estado e verificação de validade fica fora da medição.

| Operação                     | Leituras D1 | Escritas D1 |
| ---------------------------- | ----------: | ----------: |
| 25 anúncios novos            |     127 379 |         303 |
| Mesma página, sem alterações |         376 |           0 |
| Uma alteração de conteúdo    |     127 577 |           6 |

Depois de inserir os 25 anúncios, a repetição preservou os identificadores e registou 25 duplicados. As três operações envolveram 53 instruções SQL em três chamadas ao D1, duas leituras e um lote atómico de 51 instruções. A Cloudflare publica um limite Free de 50 queries por invocação. A medição local deixa por confirmar como o limite se aplica ao lote no runtime remoto e qual a margem para o ciclo completo. [Limites D1](https://developers.cloudflare.com/d1/platform/limits/) · [Lotes D1](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch)

### Retoma em ab95284

O ensaio anterior de 8 001 vagas terminou com restauro às 00h48 de Lisboa, antes da execução da sonda autenticada. O Pages foi atualizado para o frontend de `ab95284` apenas no preview `controlled`, deployment `acb8cc25`. Após o deploy, a raiz, o alias e o endereço com hash exigiram Cloudflare Access para HTML, JavaScript e API. A branch de produção continua sem deploy. O Worker otimizado foi carregado para a medição autenticada e a consulta direta ao agregado pré-calculado de 1 501 vagas devolveu uma leitura, zero escritas e 0,210 ms de SQL. [Orçamento e consumos D1](FREE_TIER_VALIDATION.md#retoma-do-preview-em-ab95284)

A sonda no Firefox autenticado confirmou 12 respostas HTTP 200 por rota, 48 no total, com `Cache-Control: private, no-store`. O Worker reportou zero erros e a sonda não encontrou Error 1102. As leituras D1 foram agrupadas pelos segundos de cada fase, com zero escritas. O tempo de arranque do isolate foi medido à parte, com um máximo de 88,893 ms. A CPU de execução da paginação atingiu 15,719 ms sem arranque de isolate nessa fase.

| Rota                              | CPU do Worker p50 / p95 / p99 / máx. (ms) | Latência HTTP p50 / p95 / p99 / máx. (ms) | Linhas D1 lidas em 12 pedidos |
| --------------------------------- | ----------------------------------------: | ----------------------------------------: | ----------------------------: |
| `/api/catalog`                    |             1,400 / 6,241 / 6,241 / 6,241 |                     196 / 598 / 598 / 598 |                            12 |
| `/api/jobs`, 200 compactas        |          5,829 / 15,719 / 15,719 / 15,719 |                     424 / 778 / 778 / 778 |                        11 724 |
| `/api/sources`                    |             1,823 / 3,728 / 3,728 / 3,728 |                     178 / 256 / 256 / 256 |                        74 592 |
| `/api/temporary`, fonte desligada |             0,644 / 1,019 / 1,019 / 1,019 |                      94 / 233 / 233 / 233 |                             0 |

O agregado usa uma leitura por pedido. `/api/sources` representa 86,4% das leituras observadas e executa `countBySource` a cada pedido frio, além de consultar o estado das fontes. O piloto mede o caminho privado sem cache pública, com 12 observações por rota. **NO-GO para certificar sustentabilidade no Free.** A paginação excedeu a referência de 10 ms de CPU e a reserva diária depende do custo de `/api/sources`, das alterações recorrentes e da cache em condições de produção. [Limites Workers](https://developers.cloudflare.com/workers/platform/limits/)

### Correção final de desempenho · validação local

Mesmo catálogo sintético antes e depois, com vagas nacionais e internacionais, referências múltiplas e vagas encerradas. Leituras D1 medidas em workerd local. Os p95 abaixo são latências HTTP locais, separadas da CPU medida na Cloudflare no ensaio anterior.

|  Vagas | `/api/sources` leituras antes → depois | Primeira página leituras 200 → 75 | p95 HTTP primeira página antes → depois | p95 HTTP continuação 500 → 150 |
| -----: | -------------------------------------: | --------------------------------: | --------------------------------------: | -----------------------------: |
|  1 500 |                             6 212 → 14 |                         974 → 463 |                          9,76 → 5,36 ms |                16,32 → 6,62 ms |
| 10 000 |                            41 382 → 14 |                       1 414 → 903 |                         19,02 → 6,98 ms |                15,72 → 7,31 ms |
| 15 000 |                            62 070 → 14 |                       1 414 → 903 |                         10,55 → 6,50 ms |               16,73 → 10,72 ms |

A amostra fria usa 25 pedidos por rota. O plano SQL de `/api/jobs` já usa os índices de ordenação geográfica, referências e expiração. No perfil SQLite local com 10 000 vagas, a primeira página de 200 gastava, no p50, 2,055 ms em SQL, 0,700 ms no mapeamento e 0,360 ms na serialização. O Worker passou a selecionar apenas as colunas consumidas e a evitar a segunda cópia do anúncio. O cliente pede 75 vagas na primeira página e 150 nas seguintes. Os limites da API continuam disponíveis. O percurso de 15 000 vagas confirmou todos os IDs, com 101 pedidos e 62 429 leituras, versus 31 pedidos e 61 974 leituras antes. No catálogo de 1 500 vagas, a primeira resposta caiu de 137 404 para 51 778 bytes, com uma diferença de menos de 0,2% nos bytes do percurso completo.

A migração `0009` publica contagens por fonte na mesma transação do catálogo e modifica apenas os vínculos afetados. A leitura faz o ajuste de expiração desde o último snapshot enquanto a sincronização seguinte estiver pendente. Bons Empregos permanece volátil. Os testes cobrem contagem distinta, deduplicação, expiração, retirada e rollback. A mesma página de 25 anúncios manteve 376 leituras e zero escritas em workerd. Com alterações, uma página nova passou de 157 550 / 303 para 157 819 / 403 (leituras / escritas). Uma edição passou de 157 748 / 6 para 157 771 / 8. São custos da persistência e publicação num catálogo de 10 000, excluindo chamadas de origem, estado e verificação.

O teste de cache de produção em workerd reproduziu um 503 num acerto, causado pelos cabeçalhos imutáveis da resposta guardada. A correção preserva CORS e os cabeçalhos de segurança. As páginas compactas e `/api/sources` fizeram zero leituras D1 em acertos e voltaram a consultar a base após 30 segundos. `/api/catalog` e `/api/temporary` mantêm `no-store`. [Projeção e ensaio final](FREE_TIER_VALIDATION.md#ensaio-remoto-final-proposto)

## Ensaio privado final do perímetro de publicação

4 de dezembro de 2026, 00h00–00h11 UTC. A conta Free começou o dia com 5 000 000 leituras e 100 000 escritas D1 disponíveis. No ambiente privado existente foram aplicadas as migrações 0008–0011, publicados o Worker fetch-only e o preview da candidata, e confirmadas 1 500 ofertas sintéticas. Nenhum anúncio real foi introduzido. O Pages de produção permaneceu sem deployment.

O Firefox com Access Owner Only concluiu 55 GET. As respostas usaram `private, no-store`. O catálogo respondeu com o 404 esperado para totais fora do perímetro. O modo de descarga integral respondeu com 400. A primeira página trouxe 75 ofertas, a continuação trouxe 150 sem IDs repetidos, a pesquisa devolveu apenas vagas coincidentes, Fontes mostrou apenas o OkEmprego sintético e a rota temporária devolveu uma lista vazia com a fonte desativada. Houve zero erros Worker e nenhum Error 1102.

| Rota                               | GET | CPU p50 / p95 / p99 / máx. (ms) | HTTP p50 / máx. (ms) | Leituras D1                     |
| ---------------------------------- | --: | ------------------------------- | -------------------- | ------------------------------- |
| `/api/catalog` · 404 esperado      |   9 | 0,588 / 2,597 / 2,597 / 2,597   | 60 / 151             | Sem consultas registadas        |
| `/api/jobs` · primeira página      |   9 | 2,628 / 9,554 / 9,554 / 9,554   | 181 / 529            | 4 131 em 9 consultas            |
| `/api/sources`                     |   9 | 0,959 / 1,779 / 1,779 / 1,779   | 139 / 192            | 90 em 18 consultas              |
| `/api/jobs` · continuação          |   9 | 2,998 / 4,254 / 4,254 / 4,254   | 207 / 256            | 3 636 em 4 consultas atribuídas |
| `/api/jobs` · pesquisa             |   9 | 1,958 / 2,361 / 2,361 / 2,361   | 170 / 227            | 1 614 em 3 consultas atribuídas |
| `/api/temporary` · fonte desligada |   9 | 0,444 / 0,722 / 0,722 / 0,722   | 63 / 95              | Sem consultas registadas        |
| `/api/jobs` · descarga recusada    |   1 | 1,033 / 1,033 / 1,033 / 1,033   | 76 / 76              | Sem consultas registadas        |

As séries por rota de continuação e pesquisa tiveram atribuição parcial na telemetria D1. As médias nos pedidos atribuídos foram 909 e 538 leituras, respetivamente. A diferença agregada até antes do delta foi de 20 247 leituras, incluindo uma consulta de verificação do D1 com 3 003 leituras. Restam 17 244 atribuíveis aos GET, valor consistente com 4 131 + 90 + 9 × 909 + 9 × 538. Os GET visíveis na telemetria realizaram zero escritas. O máximo de CPU ficou 0,446 ms abaixo do limite de 10 ms nesta amostra e acima da meta de p99 inferior a 7 ms.

O staging do delta fez 150 escritas. A publicação do delta de cerca de 5% mais uma retirada fez 53 036 leituras e 325 escritas. A retirada foi confirmada e o staging terminou vazio. Às 00h11 UTC, foi reposta a versão anterior do Worker, o D1 regressou aos dois registos iniciais via Time Travel, e os ficheiros do preview anterior foram reenviados ao mesmo ramo protegido. A raiz, o alias e o hash do preview voltaram a desafiar Access. Worker direto e cron permaneceram desligados. [Rollback Pages](https://developers.cloudflare.com/pages/configuration/rollbacks/) · [Plano Free e projeção](FREE_TIER_VALIDATION.md#capacidade-do-perímetro-de-publicação)

Às 00h13m15s UTC, o agregado diário consolidou **137 996 leituras e 32 478 escritas D1**, incluindo as operações administrativas da janela. Restaram **4 862 004 leituras e 67 522 escritas**. O plano confirmou Teams Free a 0 USD, sem novos serviços. Reservando 20 000 escritas, continuam disponíveis 47 522 para uma eventual operação autorizada no mesmo dia. Este saldo comporta a transação final de 32 908 escritas observada no bootstrap local de 10 000 vagas, mas o conjunto de tranches continua a exigir várias janelas UTC. A importação de produção não foi iniciada.

## Margem de CPU para 200 utilizadores

O caminho público de `/api/jobs` passou a obter uma única referência canónica ativa e autorizada na consulta paginada. Antes, a consulta verificava atividade separadamente, voltava a procurar a referência autorizada e agregava e descodificava todas as referências da vaga. A chave AES-GCM derivada do segredo do cursor é reutilizada durante a vida do isolate após a primeira derivação. Os cursores continuam autenticados, vinculados à pesquisa e com a mesma expiração. O payload da primeira página mediu os mesmos 53 587 bytes.

| Catálogo local | D1/primeira página | CPU média do processo workerd por primeira página, antes → depois | HTTP p95 local, antes → depois |
| -------------- | ------------------ | ----------------------------------------------------------------- | ------------------------------ |
| 10 000 vagas   | 457 → 305          | 3,33–3,63 → 3,13–3,33 ms                                          | 5,51–6,10 → 5,33–6,01 ms       |
| 15 000 vagas   | 457 → 305          | 3,38–3,67 → 3,17–3,42 ms                                          | 5,63–6,17 → 5,65–5,69 ms       |

Foram usados dois blocos de 240 GET de 75 vagas por configuração e volume, após aquecimento. A CPU vem da diferença de tempo total do processo Linux do runtime local, dividida pelos pedidos. Inclui trabalho do D1 local e do runtime. A cauda da latência HTTP local variou entre blocos. Estes resultados não representam o p99 de CPU da Cloudflare. A projeção, compactação e serialização de 75 entradas numa microsonda Node consumiram cerca de 0,086 ms de CPU. A variante de serialização medida ficou em 0,085 ms, sem ganho material.

Percorrer 225 vagas com a candidata custou 2 pedidos e 912 leituras em Explorar, ou 2 pedidos e 1 229 leituras em pesquisa. Páginas de 50/100 para a mesma cobertura exigiram 3 pedidos, 923 leituras em Explorar e 1 363–1 364 em pesquisa. O pedido isolado de 50 vagas baixou de 305 para 205 leituras e a CPU média local para 2,79 ms. Mantiveram-se as páginas 75/150 para evitar pedidos e leituras adicionais na mesma sessão até medir a diferença de CPU remota. [Plano de ensaio representativo](FINAL_RELEASE_RUNBOOK.md#ensaio-de-margem-de-cpu-em-10000-vagas)

## Piloto da versão otimizada para o arranque

Em 4 de dezembro de 2026, o Firefox autenticado concluiu **59 GET** com **1 500 vagas sintéticas**, sem falhas funcionais. A Cloudflare registou **11,371 ms de CPU** no primeiro bloco de 75 vagas (p99 observado e máximo), com inicialização registada nesse bloco. A segunda série de 75 atingiu 2,459 ms. A série de 50 atingiu 2,402 ms depois do primeiro bloco. A sequência confirma a melhoria em pedidos aquecidos e deixa por medir a primeira invocação com 50 vagas. Os 11,371 ms são CPU da invocação. A métrica separada de inicialização não foi somada a esse valor. A cache permaneceu privada, a descarga integral foi recusada e a paginação manteve a identidade das vagas. A margem de arranque da configuração atual continua insuficientemente demonstrada.

### Primeira invocação com 50 vagas

Em 4 de dezembro de 2026, um ensaio privado isolou a primeira invocação do Worker com 128 vagas sintéticas. Os quatro GET autenticados passaram: página de 50, continuação de 78 sem duplicados, pesquisa e nova página de 50. O primeiro GET mediu **11,443 ms de CPU**, com inicialização registada separadamente. A continuação mediu 7,529 ms e a pesquisa 3,299 ms. Como a primeira invocação excedeu 10 ms, a alteração para 50 vagas não foi adotada. A amostra confirma o caso medido e não caracteriza uma distribuição de CPU.

O saldo prévio confirmado era 4 723 396 leituras e 35 044 escritas D1. Após o ensaio, a leitura do painel mostrou 4 717 372 leituras e 32 169 escritas disponíveis. O comando de rollback do Wrangler devolveu um erro de transporte. A verificação independente confirmou a versão anterior a 100% do tráfego, os dois registos iniciais no D1 e o desafio Access na raiz, no alias e no hash do preview. A produção permaneceu sem deployment.

### Comparação local dos routers

Com 128 vagas sintéticas e uma primeira página de 75, foram comparados quatro percursos em workerd local, com doze isolates distintos por percurso. A instrumentação complementar em Node usou módulos novos e D1 local. Os tempos por etapa são duração local, incluindo espera quando a operação é assíncrona.

| Router no percurso local | Mediana de encaminhamento (Node) | Mediana HTTP de `/api/jobs` (workerd) | Leituras D1 |
| ------------------------ | -------------------------------: | ------------------------------------: | ----------: |
| SmartRouter, GET direto  |                         1,064 ms |                              9,875 ms |         305 |
| SmartRouter, após health |                         0,002 ms |                              7,642 ms |         305 |
| TrieRouter, GET direto   |                         0,185 ms |                              9,262 ms |         305 |
| TrieRouter, após health  |                         0,089 ms |                              7,567 ms |         305 |

Nos GET diretos, as medianas instrumentadas de validação foram 1,485/1,418 ms, de obtenção da primeira chave AES-GCM 0,341/0,295 ms e de espera pelo D1 6,790/6,498 ms, SmartRouter/TrieRouter. A duração D1 inclui RPC e não é CPU Worker. Os resultados sustentam trocar o router e manter as restantes etapas. A latência local e a diferença no encaminhamento não garantem o CPU medido pela Cloudflare.

### Validação remota do TrieRouter

Em 4 de dezembro de 2026, o piloto privado executou quatro GET autenticados com 128 vagas sintéticas. Passaram a lista de 75, continuação de 53 sem duplicados, pesquisa e repetição da primeira página, com cache privada e zero erros 1102. A CPU por pedido foi, pela ordem, **15,548 ms**, **4,488 ms**, **2,308 ms** e **1,965 ms**. A Cloudflare registou 89,920 ms de CPU de inicialização em separado na primeira fase. A invocação fria ultrapassou o critério de 10 ms. Uma observação por percurso demonstra este caso e não determina a distribuição nem a diferença causal face ao ensaio SmartRouter.

Os GET consumiram 945 leituras e zero escritas D1. A operação completa, incluindo o restauro, consumiu 6 969 leituras e 2 875 escritas. O saldo final observado foi 4 709 554 leituras e 29 294 escritas. Foram repostos o Worker e o D1 iniciais e confirmada a proteção Access. Sem alterações em Pages de produção. O `npm audit` reportou zero vulnerabilidades.

### Isolamento local após o piloto TrieRouter

Usaram-se 128 vagas sintéticas. A medição por etapa usa o CPU da thread Node em módulos novos, com doze observações por percurso. A resolução prática foi cerca de 1 ms nas etapas curtas. A espera de D1 e o limitador local também foram medidos em workerd/Miniflare. São métricas distintas e não se somam para obter o CPU Cloudflare.

| Etapa                        | Resultado local para a primeira página de 75                                                                                                                                                                                                                                                    |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Validação da consulta        | Mediana de cerca de 2 ms de CPU da thread, tanto na descoberta como na pesquisa. Inclui os parâmetros e os filtros.                                                                                                                                                                             |
| Primeira derivação AES-GCM   | Microsonda isolada com segredo diferente em cada operação: 0,052–0,054 ms de CPU total por operação, face a 0,001–0,004 ms com chave reutilizada. Mede a operação após aquecer o runtime. A primeira utilização num isolate Cloudflare continua por atribuir.                                   |
| Middleware e rate limiting   | O trecho de middleware instrumentado ficou na resolução de cerca de 1 ms. Acrescentar o binding emulado elevou a mediana HTTP local de 9,890 para 10,237 ms. A chamada isolada do host ao emulador teve mediana de 1,467 ms incluindo RPC. Nenhum destes tempos mede CPU do binding Cloudflare. |
| D1                           | 305 linhas lidas na descoberta e 78 na pesquisa sintética. Medianas de espera de 6,707 e 6,261 ms, com mediana SQL reportada de cerca de 1 e 0 ms, respetivamente.                                                                                                                              |
| Transformação e serialização | A conversão das linhas, projeção, compactação e criação da resposta ficaram nos intervalos curtos da medição. A microsonda anterior de projeção, compactação e JSON deu 0,086 ms para 75 entradas.                                                                                              |

O ganho local de encaminhamento do TrieRouter manteve-se como evidência de baixo custo da alteração, mas o piloto ultrapassou o limite e as amostras frias de versões diferentes não permitem atribuir uma diferença causal. A recomendação para a próxima candidata é retomar o SmartRouter já usado na referência e manter a paginação 75/150.

Como avaliação estrutural, só adiar o import de `getSources` no bundle piloto aumentou o bundle esbuild local de 912 097 para 994 920 bytes e a mediana de inicialização em Node de 32,83 para 33,98 ms. No entrypoint de produção, com imports estáticos da ingestão e do Durable Object, o resultado também não melhorou. O protótipo ficou isolado. Uma separação útil teria de cortar as dependências transitivas do caminho de leitura, mantendo o mesmo Worker, D1 e contrato. Medir a redução real de inicialização e o perfil do primeiro pedido antes de integrar essa alteração. A evidência atual não demonstra margem para publicar nem justifica mover a serialização, enfraquecer controlos ou aumentar as leituras D1.

### Atribuição da CPU e viabilidade da separação de leitura

A sonda GraphQL filtrou separadamente por nome do script do catálogo em `workersInvocationsAdaptive` e pelo script do gateway em `pagesFunctionsInvocationsAdaptiveGroups`. Na primeira invocação com TrieRouter, a CPU foi **15,548 ms no Worker privado** e **1,078 ms no gateway Pages**. Os 89,920 ms de inicialização são uma métrica separada do Worker. Na sonda a frio de 50 vagas com SmartRouter, a separação foi 11,443 ms no Worker e 0,864 ms no gateway. São amostras de pedidos individuais com tamanhos diferentes.

O SmartRouter foi reposto, mantendo 75/150. Na comparação local anterior com o mesmo lote e caminho, ambos liam 305 linhas e produziam os mesmos IDs. O TrieRouter poupou tempo de encaminhamento local, mas nenhum router demonstrou a margem necessária nos ensaios frios remotos.

A análise dos dois bundles de produção com as mesmas opções esbuild encontrou 934 283 bytes na referência TrieRouter e 934 608 bytes com SmartRouter e a minimização Jobicy. Os módulos diretamente classificados como ingestão/adaptadores representaram cerca de **41 kB (4,4%)**. O Zod manteve 751 kB nos dois bundles, incluindo validações usadas no caminho público. Estes bytes são uma análise estática e não uma estimativa de CPU. Adiar apenas `getSources` já tinha aumentado o bundle e a mediana de arranque local. A separação é tecnicamente possível no mesmo Worker, mas a evidência não sustenta uma melhoria significativa no CPU do primeiro pedido. Não avançou uma prova de conceito nem uma alteração de arquitetura.
