# CID-Resgate | Fase 1

**Versão de ensaio.** Base de código inicial `163e1b9`. A configuração de ligação fica vazia de propósito. A aplicação recusa o início de sessão enquanto não existir uma configuração válida. Evitar integrar esta versão diretamente na aplicação principal. A alteração do cliente depende da atualização da base de dados.

## O que muda

| Perfil | Dados visíveis | Operações permitidas nesta versão |
| --- | --- | --- |
| Sem sessão, sem perfil ativo ou externo | Sem leitura dos perfis e treinos internos | Um destinatário autenticado pode consultar e aceitar o seu convite válido |
| Operacional | Perfil e histórico próprios, equipa ativa e última data por manobra e posição do seu turno | Registo individual |
| Gestor delegado | Histórico e indicadores do turno | Registo em lote e eliminação de registos no turno. Sem delegação ou desativação de contas |
| Chefe de turno | Histórico e indicadores do turno | Gestão do turno, delegação e desativação de operacionais do turno |
| Chefe das Cordas | Todos os turnos, fichas, cursos e auditoria | Gestão transversal, cópias, chefias e convites |

A equipa recebe os nomes, números e a indicação necessária para o teleférico. Os contactos e as datas dos cursos ficam de fora dessa consulta. O histórico acompanha o operacional ao mudar de turno. A delegação termina ao mudar de turno ou estado de atividade. Mantém-se a permissão anterior de o gestor eliminar registos do turno. A confirmação de palavra-passe nas ações sensíveis é feita na interface. As políticas na base validam o perfil e o âmbito dos dados, sem prova adicional de autenticação recente.

O convite de chefia dura 24 horas. O destinatário confirma na sua conta com e-mail verificado e o titular conclui a troca. O titular mantém a função até à conclusão. Um convite pendente pode ser cancelado. A troca do chefe de turno decorre numa única transação.

O carregamento distingue erros de resultados vazios. A impressão só fica disponível depois de gerar o relatório com sucesso. Fechar a escolha de posição volta a permitir o registo. O histórico identifica a posição. Os dados da sessão anterior são limpos ao sair.

## Repetir os testes locais

Usar uma instância PostgreSQL 17 descartável e exclusiva, com permissões para criar papéis. O teste liga apenas a 127.0.0.1 e à base vazia `cid_resgate_testes`. Requer uma instância sem os papéis anon e authenticated e sem esquema auth. Usar as variáveis PGPORT, PGUSER e o mecanismo local de autenticação do PostgreSQL. Executar na raiz do repositório com Node 24.

```sh
createdb -h 127.0.0.1 cid_resgate_testes
npm install --no-save --package-lock=false pg@8.16.3
node tests/restauro.cjs
node -e "import('./tests.js').then(t => { if (t.runAll().failed) process.exit(1) })"
```

O ensaio lê apenas a estrutura anterior ao bloco de dados iniciais de `Migrations/migração completa`. Cria um substituto local para o serviço de identidade. Testa a reversão da migração antes de a voltar a aplicar. Executa `tests/permissoes.sql` com identidades fictícias e proteção por linha ativa. Toda a preparação é revertida no fim. Não executar os ficheiros de testes nem a instalação original num projeto em uso.

| Ensaio realizado | Resultado |
| --- | --- |
| Testes JavaScript existentes | 53 passaram |
| Permissões, delegação, mudança de turno, RT, convites e chefias | 41 verificações passaram em dois turnos fictícios, incluindo falha durante a promoção |
| Restauro dos dados | Comparação integral das oito tabelas com 999, 1 000, 1 001 e 2 001 linhas em cada uma de registos, cursos e auditoria |
| Falhas de restauro | Recusados dados truncados, destino ocupado e identidade em falta |
| Chromium com respostas simuladas | Testados seis perfis, configuração em falta, posições e duplicados, cancelamento, consulta interrompida, impressão, exportações e falha de envio do convite |

As verificações do navegador foram feitas separadamente. Os comandos acima cobrem a lógica JavaScript e o PostgreSQL. A autenticação, o envio de e-mail e o serviço HTTP real do Supabase ainda precisam de homologação.

## Cópia e recuperação

O Chefe das Cordas pode gerar uma cópia JSON ou um script SQL. A leitura recolhe as oito tabelas num único estado da base. A exportação confere contagens e identificadores. Uma resposta grande pode exceder os limites de memória ou de tempo do ambiente. Medir esses limites antes da publicação.

Os ficheiros contêm dados pessoais em claro. Guardar com acesso restrito e armazenamento cifrado. A cópia abrange os dados da aplicação. As identidades do Supabase Auth e os convites pendentes ficam excluídos. Preservar separadamente o mecanismo de recuperação de Auth e os identificadores originais.

Para recuperar, preparar um destino isolado com a mesma estrutura, tabelas da aplicação vazias e identidades recuperadas. Inspecionar o SQL proveniente da cópia de confiança. Executá-lo como proprietário das tabelas. A transação preserva as chaves estrangeiras, suspende os gatilhos de utilizador durante a reposição e atualiza os contadores. Conferir os totais, as relações e o acesso de uma chefia e de um operacional antes de usar a base recuperada.

## Homologação e publicação

1. Preparar um projeto Supabase de testes separado, com a estrutura anterior e dados fictícios. Não reutilizar dados da aplicação principal. Manter `cid_priv` fora dos esquemas expostos pela API.
2. Rever e executar uma vez `db/fase1.sql` como proprietário. O script espera os objetos e políticas da versão de partida. Em caso de divergência, reverter a transação e rever o esquema. Confirmar os avisos do Supabase e os privilégios efetivos.
3. Na cópia de ensaio definir `window.SB_URL` e `window.SB_KEY` em `supabase-config.js` com o URL HTTPS e a chave publicável de testes. Nunca colocar uma chave secreta ou de serviço no cliente. Usar uma origem independente para a PWA e autorizar os redirecionamentos de acesso dessa origem.
4. Alinhar a política de palavras-passe no servidor com o mínimo de oito caracteres do formulário e verificar a disponibilidade da proteção contra palavras-passe comprometidas. Validar o primeiro acesso, recuperação, entrega de convites, mudança de turno e revogação em duas sessões. Verificar a atualização da PWA instalada no iPhone e no computador.
5. Antes de publicar, testar uma cópia recuperável, guardar a versão anterior do cliente e da configuração e preparar um ponto de recuperação completo da base e do Auth. Prever uma janela sem gravações. Aplicar a migração e o cliente em conjunto, com a configuração e identificação corretas do ambiente. Repetir os testes essenciais antes de permitir gravações.

**Reversão.** Antes da confirmação da migração pode usar-se ROLLBACK. Depois da confirmação, se a validação falhar, manter o acesso suspenso, recuperar o ponto anterior numa instância separada e validar permissões, vínculos e contagens antes de voltar a encaminhar utilizadores. Se já houve gravações, reconciliá-las antes da troca. Repor apenas os ficheiros estáticos deixa o cliente incompatível com a base atualizada.
