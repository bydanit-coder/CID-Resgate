# R14 — Chefias de turno partilhadas

O Chefe das Cordas pode abrir a ficha de um operacional ativo da CID, mesmo sem RA, RU ou RT, e usar **Ações → Nomear chefe de turno**. A nomeação não substitui qualquer outro chefe. A opção inversa é **Retirar chefia de turno**. Ambas pedem confirmação por palavra-passe e ficam na auditoria.

A função de chefia é independente de qualificações, revalidações, participação, datas e conta. Uma ficha nomeada sem conta só terá acesso quando lhe for associada uma conta válida pelo fluxo existente. A chefia continua circunscrita ao turno, sem acesso a outros turnos. Aspetos como a participação em Cordas, a prontidão e os treinos não são alterados pela nomeação.

O novo RPC usa autorização do Chefe das Cordas, bloqueio do turno e versão da ficha; rejeita externos, inativos, pedidos concorrentes desatualizados, a retirada explícita da última chefia e a retirada da última chefia com conta confirmada enquanto a alternativa não tiver acesso confirmado. A antiga ação de substituição exige atualização do cliente. Não são alteradas as regras de transferência de turno e companhia, nem as políticas de acesso, perfis, contas, cursos ou registos existentes pela migração. Não é feita qualquer nomeação ou envio de convite automático nesta alteração.

## Publicação
Aplicar `db/fase14-chefias.sql` após R13; depois publicar o cliente com `node publicar.mjs`. Os clientes anteriores não podem executar a antiga ação de substituir a chefia; os restantes fluxos mantêm-se.

## Ensaios
- `node --test tests/*.test.mjs`
- `CID_PGLITE=/caminho/node_modules/@electric-sql/pglite/dist/index.js node tests/chefias-r14.mjs`: migrações 1–14 com identidades fictícias, dupla chefia, acesso sem curso, decisões de prontidão por ambos os chefes, isolamento por turno, revogação e proteção da última chefia, auditoria, identidade e histórico preservados.
- `CID_ONLY_CHEFIAS=1 CHROMIUM_BIN=/caminho/chromium python tests/interface.py` (também com `CID_TEMA=dark`): nomear, cancelar, retirar e verificar dois chefes simultâneos em 320, 390 e 1280 px.
