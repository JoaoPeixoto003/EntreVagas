# Sprint 3A · Portugal First

30 de novembro de 2026. A aplicação local passou a apresentar vagas com local de trabalho em Portugal. As oportunidades de remoto internacional com elegibilidade explícita são complementares e exigem opt-in.

## Catálogo antes e depois

Medição local após sincronização do Bons Empregos e da Jobicy às 22h48, hora de Lisboa. O Bons Empregos esgotou o tempo de espera num reinício local e recuperou às 22h56 com as mesmas 492 vagas, em cache até às 23h56. O OkEmprego voltou a confirmar às 22h58 o snapshot português gerado às 18h45.

| Métrica                                             | Antes |   Depois |
| --------------------------------------------------- | ----: | -------: |
| Vagas ativas na descoberta                          |    29 |   10 154 |
| Vagas com local de trabalho em Portugal             |     0 |   10 146 |
| Presenciais em Portugal                             |     0 |    5 618 |
| Híbridas em Portugal                                |     0 |    2 051 |
| Remotas em Portugal                                 |     0 |      130 |
| Remotas internacionais com elegibilidade explícita  |     8 |        8 |
| Vagas com setor público explicitamente identificado |     0 |        0 |
| Vagas com setor privado explicitamente identificado |     0 |        0 |
| Empresas distintas por nome                         |    13 |      277 |
| Distritos e regiões autónomas representados         |     0 | 20 de 20 |
| Áreas profissionais representadas                   |     8 | 16 de 16 |

A categoria «Setor público» tem duas vagas classificadas por área. Os fornecedores ativos não devolveram um campo de setor para confirmar se o empregador é público ou privado. A cobertura de concursos oficiais continua a depender da BEP ou de outro canal autorizado. Esta distinção também é visível em Fontes.

## Estado de cada integração

| Fonte           | Estado             | Resultado local e retenção                                                                                                                                                                                                                                                                                                     |
| --------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| OkEmprego       | ACTIVE             | 9 654 recebidas, válidas e novas na primeira importação. O ficheiro tinha 4 919 398 bytes gzip, expandido para 24 579 738 bytes. A segunda descarga apresentou o mesmo snapshot e adicionou 0 registos. D1 guarda metadados factuais e a ligação canónica.                                                                     |
| Bons Empregos   | ACTIVE             | 500 recebidas. 492 vagas nacionais com local verificável na cache. Oito ficaram fora por geografia não confirmada e houve 0 rejeições de estrutura ou duplicados pelo critério aplicado na execução medida. A cache durou até uma hora, descontada a idade na origem. A repetição manteve os identificadores das mesmas vagas. |
| Jooble Portugal | PENDING_PERMISSION | Adapter REST implementado e testado com fixtures. 0 consultas com chave, 0 vagas, frescura e retenção por acordar. Falta a chave regional e autorização escrita para a cache e a redistribuição pretendidas.                                                                                                                   |
| ITJobs          | PENDING_PERMISSION | Adapter paginado testado com fixtures. 0 consultas com chave e 0 vagas. Faltam chave, prazo de retenção, confirmação de atribuição e quota.                                                                                                                                                                                    |
| BEP             | PENDING_PERMISSION | Sem feed autorizado confirmado. 0 ofertas recolhidas. Pedido de API ou exportação preparado para a DGAEP.                                                                                                                                                                                                                      |
| IEFP            | PENDING_PERMISSION | Sem canal de anúncios individuais confirmado. 0 ofertas recolhidas. Pedido de acesso autorizado preparado para o e-Balcão.                                                                                                                                                                                                     |
| Jobicy          | ACTIVE             | 30 recebidas na página Portugal, 8 elegíveis e já existentes, 0 novas e 8 duplicados por identidade. A migração retirou da descoberta as 21 vagas antigas sem elegibilidade confirmada. A cache mantém metadados autorizados e a origem confirma encerramentos.                                                                |
| Remote OK       | PENDING_PERMISSION | Aviso oficial do feed inspecionado e FAQ indisponível na consulta. 0 vagas importadas. Faltam condições de frequência, cache e retenção confirmadas.                                                                                                                                                                           |

As autorizações, ligações, credenciais e minutas de BEP e IEFP estão na [matriz de fontes](SOURCE_COMPLIANCE.md). A deduplicação usa identidade de fonte e URL canónico. Entre o feed temporário e as vagas persistentes, também compara a combinação exata de título, empresa, concelho e dia de publicação. Ofertas semelhantes sem identificador comum ou esses quatro campos podem manter-se como distintas.

## Geografia, pesquisa e privacidade

