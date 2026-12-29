# CID-Resgate | Fase 6

Versão de ensaio construída sobre a [Fase 5](FASE-5.md), revisão 41e31bd. Mantém a identidade CID e os temas claro e escuro.

## Utilização no telemóvel

Os separadores ficam no fundo do ecrã quando há até 680 píxeis de largura e pelo menos 450 de altura. A barra deixa espaço para os gestos do sistema. Em ecrãs mais largos ou baixos, a navegação continua no topo.

O registo pessoal mantém dois toques. O primeiro abre a confirmação. O segundo confirma o nome e a data em **Registar hoje** ou escolhe a posição no Teleférico. Estas janelas abrem junto à base no telemóvel. Fechar, cancelar ou premir Esc interrompe a operação. O lote mantém a revisão final.

## Encontrar uma manobra

Quando há mais de seis manobras, as listas permitem pesquisar sem acentos.

- Em **Registar**, escolhe **Só disponíveis** para esconder manobras que já não podem ser registadas hoje. Uma manobra do Teleférico permanece disponível enquanto existir pelo menos uma posição por registar nesse dia. A contagem refere-se a cartões de manobras, independentemente do número de posições.
- Em **Equipa**, a pesquisa reduz a lista de cartões. O índice de prontidão mantém a seleção de operacionais. Para alterar a população considerada, abre **Filtrar operacionais**.
- No computador, a tecla **/** dá foco à pesquisa disponível em Registar, Equipa ou Turnos. Em Registar e Equipa, a tecla Enter sai do campo e mantém os resultados.

## Leitura e resposta

A percentagem final aparece assim que os dados estão disponíveis. Durante a atualização, a equipa mostra um traço e a indicação de carregamento. Quando não há elegíveis, o traço mantém-se acompanhado da indicação respetiva. O valor zero continua a ser apresentado como **0%**.

O painel distingue o número de operacionais elegíveis da quantidade de avaliações por cor. Cada avaliação corresponde a uma manobra aplicável a uma pessoa. O cálculo da Companhia mantém o mesmo peso para cada operacional elegível.

Os números, as validades de cursos e as posições passaram a ter mais espaço. **Hoje** identifica a prática do próprio dia. Se o sistema e o navegador comunicarem a preferência por maior contraste, a aplicação reforça o texto e os contornos. O tema do dispositivo e a escolha manual funcionam como na Fase 5.

## Ensaios locais

Comparação em Chromium com dados fictícios, toque simulado e área visível de 390 × 844 píxeis. A distância é medida entre o centro de cada botão e a base do ecrã, sem margem física do dispositivo.

| Controlo | Fase 5 | Fase 6 |
| --- | ---: | ---: |
| Equipa | 762 px | 32 px |
| Registar hoje | 357 px | 54 px |
| Posição 2 | 389 px | 126 px |

A comparação mede a posição dos controlos na interface. O conforto de utilização e a leitura ao sol dependem também do equipamento e das condições no local.

Para repetir os testes de lógica e interface, executar na raiz do projeto em Bash, com Node, Python, Playwright e Chromium disponíveis.

```sh
node -e "import('./tests.js').then(t => { if (t.runAll().failed) process.exit(1) })"
node --test tests/*.test.mjs
CID_TEMA=light python tests/interface.py
CID_TEMA=dark python tests/interface.py
```

A bateria cobre 320, 390 e 1280 píxeis de largura, a rotação do ecrã simulado, as posições do Teleférico, a mudança de dia em Lisboa, os filtros e os percursos anteriores. O ensaio de toque verifica que a pesquisa e a seleção de operacionais na equipa já carregada não fazem novos pedidos ao serviço de dados.

A cache dos recursos visuais passa para `cid-resgate-f6-01`. Para confirmar a atualização da aplicação instalada, testar num iPhone com uma configuração de homologação separada. Verificar os gestos junto à barra inferior, a abertura e o fecho do teclado, a leitura no exterior e os registos de cada perfil. Mantêm-se as migrações anteriores, sem alterações de permissões ou de base de dados nesta fase.
