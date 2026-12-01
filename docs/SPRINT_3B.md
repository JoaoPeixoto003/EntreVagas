# Sprint 3B · Espaço pessoal v0.3.0

30 de novembro de 2026 · Validação local em Lisboa.

## Resumo

O EntreVagas passou a reunir oportunidades de fontes públicas e oportunidades registadas pelo utilizador, com pesquisas reutilizáveis, seguimento de candidaturas e cópias portáteis. A aplicação mantém a identidade Nordic Green, o âmbito Portugal por predefinição e os dados pessoais no dispositivo.

| Trabalho                      | Resultado                                                                                                          |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| 3B.01 · Oportunidades manuais | Criação com ou sem ligação, aviso de URL repetida, edição, remoção confirmada, favoritos e candidaturas.           |
| 3B.02 · Pesquisas guardadas   | Reutilização, renomeação, atualização explícita, duplicação, eliminação confirmada e acesso no painel.             |
| 3B.03 · CSV                   | Exportação de todas as candidaturas, ativas, concluídas ou filtradas. Inclusão de notas por opção.                 |
| 3B.04 · Backups               | Pré-visualização, substituição ou combinação transacional, leitura v1 e resolução de conflitos.                    |
| 3B.05 · Histórico             | Alterações de estado, notas, várias entrevistas, próximos passos, arquivo e reabertura.                            |
| 3B.06 · Afinidade             | Termos PT/EN, filtros de elegibilidade, evidência explícita e benchmark até 50 mil vagas.                          |
| 3B.07 · Painel                | Resumo do espaço, recomendações, pesquisas, novas vagas e próximos passos locais.                                  |
| 3B.08 · Fontes                | Acesso, contactos, condições e minutas documentados. Cinco fontes continuam pendentes de validação ou autorização. |
| 3B.09 · QA                    | Testes de frontend, armazenamento, Worker e Chromium, revisão CodeGraph e capturas locais.                         |

## Catálogo local e fontes

O catálogo medido conservou **10 154 oportunidades únicas** antes e depois do registo de uma oportunidade manual num navegador isolado. Havia **10 146 nacionais** e **8 remotas internacionais elegíveis**, de 277 empresas, 16 áreas e 20 distritos ou regiões autónomas. A cobertura de concursos públicos continua por confirmar. As três fontes ativas responderam através do Worker local.

| Fonte ativa   | Vagas | Frescura observada em 30 de novembro                               |
| ------------- | ----: | ------------------------------------------------------------------ |
| OkEmprego     | 9 654 | Snapshot gerado às 18h45, novamente validado às 22h58.             |
| Bons Empregos |   492 | Feed obtido às 23h45. A cache terminava às 00h45 de 1 de dezembro. |
| Jobicy        |     8 | Última sincronização bem-sucedida às 22h48.                        |

| Fonte pendente                   | Ação do proprietário                                                                                                              |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Jooble Portugal                  | Registar a chave portuguesa e pedir confirmação de armazenamento, cache e apresentação pública.                                   |
| ITJobs                           | Obter chave de leitura e pedir autorização de republicação, retenção e limites.                                                   |
| BEP                              | Enviar à DGAEP o pedido de canal estruturado autorizado para concursos.                                                           |
| IEFP                             | Perguntar no e-Balcão por um canal estruturado para ofertas, estágios e programas.                                                |
| Remote OK                        | Confirmar frequência, cache e retenção, além de uma indicação geográfica suficiente para Portugal.                                |
| EURES e recrutamento empresarial | Consultar o IEFP sobre permissão para apresentar dados EURES e verificar condições por empregador para feeds de vagas publicadas. |

A FAQ da Remote OK confirma a utilização por agregadores com atribuição, sem logótipos sem autorização. Os 100 anúncios da amostra não incluíam um indicador estruturado de Portugal ou de elegibilidade mundial. A integração continua desativada. [Matriz de conformidade](SOURCE_COMPLIANCE.md) · [Guia de acesso](SOURCE_ACCESS_GUIDE.md) · [Minutas de pedidos](SOURCE_ACCESS_REQUESTS.md)

## Dados locais, cópias e conflitos

