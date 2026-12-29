# CID-Resgate | Fase 5

Versão de ensaio construída sobre a [Fase 4](FASE-4.md), revisão ec70ea9. A referência visual foi a [Escala-CID](https://github.com/bydanit-coder/Escala-CID/tree/39f9bd84963d176ebaee69db5932dbc6cf99b182).

## Como escolher o tema

Na primeira abertura, a Resgate acompanha o modo claro ou escuro do dispositivo. O botão com a lua ativa o modo escuro. O botão com o sol ativa o modo claro. Ambos estão disponíveis no início de sessão e no cabeçalho da aplicação.

Para voltar à seleção automática, abre o manual no ícone do livro e escolhe **Usar tema do dispositivo** na secção **Aparência**. Esta opção também está no ecrã de entrada. Quando já está ativa, o texto indica **A seguir o tema do dispositivo**.

O navegador guarda a escolha em `cid-theme` e atualiza os restantes separadores da mesma origem. A preferência é local e aplica-se a quem usar esse perfil do navegador. Não é enviada ao Supabase nem é sincronizada entre domínios ou equipamentos. Se o navegador recusar a gravação, a alteração mantém-se na página aberta.

## O que muda

- A entrada e o cabeçalho usam o logótipo CID da Escala, o brasão da Resgate e o fundo azul-marinho. O traço vermelho identifica o separador ativo.
- Em telemóvel, os separadores ficam numa segunda linha e mantêm-se acessíveis ao deslocar a página. Em computador, o registo e a consulta de instrução podem ficar lado a lado.
- Os cartões, formulários, listas, janelas, alertas, gráficos e relatórios usam cores próprias de cada tema. Mantêm-se os valores, as designações dos estados de prontidão e a distinção entre 0% e ausência de elegíveis.
- A impressão e a exportação em PDF mantêm fundo branco. Ao editar o período, o relatório anterior é retirado de imediato para que o botão **Gerar** permaneça no mesmo lugar durante o clique.
- A cache da aplicação passou para `cid-resgate-f5-01` e inclui os recursos do tema. A autenticação e os registos continuam a depender da ligação ao serviço.

As regras de cálculo, os acessos e os prazos da Fase 4 mantêm-se. Esta fase dispensa novas migrações.

## Verificação local

Foram usados dados fictícios e Chromium. A bateria de lógica passou nos 53 testes originais e nos 41 testes adicionais. A interface foi testada nos dois temas a 320, 390 e 1280 píxeis. A verificação incluiu a alteração do tema do sistema, a escolha manual, a reabertura, a reposição do modo automático, a sincronização entre separadores, a falha de armazenamento e a impressão A4.

Também foram verificados o cabeçalho a larguras intermédias e o carregamento dos recursos visuais da cache local sem rede.

Para repetir os testes de lógica e interface com as dependências das fases anteriores, executar na raiz do projeto em Bash.

```sh
node -e "import('./tests.js').then(t => { if (t.runAll().failed) process.exit(1) })"
node --test tests/*.test.mjs
CID_TEMA=light python tests/interface.py
CID_TEMA=dark python tests/interface.py
```

Antes da publicação, validar a atualização da aplicação instalada num iPhone, o teclado e os gestos. Confirmar os percursos com uma base de homologação separada e as migrações das fases 1 e 2. A configuração do projeto de ensaio continua vazia.
