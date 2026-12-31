# R12 — Efetivo do turno e prontidão

- Apenas as fichas da CID-Resgate. Não existe importação ou sincronização com a Escala-CID.
- Na vista Efetivo → Equipas → Turno aparecem todos os internos ativos com RU, RA ou RT, mesmo sem equipa. As inscrições existentes sem qualificação por confirmar continuam visíveis.
- A seleção de Cordas no turno só modifica `equipa_cordas`, com a confirmação e versão da ficha já usadas pela aplicação. Não interfere com qualificações, revalidações, identidade, registos ou teleférico.
- Os internos ativos com RT assinalado têm inscrição no teleférico automática, mesmo sem data. O normalizador SQL protege a regra também no registo do curso, reativação e alteração direta. A inscrição dos externos continua independente. RT por confirmar já inscrito mantém-se visível com aviso.
- Os índices de Cordas e Teleférico são apresentados separadamente na gestão. A média geral e a lógica anterior à mudança não são reescritas.
- Não se altera a classificação da ficha 381 (é um trabalho independente de identidade/permissões).

## Ensaios (sem acesso à produção)
- `node --test tests/*.test.mjs`
- `tests/interface.py`, com a Supabase fictícia.
- `tests/turnos-r12.mjs` com PostgreSQL PGlite 0.3.15 em memória. Verifica migração R10→R12, atribuições, auditoria, identidade e RLS.

## Publicação
Aplicar primeiro `db/fase12-turnos.sql` numa base de homologação e testar a compatibilidade das funções já instaladas. A migração atualiza apenas as fichas internas ativas com RT que não estavam inscritas, com auditoria normal. Depois publicar o cliente com o processo `publicar.mjs`. Não executar só a alteração de interface, nem modificar os relatórios históricos.
