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
