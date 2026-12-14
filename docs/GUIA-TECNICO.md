# iReportWeb: guia técnico

Referência detalhada de uso, limites, implantação, desenvolvimento e segurança. A apresentação para quem usa o
editor está no [README](../README.md); o desenho completo, em [`DESENHO.md`](DESENHO.md).

Estado: cards 1 a 19 integrados (12/12/2026): abrir, editar no designer e no XML, avisos de compatibilidade, salvar e
rascunho, cadastro de dados, editor de expressões, editor da query, compilar e preview PDF no servidor, abrir e salvar
nos Relatórios Formatados do Sankhya, gráficos e código de barras. Desvios e pendências: seção 6 do desenho.

## Uso

- **Abrir:** pelo botão **Abrir** (Ctrl+O) ou arrastando um ou vários `.jrxml` para o editor. Sem documento, o canvas
  oferece Abrir arquivo, Abrir do Sankhya e Novo (A4 retrato, A4 paisagem ou subrelatório). Cada arquivo vira um documento, e
  ganha uma aba na segunda barra, com o nome, a origem e ● quando alterado. Clique, setas e Enter na faixa trocam o
  documento; Alt+PageDown/PageUp vão ao próximo/anterior de qualquer lugar; × ou Delete na aba fecha, pedindo
  confirmação se houver alteração. Cada documento lembra a própria seleção, a aba Designer/XML e a rolagem do canvas. XML malformado abre
  direto na aba XML, com o erro e o cursor na linha; o Designer fica desabilitado até o XML corrigido ser aplicado. JRXML
  7 (Jaspersoft Studio 7), raiz diferente de `jasperReport` ou DOCTYPE fora da DTD do JasperReports não abrem; o motivo
  aparece num aviso acima do canvas.
- **Ajustes ao JR 4.0.0:** ao abrir um arquivo do Studio 6 (`uuid`, `textAdjust`, `paragraph`...), o editor converte e
  avisa numa faixa acima do canvas ("4 ajustes para o JR 4.0.0", com ver e desfazer).
- **Avisos:** a barra de status conta erros (✖) e avisos (⚠) de compatibilidade, refeitos 300 ms depois de cada
  mudança. O clique abre a lista: cada linha mostra severidade, regra, mensagem e elemento, e o clique nela seleciona o
  elemento. **Validar no servidor** carrega o arquivo com o JasperReports 4.0.0 do Sankhya (`validar-carga`), sem
  travar a edição; os erros dele vêm com linha e coluna e levam à aba XML.
- **Ver:** a página aparece em escala de 1 pt = 1 px, com margens em cinza e as bandas empilhadas. O nome da banda fica
  à esquerda e a altura à direita. Elementos que o editor ainda não desenha (crosstab, `jr:table` e os tipos de gráfico fora da
  paleta) aparecem hachurados com o nome da tag e são preservados. Campos de texto (`textField`) aparecem com a fonte e a cor do
  elemento, a expressão numa linha só e um fundo azul leve. Clicar num elemento, numa banda (ou no nome dela, à
  esquerda) ou na página mostra a tag e os atributos no painel da direita; a barra de status mostra a posição e o
  tamanho.
- **Teclado:** com o canvas em foco, Tab e Shift+Tab selecionam o próximo e o anterior elemento (passando do último, o
  foco sai do canvas) e Esc limpa a seleção. Na barra de ferramentas e nas abas Designer/XML/Preview, Tab entra uma
  vez e as setas, Home e End andam entre os botões. Alt+1, Alt+2 e Alt+3 trocam Designer, XML e Preview (fora dos
  campos); no Preview, Alt+3 gera o PDF. A tecla ? (ou o botão ? da barra) mostra a lista de atalhos.
- **Barra de ferramentas:** o que não cabe na largura (iframe estreito) vai, pelo fim, para o menu **⋯** (Mais), que
  só aparece quando falta lugar: primeiro Query, Compilar/Preview e os menus de layout; Abrir e Salvar ficam sempre
  à vista, e desfazer/refazer até 800 px. A barra nunca rola na horizontal. Esc ou clique fora fecham o menu.
