# CID-Resgate | Fase 2

**Versão de ensaio, baseada na Fase 1, revisão 29f056f.** O ramo inclui as duas fases e mantém a configuração de ligação vazia. A aplicação principal continua independente. Para homologar, usar um projeto de testes separado e uma origem própria da PWA.

## Regras aplicadas

Cada operacional elegível pesa uma vez na Companhia, mesmo quando os turnos têm dimensões diferentes. O cálculo individual é a média das manobras ativas aplicáveis ao operacional. O índice de cada turno usa a mesma regra sobre os seus membros. Um turno vazio tem um traço. Quem pertence à equipa, tem manobras aplicáveis e nunca treinou entra com zero.

| Indicador | Quem entra |
| --- | --- |
| Companhia e turnos | Operacionais e chefes de turno ativos com turno identificado e pelo menos uma manobra aplicável |
| Equipa | As pessoas selecionadas do próprio turno. Limpar a seleção repõe todas |
| Teleférico | Os membros internos com RT atribuído. Os externos aparecem em separado |
| Só teleférico | Apenas a manobra de Teleférico, se aplicável |

A presença da data de RT continua a determinar a atribuição ao Teleférico. A validade do curso é apresentada à parte. Esta versão não introduz um bloqueio automático por caducidade. A prontidão apresentada mede prática de instrução.

### Pontuação e cores

O último treino de cada manobra normal e de cada posição do Teleférico vale 100 pontos até 2 meses completos, 75 entre 3 e 5, 50 entre 6 e 8, 25 a partir dos 9 e zero sem registo. O dia de referência é o de Lisboa. Nos meses sem dia equivalente usa-se o último dia desse mês.

As posições 1, 2, T e VE têm pesos de 3, 1, 1 e 1, com divisão por 6. A última prática em qualquer posição continua identificada em separado. Os cálculos usam os valores sem arredondamento até à apresentação. Nos índices, verde começa nos 75%, amarelo nos 50%, vermelho nos 25% e preto abaixo de 25%. A cor da data individual continua a indicar a antiguidade da prática.

| Caso reproduzível | Valor esperado |
| --- | --- |
| Só posição 1 recente | 50% |
| Só posição 2, T ou VE recente | 17% |
| Posições 1 e 2 recentes | 67% |
| Quatro posições recentes | 100% |
| Uma manobra normal recente e só a posição 1 recente | 75% no índice individual |
| Turno com 75% e 50% individuais | 63% no turno |
| Os dois anteriores e mais três operacionais com 0% | 25% na Companhia |

### Datas e cursos

O curso é válido durante todo o dia do quarto aniversário. Um curso de 29/12/2022 só aparece caducado em 30/12/2026. A data final é visível no histórico. Se o aniversário de 29 de fevereiro não existir, considera-se 28 de fevereiro.

O RU inicial tem de existir e ser anterior ou igual ao primeiro RA ou RT. As renovações posteriores seguem a ordem cronológica de cada curso. As datas repetidas e futuras são recusadas. Só se corrige ou remove a data ativa. Uma renovação de RU pode ser removida se o RU inicial ficar preservado. Quando há data na ficha sem histórico, a interface pede a confirmação da data inicial. A migração não preenche lacunas por inferência.

### Histórico, relatório e auditoria

A atividade conta os registos entre o início e o fim do período, por turno no dia do treino. A prontidão usa as últimas práticas até ao fim do período, incluindo as anteriores ao início. O período em curso termina hoje. As mesmas datas orientam riscos, indicadores, quadros e tendência. O gráfico apresenta lacunas quando não há elegíveis.

A reconstrução usa as alterações auditadas dos perfis, manobras e turnos no final de cada dia em Lisboa. A auditoria de treinos e o CSV conservam, quando disponíveis, o número e o turno da época, o nome da manobra e a posição. Se faltar uma versão comprovada, a app assinala a estimativa baseada na informação disponível. Um treino sem vínculo identificável é assinalado em separado no relatório.

Os totais refletem os registos existentes à data de emissão, incluindo correções e entradas tardias. Registos entretanto eliminados não são recriados. A precisão depende da cobertura da auditoria. Para medir o desempenho numa base maior será preciso testar a leitura paginada dos eventos históricos com volume representativo.

## Validação

Foram usados dados fictícios e duas estruturas locais em PostgreSQL 17, uma baseada na instalação do repositório e outra no esquema observado. O teste de restauro compara as oito tabelas com 999, 1 000, 1 001 e 2 001 linhas em cada um dos três conjuntos maiores. Também testa a reversão da migração antes de a reaplicar.

| Verificação | Resultado local |
| --- | --- |
| Lógica JavaScript anterior e novos testes da Fase 2 | 53 e 21 aprovados |
| Permissões, sucessão e cursos depois de ambas as migrações | 41 e 16 verificações aprovadas |
| Chromium com respostas simuladas | Seis perfis, falhas de ligação, filtro, histórico, CSV, PDF e ausência de configuração |
| Larguras de ecrã | 320, 390 e 1280 píxeis sem deslocamento horizontal da página nos ecrãs testados |

### Repetir os testes

Na raiz do repositório, com Node 24, Python e uma instância PostgreSQL descartável preparada segundo [FASE-1.md](FASE-1.md), executar os comandos seguintes. Usar um ambiente Python isolado. O teste de interface interceta todas as ligações e simula o Supabase. Se já existir um Chromium local, a variável CHROMIUM_BIN permite indicar o executável.

```sh
node -e "import('./tests.js').then(t => { if (t.runAll().failed) process.exit(1) })"
node --test tests/prontidao.test.mjs
node tests/restauro.cjs
python -m pip install playwright
python -m playwright install chromium
python tests/interface.py
```

## Antes de publicar

1. Confirmar o ponto de recuperação da base, do Auth e da versão anterior do cliente. Manter a aplicação principal fora do ensaio.
2. Na base de homologação com o esquema original, aplicar uma única vez [db/fase1.sql](db/fase1.sql) e depois [db/fase2.sql](db/fase2.sql). Se a primeira migração já estiver aplicada, executar apenas a segunda. Manter o esquema privado fora da API.
3. Configurar a cópia de ensaio segundo a Fase 1. Validar as datas iniciais de perfis antigos sem histórico e confirmar com dados de teste a leitura dos eventos de auditoria.
4. Testar a autenticação e os convites reais do ambiente de homologação, os relatórios por turno e a atualização da PWA no iPhone e no computador. Confirmar a impressão nos dispositivos. Os ensaios locais usam respostas simuladas no navegador.
5. Se a atualização falhar antes do COMMIT, reverter a transação. Após o COMMIT, seguir o procedimento de recuperação coordenada da Fase 1. Não promover este ramo com a configuração em branco.
