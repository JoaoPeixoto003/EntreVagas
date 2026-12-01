# EntreVagas v0.4.0 · Relatório Sprint 4

## Resumo

A versão 0.4.0 está implementada e validada localmente. A descoberta mantém Portugal como âmbito inicial, torna mais visíveis os filtros e os resultados incompletos e apresenta a marca transparente nos dois temas. O espaço pessoal mantém os fluxos de candidaturas, notas, pesquisas e cópias no navegador. A API pública tem limites por rota e a consulta de vagas deixou de poder iniciar ingestão do Bons Empregos. O procedimento para um ensaio gratuito está preparado. A abertura pública continua dependente de contacto aprovado e de validação remota.

## Entrega por fase

| Fase                  | Entrega validada                                                                                | Evidência                                          |
| --------------------- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| 4.01 · Interface      | Tokens de foco, espaçamento, movimento e sobreposição. Leitura e controlos coerentes            | Revisão visual, axe, teclado                       |
| 4.02 · Entrada        | Proposta do produto, atalho de privacidade e entrada no espaço pessoal                          | Chromium nos dois temas                            |
| 4.03 · Painel         | Próximos passos antes das recomendações e indicadores alinhados com o respetivo âmbito          | Testes de espaço e afinidade                       |
| 4.04 · Explorar       | Filtros ativos, reposição, contagens parciais e detalhes a pedido                               | Pesquisa local, falha e recuperação                |
| 4.05 · Marca          | PNG transparente e contraste no cabeçalho escuro, tema carregado cedo                           | Comparação antes e depois                          |
| 4.06 · Candidaturas   | Estado, histórico, entrevistas, formulários, exportação e cópias revistos nos dois temas        | Testes de aplicação, CSV e recuperação             |
| 4.07 · Segurança      | API pública limitada, CSP de build, validação de dados e higiene de ficheiros                   | Vitest, Chromium e auditoria npm                   |
| 4.08 · Privacidade    | Verificação da rede, leitura IndexedDB, cópias seguras e comunicação de falhas de armazenamento | Contextos de teste isolados                        |
| 4.09 · Fontes         | Autorizações existentes revistas, expiração da cache e datas de frescura                        | Ensaios ao vivo e testes com relógio controlado    |
| 4.10 · Desempenho     | Índice compacto, paginação indexada, medições reais e sintéticas                                | Chromium, SQLite e benchmarks Node                 |
| 4.11 · Acessibilidade | Sete larguras, foco, teclado, nomes e contraste                                                 | Verificações automatizadas e capturas manuais      |
| 4.12 · Operação       | Modelo de produção e workflow inativo, limites e rollback documentados                          | Build e configuração local. Ensaio remoto pendente |
| 4.13 · Estrutura      | Revisão CodeGraph antes das alterações e após a validação                                       | Fluxos público, fonte a catálogo e workspace       |

## Revisão visual

| Área              | Alteração ou verificação                                                                                                                                                                                                                 |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Entrada           | A proposta e a ação «Começar» têm prioridade. A privacidade é acessível diretamente. Os benefícios descrevem descoberta, candidaturas e uso sem conta.                                                                                   |
| Painel            | Entrevistas e ações próximas surgem antes das recomendações. O indicador de vagas novas segue a descoberta portuguesa. O de candidaturas segue os estados em acompanhamento.                                                             |
| Explorar          | Distrito, concelho e regime têm controlos próprios. Os critérios ativos e a reposição aparecem junto à pesquisa. A cobertura parcial está explícita em carregamento e falha do feed. A origem e a atualização são visíveis nos detalhes. |
| Candidaturas      | A hierarquia dos formulários, o estado com rótulo, o texto e a data do histórico foram revistos. A sobreposição mantém o foco no editor. A confirmação de importação apresenta diferenças e pede a escolha de notas quando aplicável.    |
| Acolhimento       | As etapas existentes foram verificadas com teclado, contraste e empilhamento em ecrãs estreitos.                                                                                                                                         |
| Marca             | O original de 1 254 × 1 254 px tem canal alfa e margem transparente. O recorte já usado no cabeçalho é um PNG de 1 105 × 192 px. O tema escuro ilumina o mesmo ficheiro e retira a superfície clara. O favicon mantém os chevrons.       |
| Temas e telemóvel | O script inicial aplica a preferência guardada ou a do sistema. Navegação horizontal, formulários e diálogos foram exercitados até 360 px.                                                                                               |