- **Salvar (Ctrl+S) e Baixar cópia (Ctrl+Shift+S):** gravam o documento em UTF-8, com o final de linha do original
  (arquivo do iReport aberto e baixado sem mudança sai igual ao original). Documento local: os dois baixam o `.jrxml` e
  o marcam como salvo. Documento do Sankhya: Salvar vira **Salvar no Sankhya**, que confere os erros do cliente e da
  `validar-carga` e recusa o envio com qualquer erro (um Validar no servidor, Compilar ou preview sem erro, sem edição
  depois, já vale e não repete a chamada); Baixar cópia baixa sem tocar no Sankhya. Com erro de compatibilidade, o
  download pede confirmação ("Baixar mesmo assim").
- **Compilar e Preview:** Compilar roda o JasperReports 4.0.0 do Sankhya sobre o relatório e os subrelatórios abertos
  no editor; os erros vão para a lista de avisos e o clique leva ao elemento. A aba Preview pede os parâmetros
  (`isForPrompting` e os `PK_`/`P_` do Sankhya) e mostra o PDF gerado com os dados do Sankhya. Relatório aberto do
  Sankhya usa os subrelatórios do mesmo número (NURFE) abertos no editor, e não um arquivo local com o mesmo nome. O
  editor de expressões tem **Validar no servidor**, que compila só a expressão do diálogo, sem gravar.
- **Relatórios do Sankhya:** **Abrir do Sankhya** lista os Relatórios Formatados (busca pela descrição ou pelo
  número, 50 por página) e abre todos os arquivos do relatório escolhido em abas ("Sankhya #NURFE"). **Salvar no
  Sankhya** mostra o relatório e o arquivo de destino, baixa antes a cópia de segurança (o arquivo como está no
  Sankhya) e envia pelo mesmo caminho da tela Relatórios Formatados, com a sessão e as permissões do usuário. Depois
  do envio, o editor relê o arquivo no Sankhya e só marca salvo se ele voltar com o conteúdo enviado; senão avisa a
  divergência. Se o arquivo ou o relatório (a data de última alteração) mudou no Sankhya depois da abertura, o diálogo
  avisa e pede "Sobrescrever"; o diálogo também volta se o Sankhya mudar enquanto ele está aberto. Editar o documento
  depois de pedir o envio cancela o envio (salve de novo). Só abre relatório que aparece para o usuário na tela
  Relatórios Formatados. Arquivo com nome acentuado não pode ser salvo no Sankhya (o envio da tela troca o nome):
  renomeie no Sankhya ou use Baixar cópia.
  **O Sankhya devolve o JRXML reescrito**: sem comentários nem linhas em branco, em UTF-8 e com a propriedade
  `ireport.definition` (o editor avisa ao abrir). Salvar no Sankhya grava esse conteúdo; comentários acrescentados
  ficam no banco, mas não voltam na próxima abertura.
- **Rascunho:** documento editado vai para o IndexedDB do navegador (base `ireportweb`) 2 s depois da mudança. Ao
  reabrir o editor, cada rascunho do mesmo usuário do Sankhya aparece com Recuperar rascunho e Descartar; rascunho
  com mais de 7 dias é apagado. Salvar ou fechar apaga o rascunho do documento. Sair com alteração não salva pede
  confirmação. O IndexedDB fica no perfil do navegador: quem usa o mesmo perfil consegue ler os rascunhos.
