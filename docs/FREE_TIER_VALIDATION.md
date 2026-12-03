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
3. No navegador autenticado, executar [a sonda de leitura](../scripts/benchmark-worker-browser.mjs) por fase. Fazer 20 health, 100 primeira página compacta, 100 página compacta seguinte com cursor, 100 índice de 500, 100 detalhes e até 5 agregados. Máximo de 450 GET, incluindo verificações. A sonda aguarda 750 ms entre pedidos, usa a mesma origem com a sessão Access e verifica `private, no-store`. Na chamada final da sonda, indicar o nome da rota e o número de repetições, e para `compact-next` passar o cursor da primeira página. Registar tempo inicial e final por rota. Evitar outros separadores do piloto e esperar pela agregação das métricas.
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
