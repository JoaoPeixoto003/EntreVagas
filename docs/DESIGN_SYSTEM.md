# Nordic Green

EntreVagas pairs a centered wordmark and horizontal navigation with a narrow, readable work area. The overview uses a compact status strip and a divided list. Explore uses an inline toolbar and opens advanced filters in a dialog. The landing page gives the first action and the privacy promise the most space.

| Token              | Claro   | Escuro  |
| ------------------ | ------- | ------- |
| Fundo              | #F7FAF8 | #0F1513 |
| Superfície         | #FFFFFF | #161F1C |
| Superfície elevada | #FFFFFF | #1B2622 |
| Texto              | #14201B | #E8F1ED |
| Texto secundário   | #5D6B66 | #A4B2AD |
| Contorno           | #D7E1DC | #2B3834 |
| Primário           | #1F6B57 | #5FA58D |
| Primário ativo     | #175543 | #73B89F |
| Primário suave     | #DCEFE8 | #203B32 |
| Destaque           | #2B8A78 | #8FC9B6 |

Use charcoal on the light green dark-mode action surface and white on the light-mode primary action. Semantic bases are success #1F8A4C, warning #C98A18, danger #C94F4F and info #2F6FED. Use readable text and explicit labels with semantic tints.

Usar Inter local, espaçamento em múltiplos de 4 px e os tokens de raio, foco, transição e sobreposição. Nos controlos principais, manter alvos táteis de 44 px. A preferência de movimento reduzido desativa as transições aplicáveis. Os diálogos usam contenção de foco do Radix, sobreposição estilizada localmente e retorno de foco. Em largura reduzida, os formulários empilham e a navegação principal permanece horizontal.

## Verificação

O cabeçalho usa o PNG transparente aprovado, recortado à marca. O favicon é um recorte dos dois chevrons. No tema escuro um ajuste de luminosidade e saturação torna a mesma marca legível sobre o fundo do cabeçalho. O tema inicial usa a escolha guardada ou a preferência do sistema antes de a aplicação arrancar.

Nos pares verificados, o texto secundário tem contraste de 5,31:1 sobre o fundo claro e 7,66:1 sobre a superfície escura. Os textos dos botões principais obtiveram 6,37:1 e 6,04:1. O destaque em opções selecionadas no modo escuro atinge 6,46:1. Os limites dos campos atingem 3,06:1 no fundo claro e 3,60:1 na superfície escura.

A responsividade foi testada em Chromium a 1920, 1440, 1280, 1024, 768, 390 e 360 px. A revisão visual cobre capturas representativas a 1440, 1280 e 390 px nos dois temas. Os testes cobrem teclado, fecho com Escape, devolução do foco, estados vazios e casos de movimento reduzido. [Relatório Sprint 4](SPRINT_4.md)

## Fluxos v0.4

A entrada apresenta um ponto de início, um atalho para privacidade e três benefícios concretos. A visão geral põe os próximos passos antes das recomendações. Explorar destaca os filtros ativos e apresenta a contagem com a cobertura efetivamente disponível. O selo numérico de afinidade só aparece com dados comparáveis suficientes. Nos detalhes, a ação para o sítio original e o estado local da candidatura têm rótulos próprios.

## Espaço pessoal v0.3

Os formulários de oportunidade, candidaturas, pesquisas, CSV e cópias usam os diálogos e controlos já existentes. Campos opcionais de oportunidades e escolhas múltiplas mantêm-se recolhidos até serem pedidos. O histórico e as entrevistas usam linhas com data, estado e texto. A secção «As tuas pesquisas» usa ligações compactas no painel. A confirmação de importação mostra o âmbito e, quando aplicável, as duas notas antes da escolha.