As 90 capturas em `artifacts/sprint4/screens/` cobrem as 15 vistas pedidas em 1440, 1280 e 390 px, em claro e escuro. Usam dados de demonstração e perfis isolados. Foram inspecionadas amostras de entrada, filtros, candidatura, histórico, combinação de cópia, Fontes e privacidade. As capturas e medições comparáveis do build encontram-se em `artifacts/sprint4/before/` e `artifacts/sprint4/after/`. A revisão corrigiu o espaçamento junto à ação principal em telemóvel e a sobreposição de confirmações anteriores sobre botões de diálogos abertos. [Sistema Nordic Green](DESIGN_SYSTEM.md)

## Segurança e privacidade

| Gravidade | Achado                                                                                                           | Correção e validação                                                                                | Risco residual                                                                                       |
| --------- | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Alta      | Pedido público podia desencadear ingestão da cache temporária                                                    | GET interno somente de leitura e atualização por Cron. Cache fria e expirada testadas               | Validar CPU e estabilidade remotas                                                                   |
| Alta      | CSP e limites da API precisavam de proteção verificável                                                          | Headers Pages gerados, CORS exato, métodos e parâmetros limitados. Chromium com o build real        | Confirmar nos endereços públicos do ensaio                                                           |
| Média     | Metadados fechados podiam continuar no detalhe e uma ligação antiga podia conservar metadados Bons na importação | HTTP 410 mínimo e redacção para referência opaca. Testes de expiração e restauro                    | A retirada de uma fonte e os backups já exportados requerem intervenção do operador ou do utilizador |
| Média     | Base local inválida ou inacessível e chaves JSON reservadas                                                      | Validação Zod antes de utilização e importação. Estado de erro recuperável e confirmação de escrita | A recuperação de registos corrompidos depende de cópia válida                                        |
| Média     | Clientes diretos podem consumir a quota de leitura                                                               | Limites, cache e taxa opcional antes de D1                                                          | A taxa aproximada por localização não impede tráfego distribuído                                     |

No ensaio dos fluxos pessoais, só ocorreram as leituras públicas previstas. Alterações de perfil, pesquisas guardadas, oportunidades manuais, favoritos, candidaturas, notas, entrevistas e exportação ou importação de ficheiros usam o espaço local. Os testes verificaram texto que parece HTML, URLs inválidas, tamanho de backup, chaves reservadas, injeção de fórmulas CSV, sincronização entre separadores, falha de IndexedDB e rollback. O navegador de produção emulado apresentou zero erros de CSP e zero pedidos externos nos percursos observados. O ensaio com frontend e API em origens separadas verificou o CSP gerado e o Worker testou CORS para a origem explícita. Uma variável de teste com prefixo VITE fora da lista permitida ficou ausente dos ficheiros gerados. Links externos só abrem por escolha do utilizador. Os dois modos de `npm audit` encontraram zero vulnerabilidades reportadas. [Auditoria detalhada](SECURITY_AUDIT.md) · [Privacidade](PRIVACY.md)

## Catálogo e fontes

Fotografia da API local após sincronização autorizada às 00h22 UTC de 1 de dezembro. As contagens de cache e as fontes ativas variam com o momento de consulta.

| Métrica                                             |               Antes |  Após sincronização |
| --------------------------------------------------- | ------------------: | ------------------: |
| Total único ativo                                   |              10 154 |              10 163 |
| Local de trabalho em Portugal                       |              10 146 |              10 146 |
| Remoto internacional elegível                       |                   8 |                  17 |
| Presencial · híbrido · remoto em Portugal           | 5 618 · 2 051 · 130 | 5 618 · 2 051 · 130 |
| Empresas identificadas                              |                 277 |                 280 |
| Distritos e regiões autónomas                       |                  20 |                  20 |
| Áreas profissionais identificadas                   |                  16 |                  16 |
| Setor público confirmado · setor privado confirmado |               0 · 0 |               0 · 0 |

