# CID-Resgate | Fase 4

**Versão de ensaio** baseada na [Fase 3](FASE-3.md), revisão dbbff51. O objetivo é encurtar o registo, facilitar a consulta e permitir a revisão do lote antes da gravação. Mantêm-se o cálculo da prontidão, as validades dos cursos e as permissões anteriores. Não há migrações novas.

## Registar uma manobra

No separador **Registar**, cada cartão mostra o estado da manobra. Para registar uma prática do dia, toca no cartão e confirma o nome e a data em **Registar hoje**. No Teleférico, o segundo toque é a escolha da posição. Fechar, cancelar ou premir Esc deixa os dados inalterados.

Uma manobra normal já registada nesse dia fica assinalada. No Teleférico, só ficam indisponíveis as posições já registadas. A data segue a hora de Lisboa. Se mudar entre a abertura do diálogo e a confirmação, é preciso voltar a escolher a manobra.

Ao tocar na contagem junto à data, abre-se o histórico pessoal. Com mais de seis manobras, a pesquisa aceita nomes com ou sem acentos e o painel de instrução aparece antes da lista, para manter visíveis os avisos dos cursos. Este limite é uma escolha inicial de interface.

## Consultar a equipa e as fichas

- A navegação fica no topo ao percorrer listas longas. No telemóvel, **Relatórios** inclui a auditoria.
- Em **Equipa**, a seleção continua identificada com o filtro fechado. **Limpar seleção** repõe o turno inteiro.
- Em **Turnos**, o Chefe das Cordas pode pesquisar pelo número. O regresso da ficha conserva a pesquisa. Uma ficha aberta pelo número no Teleférico permite voltar diretamente a esse ecrã.
- O formulário **Adicionar operacional** abre a pedido. A confirmação por palavra-passe das operações sensíveis mantém-se.

## Rever um lote

A Gestão verifica os pares de operacional e manobra. A contagem exclui quem não tem RT nas manobras de Teleférico e quem está limitado ao Teleférico nas restantes manobras. As exclusões são apresentadas separadamente.

Com a seleção feita, tocar em **Rever**, indicar as posições necessárias e conferir a data, os números e as posições na confirmação final. Cancelar em qualquer destes passos interrompe o lote inteiro antes do envio. A contagem de revisão representa os registos aplicáveis. A base de dados pode ainda ignorar duplicados. O resultado distingue os registos guardados dos duplicados.

Se a leitura falhar, **Tentar novamente** volta a carregar os dados. Se a gravação não for confirmada, consultar **Os meus registos** ou **Localizar registo** antes de repetir. Uma nova tentativa de leitura não volta a enviar o lote.

## Validação local com dados fictícios

| Cenário | Resultado |
| --- | --- |
| Testes de lógica | 53 originais e 41 em Node, incluindo 7 novos testes desta fase |
| Chromium com respostas simuladas | Seis perfis, larguras de 320, 390 e 1280 píxeis |
| Registo pessoal | Pesquisa sem acentos, confirmação, cancelamento, histórico, repetição por posição e interrupção da ligação |
| Lote com dois operacionais e duas manobras | Duas combinações elegíveis em quatro, uma exclusão por falta de RT e outra por restrição ao Teleférico. Cancelar não gravou linhas. A confirmação gravou duas na data escolhida |
| Navegação | Filtro fechado, regresso à pesquisa e ao Teleférico, mudança de dia com a aplicação aberta e retomada da sessão |
| Relatórios e dados | CSV, impressão simulada em PDF, permissões e restauro local com 999, 1 000, 1 001 e 2 001 linhas nos conjuntos maiores |

Repetir na raiz do repositório, com as dependências das fases anteriores. O último comando requer a instância PostgreSQL descartável descrita na [Fase 1](FASE-1.md).

```sh
node -e "import('./tests.js').then(t => { if (t.runAll().failed) process.exit(1) })"
node --test tests/*.test.mjs
python tests/interface.py
node tests/restauro.cjs
```

A configuração do repositório continua vazia. Antes de publicar, usar uma base de homologação separada com as migrações das fases 1 e 2. Confirmar a autenticação e o registo com as permissões reais de cada perfil. Testar a atualização da PWA, o teclado e os gestos no iPhone e no computador. Os ensaios em Chromium usam um serviço de dados simulado e não exercitam a atualização da PWA instalada.