- O IndexedDB passou do esquema Dexie v1 para v2. Foram acrescentadas tabelas de oportunidades manuais, pesquisas e eliminações. As tabelas anteriores conservam os seus dados e chaves. A migração foi testada iniciando um IndexedDB v1 com candidaturas e eventos, fechando-o e abrindo-o no v2.
- As oportunidades manuais têm um identificador estável no formato `manual-<UUID>`. As ligações usam HTTP ou HTTPS sem credenciais, são opcionais e só abrem por ação do utilizador. A remoção explícita elimina a oportunidade e o acompanhamento associado. O catálogo partilhado desconhece estas referências.
- As pesquisas guardam apenas critérios. Áreas, regimes, níveis de experiência, vínculos, fontes e estados aceitam várias escolhas. As competências múltiplas exigem todas as procuradas. A ação de atualizar filtros pede confirmação e uma pesquisa alterada mostra essa condição no ecrã.
- O JSON exporta v2 e lê v1, com limite de 5 MB. A versão v1 entra com os novos conjuntos vazios e conserva os estados e datas históricas. Uma versão futura, URL insegura, identificador repetido ou referência inválida bloqueia a importação. O utilizador escolhe o modo e pode descarregar os dados atuais antes de confirmar.
- A combinação usa IDs estáveis e mantém uma candidatura por oportunidade, como no esquema anterior. O registo mais recente fornece o estado e outros campos. Empates favorecem o espaço atual. As notas diferentes de candidaturas, entrevistas e oportunidades manuais exigem uma escolha explícita. Os eventos preservam IDs e datas, com uma variante reprodutível para uma colisão real. O perfil e as preferências são escolhidos em conjunto. Uma pesquisa com configuração incompatível conserva uma cópia importada separada. Num raro choque de IDs de oportunidades manuais distintas, as referências associadas seguem o novo ID. As eliminações v2 prevalecem sobre versões anteriores ou contemporâneas. Uma cópia v1 pode reintroduzir itens cuja eliminação não esteja registada em nenhum lado. A operação valida o resultado e escreve tudo numa transação com rollback.
- O CSV usa UTF-8 com BOM, separador ponto e vírgula e fins de linha CRLF. Escapa aspas e linhas múltiplas, e prefixa texto que uma folha de cálculo possa interpretar como fórmula. As notas ficam excluídas por predefinição. As datas respeitam o fuso do navegador. Campos desconhecidos ficam em branco. Candidaturas antigas podem ter apenas o título, a empresa e a referência que foram guardados originalmente.
- O histórico inclui criação, transições com estado anterior e novo, alterações de notas sem o seu conteúdo, entrevistas e avaliações, próximos passos, arquivo e reabertura. Uma candidatura arquivada ou fechada fica fora das ações ativas. O ecrã de detalhes permite rever as datas e editar entrevistas no fuso local.

## Afinidade e medições

O motor separa função e área. A base atribui 25 pontos à função, 15 à área, 25 a competências, 15 à experiência, 10 à localização e 10 ao regime de trabalho. Vínculo e setor acrescentam cinco pontos cada quando configurados. O cálculo divide os pontos obtidos pelo peso configurado e apresenta cobertura em separado. Um anúncio precisa de pelo menos dois critérios comparáveis, 25 pontos conhecidos e cobertura mínima de 60% para mostrar uma percentagem. Uma incompatibilidade geográfica ou exclusão explícita elimina a recomendação. Uma incompatibilidade explícita de experiência retira a oportunidade das recomendações mesmo quando as competências coincidem.

Os perfis de teste abrangeram desenvolvimento júnior, contabilidade, marketing, enfermagem, logística, retalho, engenharia e um utilizador sem área definida. «Accountant» reconhece «Contabilista» e «BLS» reconhece «Suporte básico de vida». Java fica separado de JavaScript. No teste de uma vaga de desenvolvimento com função, área e experiência certas e competência incompatível, a relevância foi 69%. Noutro teste, um campo de experiência ausente baixou a cobertura para 81% e deixou a relevância em 50%. Uma preferência salarial continua a ser filtrável em euros anuais.

Benchmark isolado em Node 22.19.0, mediana de três execuções por conjunto. O processamento foi executado a seguir aos testes de navegador. As vagas sintéticas nunca foram publicadas.

