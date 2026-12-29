# CID-Resgate | Fase 3

O **Planeamento da instrução** reúne práticas por confirmar, prioridades de treino, prazos dos cursos e a evolução da prontidão. O ramo de ensaio parte da Fase 2, revisão de45bea. Não há migrações adicionais nem alterações às permissões.

## Onde consultar

| Perfil e ecrã | Informação disponível |
| --- | --- |
| Operacional, gestor ou chefe de turno em Registar → A minha instrução | Prioridades, posições, cursos e evolução pessoais |
| Operacional em Equipa | Prioridades e cobertura do próprio turno, limitadas à seleção de operacionais |
| Gestor ou chefe de turno em Equipa | Também pode consultar as contagens e a evolução do grupo selecionado |
| Chefe das Cordas em Visão Geral | Painel da Companhia com filtro por operacional, detalhe por turno e análise do Teleférico |
| Chefe das Cordas em Turnos → ficha interna | Histórico de prontidão, prioridades e prazos individuais |

Os cursos dos colegas ficam fora da vista Equipa. Os perfis inativos e os externos não entram no planeamento. Quando há várias pessoas no painel, o seletor também atualiza o resumo e a contagem de avisos.

## Interpretação

- **Prioridades**. Começar por confirmar os casos sem registo. A seguir aparecem as práticas com nove ou mais meses completos, as de seis a oito e as de três a cinco, com a data mais antiga primeiro. A partir da R3, só as manobras de resgate com cordas entram nesta lista. As práticas a verde ficam de fora. As quatro posições do Teleférico têm uma área própria e ficam fora da ordenação e dos totais de prioridades.
- **Teleférico**. A cobertura conta os operacionais distintos com registo em cada posição nos últimos 90 dias, incluindo hoje. A posição com menos pessoas surge primeiro. Em caso de empate, aparece primeiro a que tiver mais pessoas sem qualquer registo. Abrir uma posição mostra quem não tem prática recente e a última data conhecida. Quando o perfil tem acesso ao histórico, a frequência conta uma prática por pessoa, dia e posição. Cinco treinos na mesma posição em dias diferentes feitos pela mesma pessoa aumentam a frequência em cinco e a cobertura em um.
- **Cursos**. As datas por confirmar e os cursos caducados aparecem primeiro. Os avisos seguintes distinguem o último dia, os próximos 30 dias e o intervalo de 31 a 90 dias. O RA substitui o RU na lista de prazos. O RT é independente. O curso feito a 29/12/2022 continua válido em 29/12/2026 e caduca em 30/12/2026. A data de referência muda à meia-noite de Lisboa e é verificada ao retomar a aplicação.
- **Evolução**. O gráfico apresenta cinco fins de mês e o dia atual. A variação em pontos percentuais compara hoje com o fim do mês anterior. Cada operacional elegível pesa uma vez na Companhia. Um traço significa ausência de elegíveis. Zero significa que havia elegíveis e nenhuma prática pontuada.

Os 90 dias de cobertura e os limites de 30 e 90 dias para avisos são opções iniciais de ensaio. A prontidão mantém os meses completos e os pesos da [Fase 2](FASE-2.md). Os dois critérios podem dar indicações diferentes perto da fronteira de três meses.

Com acesso à auditoria, o cálculo reconstrói os membros, turnos e manobras de cada mês. Se os eventos forem insuficientes, os meses estimados são identificados. Sem auditoria, os meses anteriores são estimativas com base no grupo e nas manobras atuais, respeitando a data de criação da ficha quando disponível. As correções posteriores ao histórico podem mudar os valores.

Os avisos aparecem na aplicação. O painel não envia mensagens, não agenda sessões, não grava treinos nem altera habilitações. Os pedidos de contagens e evolução são feitos quando se abre cada vista. Uma falha de leitura permite nova tentativa e não é apresentada como uma contagem de zero.

## Ensaio local

O cenário fictício tem cinco operacionais e quatro turnos. No primeiro turno, duas pessoas têm índices de 75% e 50%. Nos outros três turnos há uma pessoa por turno com 0%. O painel deve mostrar 63% no primeiro turno e 25% na Companhia. Uma pessoa com prática na posição 1 entre duas elegíveis dá cobertura de 1 em 2. As outras três posições mostram 0 em 2.

Para repetir os testes na raiz do repositório, usar Node 24, Python com Playwright e Chromium. O ensaio de restauro requer uma instância PostgreSQL descartável preparada segundo a [Fase 1](FASE-1.md).

```sh
node -e "import('./tests.js').then(t => { if (t.runAll().failed) process.exit(1) })"
node --test tests/*.test.mjs
python tests/interface.py
node tests/restauro.cjs
```

A bateria inclui 53 testes originais, 21 da Fase 2 e 13 de planeamento. O ensaio em Chromium usa respostas simuladas para seis perfis, larguras de 320, 390 e 1280 píxeis, interrupções de ligação, mudança de dia, filtragem, relatórios, CSV e impressão em PDF. O restauro compara as oito tabelas com 999, 1 000, 1 001 e 2 001 linhas nos conjuntos maiores.

## Antes de publicar

A configuração do repositório permanece vazia. A homologação requer uma origem de ensaio separada e uma base de testes com as duas migrações anteriores. Seguir os passos de configuração e recuperação da [Fase 2](FASE-2.md). Confirmar a autenticação e a leitura com as permissões reais de cada perfil, a rapidez da evolução com histórico representativo e a atualização da PWA instalada no iPhone e no computador. Não foram usados dados reais nesta bateria.