- **Paleta:** texto fixo, campo de texto, imagem, linha, retângulo, elipse, frame, subrelatório, quebra, gráficos de
  pizza, barras e linhas e código de barras (barbecue; só em arquivo com namespace, o com DTD recusa). Arraste o
  item até uma banda ou frame; ou clique no item e desenhe a caixa no designer (clique sem arrastar usa o tamanho
  padrão; Esc cancela); ou, com uma banda, frame ou elemento selecionado, Enter no item insere no contentor dele, em
  0,0 (Enter seguido vai para 10,10, 20,20...). No arrasto, o rótulo mostra o tamanho e o destino ("Elipse · 100×50 pt em
  band · title"), e o contentor de destino fica realçado. Cada criação é um passo de desfazer. Imagem e subrelatório seguem a
  convenção do Sankhya (`$P{PDIR_MODELO} + "logo.png"`, com `onErrorType="Blank"` para o logo ausente não derrubar
  o relatório, e `$P{SUBREPORT_DIR} + "<key>.jasper"`) e declaram o parâmetro se faltar.
- **Gráficos e código de barras:** no designer aparecem como ícone e legenda (os dados só no Preview). O painel tem o
  grupo **Gráfico** (título, legenda, **Dataset**: o principal ou um `subDataset` do relatório, com a conexão do
  relatório; chave e valor da pizza, ou série, categoria e valor da primeira série de barras e linhas; rótulos dos eixos
  e orientação) e o grupo **Código de barras** (código e os atributos do componente, como o tipo: Code128, EAN13...).
  O ƒx de uma expressão do gráfico lista os campos do dataset dele. Várias séries, parâmetros do subDataset e outros
  tipos de gráfico ficam pela aba XML. QR Code não existe no JR 4.0.0.
- **Subrelatório:** duplo clique num `subreport` (ou o botão ⤵ Subrelatório) abre o arquivo dele pela expressão
  literal (`$P{SUBREPORT_DIR} + "Itens.jasper"` vira `Itens.jrxml`) ou, sem ela, pelo `key`. A expressão nunca é
  executada. Se o arquivo não estiver aberto, o editor pede para escolhê-lo, porque o navegador não lê a pasta; num
  relatório do Sankhya, ele vem do mesmo relatório.
  ⤴ Relatório pai volta ao documento de onde se veio.
- **Expressões:** o ƒx de qualquer expressão no painel de propriedades, ou Enter, F2 e duplo clique num campo de
  texto, abrem o editor de expressão: a expressão, a class (quando a propriedade tem), e a lista de campos, variáveis e
  parâmetros do dataset do contexto (o `subDataset` dentro de `jr:table` e `jr:list`), com o tipo, e de trechos
  prontos (data, número em pt-BR, texto e número sem nulo, presets de zebra no "Imprimir quando"). Duplo clique ou Enter
  insere no cursor; com texto selecionado, o trecho o envolve. Enquanto se digita, aparecem sem bloquear: parênteses,
  colchetes, chaves e aspas sem par, comentário `//` no fim (o JR 4.0.0 não compila), referências que não existem no
  dataset, class que não aceita o tipo da referência e, em relatório Java, diamond, lambda, `::`, `0b` e `1_000` (o
  servidor compila em nível 1.5). Ctrl+Enter aplica num passo de desfazer, em todos os elementos selecionados; Esc
  cancela. A expressão nunca é executada no navegador.
- **Dados do relatório (inspector):** clique direito (ou Shift+F10) numa categoria ou num item de Estilos,
  Parâmetros, Campos, Variáveis ou Grupos: **Novo**, **Renomear** (também F2 no item) e **Excluir**, cada um um passo de desfazer. O nome
  é recusado se não for identificador Java, se repetir outro do dataset ou se colidir com um embutido do JR
  (`REPORT_CONNECTION`, `PAGE_NUMBER`, `<grupo>_COUNT`...). Renomear oferece atualizar os usos (`$P{}`, `$P!{}`,
  `$F{}`, `$V{}` nas expressões e na query, também dentro de literais e comentários, como o JR lê; `style`, atributos
  de grupo, `sortField`, `returnValue`); texto fixo, descrições e `$R{}` não mudam. Excluir com uso avisa quantos e
  pede confirmação; referência a definição que não existe vira erro de compatibilidade. Novo grupo já vem com cabeçalho e
  rodapé; no estilo, "Novo estilo condicional" cria um `conditionalStyle`. O Novo parâmetro tem os padrões do
  Sankhya: `PDIR_MODELO` e `SUBREPORT_DIR` com um clique, `PK_<CAMPO>` e `P_<FILTRO>` (com descrição e
  `nomeTabela`). Arrastar um campo, parâmetro ou variável do inspector para uma banda cria o campo de texto com a
  `class` certa (no detail, também o rótulo no columnHeader); os de subDataset são recusados com aviso. Classe, cálculo, expressões e demais atributos de cada
  definição ficam no painel de propriedades.
- **Query:** o botão Query da barra abre a query do dataset da seleção (o subDataset selecionado no inspector, um
  campo dele, ou a `jr:table`/`jr:list`, o gráfico ou o crosstab selecionado, pelo dataset que ele mesmo alimenta) ou,
  sem isso (banda, frame, página), a do principal, com o `language` dela. Duplo
  clique ou Enter insere no cursor um `$P{}` da lista de parâmetros do dataset, ou um nome de tabela ou coluna do
  dicionário do Sankhya (busca pelo início do nome, `TDDTAB`/`TDDCAM`). Parâmetro citado na query e não declarado é
  avisado. **Ler campos** pede ao servidor as colunas da query sem executá-la (`metadados-query`: só o describe do
  Oracle); `$P!{X}` sem valor padrão literal pede o texto, usado só na leitura. Aparece a diferença com os campos
  declarados (comparados sem diferenciar maiúsculas, como o JR): campos novos vêm marcados; a troca de class só aparece
  quando o JR 4.0.0 não lê a coluna na class declarada (número lê qualquer número, `String` lê tudo, as datas se leem
  entre si) e vem desmarcada se o campo tem uso; campos que não aparecem nas colunas (por exemplo depois de renomear um
  campo) vêm desmarcados, com os usos; colunas sem nome de campo possível (expressão sem alias, repetida) ficam de
  fora. Campo em uso só é excluído ou muda de class com a confirmação (**Confirmar e aplicar**). Enter no valor de
  um `$P!{}` lê de novo; editar a query descarta a leitura. Aplicar (ou Ctrl+Enter) grava a query e a escolha num passo de desfazer. As classes seguem o
  JDBC: `NUMBER` vira `BigDecimal`, `DATE`/`TIMESTAMP` viram `Timestamp`, `CLOB` vira `String`, `BLOB`/`RAW`
  viram `InputStream`; os tipos do SQL Server também são mapeados. No SQL Server (leitura desligada no servidor) ou sem
  servidor, a mensagem diz o motivo e os campos se criam à mão no inspector; o resto do editor funciona.
- **Novo▾:** relatório A4 retrato, A4 paisagem ou subrelatório, em Java, aberto como documento local.
- **Tema e painéis:** ◐ troca entre claro e escuro (segue o sistema até a primeira escolha). ◧ recolhe a paleta e o
  inspector; ◨ recolhe as propriedades. Com o iframe abaixo de 1100 px, os painéis abrem por cima do canvas, um por
  vez, e Esc dentro dele o fecha. O tema e o estado dos dois painéis ficam salvos no navegador (`localStorage`, prefixo
  `ireportweb:`).

## Limites

- **Só JasperReports 4.0.0** (o do SankhyaOm): o que o 4.0.0 não conhece é recusado ou convertido ao abrir; JRXML 7
  (Jaspersoft Studio 7) não abre. Expressões Java compilam em nível 1.5 (sem diamond, lambda, try-with-resources) e
  classe anônima ou interna numa expressão não funciona no servidor.
- **Preview aproximado:** até 500 linhas (também em cada subrelatório e nos datasets de gráfico e tabela), 50 páginas e
  30 s, uma execução por usuário e duas no servidor; o resultado final é o do Relatórios Formatados. Só query
  `SELECT`/`WITH`. Compilar e preview exigem inclusão ou alteração em Relatórios Formatados (ou SUP).
- **SQL Server:** não testado com um Sankhya real; Ler campos fica desligado nesse dialeto.
- **Sankhya:** o JRXML volta reescrito (sem comentários nem linhas em branco); arquivo com nome acentuado não pode ser
  salvo pelo editor; só relatórios do tipo da tela Relatórios Formatados.
- **Pela aba XML:** várias séries de gráfico, parâmetros e criação de subDataset, Renomear e Excluir de subDataset e
  scriptlet, barcode4j e os outros tipos de gráfico.
- **Navegador:** não lê a pasta do servidor (subrelatório fora do editor é pedido ao usuário); o rascunho fica no perfil
  do navegador.

## Implantação

1. Gere o zip: `npm run empacotar` (`ferramentas/empacotar.mjs`, gera `iReportWeb.zip`).
2. No Sankhya, no **Construtor de Componentes de BI**, crie um componente HTML5 com o título **`iReportWeb`**, envie o
   zip e use `index/index.jsp` como ponto de entrada. O Construtor grava o título em maiúsculas (`IREPORTWEB`). Para
   atualizar uma base que já tem o componente, envie o zip novo no mesmo componente em vez de criar outro.
3. Libere o componente na **Autorização de Customizações**. Sem isso, o Sankhya responde 403 ao abrir.

Dentro do dashboard, o editor tira a moldura nativa: o painel de filtros recolhido, as faixas brancas e o botão
"Imprimir Gráfico". A barra de título da janela fica, porque tem os botões de edição.

**Arquivos estáticos.** Os `.js` e `.css` são servidos direto da pasta que o Sankhya extrai do zip
(`/mge/html5component/<NUGDG>_<data>/index/app/...`), com `import` relativo entre módulos. Isso foi confirmado pela
sonda no Sankhya 4.36 local (detalhes em `docs/DESENHO.md` 1.7). Esses arquivos respondem sem sessão, porque o filtro de
login só cobre `*.jsp`. São o código do editor, sem dado nenhum; o `index.jsp` exige sessão.

## Desenvolvimento

- `npm run dev` (ou `node ferramentas/servidor-dev.mjs [porta]`) serve a pasta em `http://localhost:8765/`, com a casca
  `ferramentas/dev.html` equivalente à do `index.jsp`. As ações do `index.jsp` respondem com dublês (sem banco nem
  sessão), exigindo o cabeçalho `X-iReportWeb`: o dicionário tem quatro tabelas `TGF*` e as colunas da `TGFCAB`,
  filtradas pelo prefixo, e a `metadados-query` devolve colunas fixas da `TGFCAB` ou pede o valor dos `$P!{}`.
  O Sankhya (`/mge/service.sbr` e o envio de arquivo) também tem dublê (`ferramentas/dubles-sankhya.mjs`): relatórios
  #900 a #902 e 60 de enchimento, que "Abrir do Sankhya" lista e "Salvar no Sankhya" grava em memória.
- Instalação: `npm install` (Node 22.18+; só `devDependencies`: `@xmldom/xmldom` e Prettier).
- Testes: `npm test` (`node --test --test-concurrency=1 "testes/*.test.mjs"`, um arquivo por vez). Variáveis:
  - `JAVA` (pasta do JDK 1.8) e `IRW_JR_LIB` (pasta com os jars do servidor): a sonda carrega e compila a saída no
    JasperReports 4.0.0 real. Sem elas, esses testes são ignorados com aviso;
  - as mesmas `JAVA` e `IRW_JR_LIB` ligam o verificador do `index.jsp` (`index-jsp.test.mjs`): o Java do JSP é
    compilado com javac 8 e rodado com dublês de requisição, sessão e `Connection`. Esse verificador exige também
    `IRW_SERVLET_API` (caminho do jar da servlet API 4.0, por exemplo o `jboss-servlet-api_4.0_spec` do WildFly) e
    `IRW_XERCES` (caminho do `xercesImpl` 2.12 do WildFly, o mesmo parser XML do servidor); sem alguma das quatro, os
    testes do verificador são ignorados com aviso;
  - `IRW_CHROME`: Chrome para a suíte no navegador (`navegador.test.mjs`: round-trip com o `DOMParser`/`XMLSerializer`
    do Chrome e XSS na interface real). Sem a variável, usa o Chrome do lugar padrão; sem Chrome, é ignorada.
- `node ferramentas/gerar-esquema.mjs` regera `index/app/nucleo/esquema-jr400.js` a partir dos XSD do
  JR 4.0.0 em `testes/xsd/` (cópias do jar do servidor). É um módulo JS, e não `.json`, para não depender de
  import de JSON (Chrome 123+). O teste `esquema.test.mjs` falha se o arquivo estiver desatualizado; o Prettier o
  ignora (`.prettierignore`).
- Formatação: `npm run formatar` e `npm run conferir-formato` (Prettier).
- `ref/` (fora do controle de versão): material de referência da pesquisa (documentação Sankhya, iReport, jars).
- Navegador mínimo: Chrome/Edge 92+, Firefox 90+ ou Safari 15.4+ (ES modules, `??`, `?.`, `replaceAll` e
  `Array.prototype.at`).
- Código: JavaScript puro com ES modules, sem build. `index/app/nucleo/` não toca a página e roda também no Node;
  `index/app/ui/` traz um `.js` e um `.css` por área, e `principal.js` liga tudo.

## Segurança

- O JRXML é conteúdo de terceiros. Tudo que vem do arquivo entra na página só por `textContent`, `setAttribute` (nunca
  em `on*`, `href`, `src` ou `style`) ou `value`. Cores são validadas antes do `style.setProperty`, e nomes de fonte
  passam por lista segura. O `xss.test.mjs` falha se algum `.js` do app usar `innerHTML`/`insertAdjacentHTML` com valor
  variável.
- O `index.jsp` declara CSP `script-src 'self'`: script inline injetado não roda, mesmo se a regra acima falhar.
- O `index.jsp` responde às ações `sessao`, `validar-carga`, `dicionario`, `metadados-query`, `compilar` e `preview`
  (cliente em `app/ui/servidor.js`; a interface usa `sessao` no rascunho, `validar-carga` nos avisos, `dicionario` e
  `metadados-query` no editor da query, `compilar` e `preview` na aba Preview e no editor de expressões). Regras
  (seção 1.6 do desenho):
  - usuário só pelo atributo `usuarioLogado` da sessão (sem ele, 401), cabeçalho `X-iReportWeb: 1` (sem ele, 403),
    POST nas ações com corpo e corpo de até 5 MB;
  - `validar-carga` usa o carregador do JasperReports 4.0.0 do servidor, sem compilar, com lista branca do DOCTYPE e
    sem buscar DTD, entidade ou XSD fora do próprio jar (anti-XXE/SSRF);
  - `metadados-query` aceita só um `SELECT`/`WITH` e lê as colunas por `getMetaData`, sem executar, em conexão
    somente leitura com rollback. **No SQL Server está desligada** (os campos são criados à mão) até ser validada com o
    roteiro de validação do SQL Server (documento interno, não publicado): o driver pode mandar a query num lote com `SET FMTONLY`;
  - erro interno responde só com um código; o detalhe fica no `server.log` com o mesmo código;
  - auditoria no `server.log` (logger `iReportWeb.auditoria`: CODUSU, IP, ação, nome e SHA-256 do conteúdo);
  - `podeExecutar` (compilar e preview, card 15): inclusão ou alteração em Relatórios Formatados
    (`br.com.sankhya.core.cfg.RelFormatados`) ou SUP; se a consulta à permissão falhar, só o SUP.
  - `compilar` e `preview` (card 15) executam código do JRXML: exigem `podeExecutar` (sem ele, 403) e rodam numa
    thread dedicada com prazo de 30 s (cancelamento, e `Thread.stop` 10 s depois como último recurso), uma execução
    por usuário (409) e duas no servidor (503). O preview recusa query que não seja `SELECT`/`WITH` (mesmas regras
    da `metadados-query`, por dialeto, com os mesmos valores que o fill usa) antes de compilar, preenche em conexão
    somente leitura com rollback e para em 500 linhas (também em cada subrelatório) e 50 páginas (paginação forçada).
    Conexão de preview parado por `Thread.stop` é abortada, e não devolvida ao pool como está. Auditoria do fim com CODUSU, nome, duração e desfecho;
  - interruptor de emergência: a propriedade de sistema `ireportweb.execucao=desligada` corta compilar e preview na
    hora (`jboss-cli`: `/system-property=ireportweb.execucao:add(value=desligada)`, sem reiniciar o WildFly).