|  Vagas | Primeira avaliação de todas | Ordenação da seleção | Leitura dos resultados em cache |
| -----: | --------------------------: | -------------------: | ------------------------------: |
| 10 000 |                    127,4 ms |               2,6 ms |                          0,9 ms |
| 25 000 |                    287,5 ms |               3,2 ms |                          1,3 ms |
| 50 000 |                    560,8 ms |               6,5 ms |                          2,6 ms |

O painel mostra uma primeira seleção e avalia o catálogo em lotes curtos de 400 vagas. Reutiliza a avaliação por objeto de anúncio enquanto os critérios se mantêm. Vagas elegíveis à descoberta desde a última visita usam `firstSeenAt`, que representa a primeira deteção pelo EntreVagas. A referência local só avança depois de carregar o índice persistente. O feed temporário fica fora desta métrica, pois a data de publicação nele disponível não representa a primeira deteção de forma fiável. A primeira visita estabelece a referência e a interface distingue valores provisórios durante a carga.

## Privacidade e testes

A inspeção com o catálogo real observou sete pedidos públicos GET, zero pedidos com dados do espaço pessoal e zero erros de JavaScript durante o registo de uma oportunidade manual. Os testes Chromium também observaram rede durante o seguimento de entrevistas, CSV, pesquisas e importação de ficheiros. As preferências e os critérios de pesquisa mantiveram-se fora do URL e do corpo dos pedidos. Os backups, CSV e o IndexedDB foram testados com perfis isolados. A expiração do Bons Empregos continuou a ser aplicada, e o histórico pessoal manteve-se disponível através de uma referência opaca.

| Comando                  | Resultado                                                   |
| ------------------------ | ----------------------------------------------------------- |
| `npm run lint`           | Passou                                                      |
| `npm run typecheck`      | Passou para app, partilhado e Worker                        |
| `npm run test`           | 69 testes, 33 no frontend e armazenamento e 36 em Worker/D1 |
| `npm run build`          | Passou para Vite e Wrangler em dry-run                      |
| `npm run test:e2e`       | 19 testes Playwright                                        |
| `npm run bench:matching` | Medições acima                                              |
| `npm run format:check`   | Formatação do repositório verificada                        |

Durante o sprint, o Vite detetou um servidor de desenvolvimento na mesma raiz ao tentar arrancar os testes. O Playwright passou a usar uma porta separada com controlo explícito do seu processo. Os testes iniciais detetaram também a necessidade de comparar eventos da cópia independentemente da ordem das chaves JSON e de preservar a prioridade portuguesa ao diversificar empresas. Os três casos foram corrigidos e verificados. Os processos iniciados para teste foram encerrados.

## Revisão visual e estrutural

O UI/UX Pro Max estava indisponível. O Chromium foi usado a 1440, 1280, 768, 390 e 360 px, nos temas claro e escuro, sem deslocamento horizontal nos fluxos testados. As dez capturas em `artifacts/sprint3b/` usam dados fictícios isolados. A revisão retirou o campo de entrevista legado dos registos novos, reduziu o espaço entre secções nos diálogos e verificou que as duas versões de uma nota ficam visíveis no ecrã de conflito.

O CodeGraph foi usado antes e depois das alterações. A revisão percorreu as referências manuais, as transações do IndexedDB, a leitura de backups, a seleção de metadados para CSV, o cálculo da afinidade e a entrada pública através do Worker. O limite das integrações continua no Worker. As dependências de escrita local terminam no IndexedDB e a leitura pública usa apenas a paginação do catálogo. O motor de experiência passou a ter uma implementação partilhada pelo frontend e pela ingestão.

## Trabalho pendente e veredicto

**READY FOR SPRINT 4.** A combinação mantém um limite de 5 MB e pode voltar a pedir uma escolha de nota se o mesmo ficheiro for combinado e a nota local diferente tiver sido mantida. O painel usa uma referência de visita, sem guardar uma lista de todas as vagas já vistas. O afunilamento de pesquisas e a afinidade devem ser perfilados em telemóveis mais lentos. Os diálogos mais longos ainda exigem deslocamento vertical. Confirmar os acessos das fontes e medir CPU, leituras e escritas com as quotas reais da Cloudflare antes de considerar qualquer publicação.