- A classificação distingue local de trabalho nacional, remoto internacional confirmado, remoto internacional por confirmar, restrição incompatível e âmbito desconhecido. Uma lista de elegibilidade nunca preenche o distrito do posto. A normalização usa os 308 concelhos, 18 distritos e duas regiões autónomas da CAOP2025.
- Os controlos «Todo o país», distrito ou região autónoma, concelho e modelo de trabalho filtram o índice no navegador. A procura em Lisboa mantém os postos efetivamente localizados em Lisboa. A opção remota internacional separa-os dos postos nacionais.
- O índice público tem até 500 resumos por página e mantém cursores por âmbito, data e ID. Os detalhes com excerto autorizado são pedidos quando o utilizador abre a vaga. A lista mostra 30 resultados de cada vez e distingue resultados parciais de contagens completas.
- As preferências, pesquisas, favoritos e candidaturas continuam locais. O opt-in de remoto internacional é opcional, incluindo na importação de backups v1. Quando o Bons Empregos expira, preserva-se a referência genérica com as notas e os eventos pessoais.
- A ingestão integral descarrega, verifica e normaliza antes de publicar. Pequenos lotes JSON em staging alimentam uma publicação atómica no D1. A publicação conserva os IDs, deixa os registos iguais em repouso e retira vagas ausentes apenas depois de validar a totalidade do snapshot.

## Escala e orçamento

O benchmark usa SQLite em memória, as migrações e a paginação do repositório, e a função de pesquisa do frontend. Mede a consulta e serialização locais, sem custos de rede nem o limite de CPU de um Worker remoto. Os conjuntos sintéticos ficam isolados em memória.

| Registos | Páginas | Primeira página | Índice completo com serialização e gzip | Filtro local | Transferência gzip simulada |
| -------: | ------: | --------------: | --------------------------------------: | -----------: | --------------------------: |
|   10 000 |      20 |          6,6 ms |                                  211 ms |      28,3 ms |                      287 kB |
|   25 000 |      50 |          4,9 ms |                                  564 ms |      51,6 ms |                      719 kB |
|   50 000 |     100 |          5,3 ms |                                1 151 ms |      97,5 ms |                     1,44 MB |

No plano gratuito, os limites documentados incluem 5 milhões de linhas lidas e 100 mil escritas por dia, 500 MB por base D1, 50 consultas por invocação e 10 ms de CPU para Workers HTTP e Cron. A importação inicial de 9 654 vagas pode aproximar-se de 87 mil escritas incluindo índices, antes de outras atividades da conta, numa estimativa de até nove escritas por vaga acrescida do staging e da publicação. Um ciclo sem mudança de snapshot não reescreve vagas. Em ciclos diferentes, o custo depende de inserções, alterações e fechos. Uma leitura integral sem cache custa, em ordem de grandeza, pelo menos duas leituras de linha por vaga, considerando o anúncio e a sua referência. As contagens também percorrem o conjunto ativo. [Preços D1](https://developers.cloudflare.com/d1/platform/pricing/) · [Limites D1](https://developers.cloudflare.com/d1/platform/limits/) · [Limites Workers](https://developers.cloudflare.com/workers/platform/limits/)

O Bons Empregos usa um único Durable Object SQLite sem persistência de anúncios. Uma instância ativa durante 24 horas a 128 MiB corresponde aproximadamente a 10 800 GB-s, frente a 13 000 GB-s por dia no Free. O custo estimado é zero enquanto as quotas da conta forem respeitadas. A utilização simultânea por outros projetos, o volume de chamadas, os índices e a variação diária podem reduzir a margem. As execuções locais não medem consumo Cloudflare. [Preços Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/)

O processo Node.js pode ser usado como etapa de preparação numa futura GitHub Action. Com Node e cURL numa cópia limpa, correr `npm ci`, criar a pasta de saída e executar `npm run sync:okemprego -- --prepare artifacts/okemprego-pt.sql`. A importação local é feita por `npm run sync:okemprego`. Antes de qualquer publicação externa, validar linhas escritas e CPU com a quota real da conta e distribuir o primeiro carregamento por janelas se necessário.

## Revisão e testes

Os primeiros testes detetaram erros de tipos na passagem de opções HTTP e nos itens da pesquisa. Foram corrigidos. A primeira tentativa Jobicy falhou localmente antes do pedido devido às opções HTTP. Após a correção, o pedido à fonte e a deduplicação passaram. As verificações finais correram com o código estabilizado, após o Wrangler ter observado um ficheiro transitório durante a formatação.

- `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build` e `npm run test:e2e` passaram. Foram 50 testes Vitest, 14 de frontend e 36 de Worker, e 11 testes Playwright.
- Os testes cobrem filtros de Lisboa e Porto, remoto internacional por opt-in, restrições contraditórias, pesquisa local, paginação, snapshots completos e incompletos, retirada de vagas, retenção temporária e backups v1.
- O CodeGraph foi usado antes das mudanças estruturais e na revisão final dos caminhos de ingestão, consulta e persistência. O UI/UX Pro Max estava indisponível. A revisão manual em Chromium usou o catálogo real nos temas claro e escuro, sem erros de JavaScript ou deslocamento horizontal a 360, 390, 768, 1280 e 1440 px. As capturas locais estão em `artifacts/sprint3a`.

## Próximas ações do proprietário

Solicitar autorizações e credenciais para Jooble e ITJobs, enviar as minutas para a BEP e o IEFP e pedir ao Remote OK confirmação de cache e retenção. Medir a ingestão e o tráfego com os limites reais do plano gratuito antes de qualquer publicação. A execução desta entrega ocorreu localmente.
