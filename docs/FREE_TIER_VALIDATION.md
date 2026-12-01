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

Neste modelo, o D1 atinge o limite por volta de 65 utilizadores/dia sem cache e de 328/dia a 80%. Os 5 mil utilizadores também excedem a quota HTTP sem redução dos pedidos que chegam ao Worker. A estimativa anterior para uma primeira carga de dimensão semelhante foi de ~87 mil linhas escritas, com margem limitada nesse dia. Controlar a primeira carga e medir escritas dos snapshots posteriores antes de ativar atualização automática. A cache Worker serve cada localização durante 30 segundos. A sua eficácia, quotas partilhadas, CPU e latência remotas são **NOT RUN**.

## Comportamento de falha

- Um snapshot incompleto aborta e conserva o anterior. Repetir só após diagnóstico e verificar o digest publicado. O ensaio local confirmou recuperação de uma cópia descartável.
- Fonte temporária indisponível, timeout, cache perdida ou expirada deixa o catálogo parcial. Mantém-se o espaço pessoal e a API continua a proteger a retenção.
- A indisponibilidade de D1 devolve uma resposta pública genérica HTTP 503. A interface indica indisponibilidade ou parcialidade e permite nova tentativa.
- Um Cron falhado conserva o último catálogo autorizado e a página Fontes indica falha ou desatualização. Suspender escalada de tráfego quando o orçamento diário ou a frescura não forem cumpridos. A quota gratuita falha até à reposição aplicável. Nenhum mecanismo promove automaticamente recursos para um plano pago.

No ensaio controlado, medir CPU HTTP e Cron, leituras e escritas D1, taxa de acerto, margem da conta, tentativas por fonte, tempos e `Retry-After`. Usar tráfego pequeno e só contra recursos dedicados. [Runbook](DEPLOYMENT_RUNBOOK.md) · [Medições locais](PERFORMANCE_REPORT.md)
