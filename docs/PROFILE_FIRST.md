# Descoberta por perfil · Sprint 4

## Comportamento

**Para ti** é o modo inicial de um perfil configurado. As áreas são combinadas por OR. Localização, regime e exclusões são aplicados no navegador. Uma morada de preferência reconhecida como Lisboa aplica o distrito de Lisboa. Nos filtros herdados de localização, regime e experiência, um campo por indicar mantém a vaga elegível. Alterar um filtro manualmente usa o critério explícito. Funções e competências ajudam a ordenar os resultados. A experiência incompatível desce na ordenação e pode ser excluída nas preferências. As recomendações requerem evidência de função ou competências quando o utilizador indica funções concretas.

**Todas as vagas** dá acesso ao catálogo nacional completo. O remoto internacional elegível exige opção explícita em ambos os modos. Sem preferências configuradas, o acolhimento permite entrar no catálogo geral. O modo escolhido é guardado neste navegador. Alterações dos filtros são locais à exploração e podem ser guardadas numa pesquisa. Aplicar uma pesquisa guardada recupera os seus filtros e a ordem, sem lhes juntar preferências atuais. Limpar filtros, restaurar preferências e incluir vagas sem área identificada são ações explícitas.

O painel distingue as oportunidades relevantes, o catálogo português e as relevantes por analisar. Favoritos, candidaturas, pesquisa guardada e histórico mantêm os seus registos no IndexedDB. A experiência estrita é um campo opcional no formato de cópia existente.

## Classificação e catálogo

Auditoria de títulos reais de Tecnologia e IT, Engenharia, Saúde, Finanças, Comercial e vendas, Hotelaria, Administração, Logística e Educação. A função específica no título pode corrigir o rótulo original. Por exemplo, «Gestor de Projetos de TI» passou de Finanças para Tecnologia e IT, e «Especialista em Remuneração e Benefícios» passou de Hotelaria para Recursos humanos. «Técnico de Manutenção AVAC» passou de Outras áreas para Engenharia. Termos isolados como «digital» ou «software» não constituem prova de uma função tecnológica. Títulos ambíguos podem manter uma categoria explícita da origem. A classificação continua aproximada em funções híbridas.

A revisão local processou 9 654 anúncios ativos do OkEmprego. Aplicou 2 279 alterações na primeira passagem e 32 correções de refinamento. A repetição final encontrou zero alterações pendentes. O comando mexe apenas no campo da área do catálogo local e preserva IDs e referências. A ingestão futura usa o mesmo classificador.

- Pré-visualização local com `npm exec -- tsx scripts/reclassify-local-catalog.ts`.
- Aplicação local com `npm exec -- tsx scripts/reclassify-local-catalog.ts --apply`.
- Apuramento do catálogo e dos cinco perfis com `npm exec -- tsx scripts/verify-profile-catalog.ts`, com o Worker local ativo.

## Contagens portuguesas

A sincronização local de 1 de dezembro às 01h29 UTC confirmou 10 146 vagas portuguesas e 21 remotas internacionais elegíveis. O total português inclui a cache temporária do Bons Empregos, válida no máximo até às 02h29 UTC. Durante a ausência desse feed, o catálogo português durável tem 9 654 vagas.

| Área                     | Vagas |
| ------------------------ | ----: |
| Administração            |   178 |
| Comercial e vendas       | 1 382 |
| Design e criatividade    |    29 |
| Educação                 |    15 |
| Engenharia               |   710 |
| Finanças e contabilidade |   739 |
| Hotelaria e turismo      |   925 |
| Indústria e produção     |   426 |
| Logística e transportes  |   228 |
| Marketing e comunicação  |    97 |
| Recursos humanos         |    57 |
| Retalho                  | 1 592 |
| Saúde                    |   627 |
| Sem área identificada    | 1 295 |
| Setor público            |     5 |
| Tecnologia e IT          | 1 841 |

## Perfis representativos

| Perfil                                                    |                     Vagas elegíveis | Exemplos de recomendações reais                                                                                                                                      |
| --------------------------------------------------------- | ----------------------------------: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A · Tecnologia e IT · Júnior · Lisboa · híbrido ou remoto | 1 150 · 264 com experiência estrita | Software Developer Júnior · Junior Backend Java Developer                                                                                                            |
| B · Finanças e contabilidade                              |                                 739 | Gestor de Relações com Analistas · Associado de Contas a Pagar e Gestão de Caixa · Assistente de Backoffice - Compliance · Oficial Júnior de Liquidação de Derivados |
| C · Saúde                                                 |                                 627 | Optometrista / Ortoptista · Técnico de Neurofisiologia · Instrutor de Fitness (M/F) · Auxiliar de Ação Médica                                                        |
| D · Tecnologia e IT ou Saúde                              |                               2 468 | Analista de Dados · Delivery Lead · Cientista de Dados Sénior · Desenvolvedor Oracle Forms / PL/SQL e API                                                            |
| E · Sem preferências                                      |                              10 146 | Catálogo geral e estado vazio de recomendações                                                                                                                       |

Na amostra D ficaram elegíveis 1 841 vagas de Tecnologia e IT e 627 de Saúde. O teste isolado do perfil A verificou ainda que Java Developer, Junior Backend Developer e Full Stack surgem, que a experiência sénior perde prioridade e que enfermagem, contabilidade e restauração ficam fora. Os testes incluíram metadados de trabalho parciais e exclusões explícitas.

## Fontes

| Fonte           | Resultado local                                                                                                              |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| OkEmprego       | Ativa com 9 654 vagas portuguesas                                                                                            |
| Bons Empregos   | Ativa com 492 vagas portuguesas quando a cache temporária está disponível                                                    |
| Jobicy          | Ativa com 21 vagas internacionais elegíveis para Portugal                                                                    |
| ITJobs          | Aguarda autorização escrita e chave. Paginação, bloqueio por intervalo e IDs estáveis validados em ambiente isolado          |
| Jooble Portugal | Aguarda autorização escrita e chave regional. Paginação, bloqueio por intervalo e IDs estáveis validados em ambiente isolado |
| BEP             | Aguarda feed ou exportação autorizados. Canal DGAEP confirmado                                                               |
| IEFP            | Aguarda dados de anúncios individuais e condições de utilização. Canal e-Balcão confirmado                                   |
| Remote OK       | Aguarda confirmação de cache, retenção e limites. Aviso exige ligação direta e atribuição nominal                            |

[Instruções de ativação, variáveis e fontes oficiais](SOURCE_ACCESS_GUIDE.md)

## Validação de ponta a ponta

O browser com o catálogo real carregou o índice e apresentou 1 075 resultados no perfil de Tecnologia e IT com Lisboa e trabalho híbrido ou remoto, contra 9 654 no modo geral. Nesse ensaio o feed temporário estava indisponível e a interface identificou cobertura parcial. Os 23 pedidos observados foram GET públicos sem corpo e sem preferências no URL. A revisão inspecionou capturas em desktop com anúncios reais e em telemóvel com perfil de teste. Os testes cobrem mudança de perfil, persistência do modo, pesquisas guardadas, favoritos, candidaturas, histórico e expiração da fonte temporária.

O CodeGraph foi usado antes e depois para rever a passagem do IndexedDB aos filtros, as recomendações e a ligação entre a configuração das fontes, o agendador e o D1. As validações de ITJobs e Jooble usaram dados isolados, sem pedidos autenticados. A revisão ocorreu em ambiente local.
