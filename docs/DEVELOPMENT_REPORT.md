# Relatório de desenvolvimento do EntreVagas v0.1

**30 de novembro de 2026 · READY FOR LOCAL REVIEW**

## Resumo executivo

O repositório contém um MVP local em português de Portugal. É possível configurar um espaço, explorar anúncios reais, guardar favoritos, registar candidaturas e restaurar um ficheiro de cópia de segurança. A Jobicy forneceu 29 vagas ativas na primeira ingestão. As informações pessoais do espaço ficam no navegador. A validação foi feita em serviços locais.

## Sprint 0 · Concluído

O projeto foi iniciado com Git, npm workspaces, TypeScript estrito e configurações de lint, formatação, teste e build. Vite e Wrangler iniciaram corretamente. As duas migrações D1 foram aplicadas no ambiente local. A interface tem logótipo aprovado centrado, favicon com os dois chevrons, navegação horizontal, Inter autohospedado e o sistema visual Nordic Green em claro e escuro.

## Sprint 1 · Catálogo funcional, cobertura parcial

A Jobicy é a fonte autorizada ativa. As condições oficiais de reutilização e as decisões relativas às outras fontes estão documentadas na [matriz de fontes](SOURCE_COMPLIANCE.md). As integrações nacionais precisam de confirmação de direitos. Jooble, ITJobs e Adzuna também precisam de credenciais. O catálogo atual concentra-se em vagas remotas.

A sincronização local de 30 de novembro de 2026, às 18h36 de Lisboa, devolveu:

| Medida                                              | Resultado |
| --------------------------------------------------- | --------: |
| Recebidas da Jobicy                                 |        30 |
| Inseridas e ativas no catálogo                      |        29 |
| Confirmadas pela fonte como elegíveis para Portugal |         8 |
| Inseridas com âmbito regional a confirmar           |        21 |
| Excluídas pelo âmbito geográfico                    |         1 |
| Rejeitadas pela validação de estrutura              |         0 |
| Duplicados na ingestão real                         |         0 |

A primeira tentativa falhou antes do pedido à fonte porque `redirect: "error"` dependia de uma opção de compatibilidade posterior. O cliente passou a usar modo manual e a recusar respostas de redirecionamento. O Worker, o D1 e o comando de sincronização foram novamente verificados com o feed real. Os testes cobrem deduplicação por identidade, paginação, estados parciais, `Retry-After` e fechos explícitos. [Compatibilidade de redirecionamentos](https://developers.cloudflare.com/workers/runtime-apis/request/#redirect-handling).

## Sprint 2 · Concluído

Estão disponíveis o acolhimento, a configuração em quatro passos, a visão geral, a exploração com filtros, os detalhes, os favoritos, as candidaturas, as definições, as fontes, a privacidade e a página sobre o projeto. Os indicadores na visão geral abrem coleções filtradas. A ação de descartar pode ser anulada e a vaga recuperada. O registo de candidaturas é explícito. Alterar um estado cria um evento datado e permite reabrir processos concluídos.

A afinidade corre no navegador. A pontuação considera a evidência disponível, mostra a cobertura de informação e trata exclusões em separado. A importação JSON valida a versão e apresenta as contagens antes da confirmação. Os testes provocam uma falha de escrita para verificar que o restauro preserva todos os dados anteriores.

## Revisão de design

O UI/UX Pro Max não estava instalado. A revisão manual usou capturas em Chromium com o catálogo real e verificou estado vazio, legibilidade, proporções, navegação, filtros e detalhes. A combinação de destaque do tema escuro foi corrigida de 4,19:1 para 6,46:1 nas opções selecionadas. O foco é visível e regressa ao controlo que abriu os detalhes. Foram verificados 1440, 1280, 768, 390 e 360 px. A inspeção foi feita em Chromium.

[Visão geral em desktop](../artifacts/visual/03-visao-geral-1440.png) · [Explorar em modo escuro no telemóvel](../artifacts/visual/06-explorar-390-escuro.png) · [Detalhes no telemóvel](../artifacts/visual/07-detalhes-390-escuro.png)

## Revisão de arquitetura e privacidade

O CodeGraph foi inicializado e consultado ao longo da implementação para seguir ingestão, reposição, rotas e relações entre componentes e armazenamento. A auditoria complementar analisou 40 módulos de produção e 160 relações internas, sem ciclos ou importações diretas entre aplicações. A infraestrutura de rede só serve o catálogo público. Os testes registaram pedidos durante a criação do perfil, pesquisa, favoritos, candidaturas e cópias JSON. Os pedidos de catálogo contêm apenas o limite e o cursor público. O restauro não gera pedidos de escrita.

As decisões principais foram usar paginação por cursor, contar «Por analisar» sem materializar uma linha local por anúncio, e incluir uma janela pública de encerramentos recentes sem emitir pedidos dos IDs favoritos. As páginas do frontend carregam por rota. As limitações de frescura, cobertura e orçamento estão descritas na [arquitetura](ARCHITECTURE.md).

## Resultados dos testes

| Verificação                          | Resultado final                                                                                  |
| ------------------------------------ | ------------------------------------------------------------------------------------------------ |
| Instalação reprodutível com lockfile | Passou em cópia limpa                                                                            |
| `npm run db:migrate:local`           | Duas migrações aplicadas                                                                         |
| `npm run lint`                       | Passou                                                                                           |
| `npm run typecheck`                  | Passou                                                                                           |
| `npm run test`                       | 29 testes passaram. Inclui 11 no frontend e armazenamento e 18 no runtime Workers, incluindo D1. |
| `npm run test:e2e`                   | 9 testes passaram em Chromium. Inclui cinco larguras e verificação de pedidos de rede.           |
| `npm run build`                      | Passou. Vite e Wrangler dry-run.                                                                 |
| `npm run format:check`               | Passou                                                                                           |

Ambiente usado para validação com Node.js 22.19.0, npm 10.9.3 e Git 2.53.0. O primeiro bootstrap do lockfile encontrou um erro de resolução de dependências no npm 10. O lockfile foi gerado com npm 11.6.4 e a instalação limpa a partir desse lockfile foi validada com npm 10. O Playwright correu com Chromium instalado no próprio projeto. As primeiras execuções de navegação revelaram corridas entre os seletores dos testes e transições da aplicação. Os testes passaram a aguardar o título da vista de destino antes de interagir com a lista. A última execução passou nos nove cenários.

## Iniciar e rever

```bash
npm install
npm run db:migrate:local
npm run dev
```

A [aplicação local](http://127.0.0.1:5173) e a [API local](http://127.0.0.1:8787/api/health) usam portas separadas. Com os serviços em execução, `npm run sync:local` permite atualizar o catálogo respeitando o intervalo da fonte. A fonte ativa não exige variáveis de ambiente ou credenciais.

## Pontos para a fase seguinte

É preciso medir a execução com limites do plano gratuito do Cloudflare, verificar autorizações para fontes nacionais e validar a classificação com outros conjuntos de anúncios. Os salários comparáveis são anuais em euros. Os detalhes de favoritos que saíram do catálogo usam uma referência mínima e a janela pública de até 100 encerramentos nos últimos 30 dias. A profundidade da cache e a frequência de verificação devem ser revistas quando o volume aumentar.

**Veredicto · READY FOR LOCAL REVIEW**
