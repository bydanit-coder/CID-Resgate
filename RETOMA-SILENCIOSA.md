# Atualização silenciosa da CID-Resgate

Correção independente da R13 publicada; não inclui as chefias partilhadas R14 em teste e não altera as bases de dados ou as permissões.

- A retoma continua a verificar o perfil e as leituras após um minuto, ao recuperar a ligação ou quando solicitada. Consultar relatórios, auditoria, filtros ou fichas não é, por si, uma edição.
- O aviso de trabalho em curso só é apresentado quando há um rascunho alterado, uma confirmação de registo ou uma seleção de lote/eliminação. Os formulários sem alterações, a pesquisa focada, os modais de consulta e as operações que já estão em curso aguardam silenciosamente.
- Após terminar uma edição ou fechar uma interação que impedia a retoma, a app tenta atualizar automaticamente. A espera local não faz pedidos de leitura repetidos. As alterações introduzidas enquanto uma leitura decorre não são substituídas pelo resultado dessa leitura.
- Na auditoria são preservados o relatório já gerado, a seleção de datas por aplicar, os filtros e a página. O relatório continua a representar a consulta que o gerou explicitamente.
- Os avisos de falta de rede, falha de leitura e gravações por confirmar permanecem. A exportação da auditoria indisponível é bloqueada.

## Ensaios
`node --test tests/*.test.mjs`, `CID_ONLY_RETOMA=1 CHROMIUM_BIN=/caminho/chromium python tests/interface.py` (também com tema escuro), suíte completa de interface e `tests/pwa.py`. Dados fictícios; sem gravações ou acessos reais.