Há dois anúncios na categoria profissional «Setor público» e zero com setor confirmado. BEP e IEFP ainda aguardam canal autorizado. Lisboa tem 4 258 anúncios e Porto 1 786, com representação nas duas regiões autónomas. Tecnologia e IT, Retalho e Hotelaria e turismo têm, respetivamente, 2 365, 2 074 e 903 anúncios classificados.

Uma leitura local posterior encontrou a cache temporária vazia antes do seu limite máximo. A API passou a apresentar apenas 9 671 vagas duráveis, 9 654 em Portugal e 17 internacionais elegíveis, e marcou o Bons Empregos como indisponível. Uma nova sincronização autorizada às 00h32 UTC voltou a carregar 492 vagas, com prazo máximo até às 01h32 UTC, e confirmou as contagens da tabela. A validade contratual é um teto. A disponibilidade também depende da sobrevivência da cache em memória entre execuções.

| Fonte           | Estado local         | Última verificação e ação                                                                                                                                                                          |
| --------------- | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OkEmprego       | Ativa · 9 654        | Snapshot gerado a 30 de novembro, 18h45 UTC. Reimportação de 9 654 registos conservou o digest e os IDs, sem novas linhas de anúncio. Conserva metadados factuais e a ligação canónica. Sem chave. |
| Bons Empregos   | Ativa em cache · 492 | 500 registos recolhidos às 00h22, 492 elegíveis até às 01h22 UTC. Metadados em memória por até uma hora e pedidos à origem pelo menos um minuto afastados. Sem chave.                              |
| Jobicy          | Ativa · 17           | 30 recolhidos às 00h22. Nove elegíveis acrescentados ao catálogo local. Ligação canónica, rotação e intervalo entre consultas. Sem chave.                                                          |
| Jooble Portugal | Aguarda autorização  | Obter chave regional e autorização escrita para cache, retenção e republicação.                                                                                                                    |
| ITJobs          | Aguarda autorização  | Obter chave de leitura e confirmar redistribuição, retenção e quota.                                                                                                                               |
| BEP             | Aguarda autorização  | Solicitar feed ou exportação e licença à DGAEP.                                                                                                                                                    |
| IEFP            | Aguarda autorização  | Pedir canal definido para ofertas e estágios via IEFP Online.                                                                                                                                      |
| Remote OK       | Aguarda autorização  | Confirmar retenção, frequência e informação geográfica suficiente.                                                                                                                                 |

Os três ensaios ativos usaram as condições publicadas de atribuição, ligação e retenção. O cron Jobicy passou a evitar o início da hora. Bons Empregos foi testado com sucesso, expiração, falha de refresh, recarga, separadores abertos e restauro antigo. O D1 retém apenas métricas e cadência para esta fonte. [Matriz e fontes oficiais](SOURCE_COMPLIANCE.md) · [Ações de acesso do proprietário](SOURCE_ACCESS_GUIDE.md)

## Desempenho e acessibilidade

No navegador, os 20 pedidos do índice durável passaram de 1 519 144 para 1 301 901 bytes gzip. O índice ficou disponível em 978 ms no desktop e 1 884 ms no perfil de telemóvel, face a 2 128 e 2 125 ms na referência local. Os primeiros resultados em telemóvel passaram de 809 para 634 ms. A memória, o tempo de pesquisa, os resultados a 10, 25 e 50 mil anúncios, as tarefas longas e os cenários D1 constam do relatório dedicado. Os benchmarks de 10 a 50 mil usaram vagas sintéticas isoladas. [Relatório de desempenho](PERFORMANCE_REPORT.md)

