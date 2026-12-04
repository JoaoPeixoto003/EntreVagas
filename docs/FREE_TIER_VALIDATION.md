# Plano gratuito · Sprint 5

Verificação oficial em 1 de dezembro de 2026. O custo local e de recursos criados neste sprint foi **0 €**. A arquitetura proposta aponta a 0 € com limites gratuitos verificados, a confirmar na conta autorizada.

| Serviço | Limite relevante no plano gratuito                                                                                                                                              |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Workers | 100 000 pedidos HTTP por dia, 10 ms de CPU por HTTP e Cron, 128 MB de memória, 50 subpedidos por pedido e 5 gatilhos Cron por conta.                                            |
| D1      | 5 milhões de linhas lidas e 100 mil escritas por dia, 500 MB por base, 5 GB por conta e 50 queries por invocação. Escritas de índices contam na quota.                          |
| Pages   | 500 builds por mês, uma build concorrente por conta e 20 minutos por build.                                                                                                     |
| Actions | Runners standard gratuitos para repositórios públicos. Em repositório privado, consumo sujeito à quota do plano, com orçamento pago desativado ou execução local até aprovação. |

[Workers](https://developers.cloudflare.com/workers/platform/limits/) · [Limites D1](https://developers.cloudflare.com/d1/platform/limits/) · [Métricas D1](https://developers.cloudflare.com/d1/platform/pricing/) · [Pages](https://developers.cloudflare.com/pages/platform/limits/) · [GitHub Actions](https://docs.github.com/en/actions/concepts/billing-and-usage)

## Projeção

Duas sessões diárias por utilizador. Por sessão: 20 páginas de índice, retirada e feed temporário, mais margem para detalhe ou estatística, total aproximado de 23 pedidos. Assume-se 30 mil linhas lidas num percurso frio do índice e uma margem para detalhe ou métricas de cerca de 8 mil linhas em média por sessão. O cenário com 80% de acertos é uma hipótese de indexação e métricas servidas em cache, sem dispensar validação do tráfego e origem geográfica. As leituras de remoções têm baixo volume esperado e não são guardadas na cache de borda.

| Utilizadores por dia | Pedidos Worker sem cache no navegador | Leituras D1 frias | D1 a 80% de acertos |
| -------------------: | ------------------------------------: | ----------------: | ------------------: |
|                   10 |                                   460 |            0,76 M |             0,152 M |
|                  100 |                                 4 600 |            7,60 M |              1,52 M |
|                  500 |                                23 000 |           38,00 M |              7,60 M |
|                1 000 |                                46 000 |           76,00 M |             15,20 M |
|                5 000 |                               230 000 |          380,00 M |             76,00 M |

Neste modelo, o D1 atinge o limite por volta de 65 utilizadores/dia sem cache e de 328/dia a 80%. Os 5 mil utilizadores também excedem a quota HTTP sem redução dos pedidos que chegam ao Worker. A estimativa anterior para uma primeira carga de dimensão semelhante foi de ~87 mil linhas escritas, com margem limitada nesse dia. Controlar a primeira carga e medir escritas dos snapshots posteriores antes de ativar atualização automática. A cache Worker da configuração de produção serve cada localização durante 30 segundos. A sua eficácia, quotas partilhadas e latência remota com volume representativo permanecem por validar.

## Comportamento de falha

- Um snapshot incompleto aborta e conserva o anterior. Repetir só após diagnóstico e verificar o digest publicado. O ensaio local confirmou recuperação de uma cópia descartável.
- Fonte temporária indisponível, timeout, cache perdida ou expirada deixa o catálogo parcial. Mantém-se o espaço pessoal e a API continua a proteger a retenção.
- A indisponibilidade de D1 devolve uma resposta pública genérica HTTP 503. A interface indica indisponibilidade ou parcialidade e permite nova tentativa.
- Um Cron falhado conserva o último catálogo autorizado e a página Fontes indica falha ou desatualização. Suspender escalada de tráfego quando o orçamento diário ou a frescura não forem cumpridos. A quota gratuita falha até à reposição aplicável. Nenhum mecanismo promove automaticamente recursos para um plano pago.

No ensaio controlado, medir CPU HTTP e Cron, leituras e escritas D1, taxa de acerto, margem da conta, tentativas por fonte, tempos e `Retry-After`. Usar tráfego pequeno e só contra recursos dedicados. [Runbook](DEPLOYMENT_RUNBOOK.md) · [Medições locais](PERFORMANCE_REPORT.md)

## Benchmark de capacidade · dezembro de 2026

A medição de CPU agregada anterior refere-se ao piloto funcional de dois registos sintéticos. A janela de benchmark remoto foi autorizada a 2 de dezembro de 2026, das 19h14m09s às 21h14m09s, hora de Lisboa. A meta é p99 inferior a 8 ms em cada rota principal, sem Error 1102 e com margem de quota observada. Tempos de parede em Node/SQLite ou workerd local não substituem a CPU do Cloudflare. [Resultados do benchmark](PERFORMANCE_REPORT.md#capacidade-do-worker--2-de-dezembro-de-2026)

### Procedimento da janela remota

Este foi o plano inicial. A sonda HTTP de 425 pedidos foi cancelada após medir o custo do agregado. Qualquer repetição futura deve usar uma amostra menor, reservar primeiro o orçamento de publicação das estatísticas e preservar margem para o restauro.

1. Reutilizar apenas o Pages protegido, o Worker privado e o D1 dedicado do EntreVagas. Confirmar política Owner Only, ligação privada, conta Free, fontes desligadas e data de fim. Recolher consumo de referência da conta e bookmark para restauro. Qualquer carga, benchmark ou restauro remoto exige autorização da janela.
2. Começar com 10 000 vagas sintéticas. A carga local com índices consumiu 90 389 escritas. Só arrancar com pelo menos 95 000 escritas D1 disponíveis. Guardar cada tranche com as vagas e as suas referências no mesmo lote. Medir a primeira tranche e usar o orçamento restante antes de continuar. Os dois registos anteriores do piloto podem ficar na base. Nesse caso a contagem ativa esperada é 10 001, incluindo `ensaio2`. Interromper perante divergência relevante de escrita, falta de margem ou qualquer risco de exposição. Manter as cargas de escala maior em tranches autorizadas, em dias distintos, respeitando a quota UTC. Contabilizar também o armazenamento e consultas concorrentes da conta.
3. A proposta inicial de até 450 GET foi cancelada. Usar apenas o [ensaio final proposto](#ensaio-remoto-final-proposto) para a candidata atual.
4. Consultar `pagesFunctionsInvocationsAdaptiveGroups` e `workersInvocationsAdaptive` por fase, com `cpuTimeP50`, `cpuTimeP95`, `cpuTimeP99`, invocações e erros. Consultar `d1AnalyticsAdaptiveGroups` e medir o delta de leituras e escritas. Investigar status de recursos excedidos e separar CPU, memória ou quota antes de atribuir Error 1102. Usar logs em tempo real só na janela se for possível obter CPU por invocação, sem persistir URLs com query, cabeçalhos, tokens ou corpos. Calcular o máximo da amostra observada. Se os eventos forem amostrados ou não trouxerem CPU individual, indicar máximo indisponível. O máximo de latência na sonda do navegador é independente da CPU. [Métricas Workers](https://developers.cloudflare.com/workers/observability/metrics-and-analytics/) · [Logs em tempo real](https://developers.cloudflare.com/workers/observability/logs/real-time-logs/)
5. Parar ao primeiro HTTP inesperado, Error 1102, risco de quota ou falha da política Access. Não realizar teste de saturação. Restaurar o D1 dedicado a partir do bookmark inicial, verificar os IDs sintéticos originais e fechar a sessão de ensaio. Manter a raiz e a reserva sem deploy e o catálogo real fechado.

O percurso completo de catálogo seria de 21, 31 e 101 páginas para, respetivamente, 10 000, 15 000 e 50 000 vagas, com 200 itens na primeira página e até 500 nas seguintes. É uma projeção de pedidos, condicionada à permanência do catálogo ativo. A sonda mede a API autenticada. O cliente normal usa `credentials: "omit"`. Antes de extrapolar tráfego da interface no preview protegido, validar separadamente como o transporte do cliente se comporta com o login Access.

### Escritas e armazenamento medidos localmente

| Vagas ativas | Linhas escritas na carga do D1 emulado | Base após a carga |
| -----------: | -------------------------------------: | ----------------: |
|       10 000 |                                 90 389 |      17 154 048 B |
|       15 000 |                                135 582 |      25 726 976 B |
|       50 000 |                                451 926 |      85 663 744 B |

Os valores incluem índices, 2% encerradas e múltiplas referências. Os contadores são do D1 emulado, não da conta remota. Os volumes de 15 000 e 50 000 ultrapassam, por projeção, as 100 000 escritas diárias se carregados de uma vez. Separar carga incremental em dias com quota confirmada. Na janela remota foram escolhidas 9 000 vagas adicionais para preservar margem de escritas. O custo incremental do ensaio local foi 0 €.

### Pré-verificação e carga remota

Na conta dedicada, a Cloudflare reportou apenas Teams Free a 0 USD, 10 linhas D1 lidas, zero escritas e 15 invocações Pages e 4 Worker nas respetivas séries do dia UTC. A reserva de escrituras começou com as 100 000 disponíveis. Para 9 000 vagas, a projeção inicial foi de cerca de 81 400 escritas. A primeira tranche, de 1 000 vagas, mediu 9 044 escritas. As cinco tranches consumiram 81 351 escritas no total, com margem nominal de 18 649 antes do limite diário. O processo guardou o bookmark inicial e não planeou novas escritas para os GET ou para a verificação de estado. O restauro por Time Travel recompõe o estado da base a partir desse bookmark.

A verificação de carga confirmou 9 182 registos sintéticos, dos quais 9 001 ativos, zero externos e 15 491 072 bytes. Inclui os dois registos pré-existentes. A raiz e a reserva continuam sem deploy. O preview manteve Fail closed, ligação ao Worker privado e Access.

Às 19h36, antes de aplicar a migração de estatísticas, estavam disponíveis 4 927 926 leituras e 18 649 escritas D1. A publicação inicial com 10 000 vagas em workerd consumiu 122 867 leituras e 2 404 escritas. Estes valores locais serviram de referência para limitar a operação remota à migração, a uma leitura do agregado e ao restauro. As escritas dependem do número de empresas e da carga inicial. O restauro recupera dados e esquema. O consumo de quota é contabilizado à parte.

A consulta remota passou de 62 880 para 1 leitura para as mesmas 9 001 vagas, com zero escritas por leitura. O D1 foi restaurado às 19h36, dentro da janela. Foram confirmados os dois registos iniciais, `okemprego--ensaio1` e `okemprego--ensaio2`, e o redirecionamento para Cloudflare Access na raiz, no alias e no endereço do deployment. O Worker permaneceu na versão anterior, sem novo deployment. O processo local de restauro terminou e a janela decorreu no plano Free, sem serviços pagos. [Resultados e limites da medição](PERFORMANCE_REPORT.md#estatísticas-pré-calculadas)

Às 19h40, a Cloudflare reportou um total diário de 182 928 leituras e 83 775 escritas D1. Restavam **4 817 072 leituras e 16 225 escritas**. O delta desde a pré-verificação inclui migração, consulta e operações administrativas de restauro e confirmação. É consumo combinado da operação, sem distribuição por instrução. Os totais mantiveram-se em 15 invocações Pages e 4 Worker, com zero erros reportados. A configuração confirmou Worker privado, previews diretos desativados e zero Cron.

## Validação final combinada · 3 de dezembro de 2026

O preflight da conta dedicada reportou 5 000 000 leituras D1, 100 000 escritas e 99 992 pedidos disponíveis, com Teams Free a 0 USD. O orçamento do ensaio limitou a operação a 400 000 leituras, 80 000 escritas e 48 GET autenticados. A migração `0008` foi aplicada ao D1 do piloto e a importação de 8 160 registos sintéticos reportou 139 755 leituras, 74 718 escritas e 13 897 728 bytes. O agregado pré-calculado devolveu 8 001 vagas ativas em 0,144 ms de SQL, com uma leitura e zero escritas. O custo de importação foi medido pelo D1 na operação, distinto dos totais diários do painel. [Medições de desempenho](PERFORMANCE_REPORT.md#ensaio-remoto-final)

A projeção mantém quatro tentativas diárias de snapshot OkEmprego, até seis ciclos Jobicy e até seis ITJobs. Jooble de diagnóstico consome zero D1. Bons Empregos continua desligado e os possíveis 48 refreshes diários ficam fora do cálculo. Uma publicação com alterações leu até 127 577 linhas no workerd local. Como cenário de pressão, 18 publicações diárias a esse custo representariam 2,30 milhões de leituras. Com uma reserva de 20% das 5 milhões disponíveis e o modelo de duas sessões frias de 38 mil leituras cada, sobraria orçamento para cerca de 22 utilizadores/dia. Com 80% de acertos nas leituras modeladas seriam cerca de 111 utilizadores/dia. São projeções parciais. Deduzir também staging e reconciliação de snapshots OkEmprego, verificações de estado, remoções e os custos de Bons antes de calcular a capacidade operacional.

A carga única correspondeu a 74,7% da quota diária de escritas. A reposição por Time Travel recupera o estado da base. A utilização diária de quota é contabilizada separadamente. [Workers Free](https://developers.cloudflare.com/workers/platform/limits/) · [D1 Free](https://developers.cloudflare.com/d1/platform/pricing/) · [Política das fontes](SOURCE_COMPLIANCE.md)

### Retoma do preview em ab95284

Às 18h32 de Lisboa, a conta dedicada reportou 4 860 202 leituras e 25 260 escritas D1 disponíveis, com 18 pedidos Pages e zero invocações do Worker do piloto. Reduziu-se a amostra para 1 500 vagas sintéticas novas, além dos dois registos iniciais, para manter margem para reposição. O D1 confirmou 1 501 vagas ativas e uma leitura na consulta direta às estatísticas. A carga reportou 28 187 leituras e 15 968 escritas, 968 acima da estimativa de 15 000. Ficaram cerca de 9 270 escritas de margem, antes das restantes operações administrativas. Esta amostra permite medir as rotas privadas. A extrapolação para o catálogo completo e para o tráfego com cache de produção continua separada.

A sonda autenticada consumiu 86 328 leituras D1 e zero escritas em 48 invocações do Worker. Depois do rollback, às 18h49, a Cloudflare reportou 254 067 leituras e 90 730 escritas no dia UTC, com margem de 4 745 933 leituras e 9 270 escritas. O Time Travel confirmou os dois registos iniciais, o Worker regressou à versão anterior e o frontend atualizado ficou no preview protegido. A raiz e o preview continuam protegidos pelo Access, com Worker privado, sem Cron e sem contratação de serviços. A taxa de acertos em produção e os custos de um dia completo de sincronização combinada continuam por medir. [Resultados por rota](PERFORMANCE_REPORT.md#retoma-em-ab95284)

### Orçamento projetado após a correção

Com 10 000 vagas o percurso frio completo mediu 41 820 leituras e 68 pedidos. Para duas sessões diárias por pessoa, acrescentam-se a cada uma pedidos de fontes, estatísticas, retiradas e temporárias, totalizando cerca de 144 pedidos por dia. Se os seis ciclos Jobicy e os seis ITJobs publicarem sempre uma página de 25 novas vagas semelhante à medição local, a persistência representa 1,89 milhões de leituras e 4 836 escritas por dia. Se essas páginas estiverem inalteradas, o mesmo exercício representa 4 512 leituras e zero escritas de persistência.

Reservando 20% das quotas diárias, o cenário com alterações dá um teto ilustrativo de cerca de 25 utilizadores/dia sem cache ou 125 com 80% de acertos nas leituras cacheáveis. É um teto parcial. Deduzir mudanças em snapshots OkEmprego, staging, verificações, estado, retiradas, detalhes e eventual Bons antes de o usar como capacidade. Os acertos foram comprovados localmente e a taxa real de produção continua aberta. A migração e a primeira carga de catálogos grandes devem usar um orçamento separado da utilização diária. [Medições locais](PERFORMANCE_REPORT.md#correção-final-de-desempenho--validação-local)

### Ensaio remoto final proposto

1. Obter autorização para uma única janela. Confirmar conta Free, Access sobre raiz, alias e hash, Worker privado e ausência de Cron. Confirmar o D1 inicial sintético, guardar o bookmark e a versão do Worker. O saldo observado de 9 270 escritas é insuficiente.
2. Avançar apenas com pelo menos **40 000 escritas e 1 milhão de leituras D1 disponíveis**. Limites da operação de 28 000 escritas, 150 000 leituras e 60 GET autenticados. Carregar até 1 500 vagas sintéticas novas em tranches, aplicar `0009` antes do Worker e publicar as estatísticas. A carga mais publicação mediu 22 146 escritas locais. Verificar os contadores por tranche e reservar margem para o restauro. Manter cache pública desligada no piloto e fontes externas desativadas.
3. Executar [a sonda preparada](../scripts/benchmark-worker-browser.mjs) uma vez no Firefox autenticado. São 12 GET por fase em catálogo, primeira página de 75, fontes, continuação de 150 e compatibilidade de 200. Registar CPU p50/p95/p99/máximo, latência, Error 1102 e leituras e escritas D1 por fase. Parar ante erro, exposição, desvio de quota ou perda de proteção. Procurar CPU abaixo de 10 ms em todos os pedidos, com p99 abaixo de 7 ms como margem desejada.
4. Repor o Worker, restaurar o D1 a partir do bookmark e confirmar os registos originais e a proteção dos três endereços. Usar o piloto para evidência técnica. A abertura pública e a taxa de acertos em produção continuam decisões separadas.

### Paginação a pedido · cenário de 500 utilizadores

O cliente carrega uma página de cada vez. A Visão Geral usa uma página inicial. Favoritos usa o IndexedDB e consulta o detalhe individual quando aberto. O catálogo completo continua pesquisável pelo índice FTS5 de título, empresa e competências. As páginas de texto usam paginação por posição no índice, por âmbito geográfico. A ordenação na interface aplica-se às vagas carregadas. Consultas explícitas de texto e competências respondem com `private, no-store`. A cache de 30 segundos aplica-se às consultas padrão. Os filtros personalizados também respondem com `private, no-store`. A fonte temporária fica fora dessa cache.

| Percurso local, 10 000 vagas sintéticas                                                          | Pedidos à API | Leituras D1 frias |
| ------------------------------------------------------------------------------------------------ | ------------: | ----------------: |
| Explorar, segunda página, dois detalhes, temporárias desativadas e 25 retiradas                  |             6 |               960 |
| Pesquisa por «tecnologia», segunda página, dois detalhes, temporárias desativadas e 25 retiradas |             6 |             1 295 |
| Visão Geral antes de Explorar ou pesquisar                                                       |            +2 |              +309 |
| Primeira página sem pesquisa, antes de a introduzir em Explorar                                  |            +1 |              +309 |

A pesquisa por um termo raro leu 5 linhas. A primeira página de «vaga», presente em todo o catálogo sintético, leu 390 e a segunda leu 858. O índice é percorrido pela chave do cursor. A primeira implementação materializava todas as correspondências desse termo e consumia mais de 10 mil leituras por página. A filtragem por distrito usou o índice e leu 309 linhas na primeira página. O percurso normal antes da mudança descarregava 68 páginas e lia 41 820 linhas só nas vagas.

Com 500 utilizadores e duas sessões diárias por pessoa, o cenário conservador de Visão Geral, página inicial, duas páginas de pesquisa, dois detalhes, temporárias desativadas e 25 retiradas por sessão projeta 9 000 pedidos e 1 913 000 leituras diárias. A persistência de 12 páginas alteradas de 25 anúncios, seis por fonte entre Jobicy e ITJobs, projeta 1 894 728 leituras e 6 036 escritas. O total de 3 807 728 leituras deixa 192 272 para as operações ainda por medir, após reservar 20% das quotas. No percurso de navegação sem pesquisa e com Visão Geral, essa margem sobe para 836 272 leituras. Os valores assumem cache fria. Para sessões longas, acrescentar uma leitura da lista de retiradas a cada cinco minutos em primeiro plano ou quando o separador volta a ficar visível. O custo de alterações dos snapshots OkEmprego, verificações, checkpoints, retiradas novas e sincronização combinada em produção continua por validar.

A mesma página de anúncios inalterada usou 376 leituras e zero escritas. A carga única de 10 000 vagas e publicação excedeu 100 000 escritas locais com a migração `0010`, pelo que a carga inicial e as migrações têm de ser orçamentadas antes de qualquer ensaio remoto. A validação de CPU na Cloudflare, as quotas combinadas e as permissões de distribuição continuam critérios de lançamento.

### Perímetro atual e bootstrap OkEmprego

A preparação a partir de `552ce07` substitui a sonda de compatibilidade acima pela verificação do perímetro de publicação e inclui snapshots alterados. Em D1 local, a pré-carga faseada de 10 000 vagas reduziu a operação final de 198 081 para 32 908 escritas. A quota total diária deve incluir o delta, que mediu 385 787 leituras de publicação. [Comandos, limites e critérios atuais](FINAL_RELEASE_RUNBOOK.md#último-ensaio-privado)

### Capacidade do perímetro de publicação

Medição local do Worker com o perímetro ativo e D1 sintético de 10 000 vagas. Um percurso fez nove pedidos frios, leu 2 614 linhas e não escreveu. Incluiu uma resposta 404 deliberada para totais globais (zero leituras), duas primeiras páginas (457 leituras cada), duas páginas de pesquisa (538 e 1 145), dois detalhes (oito cada), temporárias desligadas (zero) e retirada (uma). A amostra de retirada estava vazia. Este cálculo assume duas sessões por utilizador, cache `no-store`, seis ciclos alterados de cada uma das fontes Jobicy e ITJobs e um delta OkEmprego de 5% com uma retirada. A estimativa de sincronização soma 1 894 728 leituras e 6 036 escritas de Jobicy e ITJobs, mais 385 787 leituras e 3 067 escritas do snapshot OkEmprego, incluindo staging. Bons Empregos não persiste ofertas em D1; a carga de memória, invocações e CPU da fonte não foi medida neste cenário.

| Utilizadores por dia | Pedidos HTTP de utilizadores | Leituras D1 projetadas | Escritas D1 projetadas | Margem face a 4 milhões de leituras |
| -------------------- | ---------------------------: | ---------------------: | ---------------------: | ----------------------------------: |
| 300                  |                        5 400 |              3 848 915 |                  9 103 |                             151 085 |
| 500                  |                        9 000 |              4 894 515 |                  9 103 |                            −894 515 |

A margem exclui novas retiradas, polling adicional, tráfego abusivo e crescimento da taxa de alterações. O cenário de 300 satisfaz a margem nominal de leituras se a carga se mantiver próxima da amostra; 500 não satisfaz a reserva de 20%. Estas projeções não substituem a validação remota de CPU.

O piloto remoto seguinte usou 1 500 vagas sintéticas. A primeira página mediu 459 leituras por pedido, muito perto das 457 da amostra local de 10 000 vagas. A CPU máxima e p99 nessa rota foram 9,554 ms na amostra remota. O delta remoto de 5% mais uma retirada usou 53 036 leituras e 475 escritas, incluindo staging. Estes valores corroboram o comportamento incremental. O limite de 500 utilizadores diários com a reserva proposta continua por demonstrar. [Resultados do ensaio](PERFORMANCE_REPORT.md#ensaio-privado-final-do-perímetro-de-publicação)

### Cenário inicial de 200 utilizadores

Com o caminho público otimizado, uma sessão equivalente faz **9 pedidos** e lê **1 856 linhas D1** com 10 000 ou 15 000 vagas sintéticas. A versão anterior lia 2 614 linhas. Para 200 utilizadores e duas sessões diárias por pessoa, o cenário soma 3 600 GET e 742 400 leituras de utilização diária. Acrescentando seis ciclos alterados de Jobicy e ITJobs e um delta OkEmprego de 5% com uma retirada, projeta **3 022 915 leituras e 9 103 escritas D1 por dia**. Sobram **977 085 leituras e 70 897 escritas** face aos tetos operacionais de 4 milhões e 80 mil. Os custos de novas retiradas, abuso, carga inicial e CPU de Bons Empregos são separados. As escritas da importação inicial devem ser planeadas em dias e tranches com saldo próprio.

A configuração de produção limita a API a 60 pedidos por minuto, por IP e localização Cloudflare, antes da consulta ao D1. A API recusa o excesso com 429 e `Retry-After`. O controlo operacional `CATALOG_PAUSED=true` devolve 503 sem consulta a D1, mantém health e impede crons de ingestão. Um erro de quota D1 também devolve 503, sem cache e com `Retry-After`. As ações e dados locais não exigem acesso ao catálogo. A limitação por IP não estabelece um teto global e as invocações recusadas podem contar para a quota Worker. [Limites e pausa operacional](FINAL_RELEASE_RUNBOOK.md#controlo-diário-e-margem-de-cpu)

### Alternativa de 50 vagas na primeira página

A comparação em D1 local com 10 000 vagas mantém a cobertura de utilização. Para ver 75 vagas seguidas em Explorar ou na Visão Geral, com primeira página de 50 e continuação de 150, o cliente faz dois pedidos. Para percorrer pelo menos 225 vagas na pesquisa, faz três. O cálculo inclui as vagas adicionais desses lotes, dois detalhes, estado das temporárias e retiradas.

| Primeira página / continuação | Pedidos por sessão | Leituras por sessão | Leituras projetadas para 200 utilizadores/dia | Margem face a 4 M |
| ----------------------------- | -----------------: | ------------------: | --------------------------------------------: | ----------------: |
| 75 / 150                      |                  9 |               1 856 |                                     3 022 915 |           977 085 |
| 50 / 150                      |                 12 |               3 696 |                                     3 758 915 |           241 085 |

A projeção mantém duas sessões por pessoa e os mesmos custos de sincronização, incluindo um delta OkEmprego de 5%. Com 50 vagas iniciais, dá **4 800 GET de utilizadores** e **9 103 escritas D1/dia** incluindo sincronizações. A margem de leituras é cerca de 6% do teto operacional, além da reserva de 20% das quotas nominais. Retiradas adicionais, tráfego abusivo e picos nas fontes precisam de acompanhamento.

### Impacto da migração 0012 na Beta

Medição local com Miniflare/D1, catálogos sintéticos de 10 000 e 15 000 vagas, referências OkEmprego, Jobicy e ITJobs e uma coorte ITJobs. O `/api/catalog` leu **39 linhas e escreveu zero** nos dois tamanhos. O percurso de referência de nove GET já incluía este endpoint com resposta 404 sem leituras. Com uma consulta ao total por sessão, passa de 1 856 para **1 895 leituras**, ou **758 000 leituras de utilização por dia** para 200 utilizadores e duas sessões por pessoa. Uma sessão sem Explorar pode consumir menos. Reentradas, expirações e catálogos com mais coortes podem consumir mais.

A comparação da republicação das estatísticas no mesmo estado, com e sem o trigger da migração, mediu **+120 146 leituras** a 10 000 vagas e **+180 209** a 15 000. Os agregados inalterados não acrescentaram escritas na amostra. Uma alteração de coortes pode acrescentar escritas. O custo de aplicar a migração e de carregar o catálogo inicial tem orçamento próprio.

| Vagas sintéticas | Republicações diárias no modelo anterior | Leituras projetadas/dia | Margem face a 4 M |
| ---------------: | ---------------------------------------: | ----------------------: | ----------------: |
|           10 000 |                                       13 |               4 600 413 |          −600 413 |
|           15 000 |                                       13 |               5 381 232 |        −1 381 232 |

Mantendo toda a reserva anterior para sincronizações e usando menos republicações, sete a 10 000 vagas projetam **3 879 537** leituras/dia e quatro a 15 000 projetam **3 759 351**. São simulações, não cadências aprovadas. Ambas ficam acima do aviso operacional de 3,5 M. Mantendo a reserva anterior, três republicações a 10 000 vagas ou duas a 15 000 projetam cerca de **3,40 M de leituras/dia**. Antes de adotar essa cadência, confirmar que preserva a frescura e as retiradas e medir o custo real por lote. As **9 103 escritas/dia** anteriores continuam como referência, acrescidas das coortes efetivamente alteradas. A cadência anterior, de 13 republicações, não cumpre o teto de 4 M. A CPU em Cloudflare da nova consulta continua por medir.
