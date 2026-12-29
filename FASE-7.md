# CID-Resgate | Fase 7

Versão de ensaio construída sobre a [Fase 6](FASE-6.md), revisão c011b2b. As regras de prontidão, as validades dos cursos e as permissões mantêm-se. Esta fase dispensa novas migrações.

## Se a ligação falhar

| Situação | O que acontece | Como proceder |
| --- | --- | --- |
| A aplicação deteta falta de rede antes de gravar | O registo fica por enviar | Voltar a confirmar quando houver ligação |
| O servidor deixa de responder depois do envio | A aplicação procura no histórico cada combinação de operacional, manobra, data e posição | Aguardar a verificação antes de repetir |
| Só parte do lote aparece no histórico | Os elementos encontrados ficam confirmados. Os restantes continuam por confirmar | Usar **Verificar registos** e conferir o histórico antes de repetir qualquer elemento |
| A ligação volta com uma confirmação aberta ou um lote em preparação | A aplicação conserva o trabalho na página e avisa que os dados estão por atualizar | Concluir ou cancelar a operação e escolher **Atualizar dados** |
| Uma nova versão fica disponível | A versão atual mantém-se nas janelas abertas | Terminar o trabalho, fechar todas as janelas da Resgate e voltar a abrir com ligação |
| A aplicação instalada abre sem conseguir iniciar a sessão | O ecrã de entrada apresenta uma opção para recuperar o arranque | Restabelecer a ligação e tocar em **Voltar a carregar** |

A confirmação pelo histórico indica que o registo existe. Uma resposta perdida impede determinar se foi criado por aquele pedido ou se já existia. A aplicação evita atribuir uma contagem de novos registos nesses casos.

**As gravações nunca são reenviadas automaticamente pela aplicação.** As verificações pendentes e as seleções do lote permanecem apenas na memória da página. Se o sistema encerrar a aplicação, se a página for recarregada ou se a sessão terminar, consultar **Os meus registos** ou **Localizar registo** antes de repetir. O funcionamento sem rede não inclui uma fila de sincronização.

## Recuperação e atualização

- As leituras abrangidas pelo novo controlo de ligação podem ser repetidas uma vez após uma falha transitória. O limite total é de 15 segundos por consulta ou 30 segundos por página de uma consulta paginada.
- Quando uma gravação demora mais de dois segundos, surge um aviso para aguardar. A aplicação rejeita outro envio simultâneo para a mesma combinação. A base de dados mantém a restrição de unicidade definida na migração original.
- Ao regressar à aplicação com rede, o perfil é verificado novamente. Os dados são revistos quando a ligação regressa, muda o dia em Lisboa, há alterações nos cursos ou passaram pelo menos 60 segundos desde a última atualização de retoma. A aplicação adia a substituição de formulários e confirmações em curso. Uma alteração de acesso exige nova validação da sessão.
- Os recursos locais da aplicação ficam na cache `cid-resgate-f7-01`. A configuração Supabase, os pedidos de dados e as ligações com parâmetros de acesso ficam fora desta cache. Em futuras publicações, mudar o identificador da cache quando forem alterados os recursos locais, para que o navegador instale o novo conjunto.
- A ativação da versão em espera é gerida pelo navegador. A aplicação não força a troca de versão durante uma sessão.

## Ensaios com dados fictícios

Os 53 testes originais e os 49 testes em Node passaram. Oito testes da Fase 7 cobrem a repetição de consultas, a recusa de acesso, os prazos, a concorrência, a perda de respostas, os lotes parciais e o fim de sessão.

A bateria de interface passou em Chromium nos dois temas, com seis perfis e ecrãs de 320, 390 e 1280 píxeis. A perda simulada de resposta depois de gravar resultou numa única escrita. Também foi testado o regresso à aplicação depois de outro registo aparecer no histórico.

O ensaio da aplicação instalada usa um servidor local temporário, Chromium e um substituto do serviço de dados. Instala uma segunda versão com dois separadores abertos e uma posição por confirmar. Verifica a espera, a troca de cache após fechar as janelas, o arranque sem rede e a recuperação sem gravações.

Para repetir os testes na raiz do projeto com Node, Python, Playwright e Chromium disponíveis, executar em Bash.

```sh
node -e "import('./tests.js').then(t => { if (t.runAll().failed) process.exit(1) })"
node --test tests/*.test.mjs
CID_TEMA=light python tests/interface.py
CID_TEMA=dark python tests/interface.py
python tests/pwa.py
```

Antes da publicação, validar num iPhone com a aplicação instalada e num ambiente de homologação Supabase separado. Confirmar a mudança entre Wi-Fi e rede móvel, a recuperação depois de o sistema suspender a página, as permissões reais de cada perfil e a passagem da versão anterior para a nova.