Os testes axe usaram regras WCAG 2 A e AA, 2.1 AA e 2.2 AA em fluxos críticos representativos. Foram revistos foco, Escape, leitura de rótulos, erros, tema e movimento reduzido. A responsividade passou em 1920, 1440, 1280, 1024, 768, 390 e 360 px. Continuam por validar uma sessão completa com leitor de ecrã, motores além de Chromium e a experiência num dispositivo físico. Os resultados automáticos cobrem as regras executadas.

## Testes e revisão estrutural

| Verificação              | Referência      | Sprint 4                                                |
| ------------------------ | --------------- | ------------------------------------------------------- |
| Lint, TypeScript e build | PASS            | PASS                                                    |
| Vitest Web e Worker      | 69              | 77                                                      |
| Playwright Chromium      | 19              | 30 de regressão e 6 de capturas                         |
| Auditoria npm e runtime  | 0 encontradas   | 0 encontradas                                           |
| Sincronização autorizada | Catálogo medido | OkEmprego, Bons Empregos e Jobicy executados localmente |

O CodeGraph foi usado antes de alterar código e na revisão final. A análise percorreu as rotas públicas até às consultas D1, o fornecedor de catálogo, o refresh do Durable Object, o diálogo partilhado e os movimentos entre IndexedDB, referências locais e restauração. O grafo mostrou que a mudança no diálogo afeta detalhes, candidatura manual, filtros, CSV, pesquisas e cópias. As verificações em execução cobriram esses fluxos. O UI/UX Pro Max foi procurado e estava indisponível neste ambiente. A revisão usou o Nordic Green, capturas e verificações de acessibilidade.

Chromium foi instalado no projeto. A execução final do Playwright teve quatro workers. O ensaio de recarga do feed passou a aguardar o HTTP 503 simulado antes de verificar a mensagem no ecrã, após uma falha de temporização durante a carga concorrente do Vite.

O Vite em 5173 e o Wrangler em 8787 já estavam ativos e foram reutilizados. O Playwright correu em 5174. Os processos temporários terminaram e o estado local foi preservado.

## Preparação para operação

O modelo separa Pages, Worker e D1 de produção. O ID real, as origens e os segredos só são definidos durante um ensaio aprovado. O cron do Worker é reservado para ingestão pequena da Jobicy. A ingestão integral OkEmprego corre em Node, com staging e confirmação de digest. A amostra de GitHub Actions fica em `deploy/`, com permissões de leitura e ativação explícita. O import usa um token D1 dedicado e um ID real. Bons Empregos começa desativado no modelo remoto até serem observadas a cadência e as quotas. O procedimento inclui mitigação de quota, desativação por fonte, reversão de versão e D1 Time Travel. [Procedimento e limites](DEPLOYMENT_RUNBOOK.md)

### Sequência para o Sprint 5

1. Aprovar um contacto público de privacidade e remoções, a conta, os nomes dos recursos gratuitos e o âmbito do ensaio.
2. Rever o primeiro commit, gerar a configuração real e preparar a API, D1 e o frontend de ensaio.
3. Ensaiar a primeira carga autorizada, repetições, rollback e os headers nos endereços reais. Registar CPU, leituras, escritas e erros.
4. Verificar a privacidade em HTTPS e avaliar o Bons Empregos com carga e falha antes de o ativar. Promover só quando os critérios aplicáveis estiverem satisfeitos. [Critérios de lançamento](RELEASE_CHECKLIST.md)

## Veredicto

**NO-GO — RELEASE BLOCKERS REMAIN.** A versão local está concluída. A decisão de abertura precisa de um contacto aprovado e de evidência remota de configuração, segurança e capacidade gratuita. O Sprint 4 não fez deploy, push, compra de domínio, provisionamento remoto ou alterações à Cuppio.

## Continuação · Descoberta por perfil

A descoberta passa a ter os modos Para ti e Todas as vagas. A continuação inclui classificação revista do catálogo português, validação de cinco perfis sobre o catálogo real, testes de navegador e comandos de ativação condicionados para ITJobs e Jooble. [Relatório da continuação](PROFILE_FIRST.md)
