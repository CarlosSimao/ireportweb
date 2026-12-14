# iReportWeb: documento de desenho

- Data: 11/12/2026, revisão 2.
- Base: pesquisa de compatibilidade com o SankhyaOm e pesquisa de um editor existente (documentos internos, não
  publicados).
- A revisão 2 incorpora as decisões do usuário (seção 4) e a revisão crítica independente (seção 5, com o que foi
  aceito e o que foi recusado).
- Estado final, com os desvios e as pendências consolidadas: seção 6 (integração de 12/12/2026).

O iReportWeb é um editor visual de JRXML no estilo do iReport Designer 4, entregue como dashboard HTML5 do Sankhya
(componente de BI). Ele **não faz parte do HUB Workbench**:

- não usa token, certificado nem tela de desbloqueio;
- não reaproveita código do mecanismo de acesso do `HubWorkbench/index.jsp`.

Qualquer usuário logado no Sankhya pode abrir e usar o editor. As funções que executam código no servidor têm uma
regra de acesso própria (seção 1.6).

Alvo de compatibilidade: **JasperReports 4.0.0** do servidor. O jar se chama `jasperreports-1.1.0.jar`, mas a versão
real é a 4.0.0. O ambiente tem JDT 3.11.1 com nível de fonte 1.5, Groovy 2.2.1, iText 2.1.7-snk, JVM 1.8 e
`file.encoding=ISO-8859-1`. O carregador do servidor valida o JRXML pelo XSD 4.0.0 ou pela DTD, conforme o cabeçalho.

---

## 1. Arquitetura

### 1.1 Visão geral

```
navegador (iframe do dashboard)                         servidor (mge war, WildFly)
┌───────────────────────────────────────────┐          ┌──────────────────────────────────────┐
│ index/app/ui/*      interface, canvas     │  fetch   │ index/index.jsp                      │
│ index/app/nucleo/*  DOM do JRXML, regras  │ ───────► │  ?acao=sessao | validar-carga |      │
│   (sem dependência de navegador; roda     │  JSON/   │   dicionario | metadados-query |     │
│    também no Node para testes)            │  PDF     │   compilar | preview                 │
│                                           │          │  JR 4.0.0 do classpath, java:/MGEDS  │
│ /mge/service.sbr  (CRUD Relatorio /       │ ───────► │ serviços nativos do ERP              │
│   ArquivoRelatorio, sessão do usuário)    │          │  (o ERP aplica as permissões)        │
└───────────────────────────────────────────┘          └──────────────────────────────────────┘
```

O editor funciona inteiro no navegador: abrir, editar, aplicar as regras essenciais de compatibilidade e baixar não
dependem do servidor. O `index.jsp` serve a casca da página e oferece só o que exige o JasperReports do servidor ou o
banco.

### 1.2 Front: JS puro, ES modules, sem build

Decisão: **JavaScript puro com `<script type="module">`, sem framework e sem bundler.**

- **Manutenção.** A fonte é o que roda: não há `node_modules` em produção, nem pipeline entre editar e empacotar, nem
  versão de framework para atualizar. O repositório tem uma única
  ferramenta (Node) só para testes e empacotamento.
- **Tamanho.** A estimativa é de 6 a 9 mil linhas de JS em cerca de 20 módulos. Um framework acrescentaria de 40 a
  150 KB e um passo de build sem resolver problema real: o estado do editor é o próprio DOM do JRXML (1.3), e cada
  área da interface se redesenha sozinha.
- **Plataforma.** O navegador já tem `DOMParser`, `XMLSerializer`, Pointer Events, `TextDecoder`, `IndexedDB`,
  `<dialog>` e `import()` dinâmico.
- **Licença.** Do projeto do VictorSalome aproveitam-se só ideias. Nenhum código é copiado, porque o projeto não tem
  licença.

**Codificação:**

- Os arquivos de `index/app/` são UTF-8.
- Scripts de módulo são sempre decodificados como UTF-8.
- O CSS começa com `@charset "UTF-8";`.
- O fonte do `index.jsp` fica restrito ao Latin-1, porque o WildFly mostra `?` para caracteres acima de U+00FF
  (memória do projeto). Texto com acento ou símbolo fica nos `.js`.

**Segurança da interface: XSS armazenado.** JRXML vindo de `TSIRFA` ou de um arquivo é **conteúdo de terceiros**:
pode trazer `<script>` em texto estático, nome de campo ou nome de estilo. Regra sem exceção:

- dado vindo do arquivo ou do servidor entra na página só por `textContent`, `setAttribute` (nunca em atributo
  `on*`, `href`, `src` nem `style` montado com valor do arquivo) ou `value` de campo;
- `innerHTML`, `insertAdjacentHTML` e `outerHTML` só recebem markup fixo do próprio código;
- texto com `markup="html"`, `"styled"` ou `"rtf"` aparece no canvas como texto cru, sem interpretação;
- cores vão por `style.setProperty` depois de validadas com `/^#[0-9a-f]{6}$/i`;
- mensagens de erro do servidor também passam por `textContent`;
- `nucleo/` nunca toca o DOM da página;
- o card 2 testa um payload em `staticText`, nome de campo e nome de estilo, e um `grep` no teste falha se algum
  arquivo de `ui/` usar `innerHTML` com variável.

### 1.3 Modelo de dados: o DOM do arquivo é a fonte da verdade

O VictorSalome converte o XML num modelo tipado e reconstrói o arquivo a partir dele, e é por isso que perde dados.
No iReportWeb, o `Document` devolvido pelo `DOMParser` **é o modelo**.

- Canvas, inspector e propriedades leem e gravam atributos e nós diretamente nesse `Document`, por funções de acesso
  em `nucleo/relatorio.js`. Não existe uma cópia paralela do relatório.
- O que o editor não conhece continua intacto: componentes `jr:`, `subDataset`, `crosstab`, propriedades `ireport.*`,
  comentários e bordas por lado.
- Identidade em memória: um `WeakMap<Element, id>` dá a seleção e a ligação com o canvas. Nunca grava `uuid` nem
  outro atributo extra no arquivo.
- Visões calculadas, refeitas a cada mudança e baratas para o tamanho real dos relatórios (até cerca de 1.400 linhas
  nas amostras):
  - `secoes(doc)`: lista ordenada com `background`, `title`, `pageHeader`, `columnHeader`, cabeçalho de cada grupo,
    `detail` (com várias `<band>`), rodapé de cada grupo em ordem inversa, `columnFooter`, `pageFooter`,
    `lastPageFooter`, `summary` e `noData`. Cada item é `{secao, grupo, indice, no, altura, yNaPagina}`.
  - `elementos(contentor)`: filhos que têm `reportElement`, ou seja, todo elemento gráfico, inclusive os
    desconhecidos.
    - `elementGroup` é transparente: o canvas mostra os filhos dele.
    - `frame` é contentor com coordenadas relativas.
    - `componentElement` aparece como uma caixa com o nome do componente (`jr:table`, `jr:list`, barcode).
  - `geometria(el)` dá `x`, `y`, `width` e `height` do `reportElement`. A posição absoluta é a soma dos deslocamentos
    de frame e banda.
- **Namespace do documento.** Os 32 arquivos nativos com DTD não têm namespace; os demais usam
  `http://jasperreports.sourceforge.net/jasperreports`.
  - `nucleo/dom.js` guarda o namespace do `documentElement` (`null` com DTD) e todas as funções comparam
    `localName` mais esse namespace.
  - Nós novos são criados com `createElementNS(nsDoDocumento, nome)`. Com o namespace errado, o `XMLSerializer`
    acrescenta `xmlns=""` ou `xmlns="...jasperreports"` e o arquivo deixa de carregar.
  - O teste do card 1 insere um `staticText` no `etiqueta_produto.jrxml`, salva e compila na sonda Java.
- **Ordem de inserção.** Todo nó criado entra na posição que o XSD/DTD exige: o carregador do servidor valida a ordem
  dos filhos e inserir no lugar errado quebra o carregamento. A ordem vem de `esquema-jr400.js` (1.5). **XSD e DTD
  4.0.0 não têm o mesmo vocabulário** (card 3): o arquivo com DOCTYPE é validado pelo `jasperreport-dtd-compat.xsd`,
  mais antigo (sem `splitType` na banda, sem `componentElement`; 20 elementos com filhos diferentes). O
  `esquema.js` usa o vocabulário certo para cada arquivo.
- **Subconjunto do DOM.** O núcleo usa só DOM Core nível 2 (`childNodes`, `nodeType`, `localName`, `namespaceURI`,
  `get/set/hasAttribute`, `insertBefore`, `removeChild`, `cloneNode`, `createElementNS`, `createCDATASection`). Assim
  o mesmo código roda no navegador e no Node com `@xmldom/xmldom`, que não tem `querySelector`, `children` nem
  `closest`.

**Documentos abertos** (`nucleo/documentos.js`, contrato fixado no card 1 para que os cards paralelos não divirjam):

```
documentos.abrir({nome, texto, origem, aceitarMalformado?, rascunho?}) → documento  // texto: xml.decodificarJrxml(bytes)
  origem: {tipo: 'local'} | {tipo: 'sankhya', nurfe, sequencia, nome}
  aceitarMalformado: XML malformado abre com doc null e malformado {texto, erro: ErroDeXml} (card 11)
  rascunho: o texto não é o salvo; o documento nasce alterado (card 11)
documentos.corrigir(id, texto)   // só o malformado: vira Document, conversões no 1º passo, alterado; avisa editar
documentos.lista(), documentos.atual(), documentos.ativar(id), documentos.fechar(id)
documentos.editar(id, alterar(doc), estadoDaInterface?)
documentos.desfazer(id, estadoDaInterface?) / documentos.refazer(id, estadoDaInterface?) → {estado} | null
documentos.marcarSalvo(id)
documentos.buscarPeloNome(nome) → documento | null   // sem diferenciar maiúsculas (card 12)
jrxmlDoSubrelatorio(subreport) → {nome: 'X.jrxml', fonte: 'expressao' | 'key'} | null  // exportada; nunca executa
documento: {id, nome, origem, doc /* Document */, historico: {podeDesfazer(), podeRefazer()}, alterado,
            conversoes[], finalDeLinha, malformado /* null ou {texto, erro} */}
documentos.aoMudar(fn) → cancelar   // fn({tipo, documento}); tipo: abrir|ativar|fechar|editar|desfazer|refazer|salvar
```

- **Identificação:** sempre pelo `id` (único também entre instâncias). Id de documento fechado ou de outra instância
  é recusado por todas as operações.
- **`fechar`** avisa `fechar` e, se o fechado era o atual e sobrou outro, `ativar` com o novo atual.
- **`editar`** é a única porta de edição: um passo de desfazer por chamada. Se `alterar` lançar (ou remover a raiz),
  documento e histórico ficam como estavam e o erro original é relançado.
- **`alterado`** compara a geração do conteúdo com a do último salvar ou da abertura: desfazer ou refazer até esse
  estado volta a `false`.
- **`estadoDaInterface`** é opaco para o núcleo (ex.: caminhos `dom.caminhoDoNo` da seleção). `editar` guarda o
  estado de antes da ação; `desfazer`/`refazer` guardam o estado atual e devolvem o do passo restaurado.
- **Erros** (`ErroDeXml`, `ErroDeAbertura` e os de `documentos`): a mensagem é texto puro e pode conter trechos do
  arquivo (nome da raiz, namespace, codificação, texto do parser). Exibir só por `textContent`.
- `criarDocumentos()` cria instâncias isoladas (testes); `documentos` é a instância da interface.

A interface (as abas do card 12, que substituíram o seletor simples do card 2) só lê esse contrato.

**Desfazer e refazer** (`nucleo/historico.js`, no card 1):

- Em cada ação confirmada (`documentos.editar`), guarda um snapshot com `documentElement.cloneNode(true)`, empilhado
  só se a ação terminar bem. São ações confirmadas: fim
  de um arrasto, confirmação de uma propriedade com Enter ou ao sair do campo, criação, exclusão, colar e aplicação
  do XML.
- Limite de 100 estados, com uma pilha por documento.
- Desfazer troca o `documentElement` e reconstrói as visões. A seleção é restaurada pelo `estadoDaInterface`
  guardado com o passo (caminhos de índices dos nós).
- As operações que mudam o histórico ficam dentro de `documentos.js`; o objeto público só consulta.
- Mudanças transitórias, como o arrasto em andamento, mexem só no HTML do canvas e gravam no DOM uma única vez, ao
  soltar.

### 1.4 Leitura e gravação (`nucleo/xml.js`) com round-trip sem perda

**Leitura:**

1. `ArrayBuffer` do arquivo.
2. Retirar o BOM UTF-8, se houver.
3. Ler a codificação na declaração (`encoding="..."`, primeiros 200 bytes em ASCII). Sem declaração, vale UTF-8.
4. Decodificar com `TextDecoder` (`fatal`: byte inválido para a codificação declarada é recusado, e não vira `�`).
   ISO-8859-1 e seus rótulos são decodificados byte a byte, como o Java faz: no `TextDecoder` eles são windows-1252,
   que troca 0x80-0x9F por `€`, aspas tipográficas etc.
5. `DOMParser` com `application/xml`. Em caso de erro, gera `ErroDeXml {linha, coluna, mensagem}`.

Recusas na abertura, com mensagem clara:

- raiz diferente de `jasperReport`;
- JRXML 7.x (raiz sem o namespace JR e sem DOCTYPE), com a orientação de exportar como JRXML 6 ou inferior no Studio;
- DOCTYPE fora da lista branca. Só vale `<!DOCTYPE jasperReport PUBLIC "<id>" "http://jasperreports.sourceforge.net/dtds/jasperreport.dtd">`,
  sem subconjunto interno, com `<id>` entre `-//JasperReports//DTD Report Design//EN`,
  `//JasperReports//DTD Report Design//EN` (31 arquivos do corpus, os DANFE) e `-//JasperReports//DTD JasperReport//EN`
  (1 arquivo). O DOCTYPE é lido percorrendo o prólogo e conferido por inteiro (literais entre aspas), não por busca
  de `[`. No navegador isso não é XXE, porque o `DOMParser` não carrega DTD externa; a regra só evita abrir e mandar
  ao servidor um arquivo que ele recusaria. **A proteção contra XXE é do servidor:** a `validar-carga` repete a
  checagem e desliga a resolução de entidades externas (card 6).

O DOCTYPE dos arquivos com DTD é **preservado**. O JR 4.0 carrega DTD, e converter exigiria renomear todos os nós
para o namespace. Converter fica fora do escopo até alguém precisar.

**Gravação:**

- Sempre `<?xml version="1.0" encoding="UTF-8"?>` + `\n` + os nós do documento serializados com `XMLSerializer`
  (DOCTYPE, comentários anteriores à raiz e a raiz), com o mesmo final de linha do original.
- Bytes em UTF-8 (`TextEncoder`). Não se depende do `file.encoding` do servidor.
- O `XMLSerializer` faz o escape de atributos e textos. O parser troca CR literal por `\n`, então `\r` no DOM só vem
  de `&#13;`; o serializador o escreve cru em texto, e a gravação o devolve a `&#13;` (fora de CDATA e comentário).
  Só depois o `\n` vira o final de linha do original. Em CDATA criado pelo editor, `]]>` é dividido em
  `]]]]><![CDATA[>`.

**Definição de "sem perda", que é o critério dos testes:**

- **Equivalência canônica**, obrigatória para todo arquivo. A mesma árvore de elementos, na mesma ordem, com o mesmo
  conjunto de atributos e valores e o mesmo conteúdo de texto e CDATA. Comentários e o DOCTYPE também precisam ser
  iguais. Os espaços entre elementos podem mudar.
- **Identidade textual**, buscada para arquivos do iReport e verificada no Chrome. As diferenças aceitas são só de
  escape equivalente, como `>` virando `&gt;` dentro de atributo, e cada uma fica documentada no teste.

### 1.5 Compatibilidade: regras essenciais no cliente, validação completa no servidor

A validação completa é a do próprio carregador do JR 4.0.0, pela ação `validar-carga` (1.6). Ela cobre XSD ou DTD,
ordem e cardinalidade dos filhos, e está disponível para qualquer usuário logado. O cliente **não reimplementa** o
validador XSD. Fica com o que é barato e serve também fora do servidor.

**Esquema como dado** (`nucleo/esquema-jr400.js`). O script `ferramentas/gerar-esquema.mjs` gera o módulo a partir do
`jasperreport.xsd` e do `components.xsd` extraídos do jar 4.0.0 (cópias em `testes/xsd/`), e um segundo vocabulário
do `jasperreport-dtd-compat.xsd`, que vale para os arquivos com DOCTYPE (card 3). Para cada elemento, o JSON traz:

- os atributos permitidos, com enumeração e valor padrão;
- a ordem dos filhos.

Ele é usado para:

1. inserir nós na ordem certa (1.3);
2. alimentar o painel de propriedades (enumerações e a seção "Avançado" com os atributos válidos do nó);
3. checar no cliente se um atributo ou elemento existe no 4.0.0. É uma consulta a um conjunto, sem ordem nem
   cardinalidade. Pega construções do Studio que ainda não conhecemos antes de o usuário enviar o arquivo.

**Conversões ao abrir.** São aplicadas automaticamente como **primeiro passo do histórico** ("Adequar ao JR 4.0.0").
Dá para desfazê-las, e a lista aparece no painel de avisos.

| Construção encontrada                                                          | Conversão                                                                       |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| `uuid` (raiz e `reportElement`)                                                | remover                                                                         |
| `textAdjust="StretchHeight"`                                                   | `isStretchWithOverflow="true"`                                                  |
| `textAdjust="ScaleFont"` / `"CutText"`                                         | remover e avisar que não há equivalente                                         |
| `<paragraph lineSpacing="Single\|1_1_2\|Double">`                              | atributo `lineSpacing` no `textElement`                                         |
| `<paragraph>` com outros valores ou atributos (recuo, tab, `spacingBefore`...) | remover e avisar                                                                |
| `<patternExpression>`                                                          | remover e manter o `pattern` estático; avisar                                   |
| `kind` em `reportElement`                                                      | remover                                                                         |
| `com.jaspersoft.studio.*`                                                      | **preservar**: o XSD aceita `property` genérico, e remover seria perda gratuita |

**Regras essenciais** (`nucleo/compatibilidade.js`). São uma lista
`{id, severidade: 'erro'|'aviso', verificar(doc) → ocorrencias[]}`, e cada ocorrência leva o nó, para que o clique
no aviso selecione o elemento. Rodam com espera de 300 ms após cada mudança e antes de salvar.

| Regra                                                                                                                                              | Severidade                                                             | Motivo                                                                              |
| -------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| atributo ou elemento que não existe no 4.0.0 (consulta ao esquema)                                                                                 | erro                                                                   | o carregamento falha no servidor                                                    |
| elemento ultrapassa a parte de baixo da banda (`y + height > altura da banda`)                                                                     | erro                                                                   | o `JRVerifier` recusa a compilação                                                  |
| banda alta demais, pela regra do `JRVerifier.verifyBandHeights` 4.0.0 (abaixo)                                                                     | erro                                                                   | o `JRVerifier` recusa                                                               |
| `columnWidth * columnCount + columnSpacing * (columnCount-1) + margens > pageWidth`                                                                | erro                                                                   | o `JRVerifier` recusa                                                               |
| variável com nome embutido (`PAGE_NUMBER`, `REPORT_COUNT`, `PAGE_COUNT`, `COLUMN_NUMBER`, `COLUMN_COUNT`)                                          | erro                                                                   | compilação                                                                          |
| nomes duplicados de campo, parâmetro, variável, grupo ou estilo                                                                                    | erro                                                                   | compilação                                                                          |
| expressão Java com diamond `<>`, lambda `->` ou try-with-resources (análise fora de strings e comentários)                                         | aviso, porque é heurística                                             | o JDT nível 1.5 recusa; o Compilar do servidor confirma                             |
| `textFieldExpression` sem `class` quando a origem tem tipo (`$F`/`$V` não String)                                                                  | erro em Java (o cast para String não compila, card 3); aviso em Groovy | sem `class`, o tipo é String no 4.0 e o `pattern` numérico ou de data não se aplica |
| `y` negativo                                                                                                                                       | aviso                                                                  | convenção das skills Sankhya                                                        |
| imagem com caminho absoluto local (`C:\`, `/home/`)                                                                                                | aviso                                                                  | o servidor não enxerga a máquina do usuário                                         |
| `subreportExpression` diferente de `$P{SUBREPORT_DIR} + "X.jasper"`, ou `key` diferente de `X`                                                     | aviso                                                                  | convenção de associação do ERP com os arquivos de `TSIRFA`                          |
| `fontName` fora das famílias da extensão do servidor (Arial, Calibri, Courier New, Tahoma, Times New Roman, Verdana etc., mais DejaVu e SansSerif) | aviso                                                                  | no PDF, a fonte é trocada                                                           |
| comentários XML ou linhas em branco                                                                                                                | aviso (D4)                                                             | a skill afirma que quebram o cadastro; o card 16 verifica                           |

**Altura das bandas no JR 4.0.0** (lido no bytecode de `JRVerifier` do jar do servidor e provado na sonda pelo card 4,
com cada banda no máximo compilando e com 1 pt a mais recusada). **Fonte única:** `geometria.alturaMaximaDaBanda`
faz a conta; o designer a usa para limitar a altura da banda e a regra `banda-maior-que-a-pagina`
(`compatibilidade.js`) aponta cada banda acima do próprio máximo, com as outras como estão (numa soma estourada,
todas as bandas dela que passam do máximo são apontadas). Com `M = topMargin + bottomMargin`,
`moldura = pageHeader + columnHeader + columnFooter + pageFooter` e `q(b)` = altura de quebra da banda (a altura,
ou, com `splitType="Immediate"`, o menor fundo `y + height` dos elementos dela), cada soma tem de ser ≤ `pageHeight`:

- `M + background`;
- `M + q(title)` com `isTitleNewPage="true"`, senão `M + q(title) + moldura`;
- `M + moldura`; `M + pageHeader + columnHeader + columnFooter + lastPageFooter`;
- `M + q(summary)`; `M + q(noData)`;
- para cada banda do `detail`: `M + moldura + q(banda)`;
- para cada banda de `groupHeader` e `groupFooter`: `M + moldura + q(banda)`, mais `title` (altura, não quebra)
  quando o title não fica em página própria.

O 4.0.0 **não** tem exceção para `isIgnorePagination="true"`: a sonda recusa igual.

Ao salvar ou enviar:

- com erros, o download pede confirmação ("Baixar mesmo assim");
- o **envio ao Sankhya fica bloqueado** enquanto houver erro do cliente ou da `validar-carga` (D3).

Avisos não bloqueiam.

**Padrões para relatórios e elementos novos:**

- `language="java"` (D5);
- nunca emitir `uuid`;
- `textFieldExpression` sempre com `class` derivada do campo, parâmetro ou variável;
- sem `pdfFontName`/`pdfEncoding`/`isPdfEmbedded`, só `fontName`;
- `splitType="Stretch"` nas bandas novas, **só em arquivo com namespace**: no arquivo com DOCTYPE o atributo não
  existe e o carregamento falha (card 3, provado na sonda);
- linguagem e atributos existentes são sempre preservados.

### 1.6 Backend no `index.jsp`

O JSP roda no classloader do `mge` war e enxerga o Jasper 4.0.0, o JDT, o Groovy, o iText e as fontes.

- **Não empacota jar nenhum.** Duplicar classes do JasperReports causaria `LinkageError`.
- Conexão por `java:/MGEDS`.
- A estrutura das ações segue um padrão simples: `?acao=`, resposta JSON e erro com mensagem útil. Nenhum
  código de token ou certificado vem de lá.

**Regras comuns a toda ação:**

1. **Usuário logado obrigatório, só pela sessão.** O `AuthenticationInfo` vem do atributo de sessão `usuarioLogado`.
   Sem ele, a resposta é 401. **Não há fallback para `AuthenticationInfo.getCurrentOrNull()`**:
   a thread do pool pode estar com outro usuário.
2. **CSRF.** O cabeçalho `X-iReportWeb: 1` é obrigatório e as ações que recebem conteúdo exigem POST. Sem isso, 403.
3. **Corpo limitado** a 5 MB.
4. **Auditoria** no `server.log` (logger `iReportWeb.auditoria`) com CODUSU, IP, ação, nome do relatório e SHA-256 do
   JRXML. O conteúdo do relatório não é registrado.

| Ação              | O que faz                                                                                                                               | Quem pode      | Executa código do JRXML?                                                                                                                                          |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sessao`          | CODUSU, nome, dialeto (Oracle/SQL Server) e `podeExecutar`                                                                              | logado         | não                                                                                                                                                               |
| `validar-carga`   | `JRXmlLoader.load`, o mesmo carregador do ERP, com XSD ou DTD conforme o cabeçalho; devolve as mensagens do parser com linha e coluna   | logado         | não. Só monta o design, sem compilar. Antes do parse recusa DOCTYPE com subconjunto interno, `<!ENTITY` e DOCTYPE diferente do da DTD do JasperReports (anti-XXE) |
| `dicionario`      | tabelas e colunas de `TDDTAB`/`TDDCAM`, com descrição e opções, por SQL fixo dos dois dialetos e filtro por prefixo (máximo 200 linhas) | logado         | não                                                                                                                                                               |
| `metadados-query` | colunas e tipo Java da query, sem executá-la (detalhes abaixo)                                                                          | logado         | não, mas recebe SQL do usuário                                                                                                                                    |
| `compilar`        | `JRXmlLoader.load` + `JasperCompileManager.compileReport` do principal e dos subs; devolve os erros do JDT/Groovy ligados à expressão   | `podeExecutar` | **sim**: o Groovy pode executar código já na compilação (`@ASTTest`)                                                                                              |
| `preview`         | compila, preenche com `java:/MGEDS` e exporta PDF                                                                                       | `podeExecutar` | **sim**                                                                                                                                                           |

#### `podeExecutar`, que falha fechado

- O critério (D1/D2) é ter permissão de **inclusão ou alteração** na tela **Relatórios Formatados**. Permissão só de
  consulta não basta, porque quem cadastra e altera relatório é quem já pode fazer o ERP executar um JRXML.
- **Confirmado no card 6** (pela API do ERP 4.36 e no Sankhya local):
  - resourceID `br.com.sankhya.core.cfg.RelFormatados`: o próprio ERP liga as entidades `Relatorio` e
    `ArquivoRelatorio` a ele;
  - API: `MGEAuthorizationManager.getMGEResourceAuthorization(resourceID, codUsu).hasAuthorization(sigla)`, com as
    siglas `I` (incluir) e `A` (alterar). É a mesma que as telas usam: lê `TDDPER` do usuário e dos grupos dele e
    trata o SUP;
  - `ACESSO` é um bitmask em hexadecimal com 3 bits por domínio (permissão, repassar, grupo): incluir no bit 0, alterar
    no 3, excluir no 6, consultar no 9. `249` e `65b6db` (usuários 2 e 5 da base local) dão incluir e alterar; `200`
    seria só consulta.
- O `index.jsp` chama a API por reflexão dentro de uma `JapeSession` aberta e fechada no `finally`. **Qualquer falha
  (classe ausente, exceção do ERP) nega**, e só o SUP (CODUSU 0) continua podendo. Não há plano B do tipo "existe
  linha", que falharia aberto.

**Por que esse é o critério:** quem pode cadastrar ou alterar relatório formatado já pode mandar o ERP executar
qualquer JRXML, com o mesmo poder (Java/Groovy na JVM, SQL com o usuário dono do schema). O preview do dashboard
**não dá privilégio novo** a esse usuário. Para todos os outros, o dashboard é só editor: desenha, valida e salva
arquivos, mas não executa nada.

#### `metadados-query`

- **Parâmetros da query, tratados antes:**
  - `$P{X}` vira `?`. O prepare não precisa de valor.
  - `$P!{X}` (substituição de texto) recebe o `defaultValueExpression` do parâmetro quando ele é um literal String
    simples. Senão, a ação devolve `precisaDeValor: [X]` e a tela pede o texto ao usuário.
  - `$X{IN|NOTIN|..., coluna, P}` vira `1=1`.
- **Somente SELECT**, conferido depois da substituição e sem considerar strings e comentários:
  - um único comando, sem `;` no meio, começando com `SELECT` ou `WITH`;
  - recusa `FOR UPDATE`, `SELECT ... INTO`, `OPENROWSET`, `OPENQUERY`, `OPENDATASOURCE`, `INSERT`, `UPDATE`, `DELETE`,
    `MERGE`, `DROP`, `ALTER`, `CREATE`, `TRUNCATE`, `GRANT`, `REVOKE`, `EXEC`, `EXECUTE`, `BEGIN`, `DECLARE`, `CALL`
    e `DBMS_`/`UTL_`, mais os comandos de lote do SQL Server (registro do card 6).
  - O `setReadOnly` é ignorado pelo mssql-jdbc e não é garantia no Oracle, então a lista é a barreira real.
- **Sem executar:**
  - usa só `PreparedStatement.getMetaData()`. O ojdbc faz o describe sem executar (provado no card 6).
  - **No SQL Server a ação está desligada** (decisão de projeto na revisão do card 6). O `getMetaData` do
    mssql-jdbc, conforme a versão e o `useFmtOnly`, e o do jTDS mandam `SET FMTONLY ON <sql> SET FMTONLY OFF` como
    lote, e o FMTONLY não impede todo comando. A resposta pede que os campos sejam criados à mão. Só religa depois de
    uma sonda com SQL Server real (roteiro de validação do SQL Server (documento interno, não publicado)) provar que o describe não
    executa;
  - **não há** o fallback `SELECT * FROM (<sql>) WHERE 1=0`, que é inválido no SQL Server (exige alias e não aceita
    `WITH` nem `ORDER BY` na derivada);
  - se o driver devolver `null`, a resposta é um erro explicando que não foi possível ler os campos e que eles devem
    ser criados à mão.
- **Conexão:** `autoCommit=false`, `setReadOnly(true)`, `setQueryTimeout(10)` e `rollback()` no `finally`. Nunca
  devolve linhas.
- **Testes nos dois dialetos:** CTE, `ORDER BY`, `$P{}`, `$P!{}`, `$X{}` e as recusas. Oracle na base local; SQL
  Server com o roteiro manual de validação do SQL Server (documento interno, não publicado), quando houver base (e só então a ação religa nesse dialeto).
- **Alcance:** a query descreve qualquer objeto que o usuário do banco do ERP enxerga (outros schemas, `ALL_`/`DBA_`,
  `TSIUSU`). Isso foi aceito: só devolve nomes e tipos de coluna, nunca linhas, e quem usa já tem o dicionário
  inteiro pela ação `dicionario`. Restringir por schema exigiria analisar a query, o que não se faz com segurança por
  texto.

#### `preview` e os limites reais

- **SQL:** as mesmas checagens de somente SELECT na `queryString` do principal e de cada sub, mais `autoCommit=false`,
  `setReadOnly(true)` e `rollback()` sempre.
- **Volume:** `REPORT_MAX_COUNT` = 500 linhas e `net.sf.jasperreports.governor.max.pages` = 50. O
  `JRSwapFileVirtualizer` grava numa pasta temporária por requisição. Os subs são compilados para `.jasper` nessa
  pasta, e `SUBREPORT_DIR` aponta para ela, o que reproduz `$P{SUBREPORT_DIR} + "X.jasper"`. `PDIR_MODELO` vem da
  propriedade de sistema `dir.modelos`, como no ERP (correção do card 15, conferida no Sankhya local: sem ela o ERP não
  põe `PDIR_MODELO`; o `os.diretorio.modelos` é parâmetro do ERP usado só para fonte de dados XML).
- **Execução em thread dedicada** (daemon, nome `iReportWeb-preview-<CODUSU>`), com a requisição HTTP esperando o
  resultado até 30 s:
  1. Aos 30 s, chama `AsynchronousFillHandle.cancellFill()` e `interrupt()`. Isso para o preenchimento entre registros
     e as esperas de I/O, mas **não para um laço infinito dentro de uma expressão**.
  2. Se a thread não terminar em mais 10 s, chama `Thread.stop()`, último recurso que ainda funciona na JVM 1.8, e
     registra na auditoria.
  3. Uma thread que nem assim termine (laço em código nativo) continua ocupando a vaga até o reinício do WildFly. A
     auditoria e o log mostram quem causou. Ela **retém também uma conexão do pool `MGEDS`** (o descarte só roda no
     `finally` da própria thread).
  4. Thread que termina pelo `Thread.stop`: a conexão é descartada com `Connection.abort` (revisão do card 15), sem
     rollback nem volta ao pool como está.
- **Vagas:**
  - **uma vaga por usuário e duas no servidor**;
  - a vaga é liberada **só no `finally` da própria thread de preview**, nunca pela thread da requisição;
  - enquanto o preview anterior do usuário ainda roda, um pedido novo recebe 409 ("Preview anterior ainda em
    execução");
  - com as duas vagas ocupadas, a resposta é 503 ("Servidor ocupado com outro preview");
  - a pasta temporária é apagada no `finally`.
- **Limite assumido.** As checagens de SQL do preview são só barreira contra erro. Expressões, scriptlets e
  `connectionExpression` executam Java arbitrário e podem abrir outra conexão, rodar DDL (o Oracle faz commit
  implícito) ou chamar procedure autônoma. `rollback` e `readOnly` não desfazem isso. A proteção real é a regra de
  acesso, igual à do ERP, junto com a auditoria. Isso foi aceito pelo usuário (D1).
- **Fidelidade.** O preview reproduz `PDIR_MODELO`, `SUBREPORT_DIR`, `REPORT_CONNECTION` e os parâmetros digitados.
  Não reproduz `SYSPARAM_*`, `OTHERS_PKS` nem o `PRINT_WHEN_RESOLVER` do ERP. A tela avisa: "Preview aproximado; o
  resultado final é o do Relatórios Formatados."

Para cortar a execução numa base, o caminho normal é tirar a permissão de Relatórios Formatados do usuário ou remover o
componente. **Desde o card 15 há também um interruptor** (decisão de projeto, revendo o item 17 da seção 5): com a
propriedade de sistema `ireportweb.execucao=desligada`, `compilar` e `preview` respondem 503 e a `sessao` informa
`podeExecutar=false`, até para o SUP. O JSP lê a propriedade a cada requisição, e o
`jboss-cli` (`/system-property=ireportweb.execucao:add(value=desligada)`) a aplica na hora, sem reiniciar o WildFly.

#### Relatórios cadastrados no Sankhya (D3)

- A listagem, a abertura e a gravação **não passam pelo JSP**: o front chama o próprio ERP, na mesma origem e com a
  sessão do navegador, e **o próprio ERP aplica as permissões** do usuário. Conferido no Sankhya local 4.36b232
  (detalhes no registro do card 16):
  - **lista:** a mesma da tela Relatórios Formatados (`TIPO = 'RU' OR TIPO IS NULL`), 50 por página;
  - **arquivos:** todos os arquivos do NURFE em base64 e o `DHALTER` do relatório, pelo `service.sbr`;
  - **gravação:** `/mge/uploadArquivoServlet.mge`, o caminho da própria tela Relatórios Formatados (não é um serviço do
    `service.sbr`), com as permissões da tela (`br.com.sankhya.core.cfg.RelFormatados`); troca o arquivo de mesmo nome
    e grava os bytes como vieram em `TSIRFA.ARQUIVOBIN` (o CLOB `ARQUIVO` fica nulo).
- **Só o caminho da tela.** O editor lista só os relatórios que o usuário vê na tela Relatórios Formatados e grava
  pelo mesmo caminho da tela; outros serviços não são usados (refinamento da D3, ver 4).
- **Leitura só do que o usuário lista:** o editor só lê o NURFE que aparece para o usuário na lista da tela, com o
  critério e o `resourceID` dela (conferido a cada leitura, também na navegação de subrelatório e no envio); NURFE
  vindo de outro lugar (rascunho antigo) não é lido sem essa checagem.
- **Depois de cada envio**, o editor relê o relatório e confere que o arquivo gravado tem o nome e um conteúdo equivalente ao
  enviado (o ERP o reescreve); divergência vira aviso, com a cópia de segurança já baixada, e o documento não é marcado
  salvo. Conflito de versão: arquivo diferente do da abertura **ou** `DHALTER` do relatório diferente.
- **O ERP reescreve o JRXML na leitura** (conferido no Sankhya local): todo `.jrxml` volta normalizado, em UTF-8 e
  com `<property name="ireport.definition"/>`. Nenhum
  serviço devolve o arquivo original: comentários, linhas em branco, `encoding="ISO-8859-1"` e `language="java"`
  (padrão) não voltam. O que o editor envia fica byte a byte no banco, e o ERP compila e imprime a partir dele.
- **Não há plano B por ação no JSP** (D3: sem SQL de escrita no dashboard).

### 1.7 Empacotamento e implantação

Estrutura no repositório:

```
iReportWeb/
  package.json              "type":"module" (os .js são ES modules também no Node), scripts e devDependencies
  README.md                 uso, atalhos, implantação, segurança
  index/                    exatamente o que vai para o zip
    index.jsp               casca HTML + backend (fonte só em Latin-1)
    app/principal.js        inicialização, layout, registro de módulos e atalhos
    app/base.css            tokens de tema, layout das áreas, componentes comuns
    app/nucleo/*.js         dom, xml, relatorio, documentos, historico, esquema, compatibilidade, geometria, fabrica, dados
    app/nucleo/esquema-jr400.js
    app/ui/*.js + *.css     um par por área (canvas, arrasto, paleta, inspector, propriedades, aba-xml, ...)
  ferramentas/
    empacotar.mjs           gera iReportWeb.zip (com entradas de diretório e, se preciso, o import map)
    servidor-dev.mjs        http estático + dublês do backend, para desenvolver e testar fora do Sankhya
    dev.html                casca equivalente à do index.jsp
    gerar-esquema.mjs       XSD 4.0.0 para esquema-jr400.js
    validar-jr400.mjs       roda a sonda Java (load + compile no JR 4.0.0); ignorado sem IRW_JR_LIB
    sonda/Sonda.java
    testar-index-jsp.mjs    compila o bloco Java do JSP com javac 8
  testes/
    *.test.mjs, amostras/*.jrxml, casos/*.jrxml, xsd/*.xsd
  iReportWeb.zip
```

**Arquivos estáticos.** Não havia precedente de módulos JS estáticos num componente HTML5. Por isso o card 2 **começa
com uma sonda**: um zip com `index.jsp`, dois módulos (`a.js` importa `./b.js`) e um CSS, implantado no Sankhya local.
Verifica:

- se o war serve `/mge/html5component/<NUDSB>_<ts>/index/app/...`;
- com qual `Content-Type`;
- se o filtro de login deixa passar.

A pasta pública vem de `request.getContextPath()` mais a pasta do JSP (`getServletPath()` no forward do
`Html5ComponentServlet`).

- **Se a sonda passar:** `<script type="module" src="<pasta>/app/principal.js">` e imports relativos normais.
- **Se a sonda falhar:**
  - o JSP entrega os recursos por `?acao=recurso&nome=<arquivo>`, com lista fixa de nomes e `Content-Type` por
    extensão;
  - o `empacotar.mjs` gera no `index.jsp` um **import map com uma entrada exata por arquivo**
    (`"./nucleo/xml.js": "...?acao=recurso&nome=nucleo/xml.js"`). Prefixo com `/` exige valor terminado em `/`, o que
    a URL com query não cumpre;
  - CSS e o `esquema-jr400.json` vêm pela mesma ação, carregados por `fetch` com a URL calculada em `principal.js`,
    nunca por caminho relativo.

**Resultado da sonda (card 2, 12/12/2026): caminho A.** Sonda implantada no Sankhya 4.36 local (WildFly 23, Undertow
2.2.5) como componente de teste (título `iReportWeb SONDA`), aberta por `html5component.mge` e removida no
fim. Depois dela houve outras implantações de teste, todas removidas (lista na seção do card 2):

- `a.js` importou `./sub/b.js` por caminho relativo, e o CSS por `<link>` aplicou;
- `Content-Type`: `.js` = `application/javascript`, `.css` = `text/css`, `.json` = `application/json` (padrões do
  Undertow; o `web.xml` do `mge` não muda os tipos);
- o filtro de login só cobre `*.jsp`: sem sessão, `.js` e `.css` respondem 200 e o `index.jsp` responde 302 para o
  login. Os estáticos são o código do editor, sem dado nenhum, então isso não expõe nada;
- no Windows o `getServletPath()` do forward vem com `\` (`/html5component/144_<ts>\index/index.jsp`). O navegador
  aceita, mas o `index.jsp` troca por `/`;
- o componente só abre depois da **Autorização de Customizações** (sem ela, `html5component.mge` responde 403).

**Demais pontos:**

- **Casca.** O `index.jsp` gera o HTML mínimo: tema aplicado antes do CSS, `<link>` do `base.css`, o script de
  entrada e `<noscript>`. O resto da tela é montado pelo JS.
- **Moldura nativa.** No `principal.js`: esconder `.VCompactBar`
  e `.chartConfigButton` e forçar 100% do iframe até `.DashWindow-Container`. A barra de título nativa continua
  visível.
- **Zip.** `npm run empacotar` (`ferramentas/empacotar.mjs`) usa `zlib.crc32` e `deflateRawSync` do Node 22, sem Python.
  Leva as entradas de diretório obrigatórias (`index/`, `index/app/`, `index/app/nucleo/`, `index/app/ui/`); sem
  elas, o Sankhya responde 500.
- **Implantação manual** pelo Construtor de Componentes de BI (D6): componente HTML5, upload do zip e entrada
  `index/index.jsp`.

### 1.8 Testes

- **`npm test`** roda `node --test "testes/*.test.mjs"`, com o glob entre aspas, que o próprio Node expande (22+).
  `node --test testes`, com a pasta, falha no Node 22/24. Desde 14/12/2026 os arquivos rodam um de cada vez
  (`--test-concurrency=1`): em paralelo com a sonda Java, o Chrome com `--virtual-time-budget` atrasava os quadros e o
  teste da barra larga do card 18 (1700 px) falhava em toda suíte completa, embora passasse isolado.
- **DOM no Node:** vem do `@xmldom/xmldom` 0.8, `devDependency` do projeto.
- **Amostras de round-trip**, em `testes/amostras/`; são fictícias (Loja Exemplo Ltda, dados inventados), sem dados de
  cliente nem conteúdo de relatórios do Sankhya:
  1. `pedido_venda.jrxml` + `Itens.jrxml`: subreport, logo, grupo, `conditionalStyle`, Groovy, `ireport.*`;
  2. `catalogo_com_imagem.jrxml`: imagem, `pdfFontName`, `nomeTabela`;
  3. `modelo_vazio_a4.jrxml`: modelo vazio próprio, no formato do iReport e com CRLF: linha de base.

  Casos de borda:
  - `etiqueta_produto.jrxml`, com DTD e sem namespace;
  - um arquivo em ISO-8859-1 com acento (a própria `etiqueta_produto.jrxml`);
  - um com BOM;
  - `vendas_crosstab.jrxml` e `estoque_tabela.jrxml` (`jr:table`), para preservar o que o editor
    não conhece;
  - um payload de XSS.

- **Sonda JR 4.0.0** (`ferramentas/validar-jr400.mjs`, no card 1). Prova que a saída carrega e compila no motor
  real. Usa `JAVA` (JDK 1.8) e `IRW_JR_LIB`, a pasta com os jars do servidor listados na seção 7.2 da pesquisa de compatibilidade (documento interno, não publicado). Sem
  as variáveis, o teste é ignorado com aviso.
- **Smoke no navegador.** Usa `npm run dev` (`ferramentas/servidor-dev.mjs`) e o Chrome (Playwright MCP), com o roteiro
  de cada card. O teste real é a implantação no Sankhya local.

---

## 2. UI/UX

### 2.1 Princípios

- Densidade de ferramenta desktop: corpo de 12 px, linhas de 24 px e painéis redimensionáveis. Nada de cartões com
  sombra grande.
- O canvas é o centro. Os painéis laterais recolhem, e com eles recolhidos o canvas ocupa tudo.
- Tudo o que se faz com o mouse também se faz pelo teclado, pelo inspector e pelas propriedades.
- Os erros aparecem perto da causa: aviso ligado ao elemento, erro de XML com linha e coluna, erro de compilação com
  a expressão.

### 2.2 Layout

```
┌──────────────────────────────────────────────────────────────────────────────────────────────────┐
│ iReportWeb │ Abrir▾ Salvar▾ │ ↶ ↷ │ Grade Snap │ Alinhar▾ Distribuir▾ Tamanho▾ Ordem▾ │ 100%▾ │ ◐ ? │ 36px
│ Arial▾ 10▾ │ B I U │ ⯇ ≡ ⯈ ☰ │ ⊤ ⊥ ⊢ │ A▾ ▇▾ │ (barra de texto: aparece com texto selecionado)  │ 28px
├──────────────────────────────────────────────────────────────────────────────────────────────────┤
│ pedido_venda.jrxml · Sankhya #142 ●    ×│ Itens.jrxml · Sankhya #142  ×│                         │ 28px
├──────────────┬──────────────────────────────────────────────────────────────────┬────────────────┤
│ PALETA     ▾ │ Designer │ XML │ Preview                                          │ PROPRIEDADES   │
│ ▭ Texto fixo │      0    50   100   150   200   250   300   350   400   450   500 │ textField      │
│ ▭ Campo texto│    ┌────────────────────────────────────────────────────────────┐ │ ▾ Posição      │
│ ▣ Imagem     │  0 │┌──────┐  ORÇAMENTO Nº  [$F{NUNOTA}          ]             │ │  X  [ 120 ]    │
│ ╱ Linha      │    ││ logo │                                                    │ │  Y  [  35 ]    │
│ ▢ Retângulo  │ 50 │└──────┘  [$F{NOMEPARC}                       ]             │ │  L  [ 200 ]    │
│ ◯ Elipse     │  T ├ title ─────────────────────────────────────────────── 79 ──┤ │  A  [  15 ]    │
│ ▤ Frame      │    │ Descrição        Qtd      Valor                            │ │ ▾ Texto        │
│ ⧉ Subrelat.  │  CH├ columnHeader ──────────────────────────────────────── 20 ──┤ │  Expressão [ƒx]│
│ ⤓ Quebra     │    │[$F{DESCRPROD}  ] [$F{QTD} ] [$F{VLRTOT}     ]           │ │  Classe  [▾]   │
│              │  D ├ detail 1 ──────────────────────────────────────────── 15 ──┤ │  Padrão  [   ] │
├──────────────┤    │ Total                         [$V{TOTAL}    ]           │ │ ▸ Fonte        │
│ INSPECTOR  ▾ │  S ├ summary ───────────────────────────────────────────── 30 ──┤ │ ▸ Borda/Recuo  │
│ ▾ pedido     │    └────────────────────────────────────────────────────────────┘ │ ▸ Impressão    │
│  ▸ Estilos   │                                                                   │ ▸ Avançado     │
│  ▸ Parâmetros│                                                                   │                │
│  ▸ Campos    │                                                                   │                │
│  ▸ Variáveis │                                                                   │                │
│  ▾ title     │                                                                   │                │
│    ▣ logo    │                                                                   │                │
│    ▭ $F{NUN.}│                                                                   │                │
├──────────────┴──────────────────────────────────────────────────────────────────┴────────────────┤
│ ✖ 0  ⚠ 2  │ JR 4.0.0 · java │ x 120  y 35  l 200  a 15 │ 1 selecionado · title │ Alterado          │ 24px
└──────────────────────────────────────────────────────────────────────────────────────────────────┘
```

| Área                 | Conteúdo                                                                                                                                                                                                                                                                                                                            |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Barra de ferramentas | `role="toolbar"`. Abrir▾ (arquivo; do Sankhya), Salvar▾ (2.4), desfazer/refazer, grade e snap, alinhar, distribuir, mesmo tamanho, ordem z, zoom, tema, atalhos (`?`). O que não cabe vai, pela prioridade, para o menu ⋯ "Mais" (desvio do card 18, ver o registro). Cada módulo registra o próprio grupo pela API de `layout.js`. |
| Barra de texto       | Aparece com texto selecionado: fonte, tamanho, negrito, itálico, sublinhado, alinhamento horizontal e vertical, cor do texto e do fundo. É o atalho de formatação que o usuário do iReport espera.                                                                                                                                  |
| Abas de documento    | Um arquivo por aba, com histórico próprio, nome e origem ("Sankhya #NURFE" ou local). ● indica alteração não salva. O subrelatório abre em aba irmã.                                                                                                                                                                                |
| Paleta               | Static text, text field, image, line, rectangle, ellipse, frame, subreport e break; gráficos de pizza, barras e linhas e código de barras (card 19). Arrastar para a banda ou frame, ou Enter para inserir na banda selecionada.                                                                                                    |
| Inspector            | Árvore: relatório, estilos, parâmetros, campos, variáveis, subDatasets, grupos e bandas com elementos aninhados (frames). A seleção é sincronizada com o canvas. O menu de contexto tem Novo, Renomear, Excluir, Subir e Descer.                                                                                                    |
| Canvas               | Régua em pt. A página é sempre branca, com margens em cinza e bandas empilhadas. O rótulo da banda fica na calha esquerda e o divisor da banda, arrastável, mostra a altura. A grade é opcional. Elementos desconhecidos aparecem como caixa hachurada com o nome da tag e podem ser movidos.                                       |
| Propriedades         | Grupos recolhíveis por tipo. "Relatório" tem predefinições de página (A4 e Carta, retrato e paisagem). "Avançado" lista, a partir do esquema, os atributos válidos do nó que não estão nos outros grupos. Com seleção múltipla, só os campos comuns; o valor divergente aparece como "—".                                           |
| Abas centrais        | **Designer**; **XML** (texto do documento inteiro com números de linha, Aplicar e erro com linha e coluna); **Preview** (formulário de parâmetros e PDF; desabilitada com explicação quando `podeExecutar` é falso).                                                                                                                |
| Barra de status      | Contagem de erros e avisos (clique abre o painel de avisos), versão alvo e linguagem, geometria da seleção, banda e estado de gravação. `aria-live="polite"` só para mudança na contagem.                                                                                                                                           |
| Painel de avisos     | Gaveta inferior que abre pela barra de status. Cada linha mostra severidade, regra, mensagem e elemento; clicar seleciona o elemento. Também lista as conversões aplicadas na abertura e o resultado da `validar-carga`.                                                                                                            |

### 2.3 Interações

- **Seleção:**
  - clique seleciona;
  - Shift ou Ctrl+clique alterna;
  - arrastar em área vazia faz seleção por laço (o elemento inteiro precisa estar dentro);
  - Ctrl+A seleciona tudo da banda ou frame do foco;
  - Esc limpa a seleção ou cancela um arrasto em andamento;
  - clique num filho de frame seleciona o filho, e Alt+clique seleciona o frame.
- **Mover e redimensionar** com Pointer Events (`setPointerCapture`):
  - 8 alças;
  - Shift mantém a proporção ao redimensionar e trava o eixo ao mover;
  - segurar Alt durante o gesto desliga o snap. Alt+clique e Alt durante o arrasto não acionam atalho do navegador.
- **Snap e guias:**
  - grade padrão de 10 pt, configurável;
  - encaixa nas bordas e centros dos outros elementos da mesma banda e nas bordas da banda e da página, com tolerância
    de 4 px de tela;
  - guias magenta aparecem durante o gesto.
- **Entre bandas:** soltar o elemento sobre outra banda ou frame troca o contentor e recalcula o `y` relativo, em
  qualquer direção.
- **Banda:**
  - arrastar o divisor muda a altura, sem ficar menor que a parte de baixo do elemento mais baixo (o limite aparece em
    tooltip);
  - duplo clique no divisor ajusta a altura ao conteúdo.
- **Zoom:** de 25% a 400%. Ctrl+roda, Ctrl+`+`, Ctrl+`-`, Ctrl+`0` (100%) e "ajustar à largura".
- **Edição rápida:**
  - duplo clique ou F2 num texto fixo edita o texto no lugar; num text field, abre o editor de expressão;
  - menu de contexto "Transformar em campo de texto / texto fixo".
- **Arrastar do inspector:** campo, parâmetro ou variável solto numa banda cria um text field com a expressão e a
  `class` certas. Solto no `columnHeader`, cria também o rótulo.

**Atalhos.** São ignorados quando o foco está em `input`, `textarea`, `select` ou `[contenteditable]`, exceto
Ctrl+S, Ctrl+Z e Ctrl+Y fora do editor de texto. Ficam de fora os atalhos que o navegador não deixa a página
interceptar ou que têm efeito destrutivo se a página perder o foco:

- Ctrl+W, Ctrl+T, Ctrl+N;
- Ctrl+1 a Ctrl+9 (troca de guia);
- Alt+setas (Voltar e Avançar);
- F5 (recarregar).

| Ação                                               | Atalho                                                                          |
| -------------------------------------------------- | ------------------------------------------------------------------------------- |
| Abrir / Salvar / Baixar cópia                      | Ctrl+O / Ctrl+S / Ctrl+Shift+S                                                  |
| Desfazer / Refazer                                 | Ctrl+Z / Ctrl+Y ou Ctrl+Shift+Z                                                 |
| Copiar / Recortar / Colar / Duplicar               | Ctrl+C / Ctrl+X / Ctrl+V / Ctrl+D                                               |
| Excluir                                            | Delete                                                                          |
| Mover 1 pt / passo da grade                        | setas / Shift+setas                                                             |
| Redimensionar 1 pt / passo da grade                | Ctrl+setas / Ctrl+Shift+setas                                                   |
| Trazer para frente / Enviar para trás              | Ctrl+Shift+] / Ctrl+Shift+[                                                     |
| Próximo / anterior elemento                        | Tab / Shift+Tab (com o canvas em foco)                                          |
| Designer / XML / Preview                           | Alt+1 / Alt+2 / Alt+3 (no Preview, Alt+3 também gera)                           |
| Próximo / anterior documento                       | Alt+PageDown / Alt+PageUp (Ctrl+Tab e Ctrl+PageDown/PageUp não chegam à página) |
| Fechar a aba de documento em foco                  | Delete (com o foco na faixa de abas)                                            |
| Grade / Snap                                       | Ctrl+G / Ctrl+Shift+G                                                           |
| Negrito / Itálico / Sublinhado (texto selecionado) | Ctrl+B / Ctrl+I / Ctrl+U                                                        |
| Lista de atalhos                                   | `?`                                                                             |

### 2.4 Salvar: semântica por origem

| Origem do documento                     | Ctrl+S / "Salvar"                                                                       | "Baixar cópia" (Ctrl+Shift+S)         |
| --------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------- |
| Local (arquivo aberto do disco ou novo) | baixa o `.jrxml` com o nome do documento; com erro de compatibilidade, pede confirmação | igual a Salvar                        |
| Sankhya (`NURFE`/`SEQUENCIA`)           | **"Salvar no Sankhya"** (ver abaixo)                                                    | baixa o `.jrxml` sem tocar no Sankhya |

"Salvar no Sankhya" faz o seguinte:

1. Abre um diálogo com o relatório e o arquivo de destino.
2. Roda as regras do cliente e a `validar-carga`. Se houver erro, recusa e mostra os erros; o envio não pode ser
   forçado.
3. Baixa o conteúdo atual do Sankhya como cópia de segurança.
4. Envia o arquivo.

O título da aba mostra a origem o tempo todo, para não haver dúvida sobre onde o Ctrl+S grava.

### 2.5 Estados vazios e erros

- **Sem documento:** o canvas mostra três ações (Abrir arquivo, Abrir do Sankhya e Novo, com A4 retrato, A4 paisagem
  ou subrelatório gerados pela fábrica) e a dica "arraste um .jrxml para cá".
- **Banda vazia:** linha tracejada com o nome da banda e "solte um elemento aqui". Seções ausentes (ex.: sem
  `lastPageFooter`) aparecem recolhidas no inspector com "Adicionar".
- **Arquivo inválido:** XML malformado abre direto na aba XML, com o erro e o cursor na linha; o Designer fica
  desabilitado até corrigir. JRXML 7, raiz errada e DOCTYPE com entidades são recusados com mensagem, e nada é
  aberto.
- **Conversões aplicadas na abertura:** faixa discreta acima do canvas ("4 ajustes para o JR 4.0.0 — ver / desfazer").
- **Servidor indisponível ou sem permissão:** o Preview e o Compilar mostram o motivo ("Sem permissão de alteração em
  Relatórios Formatados"), e o resto do editor segue funcionando.
- **Erro de compilação:** lista com a expressão e o elemento. Clicar seleciona o elemento e abre o editor de
  expressão.
- **Saída com alteração não salva:** `beforeunload` e um **rascunho automático em IndexedDB** 2 s depois de cada
  mudança (era "a cada 30 s"; desvio do card 11, ver o registro), por documento (base `ireportweb`, store `rascunhos`). Não usa `localStorage`, que é dividido com o ERP na mesma origem.
  Na próxima abertura, o editor oferece "Recuperar rascunho". Salvar apaga o rascunho daquele documento.

### 2.6 Acessibilidade básica

- Contraste AA para texto e ícones nos dois temas (paleta abaixo). Foco visível com anel de 2 px na cor de destaque.
- `role` e teclado nos componentes:
  - toolbar com tabindex móvel;
  - `tablist`/`tab` nas abas, com setas, Home e End;
  - `tree`/`treeitem` com `aria-expanded` no inspector;
  - `<dialog>` nativo nos diálogos.
- Rótulos reais (`<label for>`) em todos os campos de propriedade. Ícones sempre com `aria-label` ou `title`.
- Elementos do canvas com `role="img"` e `aria-label` "textField $F{NUNOTA}, x 120, y 35", montado por
  `setAttribute`. O canvas recebe foco, e Tab percorre os elementos.
- `prefers-reduced-motion` desliga as transições.

### 2.7 Dentro do iframe do Sankhya

- A moldura nativa é retirada (1.7), e o layout usa `100vh` e `100vw` do iframe.
- Responsivo:
  - abaixo de 1100 px (menu do Sankhya aberto), a paleta e o inspector viram uma coluna de abas recolhível e as
    propriedades viram gaveta;
  - abaixo de 800 px, aparece o aviso "Área pequena para edição; recolha o menu do Sankhya".
- Downloads por `Blob` + `<a download>`.
- Preferências (tema, grade, snap, zoom, larguras dos painéis) ficam em `localStorage` com o prefixo `ireportweb:`
  (poucos bytes), com `try/catch`, porque o storage pode estar bloqueado.

### 2.8 Comparação com o iReport: o que entra e o que fica de fora

Entra, porque o usuário do iReport sente falta se não tiver:

- barra de formatação de texto (2.2);
- ordem z por atalho;
- transformar texto fixo em campo de texto e vice-versa;
- ajustar a banda ao conteúdo;
- predefinições de página;
- arrastar campo do inspector para a banda;
- abrir o subrelatório pelo elemento;
- os atributos raros pela seção "Avançado" (hyperlink, scriptlet, `resourceBundle`, `evaluationTime`).

Fica de fora (cortes deliberados):

| Corte                                                                 | Motivo                                                                                                  | Quando reconsiderar                                   |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| guias arrastáveis a partir das réguas                                 | o snap a elementos e bandas cobre o uso comum                                                           | quando o usuário pedir                                |
| régua em mm, cm ou polegada                                           | o JRXML é em pt; a régua fica em pt, como o padrão do iReport                                           | quando o usuário pedir                                |
| galeria de modelos e Report Wizard                                    | o "Novo" gera A4 ou subrelatório pela fábrica                                                           | quando houver modelos Sankhya validados no dicionário |
| edição visual de crosstab, table e list                               | preservados no round-trip e editáveis pela aba XML                                                      | quando houver uso real                                |
| outros gráficos (área, XY, séries temporais...) e barcode4j na paleta | preservados, com as propriedades comuns e o "Avançado"; o barcode4j colado tem o grupo Código de barras | quando houver uso real                                |
| `showSaveFilePicker` (gravar de novo no mesmo arquivo local)          | o download cobre o caso, e o Sankhya é o destino principal                                              | quando o fluxo local for frequente                    |
| conexões e data adapters                                              | a fonte é sempre `java:/MGEDS`                                                                          | nunca                                                 |

### 2.9 Paleta de cores e tipografia

Tokens CSS em `base.css`. O tema vem de `data-theme` em `<html>`, segue o sistema por padrão e é aplicado antes do
CSS para não piscar.

| Token                 | Escuro            | Claro             | Uso                                               |
| --------------------- | ----------------- | ----------------- | ------------------------------------------------- |
| `--fundo`             | `#1e1f22`         | `#f3f4f6`         | fundo da aplicação, área fora da página           |
| `--painel`            | `#2b2d30`         | `#ffffff`         | painéis, barra                                    |
| `--painel-2`          | `#313438`         | `#f6f8fa`         | cabeçalho de grupo, linha alternada               |
| `--borda`             | `#3c3f44`         | `#d0d4da`         | divisores                                         |
| `--texto`             | `#dfe1e5`         | `#1f2328`         | texto principal                                   |
| `--texto-2`           | `#9aa0a6`         | `#59636e`         | rótulos, réguas                                   |
| `--destaque`          | `#4c8dff`         | `#0969da`         | seleção, foco, aba ativa, fundo do botão primário |
| `--destaque-texto`    | `#79a8ff`         | `#0969da`         | texto na cor de destaque (marca, tags)            |
| `--texto-no-destaque` | `#10131a`         | `#ffffff`         | texto sobre o botão primário                      |
| `--erro`              | `#f2555a`         | `#cf222e`         | erros                                             |
| `--aviso`             | `#e8a33d`         | `#9a6700`         | avisos                                            |
| `--ok`                | `#3fb950`         | `#1a7f37`         | salvo, compilou                                   |
| `--guia`              | `#ff3db4`         | `#d6008f`         | guias de snap                                     |
| `--pagina`            | `#ffffff`         | `#ffffff`         | papel (sempre branco)                             |
| `--margem`            | `#3a3d42`         | `#c9ced6`         | margens da página                                 |
| `--grade`             | `#e6e9ee`         | `#e6e9ee`         | grade sobre o papel                               |
| `--banda`             | `#8a94a3`         | `#59636e`         | divisor de banda (sólido)                         |
| `--desconhecido`      | hachura `#b0b6bf` | hachura `#b0b6bf` | elemento que o editor não conhece                 |

Os pares de contraste (texto 4,5:1; foco, seleção e divisor 3:1) são conferidos pelo `testes/tema.test.mjs`. O
`--destaque` escuro não serve como cor de texto nem recebe texto branco: para isso existem `--destaque-texto` e
`--texto-no-destaque`.

Tipografia:

- interface: `"Segoe UI", system-ui, -apple-system, sans-serif`, 12 px, linha de 1.35, títulos de painel com 11 px
  em caixa alta e `letter-spacing` de .04em;
- código (XML, query, expressões): `Consolas, "Cascadia Mono", "Courier New", monospace`, 12 px;
- canvas: a fonte do próprio elemento (`fontName`, com o fallback Calibri → Carlito → sans-serif e
  Arial → Liberation Sans → sans-serif), em escala de 1 pt = 1 px a 100%.

---

## 3. Cards

Convenções que valem para todos os cards:

- testes em `iReportWeb/testes/*.test.mjs`, rodados com `node --test "iReportWeb/testes/*.test.mjs"`;
- smoke pelo `servidor-dev.mjs` no Chrome;
- toda área de interface traz o próprio `ui/<area>.css`;
- o único arquivo que vários cards tocam é o `principal.js`, uma linha de registro por módulo, com conflito trivial
  no merge;
- o `index.jsp` só é tocado pelos cards 2, 6 e 15;
- o `canvas.js` só é tocado pelos cards 2 e 4: o card 4 expõe a API de soltar e de ganchos que os outros usam.

O requisito "o primeiro card entrega um esqueleto utilizável de ponta a ponta" virou **a leva A (cards 1 e 2)**. O
card único era grande demais (revisão, item 11). O card 1 é o núcleo sem interface; o card 2 fecha o ciclo abrir, ver
e salvar dentro do Sankhya.

### iReportWeb 1: núcleo de documento (XML, relatório, documentos, histórico) e sonda JR 4.0.0

- **Objetivo.** Ter tudo o que não é interface do ciclo abrir e salvar, testado no Node e no motor real.
- **Arquivos:**
  - `iReportWeb/package.json`;
  - `index/app/nucleo/{dom,xml,relatorio,documentos,historico}.js`;
  - `ferramentas/{validar-jr400.mjs,sonda/Sonda.java}`;
  - `testes/{xml,relatorio,documentos,historico}.test.mjs`, `testes/comparar-xml.mjs`, `testes/amostras/*`;
  - `package.json` da raiz (`@xmldom/xmldom` como `devDependency`).
- **Escopo:**
  - leitura com BOM, encoding e recusas (JRXML 7, raiz errada, DOCTYPE com entidades);
  - gravação UTF-8;
  - visões `secoes`/`elementos`/`geometria`, com frame, `elementGroup` e várias bandas;
  - namespace do documento (DTD);
  - contrato de documentos (1.3) e histórico.
- **Aceite:**
  1. As amostras e os casos de borda de 1.8 fazem o round-trip com equivalência canônica.
  2. Inserir um `staticText` na `etiqueta_produto` mantém o namespace nulo, e o arquivo carrega e compila na sonda (com
     `IRW_JR_LIB`).
  3. A saída das 3 amostras carrega e compila na sonda.
  4. Desfazer depois de N mudanças volta ao XML idêntico.
- **Testes:** os arquivos acima.
- **Depende de:** nada. **Leva A.**
- **Registro da implementação (desvios e acréscimos):**
  - **Amostra com DTD.** `etiqueta_produto.jrxml` tem DTD sem namespace, comentário antes da raiz, ISO-8859-1 com
    acento e o formato antigo do iReport (um atributo por linha): cobre os dois casos de borda num arquivo só. Em
    14/12/2026, as amostras de origem Sankhya (esta substituiu um DANFE do produto) foram trocadas por amostras
    fictícias equivalentes; nenhuma importa classe do Sankhya, e a sonda não precisa mais de jar do Sankhya em
    `IRW_JR_LIB`.
  - **BOM** é testado prefixando os bytes do `modelo_vazio_a4` (sem arquivo próprio). O payload de XSS é
    `testes/amostras/xss.jrxml`.
  - **Variáveis da sonda:** `JAVA` é a pasta do JDK 1.8 (usa `bin/javac` e `bin/java`); `IRW_JR_LIB` é uma pasta, e
    todos os `.jar` dela entram no classpath. A sonda roda com `-Dfile.encoding=ISO-8859-1`, como o WildFly, e só
    carrega e compila (sem preencher).
  - **Contrato de documentos:** a forma final está em 1.3 (identificação só por `id`, `editar`/`desfazer`/
    `refazer`/`marcarSalvo`, `estadoDaInterface`, `alterado` por geração, `finalDeLinha`, histórico público só de
    consulta). Foi revista depois da primeira revisão do card.
  - **Erros na abertura:** `ErroDeXml {linha, coluna}` para XML malformado (a interface abre na aba XML) e
    `ErroDeAbertura` para recusa (nada é aberto). Acréscimo às recusas de 1.4: bytes inválidos para a codificação
    declarada (ex.: arquivo em Latin-1 com `encoding="UTF-8"`) são recusados, em vez de virarem `�` em silêncio.
  - **Seleção depois de desfazer:** a interface guarda os caminhos (`dom.caminhoDoNo`) no `estadoDaInterface` e os
    resolve com `dom.noPeloCaminho`. O `WeakMap` de identidade e a posição absoluta ficaram para os cards 2 e 4, que
    são os que os usam.
  - **Números inválidos** em `x`, `y`, `width`, `height` e `topMargin` (o JR 4.0.0 só aceita inteiro) valem o padrão
    nas visões, para não espalhar `NaN`; apontar o valor inválido é papel das regras do card 3.
  - **Referências de caractere:** `testes/amostras/referencias.jrxml` (CRLF) tem `&#10;`, `&#xa;`, `&#9;` e `&#13;` em
    atributo (`ireport.callouts`) e `&#13;` em texto; entra na equivalência canônica e na sonda.
  - **Amostras fictícias:** em 14/12/2026, as amostras de origem Sankhya foram trocadas por amostras fictícias
    equivalentes (`pedido_venda`, `Itens`, `catalogo_com_imagem`, `vendas_crosstab`, `estoque_tabela` e
    `etiqueta_produto`, com a Loja Exemplo Ltda e dados inventados), que cobrem as mesmas propriedades nos testes,
    sem precisar de jar do Sankhya na sonda.
  - **`@xmldom/xmldom` 0.8 nos testes** (`testes/ambiente-dom.mjs`):
    - aceita XML malformado só com aviso, por isso o `DOMParser` dos testes transforma aviso e erro em exceção;
    - descarta CDATA vazio (`<x><![CDATA[]]></x>` vira `<x/>`); o Chrome mantém, e a sonda aceita as duas formas;
    - `replaceChild` na raiz do documento deixa `documentElement` nulo; o histórico remove e depois insere.
  - **Identidade textual** também verificada no Node: as amostras do iReport saem idênticas ao original (a única
    diferença é a do CDATA vazio acima). A `etiqueta_produto` (um atributo por linha) fica só com a equivalência canônica.
  - As amostras são guardadas byte a byte (`.gitattributes`: `-text`), para manter CRLF e ISO-8859-1.

### iReportWeb 2: casca, implantação e visualização (ponta a ponta)

- **Objetivo.** Abrir um `.jrxml` no dashboard dentro do Sankhya, ver bandas e elementos na posição real e baixar o
  arquivo sem perda.
- **Arquivos:**
  - `index/index.jsp` (casca, sem ações);
  - `index/app/principal.js`, `base.css`;
  - `app/ui/{layout,canvas,arquivo}.js` + css;
  - `ferramentas/{empacotar.mjs,servidor-dev.mjs,dev.html}`;
  - `testes/xss.test.mjs`;
  - `README.md`.
- **Escopo:**
  1. **Sonda de estáticos primeiro** (1.7) e decisão entre caminho estático ou ação `recurso` com import map.
  2. Layout final das áreas, com painéis vazios.
  3. Abertura por botão e por arrastar, de um ou vários arquivos para o contrato de documentos, com seletor simples
     do documento atual.
  4. Canvas somente leitura com todas as seções, frames, elementos desconhecidos hachurados, texto e expressão
     visíveis.
  5. Clique mostra a tag e os atributos num painel simples, por `textContent`.
  6. Baixar.
  7. Tema claro e escuro.
  8. Moldura nativa.
  9. Zip.
- **Aceite:**
  1. Implantado no Sankhya local, o dash abre sem moldura, mostra `pedido_venda` com as bandas na altura certa e
     baixa o arquivo, que é equivalente ao original.
  2. O resultado da sonda de estáticos fica registrado no README.
  3. Um JRXML com `<script>`/`<img onerror>` em `staticText`, nome de campo e nome de estilo é exibido como texto,
     sem executar nada.
  4. O teste falha se algum `ui/*.js` usar `innerHTML`/`insertAdjacentHTML` com valor não literal.
- **Testes:** `xss.test.mjs` (varredura do código-fonte) e smoke de abrir, ver e baixar no Chrome e no Sankhya local.
- **Herdado da revisão do card 1:** rodar a suíte de amostras (`testes/amostras/*`, equivalência canônica e identidade
  textual) com o `DOMParser`/`XMLSerializer` do Chrome, pelo `servidor-dev.mjs`. O card 1 só provou o round-trip no
  `@xmldom/xmldom`. Conferir em especial: CDATA vazio mantido; `\n`, `\t` e `\r` em atributo serializados como
  referência (se o Chrome escrever o caractere cru, a releitura troca por espaço e o `xml.js` precisa escapar);
  `&#13;` em texto voltando como `&#13;`; `publicId`/`systemId` do DOCTYPE.
- **Depende de:** 1. **Leva A.** A sonda de estáticos pode começar junto com o card 1.
- **Registro da implementação (desvios e acréscimos):**
  - **Sonda de estáticos:** caminho A (resultado em 1.7). Não há ação `recurso` nem import map; o `empacotar.mjs` só
    gera o zip e confere o JSP.
  - **Arquivos a mais:**
    - `app/tema.js`: script síncrono que aplica o tema antes do CSS. O `index.jsp` tem CSP
      `script-src 'self'; object-src 'none'; base-uri 'none'`, que barra script inline, e isso é uma segunda barreira
      contra XSS;
    - `ui/preferencias.js`: `localStorage` com prefixo e `try/catch` (2.7);
    - `ui/atributos.js` + css: o "painel simples" do escopo 5, no lugar das propriedades até o card 7. Na raiz mostra
      as definições (estilos, parâmetros, campos, variáveis); na banda, só os atributos dela;
    - `testes/navegador.{html,mjs,test.mjs}`: suíte no Chrome headless (`--dump-dom`) servida pelo `servidor-dev.mjs`.
      Usa `IRW_CHROME` ou o Chrome do lugar padrão; sem Chrome, é ignorada com aviso;
    - `testes/empacotar.test.mjs`: lê o zip montado, confere as entradas de diretório, o CRC e o conteúdo, falha se o
      `iReportWeb.zip` versionado estiver diferente do zip montado de `index/` e testa a recusa de caractere acima de
      U+00FF no JSP;
    - `testes/tema.test.mjs`: contraste dos tokens do `base.css` nos dois temas (texto 4,5:1; foco, seleção e divisor
      de banda 3:1);
    - `testes/servidor-dev.test.mjs`: URL com escape inválido responde 400 e o servidor continua de pé;
    - `nucleo/relatorio.js` ganhou `pagina(doc)` (tamanho e margens com os padrões do XSD), com teste.
  - **JSP:** `pageEncoding="UTF-8"` e fonte só em ASCII (acentos por entidade HTML). Cumpre a regra do Latin-1 com
    folga, e o `empacotar.mjs` recusa caractere acima de U+00FF. Não há `data-base`: com o caminho A, os módulos se
    acham por `import.meta.url`.
  - **`iReportWeb.zip` versionado**. O zip é determinístico (data fixa e
    entradas em ordem), então só muda quando muda o conteúdo de `index/`. Quem altera `index/` regera o zip com o
    `empacotar.mjs` e o inclui no commit; o `empacotar.test.mjs` falha se esquecer.
  - **`servidor-dev.mjs`** é só estático, porque o card 2 não tem ações. Os dublês do backend entram com o card 6.
  - **Seletor simples** = `<select>` com nome, origem e ● de alterado, mais o botão Fechar. Abrir arquivos limpa os
    avisos da abertura anterior.
  - **Canvas:**
    - fontes, tamanho, alinhamento e cores vêm do próprio elemento, inclusive no `textField`. O `style=` não é
      resolvido, nem a borda por `box`/`pen`;
    - `textField` mostra a expressão numa linha (`white-space: pre` e reticências), com um fundo azul leve por cima do
      `backcolor` para distinguir do texto fixo; o texto inteiro fica no `title`. `staticText` quebra linha;
    - alinhamento vertical com `safe center`/`safe flex-end`: texto maior que a caixa transborda para baixo;
    - divisor de banda: camada própria acima dos elementos, linha sólida (`--banda`, 3:1 contra papel, calha e margem)
      da calha do rótulo até a borda direita da folha, com nome e altura juntos na calha. Banda de altura 0 fica só com
      a linha e o rótulo. Rótulos de bandas seguidas mais baixas que 16 pt descem em cascata, sem se sobrepor. Clicar no
      rótulo seleciona a banda;
    - sem zoom, régua nem grade (card 4). Elemento desconhecido e `componentElement` aparecem hachurados com o nome da
      tag (`crosstab`, `jr:table`).
  - **Teclado no canvas**, já no modelo do card 4 (2.3): o canvas é uma parada de Tab (`role="group"`); com ele em
    foco, Tab e Shift+Tab selecionam o próximo e o anterior elemento, na ordem do documento (filhos de frame logo
    depois do frame), e passando da ponta deixam o foco sair, sem prender o teclado. Esc limpa a seleção. O elemento
    selecionado vai para `aria-activedescendant` e rola para a vista. Enter não foi usado, porque o Tab já seleciona; o
    card 4 dá a Enter e F2 a edição no lugar.
  - **Layout:**
    - o recolhimento dos painéis fica nos botões ◧/◨ da barra. No card 2 a lateral esquerda (paleta e inspector,
      então vazios) começava recolhida e não gravava preferência (`lembrar: false`). **Estado atual (desde o card 8):**
      as duas laterais começam abertas e guardam a escolha (`lembrar: true` nas duas, em `layout.js`);
    - abaixo de 1100 px os painéis ficam escondidos e abrem um de cada vez por cima do canvas; abaixo de 800 px aparece
      o aviso de área pequena;
    - a barra de ferramentas tem tabindex móvel que se refaz (`MutationObserver`) quando um botão entra, sai ou muda
      de `disabled`, para a barra nunca sair da ordem de Tab;
    - abas centrais com `role="tablist"`, tabindex móvel, setas, Home e End, `aria-controls` e um `tabpanel` para o
      Designer. XML e Preview ficam com `aria-disabled` (focáveis, mas não ativam); o card 5 acrescenta o painel XML;
    - sem redimensionar os painéis (fica para quando houver conteúdo neles). A barra de status ainda não tem a
      contagem de erros e avisos, que depende do card 3.
  - **Contraste (2.6):** o `--destaque` escuro (`#4c8dff`) não dá 4,5:1 como texto nem com texto branco por cima.
    Entraram `--destaque-texto` (texto na cor de destaque) e `--texto-no-destaque` (texto sobre o botão primário), e
    `--banda`/`--margem` mudaram para o divisor sólido ter 3:1 (tabela de 2.9 atualizada).
  - **Round-trip no Chrome** (pendência do card 1), dentro das 55 verificações da suíte do navegador:
    - equivalência canônica nas 9 amostras e identidade textual byte a byte nas 7 do iReport;
    - CDATA vazio mantido;
    - `\n`, `\t` e `\r` em atributo saem como `&#10;`, `&#9;` e `&#13;`, e o valor volta igual;
    - `&#13;` em texto volta como `&#13;`, sem `\r` cru fora das quebras, nos finais LF e CRLF;
    - DOCTYPE da `etiqueta_produto` gravado igual, com `publicId` e `systemId` certos e sem namespace;
    - o `xml.js` não precisou de mudança.
  - **Interface no Chrome:** a mesma suíte confere divisores (um por banda, sem sobreposição, acima dos elementos),
    `textField` (fonte, tamanho e cor do elemento, uma linha, fundo de expressão), teclado do canvas, parada de Tab da
    barra, abas e lateral esquerda recolhida sem preferência.
  - **XSS:** `xss.test.mjs` varre `app/**/*.js` (innerHTML/outerHTML/insertAdjacentHTML só com literal, sem
    `document.write`, `eval`, `new Function` nem `setAttribute('on…')`) no texto inteiro do arquivo, e não linha a
    linha, então atribuição quebrada em várias linhas também é pega; testa a própria varredura. No Chrome, o
    `xss.jrxml` aberto na interface real, com cada elemento, banda e página clicados, não executa nada, não cria
    `script`/`img` e mostra os quatro payloads como texto. A página de teste não tem CSP, então isso prova o
    `textContent` sozinho. Trocar o `textContent` do canvas por `innerHTML` derruba 4 verificações (conferido).
  - **Ponta a ponta no Sankhya local** (12/12/2026), por roteiro com `playwright-core` fora do repositório. Foram várias
    implantações, cada uma removida no fim:
    - componente de teste: sonda de estáticos (a primeira abertura deu 403 até a autorização);
    - componentes de teste: `iReportWeb.zip` da primeira entrega, com o título de teste `iReportWeb SONDA`;
    - componentes de teste: depois da revisão, com o nome definitivo `iReportWeb` (as duas primeiras pararam por erro do próprio
      roteiro, depois de implantar, e foram removidas no `finally`).

    Em cada rodada completa:
    1. implantação pelos serviços do Construtor e autorização com o código lido no MailHog local;
    2. abertura em `/mge/Dashboard.html5?nuGdg=<N>`: estilo sem moldura injetado, `.VCompactBar` e `.chartConfigButton`
       escondidos e janela com 1600×923 numa área de 1600×950;
    3. `pedido_venda` com as bandas na altura e no `y` certos (background 0, title 236, groupHeader 18, detail 30 e
       34, groupFooter 80, pageFooter 16, summary 52);
    4. download **byte a byte igual** ao original;
    5. `xss.jrxml` sem nenhum alert;
    6. nenhum erro de console nem HTTP ≥ 400 vindo do componente;
    7. componente removido no fim.

    **Limpeza conferida na base:** depois da última rodada, `TSIGDG`, `TSIDSB`, `TSIDSG`, `TSIGEL`, `TSIDSU`,
    `TSIGBI`, `TSIBIGDG`, `TSITVP` e `TWFDHE` não têm componente de teste nem título com `iReportWeb` ou
    `SONDA` (nenhum componente novo). A Autorização de Customizações fica no próprio `TSIGDG` (`GDGASSINADO`) e
    some com o componente. Ficam só as pastas extraídas `html5component/144_*` a `152_*` em `standalone/tmp/vfs`, que
    o WildFly apaga no próximo reinício (não foi reiniciado de propósito).

    As telas estão em (telas internas, não publicadas).

### iReportWeb 3: compatibilidade essencial no cliente

- **Objetivo.** Ter o esquema como dado, as conversões e as regras essenciais (1.5), sem interface.
- **Arquivos:**
  - `ferramentas/gerar-esquema.mjs`;
  - `testes/xsd/{jasperreport,components}.xsd`;
  - `app/nucleo/{esquema-jr400.js,esquema.js,compatibilidade.js}` (o esquema é módulo JS, ver o registro);
  - `testes/{esquema,compatibilidade}.test.mjs`, `testes/casos/*.jrxml`.
- **Aceite:**
  1. As amostras saem sem erro.
  2. Um caso por regra e por conversão (`uuid`, os 3 valores de `textAdjust`, `paragraph`, `patternExpression`,
     `kind`, `jr:map`, elemento fora da banda, banda alta demais, largura de coluna, variável embutida, nome
     duplicado, diamond, lambda, `class` ausente, imagem `C:\` e subreport fora da convenção) produz a ocorrência
     esperada.
  3. O resultado das conversões passa na sonda.
  4. `esquema.posicaoDeInsercao(pai, nomeDoFilho)` respeita a sequência do XSD, inclusive em documento com DTD.
  5. O esquema gerado está em dia com o XSD (regerar e comparar).
- **Depende de:** 1. **Leva B.**
- **Registro da implementação (desvios e acréscimos):**
  - **XSD versionados** em `testes/xsd/`: `jasperreport.xsd`, `components.xsd` e `jasperreport-dtd-compat.xsd`, cópias
    byte a byte do `jasperreports-1.1.0.jar` (que é o JR 4.0.0). São a fonte do gerador e a base do aceite 5; com
    `IRW_JR_LIB`, o teste também confere as cópias com o jar. Não entram no zip (só `index/` vai).
  - **Dois vocabulários no esquema** (`xsd` e `dtd`), desvio de 1.3 e 1.5. O JR 4.0.0 valida o arquivo com DOCTYPE pelo
    `jasperreport-dtd-compat.xsd`: `splitType` numa banda da amostra com DTD falha no load ("cvc-complex-type.3.2.2: O atributo
    'splitType' não pode aparecer no elemento 'band'"). Formato:
    - chave pelo nome qualificado (`jr:band`, `c:table`); `filhos` em grupos na ordem da sequência (uma choice é
      um grupo);
    - elemento abstrato expandido pelo grupo de substituição (`jr:component` → `c:list`, `c:table`...); extensão =
      conteúdo da base + acréscimo;
    - o mesmo nome declarado em dois lugares precisa ter a mesma definição; o gerador lança erro se não tiver. Exceção
      registrada em `DECLARACOES_SOMADAS`: `jr:valueExpression` (global nos gráficos, sem atributos; local em
      `genericElementParameter`, com `class`) soma os atributos. Limite: `class` num `valueExpression` de gráfico
      passa no cliente e só o servidor recusa;
    - **módulo JS** `esquema-jr400.js` (`export default`), e não `.json`: import de JSON exige Chrome 123+ e
      `fetch` tornaria o núcleo assíncrono. Cerca de 90 KB, uma linha por elemento, fora do Prettier
      (`.prettierignore`);
    - os tipos sem prefixo do `jasperreport.xsd` (`string`, `NMTOKEN`) saem em `tipo` (corrigido na revisão: o
      `lookupNamespaceURI(null)` do xmldom não acha o namespace padrão; usa-se `''`).
  - **API do esquema:** `definicao(no)` → `{atributos, filhos}` ou `null` (também para nó no namespace errado) e
    `posicaoDeInsercao(pai, nome)` → nó de referência para `insertBefore`, ou `null` para o fim. Lança se o pai não
    aceita o filho. Cardinalidade não é verificada: um segundo `box` entra na posição certa e o servidor recusa.
  - **Rascunho anterior (Codex) refeito.** Defeitos: gerador sem choice aninhada, extensão, grupo de substituição e
    enumeração; snapshot do histórico tirado depois de converter (desfazer não voltava ao original); `class` procurado
    no `reportElement`; subreport e nomes só nos filhos da raiz; caminho de imagem comparado sem as aspas.
  - **Conversões:** `conversoesParaJr400(doc)` lista `{no, mensagem, aplicar()}` sem mudar nada; `documentos.abrir`
    aplica todas num único passo do histórico, e `documento.conversoes` fica com `{no, mensagem}`.
    - A abertura é o estado salvo: documento convertido nasce com `alterado: true`, e desfazer a conversão volta ao
      XML lido e a `alterado: false`.
    - `uuid` sai de qualquer elemento (o Studio grava também em `jr:column` e `subDataset`).
    - `paragraph` com `lineSpacing` válido e outros atributos: o `lineSpacing` passa para o pai, o resto é listado
      na mensagem.
    - Só o `patternExpression` do namespace do documento sai: o `c:patternExpression` do barcode4j existe no 4.0.0.
    - `size` da `font` e `fontSize` do `style` fracionados (o Studio grava "10.5") são arredondados, com aviso.
    - **`documento.conversoes` é o registro da abertura** e não muda com desfazer ou refazer. As que valem no estado
      atual são as de nó ainda no documento: `documento.conversoes.filter(({no}) => dom.estaNoDocumento(no))`
      (desfazer troca a raiz e solta os nós convertidos; refazer os devolve). Vale também para ocorrências guardadas.
  - **Regras acrescentadas ou ampliadas:**
    - `numero-invalido` (erro): `x`, `y`, `width`, `height`, altura da banda, medidas da página, `size` da
      `font`, `fontSize` e paddings do `style`, paddings do `box`, `width` de `c:column`/`c:columnGroup` e
      `height` das células da tabela que não são inteiros do Java (até 2147483647). Era pendência do card 1; "10.5"
      passa no XSD (NMTOKEN) e falha no load com `NumberFormatException`. `c:column width="2147483648"` passa no
      XSD (unsignedInt) e falha no compile (célula com largura 0). `relatorio.ehInteiroDoJava` é o critério único,
      também das visões; banda com altura inválida não gera `elemento-fora-da-banda`;
    - `esquema` também confere o valor de atributo enumerado (`textAlignment="Centre"` falha no load) e aponta só o
      elemento desconhecido mais externo;
    - nomes duplicados e variáveis embutidas também em `subDataset` (nele, só `REPORT_COUNT` é embutida); cada
      `group` acrescenta `<grupo>_COUNT` no dataset em que é declarado ("Duplicate declaration of variable");
    - `colunas-maiores-que-a-pagina`: sem `columnWidth`, `columnCount` ou `columnSpacing`, vale o padrão do
      esquema (555, 1, 0), e não a largura útil da página;
    - `banda-maior-que-a-pagina` com `splitType="Immediate"`: em title, summary, noData, detail, groupHeader e
      groupFooter o JRVerifier mede até o fundo do elemento mais baixo (`getBreakHeight`), e a regra usa
      `min(altura, maior y + height)`. Provado na sonda, banda a banda: com Immediate e altura 900, essas seções
      passam; background, cabeçalhos e rodapés de página e coluna e lastPageFooter continuam recusados. **Desvio da
      revisão**, que pedia groupHeader sempre erro: sozinho, o groupHeader Immediate passa; o que falha é ele junto
      com um title alto, porque a verificação do grupo soma o title pela altura cheia. **Na integração dos cards 3,
      4 e 5** essa conta por banda saiu: a regra passou a usar `geometria.alturaMaximaDaBanda` (somas do §1.5, com
      a altura de quebra como o menor `y + height`, como no `getBreakHeight` do 4.0.0) e o caso
      `regra-banda-alta-titulo-e-grupo-immediate.jrxml` (title e groupHeader Immediate de 900) dá 2 ocorrências e é
      recusado na sonda ("The 'Grupo1' group header section, the title, ... do not fit the first page height");
    - `class-ausente-java` (**erro**): em relatório Java, `textFieldExpression` sem `class` com `$F{}`/`$V{}` de
      tipo que não aceita virar String não compila ("Cannot cast from BigDecimal to String"). `class-ausente`
      (aviso) fica para Groovy, que compila (sonda) mas perde o `pattern`. String, Object, CharSequence, Comparable e
      Serializable não geram ocorrência. O tipo vem do dataset do contexto: o `subDataset` do `datasetRun` de
      `jr:table`/`jr:list`, o principal fora deles; dentro de crosstab, nada;
    - `fonte-fora-do-servidor`: famílias lidas do `skw-ireport-pdf-fonts.jar` e do `jasperreports-fonts-4.0.0.jar`
      (Arial, Arial Black, Arial Narrow, Book Antiqua, Calibri, Calibri Light, Comic Sans MS, Courier New, Georgia,
      Kontor, Tahoma, Times New Roman, Verdana, c39hrp48dhtt, DejaVu Sans/Serif/Sans Mono, SansSerif, Serif,
      Monospaced);
    - `comentario-ou-linha-em-branco`: uma ocorrência por comentário e uma só para as linhas em branco. A `etiqueta_produto` e o
      `xss.jrxml` têm esse aviso.
  - **Limites das heurísticas:** `class-ausente` só olha expressão que é exatamente `$F{x}` ou `$V{x}`;
    `java-posterior-ao-1.5` procura `<>`, `->` e `try (` fora de literais e comentários e ignora relatório
    Groovy; `elemento-fora-da-banda` não olha os filhos de frame (o JRVerifier recusa também "Element reaches outside
    frame height"). O limite antigo de `banda-maior-que-a-pagina` (por banda, sem as somas) caiu na integração com o
    card 4 (item acima).
  - **Sonda:** os 6 casos de conversão falham no load sem converter e carregam e compilam convertidos; os 16 casos de
    regra com severidade erro e as 9 variações de número inválido do `base-tabela.jrxml` são recusados (load ou
    compile); os casos sem erro (`base-tabela`, bandas Immediate, class ausente em Groovy) carregam e compilam; inserções por `posicaoDeInsercao` no
    `pedido_venda` e na `etiqueta_produto` (DTD) carregam e compilam.
  - **Chrome:** `navegador.mjs` também roda conversões e regras nas amostras com o DOM do Chrome.
  - **Formato:** `npm run conferir-formato` só acusa `DESENHO.md` e as duas pesquisas (documentos internos, não publicados), que já falhavam antes do card (conferido no commit `df66c54`).
  - **Sem interface:** nada foi ligado na barra de status. A contagem fica para o card 11, com `documento.conversoes`
    e `verificarCompatibilidade(doc)`.

### iReportWeb 4: edição de geometria (seleção, mover e redimensionar, snap, guias, teclado, zoom)

- **Objetivo.** Editar a geometria com o mouse e o teclado.
- **Arquivos:**
  - `app/nucleo/geometria.js`;
  - `app/ui/{selecao,arrasto,teclado}.js` + css;
  - `app/ui/canvas.js`, para os ganchos e a API de soltar usada pelos cards 8 e 9.
- **Escopo:**
  - clique, Shift/Ctrl e laço;
  - 8 alças, snap à grade, aos elementos e às bandas, com guias;
  - setas e Ctrl+setas;
  - Delete;
  - divisor de banda (altura e ajuste ao conteúdo);
  - zoom e régua;
  - integração com o histórico do card 1;
  - registro de atalhos com a lista de exclusões de 2.3.
- **Aceite:**
  1. Mover e redimensionar gravam só `x/y/width/height`; o diff do XML mostra apenas esses atributos.
  2. Um arrasto gera um passo de desfazer.
  3. Dentro de frame, as coordenadas são relativas.
  4. O snap desliga com Alt.
  5. A banda não fica menor que o conteúdo.
- **Testes:** `geometria.test.mjs` (snap, guias candidatas, conversão absoluta/relativa, limites) e smoke.
- **Depende de:** 2. **Leva B.**
- **Registro da implementação (desvios e acréscimos):**
  - **Arquivos:**
    - `nucleo/geometria.js`: contentor (banda ou frame; `elementGroup` transparente), origem e conversão entre
      página e contentor, `contentorNoPonto` (destino de soltar), linhas de encaixe, mover e redimensionar com snap,
      altura mínima da banda, gravação só dos atributos que mudaram e exclusão (tira também o recuo antes do nó);
    - `ui/selecao.js` (seleção e alças), `ui/arrasto.js` (gestos), `ui/teclado.js` (registro de atalhos);
    - **a mais:** `ui/ferramentas-do-designer.js` (barra de desfazer/refazer, grade, snap, passo e zoom, preferências
      e atalhos de geometria), para tirar a barra e os atalhos do `canvas.js`, que ficou com cerca de 630 linhas;
      `ui/regua.js` (réguas em `<canvas>`);
    - **CSS:** tudo em `ui/canvas.css`, e não em `selecao.css`/`arrasto.css`, para não tocar na linha de CSS de
      `principal.js`, que o card 5 também muda. Em `principal.js` mudaram só as opções de `criarCanvas` (`layout`,
      `documentos`) e o texto da seleção, que agora vem pronto do canvas ("3 selecionados").
  - **API para os cards 8 e 9** (retorno de `criarCanvas`): `alvoDeSoltura(clientX, clientY)` →
    `{contentor, x, y}` relativos e inteiros, ou `null` fora das bandas; `selecionar(nos)` e `selecionados()`.
  - **Histórico:** `estadoDaInterface` = `{selecao: caminhos}` (fecha o item 5 da revisão do card 1). Desfazer e
    refazer restauram a seleção do passo; quem edita sem estado (ex.: card 5) deixa a seleção vazia ao desfazer.
  - **Seleção:** clique e laço são resolvidos no `pointerdown`/`pointerup` (não há mais ouvinte de `click`). Clique
    sem arrasto num membro de seleção múltipla deixa só ele. Só o elemento principal (o último clicado) tem as 8
    alças, e redimensionar pela alça mexe só nele; com vários, Ctrl+setas redimensiona todos.
  - **Alt:** no `pointerdown` sobre filho de frame é Alt+clique (pega o frame); depois dele, desliga o snap. Alt e Shift
    durante o gesto refazem o quadro na hora e o Alt não chega ao navegador.
  - **Snap:** botão "Snap" liga o encaixe em elementos, banda e página (4 px de tela); a grade só entra se estiver
    visível ("Grade"). A grade conta do canto de cada banda ou frame, e o passo (padrão 10) é o mesmo de Shift+setas.
    Mover com vários elementos encaixa a caixa que envolve todos, com as linhas do contentor do elemento pego.
  - **Banda:** o mínimo conta `line` de altura 0 como 1: o JR 4.0.0 recusa na compilação ("Element bottom reaches
    outside band area"), achado pela sonda numa amostra com DTD. O máximo é o do `JRVerifier` 4.0.0 (somas em 1.5), não
    "`pageHeight` − margens"; a dica do arrasto mostra mínimo, máximo e qual dos dois segura. Se o conteúdo já
    passa do máximo, vale o mínimo (não corta elemento; o card 3 aponta). Sem snap no divisor.
  - **Aviso ao card 3** (outra branch): a regra "banda > `pageHeight` − margens" de 1.5 é mais fraca que a do JR;
    usar as somas registradas em 1.5 (ou chamar `geometria.alturaMaximaDaBanda`). Summary, noData e background só
    disputam com as margens; title, detail e grupos somam a moldura da página; não há exceção para
    `isIgnorePagination`.
  - **Zoom:** CSS `zoom` na folha; alças, laço e guias ficam numa sobreposição sem zoom (tamanho fixo na tela). Os
    rótulos de banda na calha escalam junto com a folha. "Ajustar à largura" dá uma escala fora da lista, mostrada no
    seletor com a porcentagem.
  - **Réguas:** zero no canto da folha (como o iReport), margens sombreadas, trecho da seleção ou do gesto destacado e
    guias em magenta. Sem guias arrastáveis (2.8).
  - **Atalhos:** setas, Delete e Ctrl+A valem só com o foco no canvas; Ctrl+Z/Y, zoom (Ctrl++/=/−/0 e Ctrl+roda), Ctrl+G
    e Ctrl+Shift+G em qualquer lugar fora do editor de texto (Ctrl+Z/Y também em `input`). O registro recusa a lista
    de exclusões de 2.3 e combinação repetida. Enter e F2 continuam livres para a edição no lugar.
  - **Limites do contentor** (decisão de projeto, opção a): mover, redimensionar pela alça e setas/Ctrl+setas
    ficam dentro da banda ou do frame (`x ≥ 0`, `y ≥ 0`, `x + width ≤ largura útil`, `y + height ≤ altura`). Com
    seleção múltipla, o grupo anda até o primeiro elemento encostar. Quem já está fora não é puxado para dentro, mas
    não sai mais. Soltar sobre outra banda ou frame troca o contentor desde o card 7 (ver o registro dele).
  - **Ctrl+setas:** reduzir nunca aumenta (linha de altura 0 com Ctrl+↑ continua 0); crescer para na borda.
  - **Gesto robusto:** o deslocamento é medido em coordenadas da página (ponto no início e ponto atual), então rolar
    no meio do arrasto não distorce; perder a captura do ponteiro, a janela perder o foco ou chegar um
    `pointermove` com o botão solto cancelam o gesto. Durante o gesto, nenhuma tecla chega aos atalhos (só Esc, Alt e
    Shift), e zoom (inclusive Ctrl+roda), grade, snap e passo ficam bloqueados; o documento mudar por fora encerra o
    gesto sem gravar.
  - **Desempenho:** o quadro do gesto e as réguas saem por `requestAnimationFrame` (um por frame, com o último
    ponteiro; ao soltar, o quadro pendente é feito antes de gravar). As réguas leem todas as medidas antes de desenhar
    e só realocam o `<canvas>` quando o tamanho muda. Seta segurada: o primeiro toque grava um passo; a repetição mexe
    só no HTML e grava **um** passo ao soltar a tecla (ou ao perder o foco), em vez de um `cloneNode` da raiz por
    repetição. Medido no Chrome (Playwright, 12/12/2026, mediana em ms):

    | Relatório                                | Abrir/redesenhar | Seta (1 toque) | Repetição | Soltar a tecla | Quadro do arrasto (JS) | Soltar o arrasto |
    | ---------------------------------------- | ---------------- | -------------- | --------- | -------------- | ---------------------- | ---------------- |
    | amostra com DTD (30 elementos)           | 5,6              | 3,0            | 0,1       | 3,2            | 0,4                    | 7,3              |
    | sintético, 1.000 `staticText` numa banda | 56,7             | 58,3           | 0,1       | 55,4           | 0,4                    | 49,1             |

    O custo de cada edição gravada é o redesenho inteiro do canvas mais o snapshot do histórico, proporcional ao
    número de elementos. Com 1.000 elementos fica perto de 60 ms por passo, aceitável para ação confirmada.
    Redesenho incremental fica para quando houver relatório real desse tamanho.

  - **Testes:** `geometria.test.mjs` (13, com a sonda: `pedido_venda`, `etiqueta_produto` e `Itens` com elementos movidos,
    redimensionados e bandas no mínimo, mais um relatório com frame dentro de frame, carregam e compilam no JR 4.0.0)
    e 32 verificações novas na suíte do navegador (arrasto com e sem Alt, diff só do `x`, um passo por arrasto,
    Ctrl+Z/Y com a seleção, Esc, alças, frame, Alt+clique, Ctrl/Shift+clique, laço, seleção múltipla, setas,
    Delete, Ctrl+A, divisor e duplo clique, zoom e recusa de Ctrl+W). Os eventos de ponteiro do teste são sintéticos;
    o smoke com mouse real (Playwright) confirmou o mesmo. Tela: (telas internas, não publicadas).
  - **Revisão do card 4** (commits depois de `64c173e`): mais 6 testes de unidade (limites do contentor, alça na
    borda, redução sem aumento, altura máxima com title em página própria e `Immediate`) e uma sonda com 25
    arquivos (12 bandas no máximo compilam, as mesmas com 1 a mais são recusadas, inclusive com
    `isIgnorePagination`, e `Immediate` com 2000 compila); mais 16 verificações no Chrome (Ctrl+A sem seleção,
    cancelamento por botão solto, `blur` e `lostpointercapture`, rolagem no meio do arrasto a 400%, zoom bloqueado,
    limites do contentor, Ctrl+↑ na linha, divisor no máximo com a dica, seta segurada em um passo). Os testes de
    Ctrl+A e da rolagem caem se a correção for desfeita (conferido).

### iReportWeb 5: aba XML

- **Objetivo.** Ver e editar o documento inteiro como texto.
- **Arquivos:** `app/ui/aba-xml.js` + css.
- **Escopo:**
  - textarea com números de linha, tabulação e localizar;
  - ao entrar, serializa o documento;
  - "Aplicar" (ou sair da aba com alteração) faz o parse, que vira um único passo de desfazer (histórico do card 1);
  - com erro, continua na aba e mostra linha, coluna e o cursor na linha;
  - enquanto a aba XML tem alteração pendente, o Designer fica bloqueado.
- **Aceite:**
  1. Aplicar sem mudança não cria passo de desfazer.
  2. XML inválido nunca substitui o documento.
  3. Desfazer depois de Aplicar volta ao estado anterior.
- **Testes:** smoke, mais uma unidade de `xml.js` para o mapeamento de linha e coluna do erro.
- **Depende de:** 2. **Leva B.**
- **Registro da implementação (desvios e acréscimos):**
  - **Texto:** `textarea` com `wrap="off"`, sem realce de sintaxe e sem editor de terceiros. O texto entra por `value`
    e o erro por `textContent`. Os números de linha ficam num `<pre>` ao lado, com largura fixa e `contain: strict`, e
    só com as linhas à vista: o `<pre>` é refeito na rolagem, na digitação e quando o `textarea` muda de tamanho.
  - **Tabulação:** Tab insere `\t` (os arquivos do iReport usam tabulação). Para não prender o teclado, Esc seguido de
    Tab deixa o foco sair, e Shift+Tab sai direto. A inserção usa `document.execCommand('insertText')`, que preserva o
    Ctrl+Z nativo do próprio `textarea`.
  - **Localizar:** campo na barra da aba, sem diferenciar maiúsculas e voltando ao início na ponta. Enter e Shift+Enter
    no campo; F3 e Shift+F3 no texto e no campo (não é atalho global); Ctrl+F no texto leva ao campo (tecla comparada
    em minúscula, vale com Caps Lock).
  - **Aplicar:** `analisarJrxml` e `documentos.editar` trocando a raiz por `importNode`. Além do botão, há
    **Descartar**, que recarrega o XML do documento como está agora.
    - Texto igual ao serializado não aplica nada.
    - Mudança só de forma (espaço dentro da tag, `<x></x>` virando `<x/>`) não cria passo nem marca alterado: depois do
      parse, a serialização do novo é comparada com a do documento e, se for igual, só o texto é recarregado. Espaço
      **entre** elementos é nó de texto do DOM e conta como mudança.
    - Falha dentro do `editar` aparece como erro na aba, e o texto fica.
    - A troca da raiz só é testada no Chrome: no Node, o `replaceChild` do `@xmldom/xmldom` na raiz deixa
      `documentElement` nulo (ver `historico.js`).
  - **Estrutura não muda pela aba:** o nome e o namespace da raiz e o que fica fora dela (DOCTYPE, comentários) têm
    de continuar iguais ao documento; o histórico guarda só a raiz (1.3), e o desfazer não traria o resto de volta. As
    recusas da abertura (`ErroDeAbertura`, como "exporte como JRXML 6" ao tirar o `xmlns`) viram uma mensagem própria
    da aba, que diz o que não pode mudar.
  - **Designer bloqueado:** sair da aba com pendência aplica; com erro, a aba não deixa sair. O `layout.js` dispara
    `irw:sair` (cancelável) no painel que sai e `irw:entrar` no que entra; a aba XML passou a disponível e ganhou o
    `tabpanel` `painel-xml` (`layout.areas.xml`).
  - **Pendência fora da aba** (revisão do card 5):
    - **Baixar e Fechar** disparam `irw:aplicar-pendencias` (cancelável) no `document` antes de agir: a aba aplica o
      texto e, com erro, cancela, e nada é baixado nem fechado. Quem mais gravar ou fechar documento (cards 11, 12 e 16) dispara o mesmo evento antes.
    - **Conta como alterado:** a aba avisa `irw:pendencias` (`detail.id` do documento com pendência, ou `null`), e o
      seletor (●) e a barra de status ("Alterado") somam isso ao `documento.alterado`. Só o status é refeito, não o
      canvas.
    - **Troca de documento** (seletor, abrir, arrastar): aplica no documento editado antes; se o XML não passar, o
      documento editado volta a ser o atual, com o erro na tela.
    - **Fechar por fora** (`documentos.fechar` sem o evento): o texto pendente se perde com o documento.
    - **Mudança por fora** (desfazer, refazer) com pendência no mesmo documento: o texto do usuário fica, a base de
      comparação passa a ser o documento novo e a barra avisa "o documento mudou fora da aba XML; Aplicar sobrescreve
      com este texto". Sem pendência, o texto acompanha o documento.
  - **`xml.js`:**
    - `posicaoDaLinhaEColuna(texto, linha, coluna)`: índice do erro no texto; coluna além do fim fica no fim da linha;
    - no Chrome, a mensagem do `ErroDeXml` vem só do `<div>` do `parsererror`, sem os títulos fixos "This page contains
      the following errors" e "Below is a rendering…";
    - o erro do `DOMParser` é reconhecido pelo namespace do `parsererror` (XHTML no Chrome e no Safari; o do Firefox),
      e não pelo nome: um elemento `parsererror` do próprio JRXML é conteúdo.
  - **Desempenho** (Playwright, Chrome headless, JRXML sintético de 5.013 linhas, Event Timing das teclas): no
    começo, cada tecla levava de 180 a 360 ms. A causa era o `textContent` da situação reescrito a cada tecla e o
    `<pre>` com todos os números, que refaziam o layout do `textarea` grande. Depois do ajuste, 16 a 72 ms por tecla, a
    mesma faixa de um `textarea` puro com o mesmo texto (16 a 64 ms). Entrar na aba leva de 110 a 130 ms; Aplicar, cerca
    de 180 ms. Na suíte, o Chrome roda com `--virtual-time-budget` e `performance.now()` não anda, por isso o tempo fica
    só neste registro; a suíte confere os números de linha no documento grande.
  - **Fora do escopo, pendente:**
    - Alt+1/Alt+2/Alt+3 ficam com o registro de atalhos do card 4;
    - não há botões de desfazer/refazer na interface ainda (card 4); o aceite 3 foi verificado por
      `documentos.desfazer`;
    - **XML malformado abrindo direto na aba XML (2.5): atribuído ao card 11.** Exige um documento aberto sem
      `Document` (só o texto), fora do contrato atual de `documentos.abrir`.
  - **Testes** (suíte do navegador, 120 verificações; as da aba XML abaixo):
    - entrar serializa; sair sem mudança não cria passo; sair com mudança aplica num passo e o Designer reflete;
      Aplicar; desfazer depois de Aplicar com o texto acompanhando;
    - XML inválido (pelo botão, saindo da aba, no Baixar e no Fechar) sem evento nem mudança, com "Linha 9, coluna N"
      e o cursor na linha 9; troca de documento com XML inválido; Descartar;
    - recusa de mudança na estrutura e mensagem própria ao tirar o `xmlns`;
    - mudança só de forma sem passo; pendência com ● e "Alterado"; Baixar aplicando antes; Fechar aplicando antes;
      mudança por fora com aviso e Descartar trazendo o documento novo; falha simulada no `editar`;
    - todas as amostras e um sintético ISO-8859-1 com CRLF, CDATA com `]]>` e `&#10;`/`&#13;`/`&#9;` em atributo:
      entrar e sair sem editar não gera evento, e mudar só o `name` da raiz muda só ele (na gravação com o final de
      linha do original e, nas amostras do iReport, idêntico ao arquivo com a mesma edição);
    - JRXML de 5.000 linhas: só os números à vista, e o último é o da última linha ao rolar até o fim;
    - Tab, Esc+Tab, localizar, F3 no texto e na busca, Ctrl+F com Caps Lock;
    - `xss.jrxml` no texto e mensagem de erro do parser com `<img onerror>` exibida como texto, sem alert nem `img`;
    - `parsererror` como elemento do arquivo, também em `xml.test.mjs`, que testa ainda o mapeamento de linha e coluna.

    Conferido por mutação: sem o `preventDefault` do `irw:aplicar-pendencias`, sem a comparação de forma, com o
    `editar` fora do `try`, com o `parsererror` buscado pelo nome ou sem acompanhar a mudança por fora, verificações
    caem.

### iReportWeb 6: backend base (sessão, permissão, validar-carga, dicionário e metadados de query)

- **Objetivo.** Ter as ações seguras do JSP (1.6).
- **Arquivos:** `index/index.jsp`, `app/ui/servidor.js`, `ferramentas/testar-index-jsp.mjs`.
- **Escopo:**
  1. **Primeiro a confirmação do resourceID e da API de permissão** de `podeExecutar`, com falha fechada (só SUP)
     se não houver API confiável.
  2. Usuário só pela sessão, CSRF, POST, limite de corpo e auditoria.
  3. `sessao`.
  4. `validar-carga` com o anti-XXE: o servidor **repete** a lista branca do DOCTYPE do cliente (1.4), sem confiar no
     front, e carrega com a resolução de entidades externas desligada, exceto a DTD do JasperReports, que vem do
     próprio jar (o resolvedor do `JRXmlLoader` a entrega pelo system id).
  5. `dicionario` nos dois dialetos.
  6. `metadados-query` com o tratamento de `$P{}`, `$P!{}` e `$X{}` e a lista de recusas.
- **Aceite:**
  1. Sem `usuarioLogado` na sessão, a resposta é 401, mesmo com a thread autenticada. Sem cabeçalho, 403.
  2. `metadados-query` recusa `DELETE`, `SELECT ... FOR UPDATE`, `SELECT ... INTO`, `OPENROWSET`, dois comandos e
     `BEGIN`.
  3. `metadados-query` devolve as colunas e classes de uma query com CTE, `ORDER BY` e `$P{}` sobre `TGFCAB`, sem
     executá-la.
  4. `validar-carga` aponta a linha de um `uuid` e aceita a `etiqueta_produto` com DTD.
  5. Um usuário só com consulta em Relatórios Formatados recebe `podeExecutar=false`, testado no Sankhya local com
     dois usuários.
- **Testes:**
  - `testar-index-jsp.mjs` compila o Java do JSP com javac 8 e roda o verificador de SQL e a substituição de
    parâmetros (comentários, string com `;`, CTE, `FOR UPDATE`, `INTO`, `$P!{}`);
  - roteiro manual nos dois dialetos (SQL Server pelo roteiro de validação, documento interno, quando houver base).
- **Depende de:** 2. **Leva B.**
- **Registro da implementação (desvios e acréscimos):**
  - **Permissão:** resourceID e API confirmados (1.6, `podeExecutar`). No Sankhya local, uma sonda temporária com o
    mesmo código do JSP deu `true` para os CODUSU 0, 2 e 5 e `false` para 3 e 6 (sem linha em `TDDPER`); a própria
    API do ERP decodificou `ACESSO=200` (só consulta) como incluir e alterar negados.
  - **Arquivos a mais:** `ferramentas/sonda/VerificadorJsp.java` (molde onde o `testar-index-jsp.mjs` encaixa o bloco
    `<%! %>`), `ferramentas/sonda/falsos/` (falsos de `AuthenticationInfo`, `MGEAuthorizationManager` e
    `JapeSession`, com e sem eles no classpath), `testes/index-jsp.test.mjs` e `testes/servidor.test.mjs`. O cliente
    ficou em `app/ui/servidor.js`, ainda sem uso na interface (cards 11, 15 e 17).
  - **Protocolo:** o cliente chama o `index.jsp` pela URL da pasta do componente
    (`/mge/html5component/<NUGDG>_<ts>/index/index.jsp?acao=...`), não pelo `html5component.mge`. As ações com corpo
    mandam os bytes em `text/plain` e os demais parâmetros na URL: o JSP lê o corpo direto, sem depender de quem leu
    os parâmetros antes nem da codificação padrão do formulário. `metadados-query` recebe `padrao.<P>` (o
    `defaultValueExpression`) e `valor.<P>` (o texto digitado para `$P!{}`).
  - **Respostas:** recusa de SQL e JRXML inválido voltam com HTTP 200 (`sucesso:false` ou `valido:false`); erro do
    banco volta 500 com a mensagem do banco. A mensagem do parser vem no idioma da JVM (inglês no WildFly local).
  - **Sem sessão:** direto no `index.jsp`, o filtro de login do `*.jsp` responde 302 para o login antes do JSP rodar;
    o 401 do JSP (sem `usuarioLogado`, mesmo com a thread autenticada) é a segunda barreira, coberta pelo teste.
    No cliente (`servidor.js`, desde a revisão do card 11), resposta que não é JSON com HTTP 2xx/3xx ou depois de
    redirecionamento é essa página de login: vira `ErroDoServidor` com status 401 ("sessão expirada ou ausente"),
    igual ao 401 do JSP. Não-JSON com erro HTTP (página de erro do WildFly, proxy) continua com o status e um trecho.
    Toda chamada tem prazo de 30 s (`AbortSignal.timeout`, que corta também a leitura); o estouro vira
    `ErroDoServidor` com status `null` e "O servidor não respondeu em 30 s.".
  - **Auditoria** só nas ações com corpo (`validar-carga` e `metadados-query`), com o SHA-256 do corpo; `sessao` e
    `dicionario` não recebem conteúdo.
  - **Anti-XXE, achado:** o `JRXmlDigester.resolveEntity` do JR 4.0.0 devolve `new InputSource(systemId)` para
    endereço desconhecido, e o parser buscaria o endereço (DTD, entidade ou `xsi:schemaLocation` de qualquer
    namespace). O JSP monta o mesmo carregador do `JRXmlLoader.load` com um digester que só aceita a DTD e os XSD do
    próprio jar e recusa o resto antes de abrir conexão. Além disso repete a lista branca do DOCTYPE, recusa
    `<!ENTITY` em qualquer lugar e recusa bytes 0x00 (UTF-16 esconderia o DOCTYPE da checagem). O teste sobe um
    servidor HTTP local e confere que nenhum caso o acessa; com o resolvedor trocado pelo original, ele falha.
  - **SQL:** acréscimo à lista de recusas: `SHUTDOWN`, `KILL`, `WAITFOR`, `DBCC`, `BACKUP`, `RESTORE`,
    `RECONFIGURE`, `DENY`, `LOCK`, `COMMIT`, `ROLLBACK` e `SAVEPOINT`, porque o SQL Server aceita vários comandos no
    mesmo lote sem `;`. Um `;` final é aceito e retirado (o Oracle o recusa no prepare). Strings `q'...'` do Oracle, `''`,
    comentários e identificadores entre aspas e colchetes são ignorados na checagem. `DBMS_` também barra
    `DBMS_LOB.SUBSTR`, comum em relatórios: nesse caso os campos são criados à mão. A conexão volta ao pool com o
    `readOnly` e o `autoCommit` originais, cada passo em separado.
  - **Dicionário:** um único SQL para os dois dialetos (`LIKE ... ESCAPE` e `LEFT JOIN` são ANSI; o teto vem do
    `setMaxRows`). Acréscimo: `prefixo` vale também nas colunas, porque a `TGFCAB` tem mais de 200 campos.
  - **`servidor-dev.mjs`** ganhou dublês fixos das quatro ações, exigindo o cabeçalho como o JSP.
  - **Ponta a ponta no Sankhya local** (12/12/2026, roteiro `playwright-core` fora do repositório, componentes de teste
    em três rodadas, todos removidos):
    - `sessao` do SUP: `codUsu 0`, `dialeto oracle`, `podeExecutar true`;
    - `validar-carga`: `pedido_venda`, `modelo_vazio_a4` e `etiqueta_produto` (DTD) válidos; `uuid` com linha 7 e coluna 51; DOCTYPE
      `SYSTEM` externo e `xsi:schemaLocation` para fora recusados;
    - `metadados-query`: CTE + `ORDER BY $P!{}` + `$P{}` + `$X{}` sobre `TGFCAB` devolveu `NUNOTA BigDecimal`,
      `DTNEG Timestamp`, `VLRNOTA Double`, `TIPMOV String`; `SELECT TO_NUMBER('x'), 1/0 FROM DUAL` também devolveu as
      colunas, prova de que não executou; `DELETE`, `FOR UPDATE`, `INTO`, `OPENROWSET`, dois comandos e `BEGIN`
      recusados;
    - `dicionario`: 23 tabelas `TGFCA%`, 200 com `truncado` sem prefixo; colunas da `TGFCAB` cortadas em 200 sem
      prefixo e 56 com o prefixo `VLR`;
    - sem cabeçalho 403, `GET` em `validar-carga` 405, ação desconhecida 400, corpo de 6 MB 413;
    - auditoria no `server.log` com CODUSU, IP, ação, nome e SHA-256.
    - **Limpeza conferida na base:** `TSIGDG`, `TSIDSB`, `TSIGEL`, `TSIDSG`, `TSIDSU`, `TSIGBI`, `TSIBIGDG`, `TSITVP` e
      `TWFDHE` sem componente de teste (nenhum componente novo).
  - **Pendências:**
    - aceite 5 **com dois usuários logados**: a base local não tem usuário só com consulta em Relatórios Formatados, e
      montar um exigiria criar usuário e permissão (escrita na base) e entrar com a senha dele. Ficou provado pela API
      real (acima) e pelos testes com o falso; o roteiro com dois usuários fica para quem puder criar o usuário de
      teste;
    - SQL Server: `metadados-query` desligada nesse dialeto (revisão abaixo) até uma sonda com SQL Server real,
      pelo roteiro de validação do SQL Server (documento interno, não publicado), provar que o `getMetaData` do driver do servidor
      descreve sem executar.
  - **Revisão de segurança do card 6** (corrigida em commits próprios; cada item tem teste que falha sem a correção,
    conferido por mutação):
    1. **SQL Server, lote sem `;`** (alta). `SELECT 1 AS A SET FMTONLY OFF SELECT CONVERT(...)` executaria com o
       FMTONLY do driver e devolveria dado no erro. Agora: `metadados-query` desligada no SQL Server; a checagem recebe
       o dialeto; `q'...'` só é string no Oracle (no T-SQL escondia código); `--` termina também em CR; no SQL Server
       são recusados ainda `SET`, `USE`, `SETUSER`, `IF`, `WHILE`, `GOTO`, `WRITETEXT`, `UPDATETEXT`, `READTEXT`,
       `BULK`, `OPEN`, `FETCH`, `CLOSE`, `DEALLOCATE`, `RAISERROR`, `THROW`, `PRINT`, `RETURN`, `REVERT` e
       `CHECKPOINT`. A lista fica pronta para o preview (card 15).
    2. **Codificação** (média/alta). EBCDIC e ISO-2022-JP (`ESC ( B` no meio de `<!DOC`/`<!EN`) escondiam o DOCTYPE e a
       entidade da leitura em Latin-1. Agora só UTF-8, US-ASCII ou ISO-8859-1 (ou sem declaração), com o primeiro byte
       depois do BOM igual a `<` e a declaração terminando em até 200 bytes. Segunda barreira: o JSP liga
       `FEATURE_SECURE_PROCESSING` no parser (limite de 100 mil expansões do Xerces). O Xerces do WildFly
       (`xercesImpl-2.12.0.SP03`) e o do JDK já vêm com ele ligado; o teste troca o parser por um Xerces sem a proteção
       para provar o limite ligado pelo JSP. O verificador passou a usar esse Xerces (`IRW_XERCES`, o do WildFly),
       como o servidor.
    3. **Mensagem de erro** (média). O 500 devolve só "Falha no servidor (código `xxxxxxxx`)"; a exceção vai ao
       `server.log` com o mesmo código. Decisão: erro de SQL do describe no Oracle volta como recusa (HTTP 200) com o
       código ORA e só a primeira linha da mensagem (até 300 caracteres), porque o describe não executa e a mensagem só
       fala da própria query. Na reconferência: só mensagem que começa com `ORA-` volta assim; erro de rede ou de
       driver vai ao 500 com código. Na `validar-carga`, falha sem local no XML (`JRException`, `RuntimeException`)
       também volta só com código, exceto a recusa de referência externa, que é do próprio JSP.
    4. **Baixa.** `defaultValueExpression` acima de 4000 caracteres não é tratado como literal (pede valor), e o
       literal é lido caractere a caractere (a regex antiga dava `StackOverflowError` com 200 mil caracteres); o 500
       cobre também `StackOverflowError`, para a resposta ser sempre JSON; o log troca também U+0085, U+2028 e U+2029;
       o JSP manda `X-Content-Type-Options: nosniff`; o alcance do describe ficou registrado em 1.6.
    - **Reconferido no Sankhya local** (Oracle, componente de teste, removido; base limpa como antes): ISO-2022-JP,
      `windows-1252` e billion laughs recusados; `--` com CR revela o `DELETE` e é recusado; erro de banco volta como
      "O banco recusou a query: ORA-00942: ..."; `nosniff` presente; o resto do roteiro igual ao da primeira rodada.

### iReportWeb 7: alinhar, distribuir, tamanho, ordem z e área de transferência

- **Objetivo.** Dar as operações de layout do iReport.
- **Arquivos:** `app/nucleo/geometria.js` (funções novas), `app/ui/{comandos-layout,area-transferencia}.js`.
- **Escopo:**
  - alinhar pelas bordas e pelos centros, e alinhar à banda;
  - mesma largura, altura ou tamanho;
  - distribuir na horizontal e na vertical;
  - trazer para frente e enviar para trás;
  - copiar, recortar, colar e duplicar: o fragmento XML vai para a área de transferência, então dá para colar entre
    abas e relatórios;
  - mover para outra banda ou frame arrastando.
- **Aceite:**
  1. Cada comando vira um passo de desfazer.
  2. Colar ajusta o `y` ao contentor de destino e adota o namespace do documento de destino.
  3. Colar não emite `uuid`.
  4. Colar texto vindo de fora passa pelas conversões do card 3.
- **Testes:** `geometria.test.mjs` (alinhar, distribuir, troca de contentor) e smoke.
- **Depende de:** 3 e 4. **Leva C.**
- **Registro da implementação (desvios e acréscimos):**
  - **Arquivos:**
    - `nucleo/geometria.js`: `geometriasAlinhadas`, `geometriasComMesmoTamanho`, `geometriasDistribuidas` (calculam
      um `Map` nó → geometria só com o que muda, e `aplicarGeometrias` grava), `ordemMuda`/`reordenar`,
      `recusaDoContentor`, `moverParaContentor`, `colocarNoContentor`, `ordemDoDocumento` e `areaDoContentor`;
      `contentorNoPonto` ganhou `ignorados` (os frames que se movem não recebem);
    - **a mais:** `nucleo/fragmento.js` (`fragmentoDosElementos`, `elementosDoFragmento`). Fica fora de `geometria.js`
      porque usa as conversões de `compatibilidade.js`, que já importa `geometria.js` (ciclo);
    - `ui/comandos-layout.js` (menus e atalhos de ordem z), `ui/area-transferencia.js` (copiar, recortar, colar,
      duplicar) e o arrasto entre contentores em `ui/arrasto.js`;
    - `canvas.js` só liga os dois módulos novos (e passou a ter um `ocupado` único); `principal.js` e `layout.js` não
      mudaram. **CSS** em `ui/canvas.css`, pelo mesmo motivo do card 4 (não tocar na linha de CSS do `principal.js`).
  - **Menus** Alinhar▾ Distribuir▾ Tamanho▾ Ordem▾ (2.2), num grupo "Layout" da barra. São `popover` no `body`, fora da
    barra: a barra trata todo `button` dela como parada de Tab móvel, e item de menu fechado não recebe foco. Ao abrir,
    o foco vai ao primeiro item ativo; setas, Home e End andam entre os itens; Esc e clique fora fecham. Itens que não
    valem para a seleção ficam desabilitados (alinhar e tamanho: 2 ou mais; à banda e ordem: 1; distribuir: 3). Com a
    aba XML à vista, nenhum item vale. Depois do comando, o foco volta ao canvas.
  - **Referência** de alinhar e de mesmo tamanho: o elemento principal (o último clicado, o que tem as alças), e não o
    primeiro da seleção. "À banda" alinha cada elemento ao contentor dele: dentro de frame, ao frame.
  - **Limites do contentor** (decisão do card 4) valem para todos os comandos: o elemento anda só até a borda, e crescer
    para na borda, como Ctrl+setas. Distribuir: vãos iguais entre o primeiro e o último pelo início, que ficam parados.
  - **Ordem z:** cada elemento anda só entre os irmãos do mesmo pai (inclusive dentro de `elementGroup`), e os
    selecionados mantêm a ordem entre si. Comando que não muda nada (já está na frente) não grava passo.
  - **Atalhos:** Ctrl+Shift+] e Ctrl+Shift+[ chegam como `}` e `{` no layout americano e no ABNT2. Ctrl+] e Ctrl+[
    sem Shift não são atalho (não foram pedidos; tirados na revisão). Ctrl+D vale com o foco no canvas e não deixa o
    Chrome abrir o favorito.
  - **Área de transferência:** pelos eventos `copy`, `cut` e `paste` do navegador (não pelo registro de atalhos), com o
    fragmento em `text/plain`: um elemento serializado por linha, com o `xmlns` que o `XMLSerializer` põe. Por isso
    cola entre documentos abertos, entre abas do navegador e de/para um editor de texto. Conferido com teclado real no
    Chrome (Playwright): o `copy` e o `paste` chegam ao canvas mesmo sem ele ser editável.
    - Valem com o foco no canvas, ou no `body` sem texto selecionado na página; com a aba XML à vista, não.
    - **Copiar** leva os elementos na ordem do documento (a ordem z); quem vem de outro contentor leva x/y relativo ao
      contentor do primeiro, para o grupo manter a forma.
    - **Colar** lê só `text/plain`, envolve o texto numa raiz `jasperReport` (com `jr:` e `c:` dos componentes já
      declarados, como o Studio copia), passa pelas conversões do card 3 (aceites 3 e 4) e copia os nós para o
      namespace do destino (aceite 2: nulo no arquivo com DTD). Só os filhos com `reportElement` e `elementGroup`
      entram; o resto do texto é ignorado. Destino: o contentor do elemento principal, ou a banda selecionada; sem
      isso, um aviso pede a seleção. A posição é a que os elementos tinham, e o grupo é empurrado para dentro se passar
      da borda (o "y ajustado" do aceite 2). Grupo que não cabe ou elemento que o esquema não aceita ali: nada é colado,
      com o motivo no aviso. Texto que não é XML: aviso com a mensagem do parser. As conversões aplicadas aparecem num
      aviso ("Colado com ajustes para o JR 4.0.0: …"). Avisos só por `textContent`.
    - **Duplicar** (Ctrl+D) passa pelo mesmo caminho do colar (sem `uuid`), no contentor de cada original, por cima, um
      passo da grade para baixo e para a direita, até a borda.
    - Recortar, colar e duplicar são um passo de desfazer cada, e os elementos novos ficam selecionados.
    - Sem botões de copiar/colar na barra: ler a área de transferência por botão exige a permissão
      `clipboard-read` (que o iframe do Sankhya não declara). Fica para quando o usuário pedir.
  - **Arrasto entre contentores** (2.3, pendência do card 4): o destino é o contentor sob o ponteiro
    (`contentorNoPonto`, sem os frames que se movem). Durante o gesto, o destino fica marcado com borda tracejada, e o
    snap e os limites passam a ser os dele. Só troca quando todos os elementos vêm do mesmo contentor, o grupo inteiro
    cabe no destino e o JR 4.0.0 aceita cada um lá (`recusaDoContentor`); senão, o gesto segue preso ao contentor de
    origem, como no card 4. Ao soltar, os nós saem do pai (com o recuo) e entram no fim do destino (por cima), com x/y
    relativo a ele, num único passo de desfazer. A seleção continua nos mesmos nós.
  - **Recuo do XML:** todo nó inserido ou movido (colar, duplicar, ordem z, troca de contentor) entra com o recuo dos
    irmãos, e o conteúdo dele é reindentado para o novo nível (só texto só de espaço muda; CDATA fica). Banda vazia
    (`<band height="50"/>`) ganha a tag de fechamento na linha de baixo. Arquivo sem recuo recebe o nó sem espaço.
  - **Achado da sonda (corrige também o card 4):** alinhar à base pôs uma `line` de altura 0 em `y` igual à altura da
    banda, e o JR 4.0.0 recusa na compilação ("Element bottom reaches outside band area : y=534 height=1"). O limite do
    contentor (`limitesDoDeslocamento`, usado também pelas setas e pelo arrasto) e o caber de colar e da troca de
    contentor passaram a contar a linha de altura 0 como 1, como `alturaMinimaDaBanda` já fazia.
  - **Testes:** `geometria.test.mjs` com 14 novos: alinhar (pelo principal, à banda e ao frame, preso à borda), mesmo
    tamanho, distribuir, ordem z com o recuo do XML, troca de contentor nos três sentidos (banda → banda, banda → frame,
    frame → banda) com o grupo empurrado para dentro e as recusas, copiar, colar entre arquivo com namespace e com DTD
    (aceites 2, 3 e 4), texto que não é XML, linha de altura 0, e a **sonda** (`pedido_venda`, `etiqueta_produto` com DTD e
    `Itens` com elementos alinhados, com o mesmo tamanho, distribuídos, reordenados, movidos de banda e colados de
    outro relatório e do texto do Studio, mais um frame com filhos colado na `etiqueta_produto`, carregam e compilam no JR 4.0.0).
    Suíte do navegador: 30 verificações novas (copiar, colar na banda com o `y`, texto que não é XML e
    `<img onerror>` só como texto, conversões com aviso, Ctrl+D, Ctrl+X, Ctrl+Shift+] e [, menus com itens
    desabilitados e foco de volta ao canvas, alinhar, mesmo tamanho, distribuir, arrasto para outra banda e para dentro
    de frame com o destino marcado, recusa do frame que não cabe, nada com a aba XML à vista, colar em documento com
    DTD sem `xmlns`), e cada comando conferido como **um** passo (um desfazer volta exatamente ao XML de antes, aceite
    1). Conferido por mutação: sem aplicar as conversões no colar ou sem a troca de contentor ao soltar, testes caem.
    Telas: (telas internas, não publicadas).
  - **Revisão do card 7** (commits depois de `aab9dbf`):
    1. **Referências do colado** (`fragmento.adequarAoDestino`): `style` de estilo que o destino não tem,
       `evaluationGroup` e `printWhenGroupChanges` de grupo que ele não tem saem, com a mensagem junto das conversões
       ("Colado com ajustes…"); sem o grupo, `evaluationTime="Group"` volta ao padrão. `datasetRun` de subDataset
       que o destino não tem (jr:table, jr:list, gráfico, crosstab) recusa a colagem com aviso, porque não há o que
       tirar. `$F{}`, `$P{}` e `$V{}` das expressões que o dataset principal do destino não declara (fora os
       parâmetros e variáveis embutidos e os `<grupo>_COUNT`) só geram aviso. O que está dentro de componente não é
       conferido contra o relatório: é do subDataset. A sonda prova que o mesmo fragmento sem o ajuste não carrega.
    2. **Seta segurada:** o `editar` do canvas grava a seta pendente antes de toda edição; copiar, colar, duplicar e
       os comandos de layout também a gravam **antes de ler as posições** (senão calculariam sobre o XML antigo e
       desfariam o movimento da tela).
    3. **Limite das bandas:** o `editar` do canvas confere, depois de alterar, se alguma banda que estava dentro da
       altura máxima do JR 4.0.0 passou dela (`geometria.bandasForaDoLimite`, `conferirLimiteDasBandas`). Só muda com
       `splitType="Immediate"`, em que a quebra depende do elemento mais baixo: tirar, recortar, alinhar, distribuir
       ou mover de banda o elemento que segura a quebra a leva além da página. Recusada, a edição não grava passo, o
       aviso diz a banda e o máximo, e a seleção volta. Banda que já estava fora não impede (o card 3 aponta). Vale
       para todas as edições do canvas, inclusive as do card 4. A sonda confirma: a banda de 1000 com o elemento de
       cima compila, sem ele não ("do not fit the page height").
    4. Seleção depois de Ctrl+Z e Ctrl+Y pelo teclado conferida em recortar, duplicar, colar e mover de banda.
    5. **DOCTYPE e entidade** no texto colado são recusados antes do parse (`ErroDeXml`, nenhum elemento); entidade
       não declarada já dava erro do parser.
    6. **Linha de altura 0 no arrasto entre contentores:** o limite no destino usa a caixa com a altura do JR (antes,
       só a gravação corrigia; o gesto mostrava a linha na borda).
    7. Ctrl+] e Ctrl+[ sem Shift tirados.
    8. O `await proximoQuadro()` da revisão do card 4 virou `esperar` (setTimeout): a suíte do Chrome não trava mais.
       Testes: 5 novos em `geometria.test.mjs` (referências, subDataset, DOCTYPE/entidade, limite das bandas e a sonda) e
       23 verificações novas no Chrome. Mutação: sem gravar a seta pendente, 5 caem; sem a altura do JR na caixa do
       gesto, 1 cai.
  - **Teste no Chrome com tempo virtual:** o `requestAnimationFrame` às vezes atrasa ou some por um tempo com
    `--virtual-time-budget`, e a página esperava para sempre ("a página de testes não publicou o resultado", em cerca
    de metade das execuções). As verificações do card 7 que dependem do quadro do gesto esperam a condição em passos
    de `setTimeout` (`esperar`); a do card 4 também, na revisão do card 7.

### iReportWeb 8: paleta e fábrica de elementos

- **Objetivo.** Criar elementos com padrões compatíveis.
- **Arquivos:** `app/nucleo/fabrica.js`, `app/ui/paleta.js` + css, `testes/fabrica.test.mjs`.
- **Escopo:**
  - static text, text field, image, line, rectangle, ellipse, frame, subreport (com `key` e a expressão de
    convenção) e break;
  - "Novo relatório": A4 retrato ou paisagem, ou subrelatório;
  - `fabrica.campoDeTexto(origem)`, que o card 13 usa;
  - criar por arraste (API de soltar do card 4) ou por Enter;
  - nós inseridos na ordem do esquema e no namespace do documento.
- **Aceite:**
  1. Cada elemento criado numa amostra com XSD e na `etiqueta_produto` com DTD passa nas regras do card 3.
  2. Cada elemento compila na sonda.
- **Testes:** `fabrica.test.mjs` e smoke.
- **Depende de:** 3 e 4. **Leva C.**
- **Registro da implementação (desvios e acréscimos):**
  - **Arquivos:** `nucleo/fabrica.js`, `ui/paleta.js`, `ui/paleta.css`, `testes/fabrica.test.mjs`; **a mais**
    `ui/novo-relatorio.js` (botão "Novo▾" da barra, com menu `role="menu"` fora da barra para as setas do menu não
    andarem pelo tabindex móvel dela; o CSS do menu fica em `paleta.css`). `principal.js` ganhou as duas linhas de
    registro e o `paleta.css` na lista de CSS (que o Prettier quebrou em uma linha por arquivo: merge mais fácil).
  - **API da fábrica** (para os cards 13 e 9):
    - `criar(contentor, tipo, {x, y, width?, height?, direcao?})` → nó inserido (`direcao: 'BottomUp'` só vale para a
      linha); `ELEMENTOS_DA_PALETA` é a **fonte única** dos 9 tipos, com rótulo, ícone e tamanho padrão (a paleta e
      `TIPOS_DA_PALETA` derivam dela);
    - `campoDeTexto(origem)` → `textField` ainda fora do relatório para `field`, `parameter` ou `variable`
      (`$F{X}`/`$P{X}`/`$V{X}`); a `class` é a da origem se o enumerado de `textFieldExpression` do 4.0.0 aceita
      (lido do esquema), `java.sql.Date` → `java.util.Date`, `java.math.BigInteger` → `java.lang.Number`, e qualquer
      outra vira `java.lang.String` com `X == null ? null : X.toString()` (o cast direto não compila em Java, card 3);
    - `inserir(contentor, no, posicao)` põe o nó (o de `campoDeTexto`) no contentor;
    - `novoRelatorio('a4-retrato' | 'a4-paisagem' | 'subrelatorio')` → texto do JRXML.
  - **Padrões de criação** (iReport 4.0.1, sem `uuid`, `textAdjust`, `paragraph` nem `pdfFontName`):
    - tamanhos: textos 100×20, imagem/retângulo/elipse 100×50, linha 100×1, frame e subreport 200×100, quebra com a
      largura do contentor e altura 1 (x sempre 0);
    - `staticText` com `<textElement/>` e "Texto fixo"; `textField` com `<textElement/>` e
      `<textFieldExpression class="java.lang.String"><![CDATA[""]]>` (`class` sempre, também em Groovy);
    - `image`: `onErrorType="Blank"` e `<imageExpression class="java.lang.String">$P{PDIR_MODELO} + "logo.png"`.
      **Decisão de projeto (revisão do card 8):** com o logo ausente na pasta de modelos a imagem sai em branco em
      vez de derrubar o preview. O atributo existe no 4.0.0 (XSD e DTD). Provado na sonda, que ganhou o modo de
      preenchimento (`-Dsonda.pastaDeModelos`, `validarNoJr400(caminhos, {pastaDeModelos})`: preenche uma linha vazia
      com `PDIR_MODELO` apontando para a pasta): com `Blank`, preenche com e sem `logo.png`; a mesma imagem sem o
      atributo (`Error`, o padrão) preenche com o arquivo e falha no `fill` sem ele;
    - linha desenhada da esquerda-baixo para a direita-cima (ou o contrário) sai com `direction="BottomUp"`;
    - `subreport`: `key` livre (`subrelatorio`, `subrelatorio2`...), `connectionExpression` `$P{REPORT_CONNECTION}` e
      `$P{SUBREPORT_DIR} + "<key>.jasper"` (a regra `subreport-fora-da-convencao` não acusa);
    - imagem e subreport **declaram** `PDIR_MODELO`/`SUBREPORT_DIR` (`java.lang.String`, `isForPrompting="false"`,
      depois dos outros parâmetros) quando faltam: sem a declaração a compilação falha ("Parameter not found :
      PDIR_MODELO", conferido na sonda). `REPORT_CONNECTION` é embutido e não é declarado;
    - nós no namespace do documento (nulo com DTD), na posição de `esquema.posicaoDeInsercao`, com quebra de linha e
      o recuo dos irmãos (ou o do pai mais um nível; o nível é o recuo do primeiro filho da raiz). O interior do nó
      novo é recuado igual. Sem linha em branco.
  - **Limites:** posição e tamanho ficam dentro do contentor (decisão do card 4). Banda mais baixa que o elemento
    cresce até a altura dele, sem passar de `geometria.alturaMaximaDaBanda` (banda de altura 0 recebe uma linha com
    altura 1); fora isso o `y` é puxado para cima, e o frame nunca cresce.
  - **Relatório novo:** namespace + `xsi:schemaLocation`, `language="java"`, bandas com as alturas de um modelo vazio A4 com
    `splitType="Stretch"`; paisagem 842×595 com `orientation="Landscape"` e `columnWidth` 802; subrelatório 555×802
    sem margens, com `columnHeader`, `detail` e `summary` de 20. Abre como documento local sem conversão, sem
    `alterado` e sem nenhuma ocorrência das regras. O estado vazio do canvas continua só com "Abrir arquivo": pôr o
    "Novo" lá mexeria no `canvas.js` (cards 2 e 4); fica na barra, e o estado vazio ficou para o card 18.
  - **Paleta (UI):** `role="toolbar"` vertical com tabindex móvel (setas, Home, End), um botão por elemento com
    `title` "Rótulo (tag)", dica visível ligada por `aria-describedby`. Três jeitos de criar, todos por
    `canvas.editar` (um passo de desfazer, com o `estadoDaInterface` da seleção que o próprio canvas monta) e o novo
    selecionado. Antes de criar, o contentor guardado no começo do gesto precisa estar no documento atual
    (`dom.estaNoDocumento`): se um desfazer ou a troca de documento o tirou, nada é criado.
    - **arrastar** com Pointer Events e `setPointerCapture` no item (o DnD do HTML5 não foi usado): passa de 4 px vira
      arrasto, um rótulo segue o ponteiro (tracejado onde soltar não cria) e o `canvas.alvoDeSoltura` dá contentor e
      posição (canto superior esquerdo no ponto). Solto fora das bandas, nada é criado. Esc, `pointercancel`, `blur`
      e perda da captura cancelam. Durante o gesto (arrastar ou desenhar) nenhuma tecla chega aos atalhos nem ao
      navegador (Delete, Ctrl+Z...): a paleta as barra na fase de captura, como o `arrasto.js`, e o Esc cancela. O
      gesto termina num `finally`, mesmo se criar falhar;
    - **clicar e desenhar:** clique no item liga o modo (`aria-pressed`, cursor de mira); o `pointerdown` no designer
      é tratado na fase de captura (não vira seleção nem laço); o canto final, convertido para o contentor onde o
      desenho começou, limita a caixa. Clique sem arrastar usa o tamanho padrão. Fora das bandas ou Esc desliga o
      modo; criar desliga também. O click que o navegador manda depois de um arrasto é ignorado;
    - **Enter** no item insere no contentor da seleção: banda ou frame selecionado, ou o contentor do elemento
      selecionado, em 0,0 ou, se já houver elemento com o canto ali, na primeira diagonal livre (10,10; 20,20...;
      a fábrica limita ao contentor): Enter seguido não empilha. Sem seleção que sirva, um aviso ("Selecione uma
      banda ou frame...") e nada é criado.
    - **Semântica do teclado e do `aria-pressed`:** o item é um botão de alternância do **modo de desenho**:
      `aria-pressed="true"` só enquanto o modo daquele tipo está ligado (no máximo um item). Clique e **Espaço** (o
      clique do botão) ligam e desligam o modo; **Enter** não mexe no modo e **insere** direto no contentor da
      seleção (o `keydown` do Enter é consumido, então não gera o clique). Esc desliga o modo de qualquer lugar.
    - Os itens ficam `disabled` sem documento e com a aba XML à vista; ficar indisponível também desliga o modo de
      desenho e encerra o gesto.
    - **`canvas.js` (desvio, revisão do card 8):** dois acréscimos na API do card 4, que é dele: `editar(alterar)`
      exposto (a mesma função interna, com a seleção como `estadoDaInterface`), e `alvoDeSoltura` devolve `null`
      quando `document.elementFromPoint` não está dentro da rolagem do designer. A conta pela folha valia também para
      a parte escondida dela: soltar sobre a lateral aberta por cima do canvas (< 1100 px) ou sobre a régua com a
      folha rolada por baixo criava elemento. A correção ficou no canvas, e não na paleta, porque o inspector (card 9)
      usa o mesmo `alvoDeSoltura`.
  - **Lateral esquerda (decisão do card 8, combinada pelo DESENHO com o card 9):** a regra "recolhida por padrão" do
    card 2 caiu. A lateral começa **aberta** e guarda a escolha como a direita (`lembrar: true` em `layout.js`, uma
    linha e o comentário). O card 9 não precisa mexer nisso; o placeholder do inspector continua até ele. A paleta
    ocupa só a altura dos itens (`flex: 0 1 auto`, no máximo metade), em `paleta.css`; o resto é do inspector.
    Abaixo de 1100 px nada mudou: a lateral abre por cima do canvas pelo ◧ e dá para arrastar dela.
  - **Testes:** `fabrica.test.mjs` (8): cada um dos 9 elementos no `pedido_venda` (XSD) e na `etiqueta_produto` (DTD) com o
    namespace do documento, sem `xmlns` a mais e **sem nenhuma ocorrência nova** das regras do card 3 (aceite 1);
    padrões de imagem e subreport, `key` único e parâmetro declarado uma vez; recuo exato; limites; `campoDeTexto`;
    relatórios novos; **sonda** (aceite 2): os 18 documentos (9 tipos × 2 amostras), os 3 relatórios novos vazios, os
    3 com os 9 elementos e um texto dentro do frame, e um campo de texto por origem (inclusive o `toString`) carregam
    e compilam no JR 4.0.0. **Revisão:** mais um teste de `direction`, quebra, imagem, subreport e linha que sobe
    dentro de frame nas duas amostras (XSD e DTD) na sonda, e a sonda de preenchimento da imagem (`Blank` × `Error`,
    com e sem o logo). Chrome: mais 11 verificações (soltar sobre a lateral por cima do canvas e sobre a régua com a
    folha rolada, com o rótulo marcando "fora"; Delete e Ctrl+Z barrados no meio do desenho; contentor desfeito no
    meio do gesto; linha `BottomUp`; modo de desenho desligado na aba XML; Enter seguido em 10,10 e 20,20). Sem as
    correções dos itens 1 e 2, 4 e 2 delas falham (conferido).
  - **`xss.test.mjs` (revisão do card 8):** a regra "atributo on* por `setAttribute`" acusava o `onErrorType` da
    imagem, que é atributo do JRXML (o único `on*` do esquema 4.0.0) e não evento do HTML. A regra passou a aceitar
    exatamente `onErrorType`; `onerror` e `onerrortypex` continuam proibidos (casos no próprio teste). Suíte do Chrome: mais 23 verificações (lateral aberta, teclado da paleta, Enter com e sem
    seleção, um passo de desfazer, arrasto para banda, para frame e para fora, modo de desenho com Esc, captura antes
    do canvas e caixa desenhada, desabilitada na aba XML, fábrica no DOM do Chrome nas duas amostras e menu "Novo").
    Smoke com mouse real (Playwright, 1440×860): arrastar, desenhar e Enter criaram e selecionaram o elemento. Tela:
    (telas internas, não publicadas).
  - **Pendências:** "Novo" no estado vazio do canvas, atribuído ao card 18 (lá registrado); o rótulo do arrasto não
    mostra o tamanho do elemento nem destaca o contentor de destino. O empilhamento do Enter foi corrigido na revisão.

### iReportWeb 9: Report Inspector (árvore)

- **Objetivo.** Ter a árvore do relatório sincronizada com o canvas.
- **Arquivos:** `app/ui/inspector.js` + css.
- **Escopo:**
  - nós: relatório, estilos, parâmetros, campos, variáveis, subDatasets, grupos, seções, bandas e elementos aninhados;
  - teclado de `tree`;
  - menu de contexto com Novo, Renomear, Excluir, Subir e Descer;
  - "Adicionar" para a seção ausente;
  - seleção múltipla com Ctrl;
  - arrastar item para o canvas (API do card 4; a criação do text field vem no card 13).
- **Aceite:**
  1. Selecionar no inspector seleciona no canvas, e vice-versa.
  2. Subir e Descer mudam só a ordem dos irmãos.
  3. Adicionar seção cria a `<band>` na posição do esquema.
  4. A árvore é navegável só pelo teclado.
- **Testes:** testes de nó das operações de ordem e inserção (em `relatorio.test.mjs`) e smoke de teclado.
- **Depende de:** 3 e 4. **Leva C.**
- **Registro da implementação (desvios e acréscimos):**
  - **Arquivos:** `app/ui/inspector.js` + `inspector.css`; funções novas em `nucleo/relatorio.js` (`irmaoDeTroca`,
    `trocarComIrmao`, `adicionarSecao`); em `principal.js`, a linha de registro e a chamada `inspector.mostrar` antes
    do `canvas.mostrar` (o canvas avisa a seleção mantida, e o inspector precisa da árvore nova para marcá-la).
  - **Nós, na ordem do inspector do iReport 4.0.1:** relatório; Estilos, Parâmetros, Campos e Variáveis (sempre);
    Scriptlets, Grupos e subDatasets só se houver (cada subDataset com as próprias categorias); depois as bandas:
    title, pageHeader, columnHeader, groupHeader de cada grupo, detail (uma linha por banda), groupFooter em ordem
    inversa, columnFooter, pageFooter, lastPageFooter, summary, **background e noData no fim** (o canvas continua
    com o background em cima, como em `secoes`). Rótulos de banda iguais aos do canvas ("detail 2", "groupHeader
    G1"). Elementos com ícone por tipo e o texto ou a expressão abreviados (`resumir` do canvas); frames aninhados;
    elemento desconhecido e `componentElement` aparecem como nó genérico com o nome da tag ou do componente. O texto
    inteiro fica no `title`. Os parâmetros e variáveis embutidos do JR não aparecem (só os declarados).
  - **Seções:** como no iReport, a árvore não tem um nó para o elemento da seção (`<title>`, `<detail>`,
    `<groupHeader>`): cada `<band>` é um item irmão das categorias, com o rótulo da seção (e o número, quando a seção
    tem várias bandas, como o detail). Seção sem banda vira um item "ausente". Selecionar o item seleciona a
    `<band>`; excluir a última banda tira a seção junto.
  - **"Grupos" como categoria:** o escopo pede o nó do grupo e o iReport não o mostra fora das bandas. Ele aparece
    entre as definições, para selecionar o `<group>` e reordenar com Subir e Descer.
  - **Seleção:** a do canvas é a única. Clicar na árvore chama `canvas.selecionar`, e o canvas avisa de volta por
    `aoSelecionar` → `inspector.marcar`. Ctrl+clique ou Shift+clique alternam só entre elementos gráficos (mesma
    regra do canvas, 2.3). Para isso o canvas mudou em três pontos: aceita selecionar nó fora da tela (parâmetro, estilo, grupo:
    vai para o painel de atributos e para o histórico, sem caixa), mantém a seleção depois de redesenhar enquanto o
    nó estiver no documento (antes era "enquanto estiver na tela"), e `selecionar` rola até a caixa. Ganhou também
    `editar` na API (o mesmo do canvas, com a seleção no `estadoDaInterface`), usado pelo inspector. Seleção vinda do
    canvas abre os ancestrais recolhidos do item e rola até ele, **só quando a seleção mudou** (redesenho, edição e
    zoom avisam a mesma seleção de novo e não mexem na rolagem da árvore).
  - **Atualização:** a árvore é refeita a cada mudança do documento a partir de um modelo sem DOM; filho de item
    recolhido não vai para o HTML. **Expansão e foco seguem o nó** (`WeakMap` nó → aberto); a chave posicional do item
    (seção, grupo e índice, por documento) é só a reserva para o desfazer e o refazer, que trazem nós novos, e para os
    itens sem nó (categorias, seções ausentes). Depois de desfazer, o foco vai para a seleção restaurada, que o canvas
    avisa na mesma tarefa; esse pedido vale só até o fim dela (`queueMicrotask`) e só se o foco ainda estiver na
    árvore, para nunca puxar o foco do canvas depois (achado da revisão: Delete na árvore e depois Tab no canvas
    devolvia o foco à árvore). A rolagem do painel é mantida. Padrão: relatório e bandas abertos, categorias e
    frames recolhidos.
  - **Teclado (2.6):** `tree`/`treeitem`/`group`, `aria-expanded`, `aria-selected`, `aria-multiselectable` e uma
    parada de Tab móvel. Setas para cima e para baixo selecionam (a seleção segue o foco); Ctrl+seta só move o foco;
    Enter ou Espaço selecionam, e Ctrl+Enter ou Ctrl+Espaço alternam; Enter num item de seção ausente executa o
    Adicionar; seta para a direita abre ou desce ao primeiro filho; para a esquerda fecha ou sobe ao pai; Home e End;
    tipo-para-buscar (prefixo com pausa de 700 ms; a mesma letra repetida vai ao próximo); Delete exclui a seleção só
    se o item em foco estiver nela (com Ctrl+seta o foco pode estar fora); Shift+F10 ou a tecla de menu abrem o menu
    de contexto. Tab sai da árvore.
  - **Menu de contexto:** Novo, Renomear, Excluir, Subir e Descer, mais Adicionar no item de seção ausente. Item
    indisponível fica com `aria-disabled` (focável, com o motivo no `title`, sem agir), e as setas passam por ele.
    **Desvio:** Novo e Renomear ficam indisponíveis ("Disponível numa próxima versão"), assim como Excluir para
    definições (parâmetro, campo, variável, estilo, grupo). Passaram para o escopo e o aceite do card 13, porque
    dependem da recusa de nome duplicado ou embutido, da atualização das expressões e do aviso de usos. Excluir vale
    para elementos (um ou vários, pelo `removerElementos` do card 4) e para uma banda; a última banda de uma seção
    leva a seção junto, e ela volta a aparecer como ausente.
  - **Subir e Descer** trocam o nó com o elemento irmão mais próximo **do mesmo tipo** (gráfico com gráfico, banda com
    banda, `parameter` com `parameter`). Outro tipo no caminho (`queryString` entre parâmetros e campos,
    `elementGroup` entre elementos) bloqueia a troca, então o nó nunca sai da posição do esquema; comentários no
    caminho não contam. Os textos de recuo ficam onde estão: o diff mostra só as linhas trocadas. Em elementos, isso
    é a ordem z de um passo (o "trazer para frente/enviar para trás" de ponta e a troca de banda são do card 7).
  - **Adicionar** cria a seção pela `esquema.posicaoDeInsercao` (também no grupo e em arquivo com DTD) e a `<band>`
    nela, no recuo do arquivo (arquivo numa linha só fica sem quebras), com altura 50 limitada pela
    `geometria.definirAlturaDaBanda`. A banda nova fica selecionada. Seção existente vazia (`<title/>`) recebe só a
    banda. Não há "Adicionar banda" para um segundo detail.
  - **Arrastar para o canvas:** parâmetro, campo e variável são `draggable`. Sobre uma banda ou frame
    (`alvoDeSoltura`), o drop dispara `irw:soltar-do-inspector` no `document` com `{no, contentor, x, y}`. Criar o
    text field a partir desse evento está no escopo e no aceite do card 13; até lá, soltar não cria nada.
  - **Lateral esquerda (regra do card 2):** cai. Com o inspector, ela abre por padrão e guarda a escolha como a
    direita; o `lembrar` de `layout.js` saiu (as duas laterais lembram). No contêiner compartilhado com o card 8 só
    mudaram isso e o texto vazio do painel Inspector (`''`, o inspector escreve no corpo). A paleta continua com o
    texto "numa próxima versão" e metade da altura da lateral até o card 8.
  - **Desempenho** (Chrome, Playwright, 12/12/2026, mediana de 7, em ms, com a árvore aberta na banda):

    | Relatório                                | Abrir | Edição gravada (Subir) | Clique na árvore (seleção) |
    | ---------------------------------------- | ----- | ---------------------- | -------------------------- |
    | amostra com DTD                          | 5,6   | 4,6                    | —                          |
    | sintético, 1.000 `staticText` numa banda | 75,5  | 55,1                   | 2,3                        |

    Abrir o sintético custava 56,7 ms só com o canvas (card 4): a árvore soma cerca de 20 ms com os 1.000 itens à vista.
    O teste do Chrome recusa abrir ou editar acima de 150 ms. **Dívida:** a árvore é refeita inteira a cada edição
    (modelo e HTML dos itens abertos), como o canvas; atualização incremental (só a subárvore do contentor mudado)
    fica para quando houver relatório real desse tamanho, junto com o redesenho incremental do canvas (card 4).

  - **Testes:** `relatorio.test.mjs` com 5 novos (troca com recuo mantido e bloqueio por `queryString`, comentário e
    `elementGroup`; bandas do detail; `adicionarSecao` na posição do esquema e no recuo, em grupo, em seção vazia, em
    arquivo de uma linha e com DTD; e a sonda: `pedido_venda` e `etiqueta_produto` com as seções que faltavam adicionadas e
    irmãos trocados carregam e compilam no JR 4.0.0, com o retorno de cada troca conferido e a pasta temporária
    apagada no fim). Na suíte do navegador, 44 verificações novas (224 no total): ordem dos nós (com dois grupos e os
    rodapés em ordem inversa), seção ausente e nó genérico, seleção árvore → canvas e canvas → árvore (com frame
    recolhido e banda), Ctrl+clique e Shift+clique, parâmetro no painel, todo o teclado (com Ctrl+Espaço, Ctrl+Enter e
    Delete fora da seleção), menu (Shift+F10, tecla de menu, clique direito, Esc, itens `aria-disabled`), Descer e
    Subir com o diff só de ordem, desfazer mantendo expansão, rolagem, seleção e foco, Adicionar pelo botão e por Enter
    e o desfazer dele, Delete, foco que fica no canvas depois do Delete na árvore, árvore da `etiqueta_produto` (DTD) com Adicionar
    sem namespace, arrastar campo para a banda, `xss.jrxml` como texto na árvore e os 1.000 elementos. Sem o
    `inspector.marcar` no `principal.js`, 15 delas caem; com a regra de foco antiga, cai a do foco no canvas
    (conferido). Tela: (telas internas, não publicadas).
  - **Limites conhecidos (itens baixos da revisão):**
    - o botão "Adicionar" do item ausente encurta o rótulo na lateral de 220 px (o texto inteiro fica no `title`);
    - a lateral tem largura fixa (sem redimensionar, como no card 2) e a paleta ocupa metade da altura até o card 8;
    - parâmetros e variáveis embutidos do JR não aparecem na árvore (o `conditionalStyle` passou a aparecer no card 13);
    - menu de contexto numa categoria ou seção ausente mostra os itens indisponíveis (o menu é o mesmo para todos);
    - `tratarTecla` concentra o teclado num `switch` de cerca de 45 linhas, acima das ~20 do padrão do projeto;
    - não há "Adicionar banda" para um segundo detail nem arrastar para reordenar na árvore (ordem z e troca de banda
      ficam no card 7).

### iReportWeb 10: painel de propriedades e barra de texto

- **Objetivo.** Editar as propriedades dos elementos e do relatório.
- **Arquivos:** `app/nucleo/propriedades-def.js`, `app/ui/{propriedades,barra-texto}.js` + css,
  `testes/propriedades.test.mjs`.
- **Escopo:**
  - grupos por tipo: Posição, reportElement, Texto, Fonte, Borda e Recuo (`box` com `pen` por lado e padding),
    Imagem, Linha, Subrelatório e Relatório (página com predefinições, margens, colunas, `whenNoDataType`...);
  - "Avançado" genérico pelo esquema;
  - seleção múltipla;
  - barra de texto (2.2);
  - transformar texto fixo em campo de texto e vice-versa;
  - cada confirmação vira um passo de desfazer;
  - cores validadas antes de aplicar.
- **Aceite:**
  1. Editar uma propriedade grava só aquele atributo ou nó, na ordem do esquema.
  2. Limpar o campo remove o atributo.
  3. As enumerações vêm do esquema.
  4. Nenhuma edição produz um atributo fora do 4.0.0.
- **Testes:** `propriedades.test.mjs` (gravação e remoção, borda por lado, seleção múltipla, transformação) e smoke.
- **Depende de:** 3 e 4. **Leva C.**
- **Registro da implementação (desvios e acréscimos):**
  - **Arquivos:**
    - `nucleo/propriedades-def.js`: definição dos grupos (Página, Relatório, Banda, Posição, Elemento, Texto, Fonte,
      Borda e recuo, Imagem, Linha, Subrelatório, Quebra, Impressão e Avançado), leitura com valor herdado, validação,
      gravação e remoção, predefinições de página e a transformação texto fixo ↔ campo de texto. Cada propriedade é um
      atributo, ou o conteúdo CDATA de um nó, num caminho de filhos a partir do nó (`textElement/font@size`,
      `box/leftPen@lineColor`, `reportElement/printWhenExpression`);
    - `ui/propriedades.js` + css: o painel. **Substitui** `ui/atributos.js` + css (painel simples do card 2), que
      foram apagados;
    - `ui/barra-texto.js` + css;
    - **a mais:** `ui/texto-no-lugar.js` (Enter, F2 e duplo clique no canvas), com o CSS em `barra-texto.css` para não
      acrescentar outra linha de CSS em `principal.js`;
    - **toques fora dos arquivos do card:** `esquema.definicaoPorNome(doc, nome)` (definição de um nó que ainda não
      existe), `FAMILIAS_DO_SERVIDOR` exportada de `compatibilidade.js` (sugestões de fonte), e no `canvas.js` o
      `aoSelecionar` passou a receber `nos` (a seleção inteira) e o retorno ganhou `editar` (com a seleção no
      histórico), `caixaDoNo`, `noNaTela` e `area` (escopo dos atalhos); o `mostrar` do canvas dispara
      `irw:antes-de-redesenhar` (`EVENTO_ANTES_DE_REDESENHAR`) na área antes de trocar as caixas. No `layout.js`,
      `layout.abrirPainel(lado)` (abre a lateral ou a gaveta) e `ativarTabindexMovel` exportada; o `focusin` dela
      passou a dar a parada de Tab só a botão (focar um campo da barra tirava todos os botões do Tab, também na barra de
      ferramentas, que tem o campo do passo da grade).
  - **Esquema como fonte:** tipo, enumeração, padrão e obrigatoriedade vêm do vocabulário do documento (xsd ou dtd).
    Cada passo do caminho precisa ser filho aceito pelo esquema do passo anterior, e o atributo precisa existir no
    alvo; o que falha não aparece (com DTD, a banda não tem `splitType` e a raiz não tem
    `isSummaryWithPageHeaderAndFooter` nem `columnDirection`). Nó novo entra por `posicaoDeInsercao`, com o recuo
    dos irmãos; atributo novo entra na ordem do esquema (os seguintes são regravados depois dele), e o que já existe
    muda no lugar. `connectionExpression` e `dataSourceExpression` (escolha do XSD) são recusadas juntas.
  - **Editores:** inteiro (Integer do Java, com mínimo por propriedade: largura, altura, margens e recuos ≥ 0, colunas e
    tamanho de fonte ≥ 1), decimal (`lineWidth`, que o JR lê com `Float.valueOf`), enumeração do esquema em `select`,
    booleano em `select` (padrão/true/false: o "sem valor" precisa existir, então não é checkbox), cor (`#RRGGBB`
    validada e gravada em maiúsculas, com seletor nativo; o `input` do arrasto do seletor não grava, só o `change`),
    estilo e grupo em `select` com os nomes do documento, texto (com `datalist` de sugestões para fonte, linguagem e
    `markup`, que o esquema não enumera), texto longo (`textarea` para o texto fixo) e expressão (campo de texto com o
    botão ƒx). Valor inválido não grava, mostra o motivo na linha e marca o campo com `aria-invalid`.
  - **Limites do card 4 no painel:** a validação recebe o nó. A altura da banda fica entre
    `geometria.alturaMinimaDaBanda` e `alturaMaximaDaBanda` (fonte única, 1.5; se o conteúdo já passa do máximo, vale o
    mínimo); `x`, `y`, `width` e `height` ficam dentro da banda ou do frame (`tamanhoDoContentor`), como no arrasto. Quem
    já está fora não é puxado para dentro, mas não sai mais (o valor atual sempre vale). Com seleção múltipla, cada nó é
    conferido e o primeiro erro aparece.
  - **Herdado × explícito:** o explícito aparece no campo, com rótulo em negrito e o botão ↺ "voltar ao padrão", que
    remove o atributo (ou o nó, no caso de conteúdo). Sem valor, o campo fica vazio com o herdado em itálico no
    placeholder: do estilo do elemento (com a cadeia de estilos pais e o estilo `isDefault`), por exemplo
    "9 (estilo base)", ou do padrão do JR (do esquema, ou da lista de padrões conhecidos: fonte SansSerif 10, alinhamento
    Left/Top, cores preta e branca...). O ↺ só aparece se algum nó da seleção tem valor explícito. Atributo obrigatório
    (`x`, `y`, `width`, `height`, `name`) não tem ↺ e recusa
    vazio. Os nós intermediários criados ficam ao limpar (ex.: `<font/>`): remover o atributo não apaga nó.
  - **"Avançado":** atributos que o esquema dá ao nó e ao seu `reportElement` e que não estão nos outros grupos
    (`hyperlinkType`, `bookmarkLevel`, `isSplitAllowed`, `scriptletClass`...). As bordas antigas do `box` (`border`,
    `topBorder`...) e `pdfFontName`/`pdfEncoding`/`isPdfEmbedded` existem no 4.0.0 mas não são oferecidas (1.5).
  - **Passos de desfazer:** uma confirmação (Enter, sair do campo, escolher no select, ↺, predefinição, transformar,
    botão da barra) é um `editar`; digitar não grava. Com texto digitado, Ctrl+Z/Y ficam com o campo. Esc devolve o
    valor. Trocar de fato a seleção com um campo alterado confirma antes; redesenhar os mesmos nós (zoom, outra
    edição) não confirma: o texto digitado passa para o campo novo, com o foco. O redesenho do painel com o foco nele
    espera o foco chegar ao destino (no Tab, o `change` chega com o foco já no body) e devolve o foco ao campo de mesmo
    id.
  - **Seleção múltipla:** só as propriedades que todos têm (por id), valor divergente como "—", gravação em todos num
    passo.
  - **Página:** predefinições A4 e Carta, retrato e paisagem; gravam tamanho e orientação e recalculam
    `columnWidth` para caber (o `JRVerifier` recusa coluna maior que a área útil). O que já vale o padrão continua
    ausente.
  - **Transformar** (botão no painel; ainda não há menu de contexto): texto fixo vira `textField` com literal
    `java.lang.String` (aspas, barra, quebras e tabulação escapadas; em Groovy também o `$`); de volta, o literal vira
    texto e outra expressão fica como texto. `reportElement`, `box` e `textElement` passam junto; os atributos e os
    filhos que o `staticText` não aceita (hyperlinks) saem com o recuo. A seleção vai para o nó novo.
  - **Barra de texto: desvio.** Fica **sempre visível, desabilitada** (`fieldset disabled`) sem texto na seleção,
    em vez de aparecer e sumir: a troca de altura movia o canvas no meio de um clique ou laço (os testes de laço do
    card 4 falharam assim). É uma linha própria da grade da `.app`, definida em `barra-texto.css` (o `base.css` não foi
    tocado). `role="toolbar"` com o tabindex móvel da barra de ferramentas (`ativarTabindexMovel`). Fonte (com as
    famílias do servidor), tamanho, B/I/U, alinhamentos horizontal e vertical, cor do texto e cor de fundo. Grava pelas
    propriedades do painel (mesmo vocabulário e mesma validação, com o nó); num texto que já vale o pedido, nada muda, e
    se o estilo ou o padrão já dão o valor o atributo é removido em vez de repetido (também na fonte, no tamanho e nas
    cores). O herdado aparece como herdado: placeholder em itálico ("9 (herdado)") e borda tracejada na cor. **A cor de fundo grava
    também `mode="Opaque"`**, sem o qual o fundo não aparece. Ctrl+B/I/U valem com o foco no canvas e texto
    selecionado.
  - **Edição no lugar:** Enter, F2 ou duplo clique num texto fixo abrem um `textarea` sobre a caixa (Enter confirma num
    passo, Shift+Enter quebra a linha, Esc cancela, sair confirma). Num campo de texto, levam ao campo Expressão do
    painel, abrindo antes a lateral (ou a gaveta, em tela estreita). O duplo clique usa o ponto do evento: com a captura
    do ponteiro do arrasto, o alvo chega como o canvas. O editor confirma **antes** de o canvas redesenhar
    (`irw:antes-de-redesenhar`: zoom, outra edição) e, num `pointerdown` em captura, antes de um clique fora dele virar
    seleção ou arrasto; como a gravação redesenha e tira o alvo da página, o clique é refeito sobre o que está sob o
    ponteiro. Assim o passo guarda a seleção de quando se editava, e o canvas nunca fica com o texto antigo.
  - **Gancho do card 14:** opção `abrirEditorDeExpressao` de `criarPainelDePropriedades` (contrato na seção do
    card 14). Sem ela, o ƒx fica desabilitado.
  - **Layout:** a lateral direita passou de 260 para 300 px (variável `--largura-direita` em `propriedades.css`): rótulo
    e editor lado a lado não cabiam.
  - **XSS:** o nome de campo do `xss.jrxml` deixou de aparecer no painel (o painel simples listava as definições da
    raiz); a verificação de "exibido como texto" dele sai até o inspector (card 9). O teste passou a ler também os
    valores dos campos do painel, por onde entram textos e expressões (só por `value`).
  - **Testes:** `propriedades.test.mjs` (14: diff de uma linha por atributo e na ordem do esquema, limpar remove,
    obrigatório, nó novo na posição e recuo, borda por lado, enumerações do esquema, vocabulário xsd × dtd, todas as
    propriedades de todos os nós das amostras gravadas sem erro de `esquema` nem `numero-invalido`, alternativa
    recusada, validação, herdado do estilo, seleção múltipla, transformação em Java e Groovy, predefinição e a
    **sonda**: `pedido_venda` (namespace, Groovy), `etiqueta_produto` (DTD) e `Itens` editados pelas propriedades, com
    transformação nos dois sentidos, carregam e compilam no JR 4.0.0) e 25 verificações novas no Chrome (rótulos,
    herdado × explícito, digitar sem passo, um passo e um desfazer, erro de número, ↺, borda por lado, seleção
    múltipla com "—" e um passo, herdado do estilo, Ctrl+B e alinhamento pela barra, Enter/Esc/F2, transformar e
    `splitType` só com namespace). Smoke com mouse e teclado reais (Playwright): Tab e Enter devolvem o foco ao campo
    certo. Telas: (telas internas, não publicadas).
  - **Revisão do card 10:** mais 1 teste de unidade (limites da banda e do contentor, frame e elemento já fora) e 17
    verificações no Chrome (limites com erro e `aria-invalid`, ↺ só com explícito, rótulo do seletor de cor, herdado
    na barra e valor igual ao herdado sem gravar, validade limpa ao digitar, toolbar com tabindex móvel, Ctrl+roda no
    meio da edição no lugar e no meio da digitação do painel, clique fora com o editor aberto e o passo com a seleção
    da edição, F2 abrindo a gaveta sem forçar `dataset`). Os testes de Ctrl+roda e do clique fora caem com as correções
    desfeitas (conferido).

### Integração dos cards 7 a 10 na branch ireportweb

- **Ordem:** 7, 8, 9 e 10, cada um com `git merge --no-ff` e o `iReportWeb.zip` regerado.
- **Laterais:** os cards 8 e 9 derrubaram o "recolhida por padrão" da lateral esquerda de formas diferentes (8 com
  `lembrar: true`, 9 sem a opção). Ficou a forma do 9: as duas laterais começam abertas e sempre gravam a escolha. O
  `alternar`/`abrirPainel` do card 10 grava sem condição.
- **`canvas.editar`:** um só, o do card 7 (grava a seta pendente e recusa, com aviso, a edição que deixa uma banda
  acima do limite). Paleta e inspector conferem o retorno: recusada a edição, não selecionam o nó que não entrou.
  A API devolvida por `criarCanvas` é a união: `selecionar`, `selecionados`, `editar`, `alvoDeSoltura` (com o
  `elementFromPoint` do card 8), `caixaDoNo`, `noNaTela` e `area` (card 10).
- **CSS:** `.menu-item` existia global em três arquivos (menu de layout do 7, menu Novo do 8, menu de contexto do 9) e
  as regras se somavam (o hover da paleta acendia item desabilitado do inspector). Cada uma ficou sob o seu menu.
- **Inspector → painel (decisão desta integração):** definição escolhida na árvore (parâmetro, campo, variável,
  estilo, grupo...) vai para o painel com o título `<tag> nome` e os atributos do esquema no "Avançado", que abre
  sozinho quando é o único grupo. O `name` não aparece: renomear precisa atualizar expressões e usos, e isso é do
  card 13 (o Renomear do inspector também espera por ele). No `style`, as bordas antigas e a fonte de PDF ficam de
  fora, como nos elementos (1.5). Editor próprio de definição continua no card 13.
- **Paleta → inspector e painel:** o elemento criado pela paleta passa pelo `canvas.editar` e pelo `selecionar`, então
  a árvore se refaz com ele marcado e o painel mostra as propriedades dele, sem código a mais.
- **Testes do Chrome:** os testes de cada card foram somados na ordem dos cards. O `esperar(condicao)` do card 7 faz
  um `fetch` local em cada passo: com `--virtual-time-budget`, o `setTimeout` só avança o tempo virtual e o quadro do
  gesto (`requestAnimationFrame`) às vezes não saía nos 2 s virtuais; a rede pausa o tempo virtual e deixa o tempo
  real correr. O `esperar()` do card 10 (uma volta de tarefa) virou `proximaTarefa()`. O teste da paleta e o da
  integração dispensam antes os avisos acumulados, que encolhiam o canvas até tirar as bandas da tela. O menu de
  contexto do inspector é procurado por `.menu-contexto`, porque o menu de layout também tem `role="menu"`.
  Verificações novas da integração: estilo e grupo do inspector no painel, edição do estilo pelo painel, texto
  criado pela paleta marcado no inspector e no painel, e desfazer tudo.

### Integração dos cards 6 e 12 na branch ireportweb

- **Ordem:** 6 e depois 12, cada um com `git merge --no-ff` e o `iReportWeb.zip` regerado.
- **Card 6:** só o zip conflitou. `index.jsp`, `servidor-dev.mjs`, README e DESENHO entraram sem conflito, porque
  nenhum dos cards 7 a 10 mexe neles. O `app/ui/servidor.js` continua sem uso pela tela (cards 11, 15 e 17).
- **`principal.js`:** os CSS dos cards 8 a 10 e o `abas-documento.css` (o `atributos.css` que o card 12 ainda
  listava saiu no card 10). `abas.selecionou(no)` ficou ao lado do `inspector.marcar`, com o `no` único que o
  `aoSelecionar` do canvas já entrega junto com `nos`. As abas são criadas depois da paleta e antes de
  `documentos.aoMudar(atualizar)`, como o card 12 pede.
- **`layout.js`, `arquivo.js` e `teclado.js`:** mesclados sem conflito. As abas centrais e as de documento têm cada
  uma o seu tablist (`.abas-centrais` e `.abas-documento`).
- **Dois defeitos que só aparecem juntos**, corrigidos no card 12 e com teste que falha sem a correção (conferido por
  mutação):
  1. **Tela mais larga que o iframe com muitas abas.** A `.barra-documentos` é item da coluna `auto` do grid da
     `.app`, e as abas são `flex: none`. A coluna crescia até a soma das abas, e o `scrollIntoView` da aba atual
     rolava o `body` (com `overflow: hidden`, ele ainda rola por código). Os testes dos cards 8 a 10, que deixam
     documentos abertos, viam a tela deslocada: 3 verificações de coordenada caíam. Correção: `min-width: 0` na
     barra. Verificação nova: com mais de 5 abas, a faixa termina dentro da janela e o `body` não rola.
  2. **Duplo clique real no subreport não navegava.** Com a captura do ponteiro do arrasto, o `dblclick` chega com
     alvo no próprio canvas. O `texto-no-lugar.js` (card 10) já tratava isso pelo `elementFromPoint`, e as abas
     passaram a fazer o mesmo. O `duploClique` dos testes despacha o evento no canvas, no ponto do elemento (como o
     Chrome entrega), e rola até ele antes. Sem a correção, 8 verificações caem.
- **Testes do Chrome:** os do card 12 vêm depois dos de 7 a 10. O seletor de aba central da paleta ganhou o escopo
  `.abas-centrais`. O `esperarAte` do card 12 virou o `esperar` do card 7, que é a mesma espera por condição.
- **Números:** suíte do iReportWeb 192/192, sem ignorados (sonda JR 4.0.0 e `index.jsp` com JDK 8). Chrome 390/390
  três vezes seguidas. `npm test`: 208 passam, nenhuma falha e 30 ignorados (sem `JAVA`/`IRW_JR_LIB`).
- **Smoke no `servidor-dev`:** `pedido_venda` e `Itens` em abas; texto criado pela paleta e `x` editado no painel
  (● só na capa); troca de abas com a seleção restaurada; duplo clique real no subreport abrindo `Itens`; Relatório
  pai voltando com o subreport selecionado; fechar alterado com diálogo (Cancelar mantém, Fechar sem salvar fecha).
  Sem erro de console.
- **Sankhya local** (12/12/2026, roteiro `playwright-core` fora do repositório, componentes de teste, ambos removidos;
  WildFly não reiniciado):
  - o 160 rodou com o zip anterior à correção do duplo clique e parou nesse passo;
  - o 161 rodou completo: `sessao` (SUP, oracle, `podeExecutar true`); `dicionario` (23 tabelas `TGFCA%`, 56 colunas
    `VLR` da `TGFCAB`); `metadados-query` Oracle devolvendo `NUNOTA`, `DTNEG`, `VLRNOTA` e `TIPMOV` com as classes,
    e `DELETE` recusado; `validar-carga` aceitando `pedido_venda` e `etiqueta_produto` e recusando DOCTYPE externo; e o mesmo
    roteiro de tela do smoke.
  - Nenhum erro do componente. O único `pageerror` foi `ZUd`, nome ofuscado do GWT do próprio Sankhya.
  - Telas: (telas internas, não publicadas).
  - Limpeza conferida na base: `TSIGDG`, `TSIDSB`, `TSIGEL`, `TSIDSG`, `TSIDSU`, `TSIGBI`, `TSIBIGDG`, `TSITVP` e
    `TWFDHE` sem componente de teste (nenhum componente novo).
- **Fica para o card 18:** a barra de ferramentas passa da janela de 764 px do headless (`scrollWidth` 1070). Isso já
  acontecia antes do card 12.

### Integração dos cards 11, 14 e 13 na branch ireportweb

- **Ordem:** 11, 14 e 13, cada um com `git merge --no-ff` e o `iReportWeb.zip` regerado.
- **Card 11:** entrou sem conflito.
- **Card 14:** conflitaram só `principal.js` (lista de CSS) e a chamada dos testes em `testes/navegador.mjs`. Os dois
  lados foram mantidos.
- **Card 13:** conflitaram `principal.js`, `README.md` e `testes/navegador.mjs`, com os dois lados mantidos, e
  `compatibilidade.js`, onde estavam as duas listas de embutidos.
- **Decisão: fonte única em `nucleo/dados.js`.** Ali ficam:
  - `PARAMETROS_EMBUTIDOS`: os 15 de todo dataset, agora `{nome, classe}`, com as classes do card 14;
  - `PARAMETROS_EMBUTIDOS_DO_RELATORIO`: `REPORT_VIRTUALIZER` e `IS_IGNORE_PAGINATION`, também `{nome, classe}`; o
    `soNoPrincipal` do card 14 saiu, porque a separação em duas listas já diz isso;
  - as variáveis embutidas, `SUFIXO_DA_VARIAVEL_DO_GRUPO` e o `<scriptlet>_SCRIPTLET`.

  Motivos para ficar em `dados.js`:
  - já tinha as variáveis, o sufixo e o parâmetro do scriptlet;
  - não cria ciclo: `dados.js` importa só `dom`, `fabrica` e `geometria`, e `compatibilidade.js`,
    `nucleo/expressao.js` e `fragmento.js` importam dele.

  O que saiu:
  - a lista de `compatibilidade.js` e o reexport que o card 13 tinha deixado lá; quem usa importa direto de
    `dados.js`;
  - o `datasetDoContexto` do card 14 em `compatibilidade.js`.

- **"Definido no contexto": uma função só.** O dataset do contexto vem de `dados.datasetDoContexto`, a do card 13,
  que já resolvia:
  - a definição dentro do `subDataset`;
  - o `datasetRun` de tabela, lista, gráfico e crosstab;
  - os grupos e as medidas do crosstab;
  - as células do crosstab, que dão `null`.

  As definições vêm de `dados.definicoesDoDataset(dataset)`: `{parametros, campos, variaveis}` como
  `[{nome, classe, embutida}]`, mais `grupos`. Quem usa:
  - a regra `referencia-inexistente`, por `nomesDoDataset`;
  - `nucleo/expressao.definicoesDoContexto`, que alimenta a lista e a verificação leve do editor;
  - `class-ausente-java`;
  - o colar de fragmento (`fragmento.referenciasAusentes`), que antes montava a sua própria lista.

  O editor passou a conferir também o `$P!{}`, como a regra já fazia.

- **Mudanças de comportamento:**
  - o `reportElement` do próprio crosstab conta no dataset de fora, como o card 13 provou na sonda; no card 14 dava
    "desconhecido". O teste do card 14 foi ajustado: célula do crosstab continua `null`;
  - o editor e o colar passam a enxergar o `<scriptlet>_SCRIPTLET`.
- **ƒx nas definições:** as expressões das definições do card 13 já são `conteudo(..., 'expressao')` em
  `propriedades-def.js`, então o painel mostra o ƒx e chama o contrato do card 14
  (`abrirEditorDeExpressao({nos, propriedade, valor})`). Ganham o ƒx `variableExpression`,
  `initialValueExpression`, `defaultValueExpression`, `groupExpression` e o `conditionExpression` do
  `conditionalStyle`.
  - Antes da integração, `nucleo/expressao.js` subia a partir do próprio nó e não via `subDataset`: uma variável de
    `subDataset` abria com o dataset principal. Agora abre com o dela.
  - A class da definição não aparece no editor, porque não existe `<id>@class` para essas propriedades. Ela fica no
    painel.
- **Testes novos:**
  - unidade (`expressao.test.mjs`): o editor e a regra acusam as mesmas referências, inclusive `$P!{}`, e a variável
    do `subDataset` abre no `subDataset`;
  - Chrome (`testarFxNasDefinicoes`): variável do `subDataset` selecionada no inspector → ƒx → contexto `subDataset DS`,
    sem a linha da class e sem os campos do relatório → `$F{CAMPO}` acusado → Ctrl+Enter grava e a contagem da barra
    de status ganha 1 erro → um desfazer volta tudo.

- **Números:**
  - suíte do iReportWeb (`JAVA` e `IRW_JR_LIB` definidos): 217/217, sem ignorados;
  - Chrome: 510/510, três vezes seguidas;
  - `npm test` sem as variáveis: 228 passam, nenhuma falha e 35 ignorados (sonda e `index.jsp`).
- **Smoke no `servidor-dev`** (Playwright, `pedido_venda`):
  - Novo parâmetro `P_SMOKE`.
  - Renomear o campo `NUOS` para `NUMOS`: o diálogo oferece atualizar 3 usos, e `groupExpression` e dois
    `textFieldExpression` mudam.
  - ƒx na variável `TOTAL_PEDIDO` abre com o "dataset principal · Groovy", sem a linha da class. Com `$F{INEXISTENTE}`, o
    editor acusa a referência e, depois do Ctrl+Enter, a barra vai de ✖ 0 para ✖ 1; o Ctrl+Z volta para ✖ 0.
  - Arrastar `DTNEG` do inspector para o detail cria o textField com `$F{DTNEG}` e class `java.sql.Timestamp`,
    selecionado na árvore.
  - Ctrl+S com `x=124` digitado no painel, sem sair do campo: o arquivo baixado já traz o `x="124"`, e a aba fica
    sem alterações.
  - Editar de novo, recarregar e Recuperar: o documento volta com a última edição, `NUMOS` e `P_SMOKE`, marcado como
    alterado.
  - Sem erro de console, fora o `favicon.ico` 404 do servidor-dev.
- **Pendência (card 13, fora desta integração):** renomear um campo não muda a coluna da query. Um `field` cujo nome
  deixa de bater com a coluna do SQL fica nulo no fill, e o editor não avisa disso.

### Integração dos cards 17, 16 e 15 na branch ireportweb (leva E)

- **Ordem:** 17, 16 e 15, cada um com `git merge --no-ff` e o `iReportWeb.zip` regerado depois de cada merge e no fim.
- **Card 17:** entrou sem conflito.
- **Card 16:** conflitaram `principal.js` (lista de CSS: `query.css` e `sankhya.css`), `testes/navegador.mjs`
  (chamadas dos testes dos cards 16 e 17), `servidor-dev.mjs` e o README (comentário e texto dos dublês). Os dois lados
  ficaram: os dublês do backend do card 17 (dicionário filtrado e `metadados-query` que pede o `$P!{}`) e o dublê do
  Sankhya do card 16 (`dubles-sankhya.mjs`).
- **Card 15:** conflitaram `principal.js` (CSS e a criação de `arquivo`, `sankhya` e `abaPreview`), `navegador.mjs`,
  `servidor-dev.mjs` (o `compilar` e o `preview` fixos do card 15 entraram ao lado das funções do card 17) e o README
  (lista de ações do `index.jsp`). `ui/expressao.js` juntou sem conflito o gancho "Validar no servidor" do card 15 e a
  guarda do close atrasado do card 17; `layout.js`, `arquivo.js` e `avisos.js` também mesclaram sozinhos.
- **Ligações feitas agora** (commit próprio, cada uma com teste que falha sem ela, conferido por mutação):
  1. **Validação compartilhada sem chamada duplicada.** Compilar e preview carregam o arquivo no mesmo JR 4.0.0 da
     `validar-carga` e registram o resultado no lugar dela (`avisos.registrarDoServidor`). O `conferirAntesDeEnviar`
     do Salvar no Sankhya reaproveita um resultado sem erro de qualquer das três que ainda vale (sem edição depois) e
     só chama a `validar-carga` quando não há. As regras do cliente continuam rodando sempre. Teste no Chrome
     (`navegador-card15.mjs`): depois de compilar sem erro, o Salvar segue para o envio sem pedido ao `index.jsp`;
     com edição depois do compilar, volta a chamar a `validar-carga`.
  2. **Subrelatório do mesmo NURFE.** `documentos.buscarSubrelatorio(pai, nome)`: com o pai vindo do Sankhya, só o
     documento aberto do mesmo relatório; senão, o primeiro com o nome (como antes). Usado no preview e no compilar
     (`arquivosParaEnviar`, inclusive nos subs dos subs) e na navegação das abas, que antes podiam pegar um arquivo
     local ou de outro relatório com o mesmo nome; sem o do mesmo NURFE aberto, a navegação o abre do Sankhya (card 16) e o preview avisa que ele não está aberto. Teste de unidade em `aba-preview.test.mjs`.
- **Defeito achado no ponta a ponta (corrigido):** o WildFly do Sankhya decodifica a URL em ISO-8859-1
  (`url-charset` do `standalone.xml`), e o `getParameter` entregava "IntegraÃ§Ã£o" para o valor digitado no preview
  (`param.*`) e nos `padrao.*`/`valor.*` da `metadados-query`. O `parametrosComPrefixo` do `index.jsp` passou a ler a
  query string crua em UTF-8, independente da configuração do servidor. O pedido falso do `VerificadorJsp` imita o
  WildFly (valor da URL lido em ISO-8859-1 e query string crua em UTF-8), e o teste novo do preview com
  "Integração €" falha sem a correção.
- **Números:**
  - suíte do iReportWeb (`JAVA` e `IRW_JR_LIB` definidos): 264/264, sem ignorados;
  - Chrome: 574/574, três vezes seguidas;
  - `npm test` sem as variáveis: 258 passam, nenhuma falha e 52 ignorados (sonda e `index.jsp`);
  - prettier da raiz: só os `.md` de `docs/` que já não estavam formatados antes da leva.
- **Sankhya local** (12/12/2026, Oracle, roteiro `_ext/irw-leva-e/ponta-a-ponta.mjs` fora do repositório; WildFly não
  reiniciado; componente "iReportWeb" implantado pelos serviços do Construtor e autorizado pelo MailHog):
  - relatório de teste `IRW_TESTE_INTEGRACAO_E` criado com `IRW_TESTE_principal.jrxml` (query na `TGFCAB` e subreport
    no summary) e `IRW_TESTE_sub.jrxml` (contagem da `TGFCAB`), enviados pelo servlet;
  - Abrir do Sankhya: as duas abas com origem `sankhya#NURFE` e o principal ativo;
  - editor da query: a nova query com `TIPMOV` lida no Oracle ("4 colunas lidas"), diferença `TIPMOV · String`
    aplicada;
  - Compilar sem erro, com principal e sub enviados juntos; preview com o parâmetro "Integração da leva E: ação, € e
    acentos" gera o PDF de 1 página com as 10 notas e a linha do sub ("26 notas na TGFCAB");
  - Salvar no Sankhya logo depois: nenhum pedido ao `index.jsp` (a validação do compilar e do preview valeu), cópia
    de segurança baixada e "salvo no Sankhya";
  - fechar tudo e reabrir do Sankhya: o principal volta **idêntico** ao enviado (2731 bytes), com a query e o campo
    novos;
  - a primeira rodada completa mostrou o defeito do `url-charset` no título do PDF; a segunda, com a correção, saiu
    certa. Único erro de página: `ZUd`, do GWT do Sankhya;
  - telas: (telas internas, não publicadas);
  - **limpeza conferida na base:** `TSIRFE`/`TSIRFA` sem NURFE ≥ 169 nem nome `IRW%`;
    nenhum `TSIRFE` com `DHALTER` de hoje (nenhum relatório existente alterado); `TSIGDG`, `TSIGEL`, `TSIBIGDG` e
    `TSIGBI` sem componente de teste.
- **Pendências:**
  - falha intermitente: na primeira de oito rodadas da suíte inteira (Chrome junto com os testes da sonda), uma
    verificação do Chrome caiu (573/574), e a primeira rodada do `npm test` teve 1 falha. Nenhuma se repetiu nas outras
    sete rodadas, nas seis do Chrome sozinho nem nas duas do `npm test`; a saída daquelas rodadas não guardou o nome.
    Fica para observar no card 18;
  - a barra de ferramentas continua passando da janela (o ◐ fica fora em 1500 px): card 18.

### Integração final: cards 18 e 19 na branch ireportweb

- **Ordem:** 18 e 19, cada um com `git merge --no-ff` (conferido antes que a branch do card 19 tinha os commits da
  revisão, depois de `3115dd2`), e o `iReportWeb.zip` regerado depois de cada merge e no fim.
- **Card 18:** entrou sem conflito.
- **Card 19:** conflitaram só `testes/navegador.mjs` (import e chamada dos testes dos dois cards: ficaram os dois, o 18
  antes do 19) e o zip (regerado). Paleta (realce do destino do card 18 e itens novos do 19), `canvas.js` (réguas por
  tema e ícones de gráfico), `canvas.css`, `principal.js`, DESENHO e README mesclaram sozinhos; as seções dos dois
  cards foram conferidas inteiras.
- **Orçamento de tempo virtual do Chrome:** o card 19 tinha subido `TEMPO_VIRTUAL_MS` de 60 para 120 s porque as
  esperas do card 16 caíam em cerca de 1 de 6 rodadas. A causa real era o `close` atrasado dos diálogos (registro do
  card 18): o Cancelar anterior resolvia a confirmação nova como cancelada, nada era salvo, e as esperas de 20 s
  gastavam o orçamento. Com a correção do card 18, o aumento só escondia o defeito; o valor voltou a 60 s
  (`navegador.test.mjs`), abaixo do `TEMPO_LIMITE_MS` de 90 s.
- **Defeito achado na integração (corrigido, commit próprio):** o teste do card 15 "classe anônima tem mensagem
  própria" caía em cerca de 6 de 7 rodadas com o código integrado e passava nas branches dos cards. Não era o merge: o
  JDT do JR 4.0.0 devolve as classes da unidade em ordem variável. Com a classe interna por último, o avaliador recebe
  os bytes dela e a carga falha com `NoClassDefFoundError` "(wrong name: …$1)", o único caso tratado; com o avaliador
  por último, ele carrega e a avaliação falha com `NoClassDefFoundError` "…$1" dentro de uma
  `JRExpressionEvalException`, e a resposta era o genérico "Erro ao avaliar a expressão". O `index.jsp` passou a
  reconhecer as duas formas (`ehClasseInterna`, também na cadeia de causas da falha do fill). Sem a correção o teste
  existente cai na maioria das rodadas; com ela, 10 de 10 e todas as rodadas da suíte abaixo.
- **Prettier:** os três `.md` de `docs/` (DESENHO e as duas pesquisas, documentos internos, não publicados) foram formatados em commit próprio. Só
  espaçamento: colunas das tabelas alinhadas, linha em branco antes de listas, `*updater*` como `_updater_` e uma lista
  da revisão do card 7 que pulava do 7 para o 9 (o Markdown já a mostrava como 8). O conteúdo das tabelas não mudou.
- **Números (código final):**
  - suíte do iReportWeb (`JAVA` e `IRW_JR_LIB` definidos): 280/280, nenhum ignorado;
  - Chrome sozinho: **25 rodadas seguidas, uma de cada vez, todas 624/624**, com o orçamento de 60 s; também 624/624
    nas rodadas dentro da suíte inteira e do `npm test`;
  - `npm test` na raiz sem as variáveis: 271 passam, nenhuma falha e 55 ignorados (sonda e `index.jsp`);
  - prettier da raiz: limpo no que é do projeto (os avisos restantes eram de arquivos fora do projeto).
- **Sankhya local** (12/12/2026, Oracle, roteiro `_ext/irw-final/ponta-a-ponta.mjs` fora do repositório; WildFly não
  reiniciado; componente "iReportWeb" implantado com o zip final pelos serviços do Construtor e autorizado pelo
  MailHog; componentes de teste, uma rodada por ajuste do roteiro, todos removidos):
  - **relatório novo pela interface:** Novo A4 retrato pelo estado vazio; Query com
    `SELECT TIPMOV, COUNT(*) AS QTD FROM TGFCAB GROUP BY TIPMOV ORDER BY TIPMOV`, **Ler campos** no Oracle ("2 colunas
    lidas") e Aplicar (`TIPMOV` String, `QTD` BigDecimal); pela paleta (banda selecionada e Enter no item): texto fixo
    e imagem no título, dois campos de texto no detalhe, gráfico de pizza e código de barras no sumário (alturas e
    posições pelo painel); as quatro expressões pelo **ƒx**, escolhendo o campo na lista. No campo de `QTD`, o ƒx
    avisou "$F{QTD} é java.math.BigDecimal, mas a class escolhida é java.lang.String" e, com a class trocada no
    próprio diálogo, "Nenhum problema encontrado". **Compilar:** "compilou sem erro"; **Preview:** PDF de 1 página com
    as linhas por `TIPMOV`, a pizza e o código de barras;
  - **relatório do cadastro com subrelatório:** `IRW_TESTE_FINAL` (relatórios de teste, um por rodada) com
    `IRW_TESTE_FINAL.jrxml` (query na `TGFCAB` e `subreport` no summary) e `IRW_TESTE_FINAL_SUB.jrxml`, enviados pelo
    servlet; Abrir do Sankhya abriu os dois; edição (texto fixo novo pela paleta, com texto e posição pelo painel);
    preview com principal e sub enviados juntos, PDF de 1 página; Salvar no Sankhya com a cópia de segurança baixada
    e "salvo no Sankhya"; fechar tudo e reabrir: o principal volta **idêntico** ao enviado, com o texto novo e o sub
    aberto; no cadastro, o principal ganhou SEQUENCIA nova e o sub ficou como estava (o servlet troca o arquivo de
    mesmo nome, registro do card 16);
  - sem rolagem horizontal em 1600 e 1000 px; único erro de página: `ZUd`, do GWT do Sankhya;
  - telas: (telas internas, não publicadas);
  - **base conferida antes e depois:** `TSIRFE` sem relatório novo, nenhum `DHALTER` de hoje;
    `TSIRFA` 277 arquivos com a mesma soma de tamanhos (6 225 091 bytes) e a mesma assinatura de conteúdo (hash dos
    primeiros 2000 bytes de cada arquivo), nenhum arquivo de NURFE acima de 168; `TSIGDG`, `TSIGEL`, `TSIBIGDG` e
    `TSIGBI` sem componente de teste. Nenhum relatório existente foi alterado.

### iReportWeb 11: avisos, barra de status, salvar por origem e rascunho

- **Objetivo.** Tornar a compatibilidade visível e fazer o salvar seguro.
- **Arquivos:** `app/ui/{avisos,status,rascunho}.js` + css, e `app/ui/arquivo.js` (fluxo de salvar).
- **Escopo:**
  - faixa das conversões aplicadas na abertura, com desfazer;
  - regras com espera após mudança;
  - "Validar no servidor" (`validar-carga`) sob demanda e automático antes de enviar;
  - contagem na barra de status e gaveta de avisos, com clique selecionando o elemento;
  - semântica de Salvar e Baixar cópia por origem (2.4), com o ramo "Sankhya" chamando a função que o card 16 entrega;
  - rascunho em IndexedDB e recuperação;
  - herdado do card 5: XML malformado abre direto na aba XML, com o erro e o cursor na linha (2.5). Pede no contrato
    de documentos um documento só com o texto, sem `Document`, e o Designer desabilitado até corrigir;
  - herdado do card 5: o fluxo de salvar dispara `irw:aplicar-pendencias` antes de gravar, como o Baixar do card 5.
- **Aceite:**
  1. Abrir um arquivo do Studio 6 com `uuid`, `textAdjust` e `paragraph` aplica as conversões, lista-as e permite
     desfazer.
  2. O arquivo baixado passa na sonda.
  3. O rascunho sobrevive a recarregar o iframe e não grava nada em `localStorage`.
- **Testes:** smoke; as regras já estão cobertas pelo card 3.
- **Depende de:** 3, 4 e 6. **Leva C.**
- **Registro da implementação (desvios e acréscimos):**
  - **Arquivos:** `ui/avisos.js` + `avisos.css` (regras, contagem, gaveta, faixa das conversões, `validar-carga`) e
    `ui/rascunho.js`; `ui/arquivo.js` (salvar por origem). **Sem `status.js`:** a contagem é a única parte nova da
    barra de status e fica em `avisos.js`, que a põe no começo da barra (`layout.areas.status`). Mudanças pequenas em
    `nucleo/documentos.js` (contrato, abaixo), `ui/aba-xml.js` (malformado e `irw:ir-para-linha`), `ui/layout.js`
    (`areas.status` e `bloquearAbaCentral(nome, motivo)`), `ui/teclado.js` (opção `emTexto`) e `principal.js` (criação
    de avisos e rascunho e o Designer bloqueado com documento malformado). `canvas.js` não mudou.
  - **XML malformado (herdado do card 5), forma mínima no contrato (1.3):** `abrir({..., aceitarMalformado: true})`
    não lança `ErroDeXml`: devolve o documento com `doc: null` e `malformado: {texto, erro}`; `ErroDeAbertura` (JRXML 7,
    raiz errada, DOCTYPE) continua recusando. `corrigir(id, texto)` faz o parse e dá ao documento `Document`, histórico
    e conversões (primeiro passo), avisando `editar`; o documento fica `alterado` até salvar. No malformado, `editar` e
    `marcarSalvo` lançam e `desfazer`/`refazer` devolvem `null`. Todo documento tem `malformado` (`null` no normal).
    Só o `abrirArquivos` (botão, arrastar e o seletor do subrelatório) passa `aceitarMalformado`; quem chama `abrir`
    sem a opção continua recebendo a exceção. Na tela: o principal passa `null` ao canvas e ao inspector, bloqueia a
    aba Designer (`aria-disabled` com o motivo no `title`) e mostra a aba XML, que exibe o texto lido, o erro com linha
    e coluna e o cursor na linha. Aplicar chama `corrigir`; com erro, nada muda. Fechar o malformado sem edição não
    pergunta; baixar ou salvar avisa "corrija na aba XML" e não grava. A contagem mostra o erro do XML (✖ 1), e o
    clique nele leva à linha.
  - **Rascunho recuperado:** `abrir({..., rascunho: true})` (geração salva nula): o documento nasce alterado até
    salvar, mesmo desfazendo.
  - **Regras e contagem:** `verificarCompatibilidade` 300 ms depois de `editar`/`desfazer`/`refazer`, e na hora quando
    o documento atual troca (abrir, ativar, fechar), para a contagem não mostrar a do anterior. "✖ erros ⚠ avisos" num
    botão no começo da barra de status, com um `role="status"` dentro (não `aria-live` explícito: o teste antigo acha
    a gravação por `.barra-status [aria-live]`); o texto só muda quando a contagem muda. Erro do `validar-carga` entra
    na contagem enquanto vale para o conteúdo atual.
  - **Gaveta:** `position: fixed` sobre a área de trabalho, acima da barra de status (fora do grid da `.app`). Linhas
    na ordem erro, aviso e ajuste (as conversões da abertura que ainda valem, `dom.estaNoDocumento`), com severidade,
    regra, mensagem (com "Linha L, coluna C" quando há) e o elemento selecionável (o `textField`, e não a `font` ou o
    `reportElement` onde a regra apontou). Clique: com linha, aba XML com o cursor nela (evento `irw:ir-para-linha`,
    tratado pela aba XML); senão, aba Designer e `canvas.selecionar` do elemento gráfico, banda ou filho da raiz mais
    próximo.
  - **Faixa das conversões** acima do canvas: "N ajustes para o JR 4.0.0", **ver** (abre a gaveta), **desfazer**
    (`documentos.desfazer`; só aparece enquanto o documento não teve outra mudança, porque aí o passo do topo já não é
    o da abertura) e ×. Some quando as conversões saem do documento (desfeitas).
  - **Validar no servidor** (botão da gaveta): `servidor.validarCarga(nome, codificarJrxml(doc))`, assíncrono; a
    edição segue. O resultado guarda um contador de mudanças do documento: se ele mudou durante a chamada ou depois, a
    situação diz "o documento mudou depois; valide de novo" e os erros saem da contagem. Mensagens: 401 "Sessão do
    Sankhya expirada ou ausente"; 403 "a chamada não veio da tela do iReportWeb"; rede ou 404 (inclusive resposta que
    não é JSON) "Servidor do iReportWeb indisponível (modo de desenvolvimento ou fora do Sankhya)"; outro erro, a
    mensagem do servidor. Tudo por `textContent`.
  - **Salvar por origem (2.4):** Abrir, **Salvar** (Ctrl+S) e **Baixar cópia** (Ctrl+Shift+S; o botão manteve o
    `title` "Baixar o .jrxml do documento atual" dos testes antigos). Os dois disparam `irw:aplicar-pendencias` antes.
    Local: os dois baixam e chamam `marcarSalvo`. Sankhya: Salvar vira "Salvar no Sankhya" e chama
    `avisos.conferirAntesDeEnviar(documento)` (regras do cliente + `validar-carga`; erro de qualquer um, servidor
    inacessível ou resultado desatualizado recusam, com a gaveta aberta e o motivo); passando, hoje só avisa que o
    envio é do card 16. **Contrato para o card 16:** trocar esse aviso pelo envio, depois do `conferirAntesDeEnviar`.
    Baixar cópia de documento do Sankhya não marca salvo. Com erro do cliente, o download pede confirmação num
    `<dialog>` ("Baixar mesmo assim" / Cancelar em foco), criado no primeiro uso para o diálogo de fechar do card 12
    continuar sendo o primeiro `dialog.dialogo`. Sem erro, baixa na hora (dentro do clique).
  - **Atalhos:** Ctrl+S e Ctrl+Shift+S, que o Chrome deixa a página interceptar. Valem também no `textarea` da aba XML
    (opção nova `emTexto` do `teclado.js`): lá o padrão do navegador seria "salvar página". São consumidos mesmo sem
    documento. Ctrl+O fica de fora (não pedido neste card).
  - **Rascunho:** base `ireportweb`, store `rascunhos`, chave `sankhya:NURFE:SEQUENCIA` ou `local:<nome>` (dois
    locais com o mesmo nome dividem a chave; marcado com `ponytail:`). Grava `{chave, nome, origem, texto,
gravadoEm}` dos documentos alterados; documento que voltou ao salvo tem o rascunho apagado. Salvar e fechar apagam.
    Abrir sem alteração não mexe no rascunho guardado de mesmo nome. Na abertura do editor, uma faixa lista cada
    rascunho com **Recuperar rascunho** e Descartar. Falha de gravação: cota cheia (`QuotaExceededError`) ou IndexedDB
    bloqueado viram um aviso na tela, uma vez até uma gravação dar certo. `beforeunload` pergunta com documento
    alterado ou XML pendente.
    - **Desvio: 2 s depois da mudança, e não "a cada 30 s".** Medido no Chrome (Playwright, recarregamento real): a
      transação aberta no `pagehide` não chega ao disco, nem criada de forma síncrona no próprio evento. Com 30 s, as
      edições dos últimos 30 s antes de recarregar se perdiam. O temporizador só existe com documento sujo; a gravação
      também acontece quando a aba fica escondida, e o `pagehide` fica como tentativa a mais. Conferido: dois
      documentos editados, recarregar e a faixa oferece os dois.
  - **Testes** (`testes/navegador-card11.mjs`, chamado no fim do `navegador.mjs` para não disputar o arquivo com os
    cards 13 e 14; 40 verificações, 430 no total):
    - aceite 1: Studio 6 aberto pelo seletor (4 conversões, faixa, gaveta, desfazer volta ao lido e sem alteração,
      refazer sem o botão desfazer); aceite 2: os arquivos baixados pela interface vão para `<pre
id="arquivos-baixados">` e o `navegador.test.mjs` os passa na sonda (subteste, ignorado sem `JAVA`/`IRW_JR_LIB`);
      aceite 3: rascunho no IndexedDB depois do `pagehide`, nada em `localStorage`, e um `<iframe>` com o editor
      (outro carregamento, mesma origem) oferece e recupera o documento alterado;
    - contagem depois da espera, ordem e colunas da gaveta, `class-ausente-java` como erro, clique selecionando o
      elemento (também saindo da aba XML), contagem que só muda depois da espera;
    - confirmação do download com erro (Cancelar e "Baixar mesmo assim"), Ctrl+S local marcando salvo, Ctrl+S no
      texto da aba XML aplicando a pendência, pendência inválida sem download, atalhos consumidos sem documento;
      Sankhya: rótulo, recusa por erro do cliente, Baixar cópia sem marcar salvo e o caminho sem erro passando pela
      `validar-carga` do `servidor-dev`;
    - `validar-carga` com `fetch` simulado: pedido (ação, nome, POST, cabeçalho), erro com linha levando à aba XML,
      XSS na mensagem, desatualizado depois de editar, 401, 403, rede, 404 e 500, e edição durante a chamada;
    - malformado: raiz errada recusada, abertura na aba XML com erro, cursor na linha 4 e Designer bloqueado, nada
      baixado, Aplicar corrigindo, fechar sem pergunta;
    - rascunho apagado ao salvar e ao fechar, cota cheia (put trocado) com aviso, `beforeunload` com e sem alteração;
    - `documentos.test.mjs` (+2): malformado aberto, recusas no malformado, `corrigir` com erro e com conversão,
      eventos; rascunho nascendo alterado.
    - Conferido por mutação (cada uma derruba verificações): Ctrl+S sem `emTexto`, regras sem a espera, salvar sem
      apagar o rascunho, abrir sem `aceitarMalformado`, Baixar cópia do Sankhya marcando salvo, resultado do servidor
      nunca desatualizado e download com erro sem confirmação.
  - **Tempo virtual dos testes do Chrome:** `TEMPO_VIRTUAL_MS` de 20 s para 60 s. Esperas de IndexedDB não pausam o
    relógio virtual como o `fetch`: sem temporizador próximo, ele salta até o próximo pendente (os `revokeObjectURL`
    de 10 s de cada download) e o orçamento acabava no meio, sem resultado publicado. O teste espera o IndexedDB com um `fetch` atrás do outro (`comRelogioCurto`): rede pendente pausa o relógio virtual, e a espera não gasta tempo virtual (na revisão, o tique de 16 ms da primeira versão queimava o orçamento com a suíte inteira rodando junto). A suíte usa uns 10 s virtuais; a folga cobre a máquina carregada. Página
    que termina antes não espera o resto.
  - **Telas:** (telas internas, não publicadas).
  - **Pendências:** envio ao Sankhya (feito no card 16, pelo `conferirAntesDeEnviar`); dois documentos locais com o mesmo
    nome dividem a chave do rascunho (só o primeiro grava; ver a revisão abaixo); documento malformado não tem
    rascunho (só o texto lido, que continua no disco).
  - **Revisão do card 11** (corrigida em commits próprios; cada item tem verificação que cai sem a correção,
    conferido por mutação):
    1. **Rascunho de sessão anterior** (alta). Enquanto um rascunho espera resposta na faixa, a chave dele não é
       gravada nem apagada por esta sessão (`pendentes`). Cada chave tem dono nesta sessão (`donos`, chave → id do
       documento que gravou nela primeiro, ou que recuperou o rascunho): outro documento com a mesma chave não grava
       nem apaga, e salvar, fechar ou voltar ao estado salvo apagam só o rascunho do dono. Abrir não grava mais
       (antes, o documento com só as conversões da abertura, que nasce alterado, ia para a base); só editar,
       desfazer e refazer marcam o documento para gravar. Testes: no quadro (outra sessão, `testes/quadro-card11.html`,
       que expõe `documentos` ao teste), a chave oferecida e não respondida continua com o texto antigo depois de o
       quadro editar, gravar e fechar um documento com ela; Descartar apaga; `conv.jrxml` aberto com conversões não
       grava; `dup.jrxml` aberto duas vezes: o segundo não sobrescreve nem apaga, fechar o dono apaga.
    2. **Ctrl+S com edição não confirmada** (média-alta). Salvar e Baixar cópia tiram o foco do campo ativo antes de
       tudo (`blur()` síncrono): o painel de propriedades confirma no `change` e a edição no lugar no `blur`, antes de
       serializar. O foco volta ao campo se ele continuar na página. Testes: Ctrl+S com o X digitado no painel e com o
       editor no lugar aberto baixam o valor novo e marcam salvo sem nada pendente.
    3. **Validar no servidor** (média). Uma chamada por documento de cada vez (`emVoo`): o botão fica desabilitado e
       quem pede junto (o `conferirAntesDeEnviar` do Salvar no Sankhya) recebe a mesma promessa. Resposta de um
       conteúdo que mudou durante a chamada é descartada ("a resposta do servidor foi descartada; valide de novo"),
       sem erros na lista nem na contagem. Prazo de 30 s em `servidor.chamar` (registro do card 6).
       `conferirAntesDeEnviar` sempre resolve: falha inesperada vira recusa com aviso. Testes: dois cliques e uma
       edição durante a chamada (um pedido, botão desabilitado, resposta com erro descartada), Salvar no Sankhya
       durante a validação (o mesmo pedido, e o envio resolve), estouro do prazo com a mensagem própria
       (`servidor.test.mjs` também confere o `AbortSignal` e a mensagem).
    4. **Sessão expirada** (média). Página de login (HTML com 200/3xx ou redirecionada) é sessão ausente, com status
       401 (registro do card 6 alinhado). Testes: `servidor.test.mjs` (200 e 302) e a mensagem na gaveta igual à do 401.
    5. **Acessibilidade** (média). A contagem vai em palavras ("2 erros, 1 aviso") no `aria-label` do botão, e o texto
       visível fica `aria-hidden`. Uma região viva à parte (`role="status"`, fora do botão, só para leitor de tela)
       muda só quando a contagem muda, depois da espera das regras: três edições seguidas que não mudam a contagem não
       a tocam. Na gaveta, a severidade vai em texto para o leitor ("erro:"), sem `aria-label` em `span`. A faixa das
       conversões passou de `role="status"` (com botões dentro) a `role="region"` com `aria-label` próprio.
    6. **Baixos.** "Validar no servidor" aplica antes a pendência da aba XML (com erro, não valida). Rascunho com
       mais de 7 dias (`VALIDADE_DO_RASCUNHO_MS`) é apagado na abertura. A chave começa com o usuário da sessão do
       `index.jsp` (`u<CODUSU>:`; `sem-sessao` fora do Sankhya), e só os rascunhos do usuário são oferecidos. Não há
       identificador da base na `sessao`. **Limite:** o IndexedDB é da origem do ERP no navegador, e quem usa o
       mesmo perfil do navegador consegue ler os rascunhos pelas ferramentas do navegador; o prefixo só evita
       oferecê-los a outro usuário. `chaveDoRascunho` deixou de ser exportada. Testes: rascunho de 8 dias apagado e
       não oferecido, rascunho de `u9` mantido e não oferecido, chaves `u0:` (o `servidor-dev` responde `codUsu 0`),
       e o corpo da `validar-carga` com o texto pendente da aba XML.
    - **Testes:** 446 verificações no Chrome (eram 430).

### iReportWeb 12: abas de documento e navegação para subrelatórios

- **Objetivo.** Trabalhar o principal junto com os subs.
- **Arquivos:** `app/ui/abas-documento.js` + css. O contrato `documentos.js` vem do card 1.
- **Escopo:**
  - faixa de abas no lugar do seletor simples do card 2, com o nome e a origem;
  - fechar com confirmação;
  - duplo clique num subreport abre o irmão pelo `key` ou pela expressão;
  - aviso quando o sub não está aberto.
- **Aceite:**
  1. Desfazer numa aba não afeta as outras.
  2. `pedido_venda` abre `Itens` pelo subreport.
- **Testes:** unidade da associação de sub (em `documentos.test.mjs`) e smoke.
- **Depende de:** 4. **Leva C.**
- **Registro da implementação (desvios e acréscimos):**
  - **Arquivos:** `ui/abas-documento.js` + css (faixa de abas, fechar, navegação de subrelatório, estado por documento);
    `nucleo/documentos.js` ganhou `jrxmlDoSubrelatorio(subreport)` e `documentos.buscarPeloNome(nome)` (1.3);
    `ui/arquivo.js` perdeu o seletor simples do card 2, exporta `aplicarPendencias()` e devolve `abrirArquivos`
    (com os documentos abertos); `ui/layout.js` exporta `indiceDeDestino` e ganhou `abaCentral()` e
    `mostrarAbaCentral(nome)` (sem retorno; a troca não acontece se o painel que sai recusar, como no clique) e
    `areas.centro`; `ui/teclado.js` não dispara atalho com `<dialog>` modal aberto; em `principal.js`, a criação das abas,
    `abas.selecionou(no)` no `aoSelecionar` do canvas e o registro de `abas.restaurarAoTrocar`. O `canvas.js` não mudou:
    as abas usam `selecionar`/`selecionados` da API do card 4.
  - **Faixa:** `role="tablist"` com uma aba (`button role="tab"`) por documento, na ordem de `documentos.lista()`:
    nome, origem ("Sankhya #NURFE" ou "local") e ● quando `alterado` ou com XML pendente (`irw:pendencias`); o
    `aria-label` acrescenta ", alterado". O × é um `<span aria-hidden>` dentro da aba, com o clique tratado pela
    faixa: no tablist só há tabs, e pelo teclado Delete na aba fecha (`aria-keyshortcuts="Delete"`). Todas as abas têm
    `aria-controls="painel-documento"`, o centro (`layout.areas.centro`: abas Designer/XML e painéis), que é
    `role="tabpanel"` com `aria-labelledby` da aba atual; sem documento, deixa de ser tabpanel. Nome longo vira
    reticências, com o nome inteiro no `title`. O sub abre como aba no fim da faixa (é a ordem do contrato).
  - **Teclado:** tabindex móvel; setas, Home e End movem o foco e Enter/Espaço ativam (ativação manual, como as abas
    centrais; a faixa trata as teclas e impede o clique nativo do botão). **Ctrl+Tab e Ctrl+PageDown/PageUp não chegam à página no Chrome**, nem dentro do iframe; o atalho
    escolhido é **Alt+PageDown / Alt+PageUp** (próximo / anterior, em círculo), registrado em `teclado.js` sem
    `emCampo`. Não há atalho para fechar: Ctrl+W e Ctrl+F4 são do navegador. Tabela de 2.3 atualizada. Com o diálogo
    de fechar aberto, nenhum atalho do registro age por trás dele (Alt+PageDown, Ctrl+Z…): `teclado.js` confere
    `dialog:modal`.
  - **Fechar:** se o documento tem XML pendente, dispara `irw:aplicar-pendencias` antes (com erro, nada fecha e o erro
    fica na aba XML; para fechar mesmo assim, Descartar na aba XML). Documento `alterado` (inclusive pelas conversões
    da abertura ou pelo XML que acabou de ser aplicado) pede confirmação num `<dialog>` modal ("Fechar sem salvar" /
    "Cancelar", com Cancelar em foco; Esc cancela). Documento sem alteração fecha direto.
    - A resposta é lida no `submit` do formulário (síncrono, com `submitter.value`) e no `cancel` (Esc), não só no
      `close`: o Chrome entrega o `close` numa tarefa à parte, e com a máquina carregada (suíte inteira em paralelo,
      tempo virtual do headless) ele não chegou antes do fim da página. O `close` continua como Cancelar.
    - **Foco:** fechando pela faixa (× ou Delete), fechando ou não, o foco termina na aba atual. Ele vai a ela também
      antes de abrir o diálogo, porque o `<dialog>` devolve o foco ao elemento de antes depois de responder (no Esc,
      depois até do `cancel`).
  - **Estado por documento:** seleção e aba central (Designer/XML) são de cada documento; o histórico já era (card 1).
    O ouvinte das abas, registrado antes do que redesenha o canvas, guarda a seleção e a aba central de quem sai; o
    `restaurarAoTrocar`, registrado depois, devolve as de quem entra (documento novo: Designer e nada selecionado).
    Restaura só em `abrir`/`ativar`/`fechar`: na troca com XML pendente, a aba XML aplica no documento que sai (um
    `editar` dentro da troca), e restaurar nesse momento mudaria a aba central no meio do Aplicar. Nós guardados que
    saíram do documento (desfazer, Aplicar) são descartados na volta (`dom.estaNoDocumento`). A rolagem do canvas não
    é guardada.
  - **Subrelatório:** duplo clique no `subreport` (sem Alt; Alt+clique pega o frame) ou o botão "⤵ Subrelatório" da
    faixa, ativo com um subreport selecionado e com o arquivo no `title`. Não usa Enter/F2, que ficam com a edição no
    lugar.
    - **Nome do arquivo** (`jrxmlDoSubrelatorio`): só expressão literal `"X.jasper"` ou a convenção
      `$P{SUBREPORT_DIR} + "X.jasper"` → `X.jrxml`, sem pasta, aspas ou escape no nome; senão o `key` do
      `reportElement` (a convenção do Sankhya iguala `key` e nome, 1.5), exceto o automático do iReport
      (`subreport-1`, `element-3`, `subreport`, `element`); senão aviso com a expressão (por `textContent`). Dentro das
      aspas tudo é nome: espaço na ponta (`" Itens.jasper"`) não é aparado e a expressão não vale. Devolve também a
      `fonte`: com o nome vindo do key, o aviso diz que ele veio do key e pode estar errado. **A expressão nunca é
      executada.**
    - **Associação:** `buscarPeloNome`, sem diferenciar maiúsculas (arquivos vindos do Windows). Aberto: ativa a aba.
      Não aberto: aviso "Itens.jrxml não está aberto…" e o seletor de arquivo (`.jrxml`, um só), já que o navegador não
      lê a pasta; o escolhido abre pelo `arquivo.abrirArquivos` e, se o nome for outro, avisa ("Aberto X, mas o
      subreport aponta para Y"). Escolher um arquivo que já está aberto só ativa a aba dele ("Ativado X…" quando o nome
      difere). O subreport apontando para o próprio documento, pela expressão ou pelo arquivo escolhido, só avisa: o
      documento nunca vira pai de si mesmo.
    - **Voltar:** "⤴ Relatório pai" aparece quando o documento atual foi aberto por navegação e o pai continua aberto;
      volta ao pai com o subreport ainda selecionado. O pai é o de onde se navegou por último (o mesmo sub pode ter
      vários pais).
    - **Origem Sankhya (feito no card 16: o sub vem do mesmo relatório):** com o pai vindo de `TSIRFA`, o sub deveria vir do mesmo `NURFE`, e não do
      seletor de arquivo. Hoje sempre pede o arquivo.
  - **Testes:**
    - `documentos.test.mjs` (+3): nomes pela expressão (convenção, sem espaço, com espaço e acento, um caractere,
      arquivo com DTD); 12 expressões não literais (parâmetro, concatenação, outro parâmetro, pasta, caminho do
      Windows, `.jrxml`, aspas escapadas `"Itens\".jasper"`, espaço na ponta dentro das aspas, vazia) que caem no `key`
      (com `fonte: 'key'`) ou dão `null`; `key` inválido e automático; `pedido_venda` associando `Itens` aberto como
      `itens.JRXML` e `Itens_mat` não aberto.
    - Suíte do navegador (+30 verificações, 212 no total; revisão: estrutura do tablist e do tabpanel, tecla Enter,
      Delete fechando, Esc cancelando, foco na aba atual depois do diálogo, atalhos bloqueados com o diálogo aberto,
      escolher o próprio pai, escolher um já aberto com outro nome, arquivo com outro nome, expressão apontando para o
      próprio documento, expressão não literal sem key e com key automático, nome vindo do key; esperas por condição
      com prazo, sem tempo fixo): `pedido_venda` + `Itens` com nome e origem, alternar pela
      aba, editar um (● só nele) e desfazer sem afetar o outro (aceite 1), seleção e aba central de cada documento,
      Alt+PageDown/PageUp, setas/Home/End/Enter na faixa, fechar com XML pendente (aplica, pergunta, cancelar mantém,
      confirmar fecha e devolve a aba central do outro), duplo clique no subreport pedindo o arquivo pelo seletor e
      abrindo `Itens` em aba irmã (aceite 2), "Relatório pai" voltando com o subreport selecionado, sub já aberto só
      ativando, aviso de sub não aberto, fechar sem alteração sem pergunta e XSS no nome do arquivo e na expressão. Os
      testes do card 5 que usavam o seletor passaram a usar a aba (e confirmam o diálogo).
    - Conferido por mutação: sem `restaurarAoTrocar`, 5 verificações caem; sem o `irw:aplicar-pendencias` no fechar, 5;
      sem a recusa do próprio pai, 1; sem Enter na faixa, a ativação cai; sem o bloqueio do `dialog:modal`, 2; sem o
      foco na aba atual, 2 (só o foco antes do diálogo, 1).
    - Tela: (telas internas, não publicadas).

### iReportWeb 13: campos, parâmetros, variáveis, grupos e estilos

- **Objetivo.** Ter o cadastro dos dados do relatório.
- **Arquivos:** `app/nucleo/dados.js`, `app/ui/dados.js` + css, `testes/dados.test.mjs`.
- **Escopo:**
  - criar, editar e excluir campos, parâmetros, variáveis, grupos e estilos (com `conditionalStyle`);
  - parâmetros padrão Sankhya com um clique: `PDIR_MODELO`, `SUBREPORT_DIR`, `PK_<CAMPO>` e `P_*` com `nomeTabela`;
  - novo grupo cria `groupHeader` e `groupFooter`;
  - arrastar do inspector cria o text field pela `fabrica.campoDeTexto` (e o rótulo, se cair no `columnHeader`):
    ouvir o evento `irw:soltar-do-inspector` (`{no, contentor, x, y}`) que o card 9 dispara no `document`;
  - herdado do card 9: habilitar no menu de contexto do inspector o **Novo** (na categoria e nos itens dela),
    o **Renomear** e o **Excluir** de parâmetros, campos, variáveis, grupos e estilos (hoje com `aria-disabled` e
    "Disponível numa próxima versão", em `acoesDoMenu` de `ui/inspector.js`).
- **Aceite:**
  1. Nomes duplicados e nomes embutidos são recusados.
  2. Renomear um campo oferece atualizar as expressões.
  3. Excluir um item em uso avisa quantos usos existem.
  4. Novo, Renomear e Excluir pelo menu do inspector usam as mesmas regras dos itens 1 a 3, e cada um é um passo de
     desfazer.
  5. Soltar um campo, parâmetro ou variável do inspector numa banda cria o text field com a expressão e a `class`
     certas (e o rótulo no `columnHeader`).
- **Testes:** `dados.test.mjs` e smoke.
- **Depende de:** 8 e 9. **Leva D.**
- **Registro da implementação (desvios e acréscimos):**
  - **Arquivos:** `nucleo/dados.js`, `ui/dados.js` + `ui/dados.css`, `testes/dados.test.mjs`. Toques fora deles:
    `principal.js` (registro, CSS e a opção `dados` do inspector), `ui/inspector.js` (menu, Delete, categoria Grupos,
    estilos condicionais), `nucleo/propriedades-def.js` (editores das definições), `ui/propriedades.js` (só passa o nó,
    e não o documento, para as opções de grupo e de estilo), `nucleo/compatibilidade.js` (regra nova e reexportação
    das variáveis embutidas) e `fabrica.inserirComRecuo` exportada.
  - **Núcleo (`nucleo/dados.js`):** `validarNome(dataset, tipo, nome, proprio?)`, `nomeSugerido`, `criarDefinicao`,
    `criarEstiloCondicional`, `usosDaDefinicao`, `renomearDefinicao(no, nome, {atualizarUsos})`, `excluirDefinicao`,
    `validarClasse`, `referenciasInexistentes(doc)`, `TIPOS_DE_DEFINICAO` (a mesma lista do
    inspector), `TIPOS_COM_CLASSE`, `PREDEFINICOES_DE_PARAMETRO` e `CLASSES_SUGERIDAS`.
  - **Embutidos: fonte única em `dados.js`.** `PARAMETROS_EMBUTIDOS` (15 em todo dataset), mais
    `PARAMETROS_EMBUTIDOS_DO_RELATORIO` (`REPORT_VIRTUALIZER`, `IS_IGNORE_PAGINATION`), lidos no bytecode de
    `JRDesignDataset` 4.0.0 (`BUILT_IN_PARAMETERS` e `BUILT_IN_PARAMETERS_MAIN`); `VARIAVEIS_EMBUTIDAS_DO_RELATORIO`,
    `VARIAVEIS_EMBUTIDAS_DO_SUBDATASET` e `SUFIXO_DA_VARIAVEL_DO_GRUPO` passaram de `compatibilidade.js` para cá
    (o reexport em `compatibilidade.js` saiu na integração dos cards 11, 14 e 13). **`REPORT_CONTEXT` e `FILTER`, que estão na
    lista de `fragmento.js` (card 7), não existem no 4.0.0.** O card 14 unificou as listas em paralelo; a integração
    convergiu para esta (ver "Integração dos cards 11, 14 e 13").
  - **Regras de nome** (as do card 3, mais as do jar): identificador Java (letras e dígitos Unicode, `_` e `$`) em
    parâmetro, campo, variável e grupo; único por tipo no dataset (estilo, no relatório); sem colidir com os embutidos e
    com `<scriptlet>_SCRIPTLET`; o grupo recusa nome cujo `_COUNT` já existe. **Decisão:** estilo aceita espaço no meio
    (o iReport grava "Column header"), não nas pontas. A sonda confirma que o JR recusa o que o cadastro recusa
    (`REPORT_CONNECTION` declarado, variável `G_COUNT` com grupo `G`, campo repetido: "Duplicate declaration").
  - **Referências (correção da revisão, decisão de projeto):** o parser de expressões do JR 4.0.0 lê `$P{}`,
    `$P!{}`, `$F{}` e `$V{}` em qualquer ponto da expressão, inclusive dentro de literal de string, comentário e GString
    do Groovy (provado na sonda: "Parameter/Field/Variable not found"). Contar usos e renomear pegam **toda** ocorrência
    nas `*Expression` e na `queryString` do contexto, com o nome exato até a chave (`$F{VLR}` não pega `$F{VLRNOTA}`).
    Ficam intactos só textos que não são expressão (`<text>` do texto fixo, descrições, `property`); `$R{}` não muda. A
    primeira versão pulava literais e comentários, e o relatório deixava de compilar depois de renomear.
  - **Escopo (correção da revisão, provado na sonda):** o dataset de cada nó é o subDataset do `datasetRun` que
    alimenta o contexto: `jr:table`, `jr:list`, gráficos e o `<dataset>` do crosstab. No crosstab isso vale para
    `bucket`, `measure`, `incrementWhenExpression` e o `resetGroup`/`incrementGroup` do `<dataset>`, que o JR confere nos
    grupos do subDataset ("Unknown reset group 'GM' for chart dataset" com o grupo do relatório). As expressões do
    próprio `datasetRun`, o `reportElement` e os `crosstabParameter` valem no contexto de fora. Só as **células** do
    crosstab (`crosstabHeaderCell`, cabeçalhos e totais de linha e coluna, `crosstabCell`, `whenNoDataCell`) ficam
    fora (null), porque nelas `$V` e `$P` são do crosstab. Antes, o crosstab inteiro ficava fora.
  - **Atributos que apontam para a definição:** `style` (qualquer elemento, inclusive o estilo pai), `evaluationGroup`,
    `printWhenGroupChanges`, `resetGroup`, `incrementGroup`, `groupName`, `datasetParameter name` (parâmetro do
    subDataset), `sortField` (campo ou variável, pelo `type`) e `returnValue toVariable` (achado pela sonda: o
    `pedido_venda` não carregava com "Unknown variable TOTAL_PEDIDO"). Grupo: também `$V{<grupo>_COUNT}`.
  - **Regra nova `referencia-inexistente` (erro, em `compatibilidade.js`, lógica em `dados.js`):** cada
    `$P/$P!/$F/$V{N}` das expressões contra o declarado e o embutido do contexto (parâmetros do jar,
    `<scriptlet>_SCRIPTLET`, variáveis embutidas e `<grupo>_COUNT`), e os atributos acima. O grupo citado só conta quando
    o tipo pede grupo (`resetType`, `incrementType` ou `evaluationTime` igual a `Group`): fora disso o JR ignora o
    atributo (sonda). Ficam fora as células do crosstab e, se o relatório tem `<template>`, o `style` (estilos
    externos). Cada caso é recusado pelo JR 4.0.0 na sonda: no load (grupos, `toVariable`, `datasetParameter`), no
    compile (expressões, `sortField`, `groupName`) e, o `style`, só no fill ("Could not resolve style(s)"). Nenhuma
    ocorrência nas amostras nem nos casos.
  - **Criar:** parâmetro, campo e variável sempre com `class` (padrão `java.lang.String`); parâmetro com
    `isForPrompting="false"` só se pedido, `property nomeTabela` e `parameterDescription`. Grupo no relatório nasce com
    `groupHeader` e `groupFooter`, banda de 50 (limitada por `definirAlturaDaBanda`, `splitType="Stretch"` só com
    namespace); no subDataset, sem bandas. Estilo condicional: `conditionExpression` `Boolean.TRUE` e `<style/>`
    vazio (sem efeito até editar). Tudo pela `posicaoDeInsercao` e com o recuo do arquivo.
  - **Interface (`ui/dados.js`):** `criarCadastroDeDados({canvas, layout})` → `{novo(dono, tipo), renomear(no),
excluir(no)}`, cada um devolve uma Promise e grava num `canvas.editar` (um passo). Diálogo modal com o motivo da
    recusa na linha de erro (`role="alert"`, `aria-invalid` no campo), respondendo no submit e no `cancel` (Esc), sem
    esperar o `close`. Novo: nome sugerido (`campo1`...) e classe com sugestões; no parâmetro, botões dos padrões do
    Sankhya (`PDIR_MODELO` e `SUBREPORT_DIR` criam com um clique e ficam desabilitados se já declarados; `PK_<CAMPO>` e
    `P_<FILTRO>` preenchem prefixo, classe `BigDecimal` e "pedir ao usuário"), descrição e tabela. Renomear: caixa
    "Atualizar N usos" marcada. **Excluir: decisão** — sem uso (e grupo sem elementos nas bandas) exclui direto, como
    os elementos; com uso, avisa quantos e pede confirmação com o foco em Cancelar. Os usos ficam, e a regra
    `referencia-inexistente` os aponta.
  - **Inspector:** Novo na categoria e nos itens; Renomear nas definições do cadastro; Excluir (menu e Delete) numa
    definição vai para o cadastro. Estilos mostram os `conditionalStyle` como filhos ("se <condição>"), com Novo e
    Excluir, e o estilo ganha "Novo estilo condicional" (limite do card 9 resolvido). **Desvio:** a categoria Grupos
    aparece sempre, para o Novo do primeiro grupo (a árvore tem um item a mais). subDataset e scriptlet continuam pela
    aba XML. Depois do diálogo, o foco volta ao item da seleção na árvore.
  - **Soltar do inspector:** `fabrica.campoDeTexto(origem)` + `inserir` no ponto do `alvoDeSoltura`. **Interpretação**
    do "rótulo, se cair no columnHeader": como no iReport, solto numa banda do `detail`, cria também um `staticText`
    com o nome na primeira banda do `columnHeader` (se existir), no mesmo `x` e largura. Um passo, com o campo
    selecionado. Campo, parâmetro ou variável de um subDataset é recusado com aviso (numa banda do relatório o JR não o
    encontra).
  - **Painel (editores das definições):** grupo próprio por tipo, pelo esquema do documento (xsd × dtd): Parâmetro
    (classe, pedir ao usuário, descrição, valor padrão), Campo (classe, descrição), Variável (classe, cálculo, zerar
    em, grupo que zera, incrementar em, grupo que incrementa, expressão, valor inicial), Grupo (expressão, nova página e
    coluna, reiniciar número da página, repetir cabeçalho, altura mínima, e `footerPosition`/`keepTogether` só no
    XSD), Estilo (estilo pai, padrão do relatório e os atributos do esquema, sem bordas antigas e fonte de PDF) e
    Estilo condicional (condição e os atributos do `<style>` interno). Tipo novo `classe` (nome Java qualificado, com
    `[]`), com sugestões. As opções de grupo são as do dataset do nó (`opcoesDoDocumento(no, tipo)`); o estilo pai não
    oferece o próprio estilo nem os que herdam dele (sem ciclo). Expressões usam o campo de expressão do card 10; o ƒx
    é do card 14. O `name` continua fora: só pelo Renomear.
  - **Testes:** `dados.test.mjs` (11 + 2 de sonda): regras de nome; criar cada tipo no `pedido_venda` e na `etiqueta_produto` sem
    regra nova, na ordem e no recuo; usos e renomear com literais, comentários, texto fixo, `$R{}`, `$P!{}`,
    subDataset, `jr:list`, `datasetRun`, `sortField` e `returnValue`; escopo do crosstab e da `jr:table`; renomear sem
    atualizar; excluir; editores do painel em xsd e dtd; estilo pai sem ciclo; a regra nova (um caso por tipo, os
    embutidos, as condições de tipo, `<template>`, células do crosstab, e nada nas amostras e nos casos). **Sonda:**
    `pedido_venda` (Groovy) e `etiqueta_produto` (DTD) com um de cada criado, campos de texto das origens novas, renomeações com uso
    e um campo sem uso excluído carregam e compilam; `"$F{X}"` e `// $F{X}` renomeados compilam (sem atualizar, a regra
    aponta e o JR recusa); crosstab com tabela e a amostra `vendas_crosstab` renomeados compilam; os 15 casos da
    regra e as três recusas de nome são recusados; o `style` cai no fill. `propriedades.test.mjs`: o teste das
    definições passou a esperar o grupo do tipo. Chrome: 26 verificações novas (25 do card 13 e a criação do campo no
    arrastar do card 9: menu nas categorias, Novo com recusas e um passo, Esc, grupo com bandas, padrões do Sankhya,
    Renomear com e sem usos, Excluir direto e com aviso, estilo condicional no painel, editores do parâmetro, soltar no
    detail com o rótulo, soltar de subDataset recusado, grupo na `etiqueta_produto` sem namespace); as do card 9 foram ajustadas
    (Novo/Renomear/Excluir ativos no parâmetro, soltar cria o campo, árvore de desempenho com um item a mais). Telas:
    (telas internas, não publicadas).
  - **Pendências:** Renomear e Excluir de subDataset e scriptlet (pela aba XML); F2 para renomear na árvore; `$X{}` da
    query (cláusulas `IN`/`NOTIN` do JR) não entra na contagem nem na regra.

### iReportWeb 14: editor de expressões

- **Objetivo.** Ter um editor de expressões usável e com verificação para o nível 1.5.
- **Arquivos:** `app/ui/expressao.js` + css.
- **Escopo:**
  - diálogo com textarea monoespaçada;
  - listas de campos, parâmetros e variáveis, além de trechos comuns, inseridos no cursor;
  - verificação Java 1.5 do card 3 enquanto se digita;
  - escolha da `class`;
  - presets de `printWhenExpression`, como a zebra com `$V{REPORT_COUNT}`.
- **Aceite:**
  1. É usado por todas as propriedades do tipo expressão.
  2. Diamond e lambda são marcados.
  3. Confirmar grava o CDATA e vira um passo de desfazer.
- **Testes:** smoke.
- **Depende de:** 10. **Leva D.**
- **Contrato com o painel (fixado no card 10):** `criarPainelDePropriedades(hospedeiro, {editar, selecionar,
abrirEditorDeExpressao})`, em `principal.js`. O ƒx de cada propriedade do tipo expressão chama
  `abrirEditorDeExpressao({nos, propriedade, valor, gravar})`: `nos` é a seleção, `propriedade` a definição de
  `propriedades-def.js` (`id`, `rotulo`, `caminho`), `valor` o texto do campo e `gravar(texto)` confirma pelo mesmo
  caminho do campo (validação, um passo de desfazer, gravação em todos os nós). Enter, F2 e duplo clique num campo de
  texto no canvas hoje levam ao campo Expressão do painel (`propriedades.focarExpressao`); o card 14 pode trocar o
  `aoEditarExpressao` de `ligarEdicaoNoLugar` para abrir o editor.
- **Registro da implementação (desvios e acréscimos):**
  - **Arquivos:** `ui/expressao.js` + css (o diálogo) e, **a mais**, `nucleo/expressao.js` (dataset do contexto,
    trechos, presets e a verificação leve, sem DOM de tela, para o teste de unidade e a sonda), com
    `testes/expressao.test.mjs`. **Toques fora:** em `compatibilidade.js`, `sintaxePosteriorAoJava15(expressao)`,
    `datasetDoContexto(no)` (passou a começar no próprio nó e a montar o mapa de subDatasets sozinho), `ehRelatorioJava`
    e `VARIAVEIS_EMBUTIDAS_DO_SUBDATASET` exportados, para o editor e a regra `java-posterior-ao-1.5` usarem a mesma
    heurística; `principal.js` cria o editor, passa `abrirEditorDeExpressao` ao painel e liga o `aoEditarExpressao`.
  - **Contrato com o painel: desvio.** O editor grava pelo `editar` do canvas, e não pelo `gravar(texto)` do
    contrato: o `gravar` não cobre a `class`, e expressão e class mudadas juntas precisam ser um passo só. O painel
    passou a chamar `abrirEditorDeExpressao({nos, propriedade, valor})`. A gravação segue as regras do campo:
    `validarValor` e `gravarPropriedade` em cada nó (vazio remove o nó), nada muda se texto e class ficam iguais, e a
    falha (ex.: `connectionExpression` com `dataSourceExpression`) aparece no diálogo, que fica aberto.
  - **Enter, F2 e duplo clique num campo de texto** abrem o editor (como o duplo clique do iReport), e não mais o
    campo Expressão do painel: `propriedades.focarExpressao` saiu, e o teste do card 10 passou a conferir o editor.
    O `layout.abrirPainel` ficou sem uso na tela (é API do layout; não foi apagado).
  - **Diálogo:** `<dialog>` modal com `aria-labelledby`. Foco preso (Tab no último volta ao primeiro, Shift+Tab ao
    contrário: dentro do iframe do Sankhya o Tab sairia para a página de fora), Esc e Cancelar descartam, Ctrl+Enter e
    Aplicar gravam. Ao fechar, o foco volta a quem abriu; se a gravação redesenhou o painel, vai ao ƒx novo de mesmo
    id. Com o diálogo aberto, os atalhos do documento não agem (`teclado.js`, card 12).
  - **Lista "Inserir":** um `<select size>` nativo com `optgroup` Campos, Variáveis, Parâmetros (com o tipo curto no
    texto e o completo no `title`), "Imprimir quando" (só nas `printWhenExpression`) e Trechos. Duplo clique ou Enter
    insere no cursor e devolve o foco à expressão. Referência entra como `$F{X}`; trecho envolve o texto selecionado
    (cursor no fim) ou, sem seleção, fica com o cursor no lugar do argumento. Embutidas: os parâmetros de
    `PARAMETROS_EMBUTIDOS` (abaixo), as variáveis do card 3 e `<grupo>_COUNT`. Dataset do contexto: o mesmo da regra
    `class-ausente` (subDataset de `jr:table`/`jr:list`); com crosstab, subDataset inexistente ou seleção com nós
    de datasets diferentes, a lista fica só com os trechos e as referências não são conferidas.
  - **Trechos (Sankhya):** data `dd/MM/yyyy` e com hora, número `#,##0.00` em pt-BR, texto sem nulo, número sem nulo
    (`BigDecimal.ZERO`), data de hoje, página atual e `$P{SUBREPORT_DIR} + "Nome.jasper"`. Presets do "Imprimir
    quando": zebra pares e ímpares (`Boolean.valueOf($V{REPORT_COUNT}.intValue() % 2 == 0)`), só na primeira página e
    quando não for nulo. Tudo com `Boolean.valueOf` e nomes qualificados: vale em Java 1.5 e em Groovy.
  - **Verificação leve** (não bloqueia; lista com `aria-live`): aspas e `/*` sem fim, parênteses, colchetes e chaves
    trocados (fora de strings, também as triplas do Groovy, e comentários), `//` sem código depois dele,
    `$P/$F/$V{}` inexistente no dataset (o JR troca a referência até dentro de aspas, então todas contam), referência
    sozinha com class que não é o tipo dela nem um supertipo (`java.util.Date` para `Timestamp`, `Time` e
    `java.sql.Date`; `java.lang.Number` para os numéricos; `java.lang.Object` para qualquer um) e, em relatório
    Java, a heurística do nível 1.5. **Acréscimo à heurística do card 3** (vale também na regra): referência de método `::`, literal binário
    `0b` e número com `_`, além de diamond, lambda e try-with-resources. Cada um provado na sonda com a mensagem do
    ecj ("source level").
  - **Validar no servidor: gancho.** O backend do card 6 só carrega o XML (`validar-carga`); compilar é do card 15.
    O card 15 pode pôr um botão "Validar no servidor" no diálogo (`criarTela` em `ui/expressao.js`, ao lado de
    Aplicar) que compila o documento com a expressão do campo e mostra os erros na lista de verificação.
  - **Card 13 (integração):** as expressões das definições (`variableExpression`, `initialValueExpression`,
    `defaultValueExpression`, `groupExpression`) usam campo de texto simples no card 13. Para ligar o ƒx nelas, o
    card 13 chama `editorDeExpressao.abrir({nos: [definicao], propriedade: {id, rotulo, caminho, conteudo: true,
tipo: 'expressao'}, valor})`; a class da variável é atributo dela (`@class`), não `<caminho>@class`, então fica
    fora do diálogo até a integração decidir.
  - **Testes:** `expressao.test.mjs` (dataset do contexto com embutidas, subDataset da tabela e crosstab; trechos e
    cursor; verificação leve; mesma heurística da regra do card 3; e a **sonda**: todos os trechos, presets e
    referências declaradas e embutidas, gravados como o editor grava, compilam em Java e em Groovy sem aviso da
    verificação, e as 5 construções acusadas são recusadas na compilação pelo motivo de nível do ecj). Chrome:
    verificações novas do ƒx, lista, inserção, trechos, avisos, class, Ctrl+Enter num passo e desfazer, Esc, Cancelar,
    foco preso, atalhos bloqueados, seleção múltipla, Enter no canvas, preset de zebra na banda e XSS (nome de campo e
    expressão com HTML ficam texto). O teste do F2 do card 10 passou a conferir o editor, e o seletor do diálogo de
    fechar ganhou o `aria-labelledby` (`dialog.dialogo` pegava o diálogo novo). Mutação conferida: sem a volta do foco
    por id e sem o foco preso, 2 verificações caem. Smoke com mouse e teclado reais (Playwright): duplo clique, trecho,
    diamond marcado, Ctrl+Enter, Ctrl+Z, F2 + Esc, ƒx + Aplicar com o foco de volta no ƒx, Tab preso; sem erro de
    console. Tela: (telas internas, não publicadas).
  - **Revisão do card 14:**
    1. **Parâmetros embutidos numa lista só:** `PARAMETROS_EMBUTIDOS` (nome e class) em `compatibilidade.js`, usada
       por `fragmento.js` (que tinha 19 nomes) e por `nucleo/expressao.js` (que tinha 8). Lida no bytecode de
       `JRDesignDataset` do jar do servidor: 15 em todo dataset (`BUILT_IN_PARAMETERS`, com `JASPER_REPORT`,
       `REPORT_FORMAT_FACTORY`, `REPORT_CLASS_LOADER`, `REPORT_URL_HANDLER_FACTORY`, `REPORT_FILE_RESOLVER`,
       `REPORT_TEMPLATES` e `SORT_FIELDS` a mais) e `REPORT_VIRTUALIZER` e `IS_IGNORE_PAGINATION` só no principal
       (`BUILT_IN_PARAMETERS_MAIN`, `soNoPrincipal`). O executor SQL não acrescenta nenhum (`getBuiltinParameters`
       devolve null). **`FILTER` e `REPORT_CONTEXT` não existem no 4.0.0** e saíram do `fragmento.js`: colar uma
       expressão com eles agora avisa a referência ausente. Sonda: os 17 compilam no principal e os 15 no subDataset;
       `REPORT_VIRTUALIZER` e `IS_IGNORE_PAGINATION` no subDataset, e `FILTER` e `REPORT_CONTEXT` no principal, são
       recusados com "Parameter not found".
    2. **Supertipo na class:** não avisa (lista acima). Sonda: `Timestamp` com `java.util.Date`, `BigDecimal` e
       `$V{REPORT_COUNT}` com `java.lang.Number` compilam em Java e em Groovy.
    3. **`//` no fim:** a sonda mostrou que o JR 4.0.0 **apara** o texto da expressão antes de gerar
       `value = (Classe)(<expressão>);` numa linha: `"a" // x` e também `"a" // x\n` são recusados, em Java e em
       Groovy; `"a" // x\n+ "b"` compila. O aviso sai quando depois do `//` só há espaço e quebras de linha.
    4. Seleção múltipla com class divergente: não há class para conferir, e a referência sozinha não é mais comparada
       com a class padrão.
    5. Texto apagado com a class trocada: a class só é gravada em nó que continua com a expressão (antes, recriava
       `<textFieldExpression class="X"/>` vazio).
    6. `{erro}` de `validarValor` (propriedade obrigatória, como as do card 13 podem ser) aparece no diálogo, que
       fica aberto e não grava, como no painel.
    7. Limpeza e volta do foco também no evento `close` (qualquer fechamento); Aplicar, Cancelar e Esc continuam
       limpando na hora, sem esperar o `close`, que o Chrome entrega numa tarefa à parte.
    8. Menores: aspas triplas do Groovy (`"""`/`'''`) atravessam linhas sem falso "sem fechamento"; seleção com nós
       de datasets diferentes não usa as definições do primeiro (dava falso "não existe"); referência montada uma vez
       na opção da lista.
       Testes novos: unidade (lista exata dos embutidos por dataset, supertipos, `//` no fim e no meio, aspas triplas),
       sonda (`parâmetros embutidos por dataset e comentário // na última linha`, e os casos de supertipo e de `//` no
       meio no relatório com tudo o que o editor insere) e Chrome (itens 4 a 7 e datasets diferentes, por uma segunda
       instância do editor para o 6 e o 7). Mutação conferida: desfeitas as correções 4 a 7, as 4 verificações caem.
  - **Números (depois da revisão):** suíte do iReportWeb 198/198, sem ignorados (sonda JR 4.0.0 e `index.jsp` com
    JDK 8), duas vezes seguidas. Chrome 424/424 três vezes seguidas. `npm test`: 212 passam, nenhuma falha e 32
    ignorados (sem `JAVA`/`IRW_JR_LIB`). Com a suíte inteira em paralelo, o `close` do diálogo chegou tarde uma vez
    (verificação do item 7): a espera dele ganhou prazo de 10 s (`PRAZO_DO_CLOSE_MS`).

### iReportWeb 15: compilar e preview no servidor

- **Objetivo.** Validar no motor real e ver o PDF com dados reais.
- **Arquivos:** `index/index.jsp`, `app/ui/aba-preview.js` + css, `ferramentas/testar-index-jsp.mjs`.
- **Escopo:**
  - ações `compilar` e `preview` com todos os limites de 1.6: thread dedicada, cancelamento, `Thread.stop` como
    último recurso, vaga liberada só no término, 409 e 503, linhas, páginas, `readOnly`/rollback, pasta temporária,
    `SUBREPORT_DIR` e `PDIR_MODELO`;
  - formulário dos parâmetros `isForPrompting`;
  - PDF num `<iframe>` por `blob:`;
  - erros de compilação ligados ao elemento.
- **Aceite:**
  1. `pedido_venda` + `Itens` gera o PDF no Sankhya local.
  2. `Thread.sleep(60000)` numa expressão é cancelado em 30 s.
  3. Um laço infinito numa expressão termina por `Thread.stop` em até 40 s e é auditado.
  4. Um segundo preview do mesmo usuário durante o primeiro recebe 409.
  5. 10 mil linhas param em 500 linhas e 50 páginas.
  6. Uma query `DELETE` é recusada antes de compilar.
  7. Um usuário sem permissão recebe 403.
- **Testes:** `testar-index-jsp.mjs` (compilação do JSP, verificador da `queryString`, controle de vagas com dublê
  de tarefa) e roteiro manual.
- **Depende de:** 6 e 11. **Leva D.**
- **Registro da implementação (desvios e acréscimos):**
  - **Arquivos:** `index/index.jsp` (ações `compilar` e `preview`), `app/ui/aba-preview.js` + css, `app/ui/servidor.js`
    (`compilar`, `preview`, `empacotarArquivos`). **Toques fora:** `avisos.js` (`registrarDoServidor`: o resultado do
    compilar/preview ocupa o lugar do da `validar-carga` na gaveta, com regra `compilar`/`preview`), `layout.js` (aba
    Preview habilitada, `areas.preview`), `expressao.js` + css (gancho do card 14), `paleta.js` (uma linha: indisponível
    na aba Preview), `principal.js` (registro), `servidor-dev.mjs` (dublês), `ferramentas/sonda/VerificadorJsp.java`
    (banco falso por JNDI e dublês de trabalho). O `testar-index-jsp.mjs` não mudou: o molde recebe o bloco novo sozinho.
  - **Protocolo:** POST `text/plain` com um ou mais arquivos, cada um como `<nome>\n<tamanho em bytes>\n<bytes>`, o
    principal primeiro; o nome (sem `.jrxml`) vira `<nome>.jasper` na pasta temporária, por isso só letras, números,
    espaço, `_`, `.` e `-`, sem `..` nem repetição (senão 400); até 30 arquivos dentro dos 5 MB. Os parâmetros
    digitados vão na URL como `param.<NOME>`. Resposta: `{erros: [...]}` (vazio = compilou) ou, no preview que deu
    certo, o PDF (`application/pdf`, número de páginas no cabeçalho `X-iReportWeb-Paginas`). Cada erro traz `arquivo`,
    `mensagem`, `linha`/`coluna` no XML (carga) ou `expressao` (texto), `linhaDaExpressao`/`colunaDaExpressao` e `nome`
    (origem do `JRVerifier`). Recusa de SQL, prazo, limite de páginas, sem páginas, parâmetro inválido, subrelatório ou
    imagem ausente: HTTP 200 com `sucesso:false` (como as recusas do card 6).
  - **Compilar:** cada arquivo passa pela mesma barreira da `validar-carga` (lista branca do prólogo, carregador sem
    rede) e é compilado pelo compilador do ERP por linguagem (`JRJdtCompiler`, ou `JRGroovyCompiler`), em subclasses que
    guardam as unidades compiladas. O erro volta à expressão: no JDT, pela linha gerada achada no código da unidade e
    pelo mapa de linhas do gerador (com a coluna quando o trecho aparece igual na linha gerada, ou seja, sem
    `$F/$P/$V`, que o JR troca por chamadas); no Groovy, que não tem mapa de linhas, pelo `if (id == N)` logo acima,
    com o id do coletor da compilação (`JRSourceCompileTask.getExpressionId`, e não o `JRExpression.getId()`, que é um
    contador global da JVM). O JDT repete cada problema nos três métodos de avaliação: sai um só. A subclasse do Groovy
    devolve `JRGroovyCompiler` em `getCompilerClass()`: o relatório guarda essa classe e o fill a instancia.
  - **Preview:** carga → valores digitados convertidos pela class do parâmetro (número com ponto ou vírgula, data
    `yyyy-MM-dd`, data e hora do `datetime-local`) → **somente SELECT em toda query** (principal, subs e subDatasets),
    com as regras do card 6 por dialeto, **antes de compilar** → compilação (subs em `<pasta>/<nome>.jasper`) → fill com
    a conexão do pool em `readOnly`, sem autocommit, rollback e estado do pool de volta → PDF. `REPORT_MAX_COUNT` 500,
    governor de 50 páginas (propriedades no desenho do principal, sobrepondo as do arquivo), `JRSwapFileVirtualizer`
    na pasta, `REPORT_LOCALE` pt-BR, `SUBREPORT_DIR` e `PDIR_MODELO` (só com `dir.modelos`, como o ERP). `$P!{X}` entra
    na checagem com o valor digitado ou o literal padrão; sem nenhum dos dois (padrão calculado, parâmetro de sub)
    fica vazio: limite registrado, coerente com "as checagens de SQL são barreira contra erro" (1.6).
  - **SQL Server:** o fill **executa a query de verdade** em qualquer dialeto, então a regra "somente SELECT" com a lista
    do card 6 (inclusive as palavras de lote do SQL Server: `SET`, `EXEC`, `WAITFOR`...) vale antes, como no Oracle. Não
    há o problema do FMTONLY da `metadados-query` (aqui não há describe): o preview fica ligado nos dois dialetos.
    Testado com o banco falso como "Microsoft SQL Server"; sem base SQL Server real.
  - **Limites:** `executarComLimites` reserva a vaga (409 com o mesmo usuário, 503 com 2 no servidor), roda o trabalho
    numa thread daemon `iReportWeb-<ação>-<CODUSU>` e espera 30 s; depois chama `cancelFill()` do `JRBaseFiller` (que
    cancela também a query em curso) e `interrupt()`; 10 s depois, `Thread.stop()` com aviso na auditoria; uma thread
    que nem assim termina fica com a vaga ("preso", até o reinício). A vaga sai só no `finally` da própria thread.
    **Desvio:** o fill usa `JRFiller.createFiller` + `fill` na thread dedicada, e não `AsynchronousFillHandle`, que
    criaria uma segunda thread; o cancelamento é o mesmo `cancelFill`. **Acréscimo:** `compilar` passa pelos mesmos
    limites, porque o Groovy pode executar código já na compilação. Auditoria do fim: `CODUSU=... <ação> fim nome=...
duracao=...ms resultado=concluido|cancelado|parado-por-Thread.stop|preso-depois-do-Thread.stop|recusado http=...`.
    As vagas são estado estático da classe do JSP: um segundo componente implantado tem as suas.
  - **Erros do fill:** limite de páginas, expressão que falhou (com o texto, ligada ao elemento, e a classe e a primeira
    linha da causa), erro `ORA-` (primeira linha), subrelatório ou imagem ausente (só o nome do arquivo, sem a pasta do
    servidor) e classe anônima voltam ao cliente; o resto, só com o código de correlação.
  - **Achado no Sankhya local:** classe anônima numa expressão compila no JDT, mas o JR 4.0.0 carrega só a classe do
    avaliador e o fill falha com `NoClassDefFoundError (wrong name: <avaliador>$N)`. O preview responde com mensagem
    própria. Por isso os aceites 2 e 3 usam `"" + Thread.sleep(60000)` num relatório Groovy (sem checked exception) e
    um regex com backtracking exponencial (`"aaaa…!".matches("(a+)+b")`), que não olha o interrupt.
  - **Tela:** grupo "Servidor" na barra (Compilar, que abre a gaveta com o resultado; Preview, que abre a aba e, sem
    parâmetro a pedir, já gera). Aba Preview: campos dos parâmetros `isForPrompting` e `PK_`/`P_` (menos
    `SUBREPORT_DIR`, `PDIR_MODELO` e `REPORT_CONNECTION`), com o padrão como dica (vazio = `defaultValueExpression`),
    `datetime-local`/`date` nas datas e lista nos `Boolean`; nota "Preview aproximado..."; PDF num `<iframe>` por
    `blob:`, que só entra na página com um PDF (sem janela nova; o visualizador do Chrome funciona com a CSP do JSP).
    Subrelatórios referenciados (pela expressão ou key, como no card 12) e abertos no editor vão juntos; os não abertos
    viram aviso. Erros na gaveta com o nó achado pela expressão (k-ésima ocorrência do mesmo texto) ou pelo nome; erro
    de subrelatório entra com o nome do arquivo. Resposta marcada como desatualizada se o documento mudou durante ela.
  - **Gancho do card 14:** botão "Validar no servidor" no editor de expressões, que compila uma **cópia** do documento
    com a expressão e a class do diálogo (pelo caminho de índices dos nós), lista os erros desta expressão com a
    posição e conta os outros. Não grava nada.
  - **Testes:** `index-jsp.test.mjs` (403 sem permissão, 503 com o interruptor e `podeExecutar` falso, corpo mal formado
    400, JDT e Groovy com linha e coluna, `JRVerifier`, DML recusado antes de compilar e sem preparar a query no
    Oracle, no SQL Server, em sub, em subDataset e por `$P!{}` digitado, PDF com a conexão em somente leitura e o estado
    de volta e o sub em `SUBREPORT_DIR`, sub ausente sem a pasta do servidor, parâmetro inválido, 10 mil linhas paradas
    em 500 e em 50 páginas, erro de expressão no fill e classe anônima, **sonda** com `pedido_venda` + `Itens`
    (Groovy, dois subs e logo em `PDIR_MODELO`) preenchidos com o banco falso, e os limites com dublês de trabalho:
    409, 503, vaga só no término, cancelamento do `sleep(60000)` e `Thread.stop` auditado), `aba-preview.test.mjs`
    (parâmetros pedidos, subs abertos e ausentes, nó do erro, mensagens, corpo, PDF e prazo de 60 s do cliente) e
    `navegador-card15.mjs` no Chrome (formulário, pedido com o sub e os parâmetros, PDF no iframe, gaveta com o clique
    que seleciona, 409, paleta indisponível e o "Validar no servidor"). O teste antigo "aba indisponível (Preview)"
    passou a conferir que a aba Preview ativa o painel dela.
  - **Ponta a ponta no Sankhya local** (12/12/2026, Oracle, roteiro `_ext/irw-card15/ponta-a-ponta.mjs` fora do
    repositório, componentes de teste, removidos): `sessao` do SUP com `podeExecutar`; `pedido_venda` + `Itens` compilam;
    erro de compilação ligado à expressão e selecionado pelo clique; relatório simples sobre a TGFCAB gera o PDF de
    10 linhas (1 página) com o parâmetro digitado (aceite 1: a base local não tem as tabelas da query do
    `pedido_venda`, e o preview dele responde "ORA-00942"); `Thread.sleep(60000)` cancelado em 30 s (aceite 2); laço do regex parado por
    `Thread.stop` em 40 s, com o aviso e o fim auditados no `server.log` (aceite 3), e o preview seguinte gera; segundo
    preview durante o primeiro recebe 409 (aceite 4); 10 mil linhas (`CONNECT BY`) param em 500 (12 páginas) e, uma por
    página, em 50 (aceite 5); `DELETE` recusado antes de compilar (aceite 6); classe anônima com a mensagem própria. O
    aceite 7 (403) está nos testes com o falso (a base local não tem usuário sem a permissão). Telas:
    (telas internas, não publicadas). **Base conferida limpa** (`TSIGDG`, `TSIDSG`, `TSIGEL`,
    `TSIBIGDG` e `TSIGBI` sem componentes de teste; nenhum componente de teste). Único erro de página: `ZUd`, do GWT do
    Sankhya.
  - **Pendências:** aceite 7 com um segundo usuário real (o mesmo bloqueio do aceite 5 do card 6); SQL Server real;
    os subDatasets (`jr:table`, gráfico, crosstab) ficam sem `REPORT_MAX_COUNT` (revisão, item 2; resolvido no card 19); as classes
    geradas a cada compilação ficam no Metaspace (risco já registrado na pesquisa de compatibilidade, documento interno, não publicado).
  - **Revisão de segurança do card 15** (commits próprios; cada item com teste que falha sem a correção, conferido por
    mutação):
    1. **Thread.stop e conexão suja (médio).** O `Trabalho` tem a flag `paradoPorStop`, marcada pela thread da
       requisição antes do `Thread.stop`; o `Preview` também a marca ao ver o `ThreadDeath`. Com ela, o `finally` da
       thread dedicada não faz rollback nem restaura o estado (o stop pode ter chegado no meio de uma chamada do
       driver) e chama `Connection.abort` antes do close da casca, com aviso na auditoria. O `WrappedConnection` do
       IronJacamar 1.4.27 do WildFly repassa o abort à conexão física do ojdbc (lido no bytecode); a conexão abortada sai
       do pool na validação em segundo plano do `MGEDS` (`background-validation` a cada 10 s, `mge-ds.xml`) ou no próximo
       uso (`OracleExceptionSorter`). Se o driver não tiver abort (`SQLFeatureNotSupportedException`,
       `AbstractMethodError` ou outra falha), fica só o close, registrado. O caso "preso" retém a conexão (1.6).
       **No Sankhya local** (componentes de teste, removidos): o primeiro abort falhou com `UndeclaredThrowableException`
       ("Socket read interrupted" do ojdbc), porque a thread ainda tinha o interrupt do cancelamento; o descarte agora
       o limpa antes. Com isso o log mostra "abortada" e o IronJacamar destrói a conexão gerenciada na hora (`IJ000305`,
       estado `DESTROYED`); os três previews seguintes geram normalmente. A falha da thread depois do cancelamento
       (que antes era descartada em silêncio) vai ao log com código. O banco falso do verificador reproduz o ojdbc
       (abort com interrupt marcado falha).
    2. **Paginação e linhas (médio).** `IS_IGNORE_PAGINATION=false` vai nos parâmetros do fill: sem paginação o
       relatório vira uma página só e o governor não contaria nada. `REPORT_MAX_COUNT` também em **cada subrelatório**:
       o JSP põe no elemento `<subreport>` (pelo `JRElementsVisitor`, inclusive dentro de frames) um
       `subreportParameter` `REPORT_MAX_COUNT` = 500, que vale sobre o do usuário e sobre o mapa de parâmetros (o JR não
       repassa o do principal e não avalia padrão de parâmetro embutido). **Avaliado e não feito:** subDatasets de
       `jr:table`, gráfico e crosstab (o `datasetRun` aceita parâmetro, mas cada componente tem o seu caminho): a tabela
       vira páginas e cai no governor; gráfico e crosstab agregam em memória e ficam com o prazo de 30 s (**feito no
       card 19**, revisão, item 3). Heap: o
       `JRSwapFileVirtualizer` (10 páginas em memória) vale para o relatório inteiro, subrelatórios incluídos; o PDF de
       até 50 páginas é montado em memória.
    3. **`$P!{}` em branco (baixo-médio).** A checagem de SQL usa os mesmos valores que o fill recebe: os digitados já
       convertidos (sem os em branco e os reservados), como texto; sem valor, o literal padrão. Antes, `param.F=` em
       branco entrava vazio na checagem, e o fill usava o padrão (`" DELETE FROM TGFCAB"` passava no SQL Server).
    4. **Vaga sem thread.** Se a criação ou o `start()` da thread falhar, a vaga é liberada ali (não há `finally` da
       thread que a libere), com auditoria e 500 com código.
    5. **Auditoria.** As recusas do portão (403 sem permissão, 503 do interruptor) e a requisição interrompida durante a
       espera (o trabalho é cancelado; a vaga sai quando a thread termina) entram na auditoria do fim.
    6. **Nomes.** O principal não vira arquivo e aceita também `(`, `)` e `,` (o log o limpa). O subrelatório vira
       `<nome>.jasper`: continua no conjunto seguro e recusa nome de dispositivo do Windows (`CON`, `PRN`, `AUX`, `NUL`,
       `COM1`–`COM9`, `LPT1`–`LPT9`, com ou sem extensão: `CON.jasper` abriria o console). A recusa diz qual nome. O
       cliente deixa de fora, com aviso, o sub aberto cujo nome o servidor não aceitaria (antes derrubava o pedido
       inteiro com 400).
    7. `Content-Disposition: inline; filename="preview.pdf"` no PDF.
    8. **Mensagem do compilador fora do formato do JDT/Groovy:** vai ao cliente só com o código de correlação, e o
       detalhe vai ao log (como no card 6). A do closure do Groovy ("Too many groovy classes were generated"), que fala
       só do relatório, vai como está. Reconfirmados no Sankhya local também os itens 2 (relatório com
       `isIgnorePagination="true"` e 10 mil linhas para em 50 páginas; sub com 10 mil linhas sai em 14 páginas, 500 linhas)
       e 3 (`$P!{F}` em branco com padrão `" DELETE FROM TGFCAB"` recusado). **Nits:** a mensagem de prazo diz "A compilação passou de 30 s e foi cancelada"
       no compilar; o banco falso do verificador aceita `/*linhas=N*/` na query, para principal e sub com quantidades
       diferentes.

### iReportWeb 16: relatórios cadastrados no Sankhya (TSIRFA)

- **Objetivo.** Abrir e salvar direto nos Relatórios Formatados (D3).
- **Arquivos:** `app/ui/sankhya.js` + css.
- **Escopo:**
  1. **Primeiro a sonda de 1.6**: leitura, serviço de gravação, resourceID, base64 com acento, comentários e linhas
     em branco.
  2. Listar `Relatorio` (busca por descrição ou NURFE).
  3. Abrir todos os `ArquivoRelatorio` do NURFE em abas com origem Sankhya.
  4. "Salvar no Sankhya" (2.4), com cópia de segurança e bloqueio por erro.
  5. Se a sonda confirmar que comentários quebram o cadastro, removê-los só no envio (D4).
- **Aceite:**
  1. É possível ida e volta com um relatório do Sankhya local, com acento preservado.
  2. Um usuário sem permissão recebe o erro do ERP, legível.
  3. O envio fica bloqueado com erro do cliente ou da `validar-carga`.
  4. A cópia de segurança é baixada antes de cada envio.
- **Testes:** unidade da montagem e leitura do pacote do `service.sbr` (com dublê) e roteiro manual.
- **Depende de:** 11 e 12. **Leva D.**
- **Registro da implementação (desvios e acréscimos):**
  - **Arquivos:** `ui/sankhya-servico.js` (chamadas ao ERP, sem DOM: testável no Node) e `ui/sankhya.js` + `sankhya.css`
    (diálogo, envio e subrelatório). Mudanças pequenas: `ui/arquivo.js` (exporta `baixarBytes`; o ramo Sankhya do
    Salvar chama `enviarAoSankhya` no lugar do aviso do card 11), `ui/abas-documento.js` (sub do mesmo relatório),
    `principal.js` (criação e CSS), `ferramentas/servidor-dev.mjs` (liga o dublê `ferramentas/dubles-sankhya.mjs`).
  - **Sonda** (Sankhya local 4.36b232, relatório de teste `IRW_TESTE_SONDA`, removido no fim):
    - a tela Relatórios Formatados é a HTML5 `VisualizadorRelatorios` (sankhya-js), com `resourceID=
br.com.sankhya.core.cfg.RelFormatados` nas chamadas; lista por `DatasetSP.loadRecords` (sem paginação no
      servidor), baixa um arquivo por `VisualizadorRelatorios.visualizarArquivo` + `visualizadorArquivos.mge` e sobe
      por um popup `uploadArquivoServlet.mge` (`acao=carregar&nurfe=N`, depois POST multipart `acao=salvar`, campo
      `conteudo`);
    - o editor usa só o que a tela Relatórios Formatados usa para listar (critério da tela, `TIPO = 'RU' OR TIPO IS
NULL`), ler os arquivos do relatório (em base64, com o `DHALTER`) e gravar (o envio da própria tela); outros
      serviços não são usados;
    - **permissão** (conferida no Sankhya local): a lista e o envio seguem as permissões do usuário na tela Relatórios
      Formatados; o SUP passa, os demais precisam de algum acesso na tela;
    - o envio troca só o arquivo de mesmo `NOME` (nova `SEQUENCIA`), aceita só `.jrxml`/`.zpl`, recusa arquivo
      "adquirido por outro cliente no SankhyaPlace" e atualiza `DHALTER` e `CODUSU` com o usuário da sessão;
    - **base64 e acentos:** os arquivos ficam em `ARQUIVOBIN` (BLOB) e voltam em base64 com quebra a cada 76; o servidor
      não decodifica texto (bytes crus), então ISO-8859-1 e UTF-8 passam sem perda. Arquivo legado só no CLOB `ARQUIVO`
      voltaria por `getBytes("ISO-8859-1")`;
    - **o ERP reescreve o JRXML na leitura** (1.6): o normalizado volta idêntico pelo `nucleo/xml.js` (sem conversão nem
      regra disparada) e o `JRXmlWriter` é idempotente (reenviado, volta igual);
    - **D4:** comentários antes da raiz e no meio, linhas em branco, sub em ISO-8859-1 e "€" não quebram o cadastro: o ERP
      gerou o PDF (`VisualizadorRelatorios.visualizarRelatorio` + `visualizadorArquivos.mge?download=S`). Nada é removido
      no envio; o ERP os descarta na leitura seguinte, e isso não tem como mudar do lado do editor;
    - o `service.sbr` sem login responde `status "3"` ("Não autorizado."); erro de serviço, `status "0"` com
      `statusMessage` (no JSON em texto; no XML em base64 ISO-8859-1). O servlet responde sempre 200: sucesso com
      `window.close()`, erro em `<span class="uploadArquivo-error">` (sem escape), e sem login nenhum dos dois.
  - **Abrir do Sankhya:** botão no grupo "Sankhya" da barra, `<dialog>` com busca (descrição ou, só com dígitos, também
    o NURFE; o texto vai como parâmetro do critério), 50 por página do servidor com Anterior/Próxima (`hasMoreResult`),
    linhas como botões (número, descrição, última alteração, usuário). Resposta de busca antiga é descartada. Escolher
    abre **todos** os arquivos do relatório em abas (já aberto com o mesmo NURFE e nome só fica) e ativa o principal (o
    que nenhum outro chama como subrelatório). Origem: `{tipo: 'sankhya', nurfe, sequencia, descricao, dhalter,
base64}`. Erros ficam no diálogo.
  - **Salvar no Sankhya** (depois do `conferirAntesDeEnviar` do card 11, que já bloqueia erro do cliente e da
    `validar-carga`): relê o relatório (`getReportFiles`), mostra um `<dialog>` com o relatório e o arquivo de destino
    (Cancelar em foco), e no clique de Enviar, ainda dentro do gesto, **baixa a cópia de segurança**
    (`<nome>.sankhya-<NURFE>-<AAAAMMDD-HHMMSS>.jrxml`, o arquivo como está no Sankhya), serializa o documento e envia.
    Arquivo que sumiu do relatório: o diálogo avisa que o envio cria de novo (sem cópia).
    - **Conferência depois do envio** (condição 1 da D3): relê pelo `getReportFiles` e compara o arquivo de
      mesmo nome com o enviado por uma assinatura (`conteudoEquivalente`: elementos na ordem, textos e CDATA, `name` da
      raiz, de parâmetros, campos e variáveis e a geometria do `reportElement`; ignora comentários, espaços, a
      `ireport.definition` e elementos vazios que o `JRXmlWriter` acrescenta, como `<textElement/>`). Igual: marca
      salvo. Diferente, ausente ou leitura falhando: aviso de divergência com o nome da cópia de segurança, e o documento
      continua por salvar. Limite (`ponytail:`): mudança só num atributo fora da lista não aparece; a conferência é para
      ver que o arquivo gravado é o enviado, não para comparar versões.
    - **Conflito** (condição 4): (a) o arquivo no Sankhya (base64 devolvido) diferente do da abertura ou do último envio,
      ou (b) o `DHALTER` do relatório diferente do lido na abertura. Os dois mostram o aviso e trocam o botão por
      "Sobrescrever no Sankhya"; a versão alheia vai para a cópia de segurança. O `DHALTER` é do relatório inteiro: depois
      de um envio do editor, os outros documentos abertos do mesmo relatório recebem o `DHALTER` novo se o arquivo deles
      continua igual no Sankhya (senão o envio do próprio editor viraria falso conflito no irmão). Limites: o `DHALTER`
      tem precisão de segundo (troca alheia no mesmo segundo de um envio do editor só aparece se mudar o próprio
      arquivo, pelo conteúdo); alteração alheia só em comentários ou espaços não aparece pelo conteúdo, porque o ERP
      devolve o JRXML reescrito.
    - **Aviso na abertura** (condição 3): "O Sankhya devolve o JRXML reescrito: sem comentários nem linhas em branco, em
      UTF-8 e com a propriedade ireport.definition. Salvar no Sankhya grava esse conteúdo." (também ao abrir um sub do
      mesmo relatório). Registrado no README.
    - **Leitura só do NURFE listado** (condição 2): `lerArquivos` faz antes um `loadRecords` com o critério da tela e
      `this.NURFE = ?` (recurso RelFormatados); sem o relatório na resposta, recusa (`motivo 'acesso'`) sem chamar o
      `getReportFiles`. Número que não é inteiro positivo é recusado antes de qualquer chamada.
    - Edição feita durante o envio: o que vai é o conteúdo do clique; o documento continua alterado, com aviso.
    - `sequencia` da origem fica a da abertura: o servlet dá outra, mas a chave do rascunho (card 11,
      `sankhya:NURFE:SEQUENCIA`) não pode mudar entre a gravação e o apagar do rascunho.
    - Um envio por vez na página (o servlet guarda o NURFE na sessão HTTP entre `carregar` e `salvar`). Limite marcado
      com `ponytail:`: outra aba enviando no mesmo instante ainda cruza.
  - **Mensagens:** sessão expirada ou ausente ("entre de novo no Sankhya"), sem permissão (o texto do ERP, "Envio de X ao
    Sankhya recusado: …"), tempo (30 s) e rede. A página do servlet é ISO-8859-1: a resposta é decodificada pelo
    `charset` do `Content-Type` (o `Response.text()` leria como UTF-8 e estragaria os acentos da mensagem; achado do teste
    no Chrome).
  - **Subrelatório (card 12):** pai com origem Sankhya e sub fechado: o sub vem do mesmo relatório (`abrirIrmao`); só se o
    relatório não tiver o arquivo aparece o seletor, com o motivo.
  - **Dublê no `servidor-dev`** (`ferramentas/dubles-sankhya.mjs`): `service.sbr` (lista e `getReportFiles`), servlet
    de envio e controle para os testes (`/dubles/sankhya?acao=reiniciar|sessao|permissao|alterar|ocultar|desviar|arquivo`;
    `ocultar` tira o relatório da lista; `desviar` confirma o próximo envio
    sem gravar). Relatórios
    #900 (`pedido_venda` + `Itens`), #901 (ISO-8859-1), #902 (descrição com `<img onerror>`) e 60 de enchimento.
    Diferença: não reescreve o JRXML na leitura.
  - **Testes:**
    - `sankhya.test.mjs` (13): leitura só do relatório listado (e número inválido sem chamada), equivalência do
      reescrito pelo ERP (e texto, posição, nome ou arquivo inválido divergindo), critério com parâmetros, lista com um e vários registros, base64 do ERP com os 256 bytes,
      ISO-8859-1 e UTF-8 byte a byte, URL/recurso/JSON, `status` 3 e 0, página de login, rede e tempo, envio
      (carregar + multipart com os bytes exatos), erro do servlet em ISO-8859-1, envio sem confirmação, envios em fila
      e o dublê de ponta a ponta (paginação 50 + 13, busca por número, envio byte a byte, sem permissão, sem sessão).
    - Chrome (`navegador-card16.mjs`, 25 verificações; 535 no total): aviso de reescrita na abertura, conflito pelo
      `DHALTER` (outro arquivo trocado), divergência depois do envio (não marca salvo e cita a cópia), NURFE não listado
      sem leitura nem envio, diálogo, paginação, XSS na descrição, busca por
      número, abertura de todos os arquivos com o principal ativo, sem duplicar, ISO-8859-1 com acento, sub do mesmo
      relatório e o que cai no seletor, Cancelar sem enviar, cópia de segurança antes do envio (aceite 4), bytes
      guardados iguais aos serializados, segundo arquivo sem falso conflito, conflito com Sobrescrever, sem permissão
      (aceite 2) e sessão expirada (envio e diálogo). Os dois testes do card 11 que esperavam "ainda não está
      disponível" passaram a esperar o envio do card 16 (o dublê não tem o #142).
    - Conferido por mutação: conflito sempre falso derruba 1 verificação; sem a cópia de segurança, 1 (mais a exceção
      que interrompe o resto); sem o ramo Sankhya nas abas, 2; sem o `DHALTER` novo nos irmãos, sem a conferência
      depois do envio e sem a checagem da lista, cada um derruba a sua verificação.
  - **Ponta a ponta no Sankhya local** (12/12/2026, roteiro `playwright-core` fora do repositório; componente de teste
    implantado pelos serviços do Construtor e autorizado com o código do MailHog, removido no fim; WildFly não
    reiniciado): busca por "IRW_TESTE" e "169", abertura dos dois arquivos com o principal ativo; salvar sem mudança e
    reler devolve o mesmo base64 (round-trip pelo ERP); editar o texto com "— ação ✓ €", salvar, fechar e reabrir do
    Sankhya devolve **byte a byte** o que foi serializado; **MD5 do `ARQUIVOBIN` no banco igual ao dos bytes do editor**
    (1703 bytes); duas cópias de segurança baixadas; conflito real (arquivo trocado pelo servlet por fora) mostrado com
    "Sobrescrever no Sankhya" e Cancelar mantendo a versão alheia; o ERP gerou o PDF com o texto editado ("€" e acentos
    certos; o "✓" não aparece porque a fonte padrão do PDF não tem o glifo). Erros de console só do próprio Sankhya
    (`unlockSwitchApp`, `ZUd`, `unload`, um 404 dele). Telas: (telas internas, não publicadas).
    **Segunda rodada, com as condições da D3** (componente de teste com o nome "iReportWeb", relatório de
    teste `IRW_TESTE_SONDA`): aviso de reescrita na abertura; salvar sem mudança devolve o mesmo base64;
    editar e salvar sem divergência (a conferência aceita o reescrito real); salvar o sub em seguida sem falso conflito;
    troca do sub por fora (servlet, 1,2 s depois) gera o conflito pelo `DHALTER` no principal ("O relatório #N foi
    alterado…"); troca do principal por fora gera o conflito pelo arquivo; Sobrescrever envia e confere; reabrir devolve
    byte a byte; MD5 do `ARQUIVOBIN` igual ao dos bytes do editor (1699 bytes); o ERP gerou o PDF com o texto editado.
    Na primeira tentativa a troca por fora caiu no mesmo segundo do envio anterior e o `DHALTER` não mudou (o limite
    descrito acima). Telas novas: (telas internas, não publicadas) refeitas.
    **Limpeza conferida na base:** `TSIRFE`/`TSIRFA` sem NURFE ≥ 169 nem nome `IRW%` (o maior NURFE voltou a 168);
    nenhum `TSIRFE` com `DHALTER` de 12/12/2026 (nenhum relatório existente alterado); `TSIGDG`, `TSIGEL`, `TSIGBI` e
    `TSIBIGDG` sem componentes de teste.
  - **Pendências:**
    - aceite 2 **com outro usuário de verdade**: a base local não tem usuário sem acesso à tela com senha conhecida (o
      mesmo limite do card 6); coberto pela API real e pelo dublê;
    - "Abrir do Sankhya" no estado vazio do canvas (2.5): fica com o card 18, junto com o "Novo", para não mexer no
      `canvas.js`;
    - relatórios de outros tipos (nota, boleto…) ficam de fora, como na tela Relatórios Formatados.
  - **Revisão do card 16** (corrigida em commits próprios; cada item tem verificação que cai sem a correção, conferido
    por mutação):
    1. **Edição depois da conferência** (importante). `arquivo.js` guarda os bytes de antes do `conferirAntesDeEnviar` (a
       edição durante a conferência já a torna desatualizada, card 11) e o envio só manda esses bytes. Antes de mostrar o
       diálogo e no clique de Enviar, se o documento serializado não for mais o conferido, recusa: "o documento mudou
       depois da conferência; salve de novo." (sem baixar a cópia nem enviar). Teste no Chrome com o dublê segurando o
       `getReportFiles` (`acao=segurar`) e editando durante a leitura, e editando com o diálogo aberto. A espera pelo
       pedido segurado usa só `fetch`: com rede pendente, o relógio virtual do headless para e um `setTimeout` nunca
       dispararia.
    2. **Conflito velho com o diálogo aberto** (importante). Confirmado o diálogo, relê (`getReportFiles`, com o
       `DHALTER`) antes de enviar; se o `DHALTER` ou o arquivo mudaram em relação à leitura do diálogo, não envia e
       reabre o diálogo com "O Sankhya mudou enquanto o diálogo estava aberto: nada foi enviado." e o conflito. Teste com
       `acao=alterar` do dublê com o diálogo aberto. Limite: entre essa releitura e o envio ainda há uma janela curta.
    3. **Nome acentuado no multipart** (médio). Conferido no Sankhya local (relatório de teste, removido): o
       navegador manda o nome em UTF-8 e o servlet o lê como ISO-8859-1; `IRW_TESTE_ação_€.jrxml` ficou gravado como
       `IRW_TESTE_aÃ§Ã£o_â¿¬.jrxml`. O envio de um arquivo com esse nome criaria outro arquivo em vez de substituir.
       Nome fora do ASCII imprimível é recusado antes de ler o Sankhya (`sankhya.js`) e em `enviarArquivo`, com a
       mensagem "O nome X tem caracteres fora do ASCII…: renomeie no Sankhya ou use Baixar cópia". Ponta a ponta: o
       arquivo com o nome trocado abre no dashboard e Salvar no Sankhya é recusado sem diálogo
       (telas internas, não publicadas). O dublê passou a ler o nome do multipart como ISO-8859-1, como o servlet.
    4. **Divergência pós-envio:** as referências do conflito (`base64`, `DHALTER`) ficam as antigas; o que voltou não é
       adotado. Falha na releitura também não mexe nelas (antes zerava o `base64`).
    5. **Referência ausente = conflito:** sem `base64` ou `DHALTER` da abertura, o diálogo mostra "Sem a referência da
       abertura de X…" e "Sobrescrever no Sankhya"; arquivo sumido do relatório também é conflito.
    6. **Mensagem do servlet** extraída por `DOMParser` (`text/html`, que não executa script) e `textContent` da
       `<span class="uploadArquivo-error">`: todas as entidades decodificadas (antes só cinco, e `&aacute;` ficava cru).
       O teste passou a esperar "Usuário … à <b>".
    7. **`%` e `_` na busca** escapados com `\` e `ESCAPE '\'` no LIKE (conferido no Sankhya local: "IRW\_TESTE" casa
       só o literal, "%\%%" não casa nada). O dublê interpreta o escape.
    8. Verificação duplicada (`Sankhya #900` duas vezes) removida.
    - **Nits:** o detalhe da verificação da cópia de segurança passou a mostrar o diálogo e os avisos (uma rodada
      intermitente falhou ali sem detalhe), e o do Sobrescrever também; com o fluxo novo, que faz duas leituras a mais, a
      espera do diálogo subiu de 4 para 8 s virtuais e a do "salvo no Sankhya" para 20 s (termina assim que o aviso
      aparece). Com a suíte inteira em paralelo, uma rodada perdeu o "Sobrescrever" na espera antiga de 8 s (2 de 541);
      depois disso, 541/541 na suíte inteira e em 3 rodadas seguidas; o envio manda os bytes conferidos, e não uma serialização nova no clique.
    - **Testes:** `sankhya.test.mjs` 14 (+escape no LIKE, nome fora do ASCII sem chamada, entidades da mensagem);
      Chrome 541 (+6: itens 1 (2), 2, 3, 4 e 5).

### iReportWeb 17: editor da query

- **Objetivo.** Ter o editor da `queryString`, com os campos lidos da própria query.
- **Arquivos:** `app/ui/query.js` + css.
- **Escopo:**
  - diálogo com textarea e navegador de tabelas e colunas do dicionário;
  - "Ler campos" pela `metadados-query`, pedindo valor quando vier `precisaDeValor`;
  - diff dos campos (novos, removidos, tipo alterado), aplicado em `<field>`;
  - o `language` da query é preservado.
- **Aceite:**
  1. Os campos são criados com a classe do JDBC (`NUMBER` vira `BigDecimal`, `DATE` vira `Timestamp`, os tipos do SQL
     Server também mapeados).
  2. Campos em uso não são removidos sem confirmação.
  3. O CDATA trata `]]>`.
- **Testes:** unidade do mapeamento JDBC → classe e do diff, e smoke com dublê no `servidor-dev`.
- **Depende de:** 6 e 13. **Leva E.**
- **Registro da implementação (desvios e acréscimos):**
  - **Arquivos:** `ui/query.js` + `ui/query.css` (o diálogo) e, **a mais**, `nucleo/query.js` (ler e gravar a
    `queryString`, `$P!{}`, class do JDBC e diferença dos campos, sem DOM de tela, para o teste de unidade e a sonda),
    com `testes/query.test.mjs` e `testes/navegador-card17.mjs`. **Toques fora:** `principal.js` (registro e CSS),
    `ferramentas/servidor-dev.mjs` (dublês do dicionário e da `metadados-query` que respondem pela URL e
    pelo corpo, com teste em `servidor.test.mjs`) e `testes/navegador.mjs` (chamada do card 17). `index.jsp`,
    `layout.js` e `propriedades.js` não mudaram.
  - **Entrada:** botão **Query** na barra (grupo próprio, desabilitado sem documento ou com XML malformado). Dataset
    pela seleção: o subDataset selecionado no inspector, uma definição dele, o `datasetRun` do próprio elemento
    selecionado (`componentElement` > `jr:table`/`jr:list`, dataset do gráfico, `crosstabDataset`) ou o dataset
    do contexto (`datasetDoContexto`); banda, frame, raiz, células do crosstab e sem seleção dão o principal (não
    procuram nos elementos de dentro). **Desvio:** não há escolha de dataset dentro do diálogo nem
    "Editar query" no menu do inspector (seria mexer no `inspector.js`, do card 9); o contexto mostra qual dataset é.
  - **Query:** o texto vem sem as quebras recuadas que o iReport grava em volta do CDATA, e elas são mantidas ao
    gravar; o `language` não muda. Grava em CDATA com `]]>` dividido (`definirTextoCdata`, aceite 3). Sem
    `queryString`, só cria se houver texto, na posição do esquema e sem `language` (o padrão é SQL). Linguagem que não é
    `sql` (hql, xPath, plsql) desabilita **Ler campos** com o motivo; o texto continua editável.
  - **Inserir:** lista dos parâmetros declarados do dataset (os embutidos não fazem sentido na query) e o dicionário
    (filtro de tabela, lista de tabelas, filtro de coluna, lista de colunas), buscando no servidor pelo prefixo em
    maiúsculas 300 ms depois de digitar (Enter busca na hora); um contador só por diálogo descarta a resposta de
    qualquer busca anterior (de tabelas ou de colunas), e as listas se limpam ao abrir e na falha. As tabelas carregam
    ao abrir, o que já mostra se o servidor responde. Duplo clique ou Enter insere no cursor
    (`$P{X}`, o nome da tabela ou da coluna). Aviso enquanto se digita: parâmetro de `$P{}`, `$P!{}` e `$X{...,P}` não
    declarado no dataset.
  - **Ler campos:** `metadadosDaQuery` com o texto do diálogo (ainda não aplicado). Vão como `padrao.X` só os
    `defaultValueExpression` dos `$P!{}` da query (URL curta). Com `precisaDeValor`, aparece um campo por parâmetro e
    o pedido de valor; o valor é só para a leitura e vale até fechar o diálogo. Enter no campo do valor lê de novo. Mudar o texto da
    query depois de uma leitura (diferença, pedido de valor, erro ou leitura em andamento) descarta tudo, libera o botão
    e mostra "A query mudou depois da leitura: leia os campos de novo."; resposta que chega depois é descartada.
  - **Class (aceite 1):** a do driver (`getColumnClassName`) quando é classe que o `JRResultSetDataSource` do 4.0.0
    lê; equivalência para as do driver e os primitivos: CLOB/NCLOB/`java.sql.Clob` e ROWID/INTERVAL → `String`
    (`getString`), BLOB/BFILE/RAW/`[B`/varbinary/image → `java.io.InputStream`, `oracle.sql.TIMESTAMP*` e
    `microsoft.sql.DateTimeOffset` → `Timestamp`. Sem classe, pelo nome do tipo nos dois dialetos, sem o sufixo ` identity` do SQL
    Server (`NUMBER` → `BigDecimal`, `DATE` → `Timestamp`, `int identity` → `Integer`, `bit` → `Boolean`,
    `LONG RAW` → `InputStream`, antes de `LONG` → `String`...); desconhecido → `java.lang.Object`.
    Motivo: o relatório não deve declarar classe do driver, que o classpath do war não garante. A sonda compila um
    campo de cada classe produzida.
  - **Diferença:** campo e coluna se ligam pelo nome sem diferenciar maiúsculas (o JR faz assim). Grupos: **campos
    novos** (marcados), **class que o JR não lê na coluna** (`leNaClasse`, pelo bytecode de
    `JRResultSetDataSource.getFieldValue` do 4.0.0: numéricos por `getXxx` leem qualquer número, `java.util.Date` e
    `java.sql.Date` por `getDate`, `Timestamp` e `Time` por `getTimestamp`/`getTime`, então as datas se leem entre
    si; `String` por `getString` ou `getClob` lê tudo; `InputStream`/`Image` pelos bytes; o resto por `getObject`, que
    só serve ao supertipo. Só aparece o que não lê; marcado sem uso, desmarcado com uso e com os usos à vista; coluna de
    tipo desconhecido não troca a class escolhida), **campos fora da query** (desmarcados, com os usos:
    é o aviso de campo que não aparece nas colunas, útil depois de renomear no card 13) e **colunas ignoradas** (nome
    que não é identificador Java, como `COUNT(*)`, com "use um alias"; coluna repetida). **Decisão:** excluir fica
    desmarcado por padrão, porque o iReport não remove campos sozinho.
  - **Aplicar (aceite 2):** query e escolha num `canvas.editar` só (um desfazer volta tudo). Campo com uso marcado para
    excluir ou trocar de class pede confirmação no próprio diálogo ("Em uso: NUMERO (excluir, 1 uso), TIPMOV (trocar a
    class, 1 uso)...", botão vira **Confirmar e aplicar**); mudar qualquer caixa desfaz o pedido. Nada mudou: fecha sem passo. Ctrl+Enter aplica, Esc e Cancelar
    descartam, Tab preso no diálogo, foco volta a quem abriu.
  - **Sem servidor / SQL Server:** erro da leitura e do dicionário aparece na linha de situação, sem travar o
    diálogo: a mensagem do servidor (401 do JSP ou página de login, SQL Server desligado, ORA da query) e "Crie os
    campos à mão pelo inspector." quando ela não diz isso; falha de rede vira "servidor indisponível".
  - **Achado:** o `close` de um fechamento anterior do `<dialog>` chegou depois de reabrir (Chrome entrega numa
    tarefa à parte) e zerava o estado do diálogo novo. O ouvinte do `close` só encerra com o diálogo fechado; o teste
    do Chrome reabre logo depois do Esc e falhava sem a correção. O editor de expressão (card 14) tinha o mesmo padrão
    e recebeu a mesma correção na revisão (abaixo).
  - **Testes:** `query.test.mjs` (7): mapeamento JDBC → class do Oracle, do SQL Server (mssql-jdbc e jTDS) e pelo tipo;
    diferença (maiúsculas, supertipo, Object, usos, alias, repetida); aplicar no namespace e na DTD sem erro novo;
    `$P!{}`, padrões e não declarados com `$X{}`; CDATA com `]]>`, `language` e formatação; dataset da query; e a
    **sonda**: `pedido_venda`, `etiqueta_produto` (DTD) e `modelo_vazio_a4` com a query (`$P{}`, `$P!{}`, `$X{}`, `]]>`) e um campo de
    cada classe do mapeamento carregam e compilam. `servidor.test.mjs`: dublês do dicionário e da `metadados-query`.
    Chrome: 16 verificações novas (botão sem documento, abertura, dicionário com filtros, inserção no cursor, aviso
    de parâmetro, Tab preso e Esc, `$P!{}` pedindo valor, diferença, leitura descartada ao editar, aplicar com CDATA,
    um desfazer, confirmação do campo em uso, 401/SQL Server/rede com a query ainda gravável, XSS no dicionário e na
    coluna, subDataset do inspector e linguagem hql); o relatório lido vai para `baixados` e passa na sonda.
  - **Sankhya local** (12/12/2026, Oracle, roteiro `playwright-core` fora do repositório, componentes de teste, ambos
    removidos; a 162 parou num passo do roteiro): implantado como "iReportWeb" só depois de conferir que não havia outro
    com esse título; dicionário `tgfca` → 23 tabelas, colunas `VLRN` da `TGFCAB` → `VLRNOTA`; query sobre `TGFCAB` com
    `$P{CODEMP}` e `$P!{ORDEM}`: pediu o valor de `ORDEM`, leu `NUNOTA BigDecimal`, `DTNEG Timestamp`, `VLRNOTA Double`,
    `TIPMOV String`, `CODPARC BigDecimal` e apontou o campo `NUMERO` fora da query (1 uso); aplicado, o relatório passou
    na `validar-carga` do servidor e compilou na sonda. Único erro de página: `ZUd`, do GWT do Sankhya. Base conferida
    depois: nenhum `TSIGDG` de 140 para cima nem com "iReportWeb" no título. Telas:
    (telas internas, não publicadas).
  - **Números (primeira entrega):** suíte do iReportWeb 224/224, sem ignorados (sonda JR 4.0.0 e `index.jsp` com
    JDK 8); Chrome 526/526 três vezes seguidas; `npm test`: 234 passam, nenhuma falha e 36 ignorados.
  - **Revisão do card 17** (corrigida em commits próprios):
    1. **Dataset do botão Query:** só o `datasetRun` do próprio componente selecionado; a versão anterior descia pelos
       filhos e uma banda ou frame com uma tabela dava o subDataset da tabela. Testes: raiz, banda e frame com a
       tabela do `estoque_tabela` dão o principal; `componentElement` e `pieChart` dão o subDataset deles.
    2. **Class diferente:** `leNaClasse` (acima) no lugar do supertipo do editor de expressão (`aceitaOTipo` voltou a ser
       interna); a troca vem desmarcada com uso, mostra os usos e entra na confirmação. Teste de unidade com a tabela de
       leituras e Chrome com uma troca sem uso (marcada) e outra com uso (desmarcada, confirmada).
    3. **subDataset:** teste aplicando query e campo novo dentro do subDataset do `estoque_tabela` (ordem do
       esquema, principal idêntico fora dele) e num subDataset sem query (criada entre parâmetro e campo); a sonda
       compila o `estoque_tabela` editado.
    4. **`lerQuery`:** só nós de texto e CDATA (comentário dentro da `queryString` não entra).
    5. **Nome do tipo:** `LONG RAW` → `InputStream` (a regra de binários vem antes da de texto); sufixo ` identity`
       do SQL Server retirado.
    6. **Leitura invalidada:** acima ("A query mudou depois da leitura"), também com a leitura em andamento.
    7. **Acessibilidade:** `role="region"` rotulada na diferença; `role="group"` rotulado em "Inserir na query", nos
       valores dos `$P!{}` e na edição; dicionário num grupo com `aria-labelledby` no rótulo "Dicionário"; Enter no
       valor lê os campos.
    8. **Dicionário:** listas limpas ao abrir e na falha; um contador por diálogo para tabelas e colunas (a resposta
       velha de colunas não preenche a lista depois de nova busca de tabelas). **Nit:** o pedido de valor do `$P!{}`
       deixou de usar a cor de erro.
    - **Card 14, `close` atrasado:** a mesma guarda no editor de expressão (`ui/expressao.js`, uma linha): o `close` só
      encerra com o diálogo fechado. Teste novo no Chrome: Esc e reabrir na mesma tarefa, esperar o `close` e aplicar.
    - **Mutação conferida:** sem a guarda do card 14, sem o contador único e sem a invalidação por edição, as três
      verificações novas caem.
    - **Números (depois da revisão):** suíte do iReportWeb 226/226, sem ignorados (sonda JR 4.0.0 e `index.jsp` com
      JDK 8); Chrome 530/530 três vezes seguidas; `npm test`: 236 passam, nenhuma falha e 36 ignorados (sem
      `JAVA`/`IRW_JR_LIB`).
  - **Pendências:** formatação do SQL (opcional, não feita); escolher o dataset dentro do diálogo e "Editar query" no
    menu do inspector; `metadados-query` no SQL Server segue desligada no servidor (card 6); `$X{}` continua fora da
    contagem de usos e da regra `referencia-inexistente` (card 13), embora o diálogo avise o parâmetro ausente.

### iReportWeb 18: acabamento de UX, responsivo e acessibilidade

- **Objetivo.** Fechar o que ficou espalhado entre os cards.
- **Arquivos:** `base.css`, `app/ui/{layout,atalhos}.js`.
- **Escopo:**
  - sobreposição de atalhos (`?`);
  - recolhimento abaixo de 1100 px e aviso abaixo de 800 px;
  - revisão de contraste, foco e `aria` só com o teclado;
  - README de uso;
  - "Novo" (A4 retrato, A4 paisagem, subrelatório) também no estado vazio do canvas (2.5), que hoje só tem "Abrir
    arquivo": pendência do card 8, que deixou o "Novo" só na barra para não mexer no `canvas.js`.
- **Aceite:** o fluxo completo é possível sem mouse (abrir, selecionar pelo inspector, mover com setas, editar
  propriedade, salvar), e não há falha de contraste AA nos dois temas.
- **Testes:** smoke com o teclado e na largura de 1000 px.
- **Depende de:** 9, 10 e 11. **Leva E**, por último, porque toca `base.css` e `layout.js`.
- **Registro (12/12/2026, branch `orq-ireportweb-18-acabamento-de-ux-a3ca`):**
  - **Intermitência da suíte (causa achada e corrigida).** A suíte passou a publicar o progresso e o nome de cada
    falha no diagnóstico (`navegador.test.mjs`), também quando a página não termina. Em 20 rodadas antes da correção,
    caíram verificações do card 16 (aceite 4, "Sobrescrever", divergência) em cerca de 1 a cada 6, e uma rodada não
    publicou o resultado. A linha do tempo instrumentada mostrou a causa: o evento `close` do `<dialog>` chega numa
    tarefa à parte; com a página sob carga, o `close` do Cancelar anterior chegava **depois** de o diálogo reabrir e
    resolvia a confirmação nova como cancelada. O clique em Enviar ficava sem ouvinte, nada era salvo, e as esperas de
    20 s gastavam o tempo virtual do Chrome (60 s), daí o "não publicou o resultado". O mesmo padrão estava em três
    diálogos: Salvar no Sankhya (`sankhya.js`), Baixar mesmo assim (`arquivo.js`) e Fechar a aba (`abas-documento.js`);
    o editor de expressão e o da query já se protegiam. Correção: Esc continua cancelando no `cancel`, e o `close` só
    vale com o diálogo fechado. Os testes simulam o `close` atrasado antes de cada resposta; sem a correção, caem as
    verificações dos três diálogos (a do Sankhya reproduz exatamente o "não publicou"). Depois: 12 rodadas seguidas
    limpas antes das mudanças de interface e 10 com elas.
  - **Barra de ferramentas (desvio de 2.2).** Em vez de "abaixo de 1100 px, os grupos viram menus", a barra usa
    prioridade: os grupos da esquerda ficam na ordem Arquivo, Sankhya, Novo, Histórico, Grade e snap, Zoom, Layout,
    Servidor, Query (`ORDEM_DA_BARRA` em `layout.js`), e o que não cabe sai pelo fim para o menu **⋯ Mais**, à direita,
    antes de painéis, tema e atalhos. Os nós são os mesmos (ouvintes, estado e `aria-keyshortcuts` intactos); fechado,
    o menu fica `inert` e invisível, mas com layout, para os grupos serem medidos e voltarem quando há folga.
    Reorganiza no `ResizeObserver` e quando um rótulo muda ("Salvar no Sankhya"), descartando as mutações que ele
    mesmo fez (sem laço). Esc, clique fora e escolher um comando fecham o menu; o comando fecha antes de agir, com o
    foco no ⋯, que é o que o diálogo aberto por ele devolve no fim. Menus ▾ e alternâncias (Grade, Snap) deixam o menu
    aberto. O seletor de zoom ganhou 72 px fixos (tinha a largura de "Ajustar à largura"). Medido no Sankhya local:
    1600 px tudo na barra; 1280 e 1024, Layout, Servidor e Query no ⋯; 800, também Grade e snap e Zoom; nenhuma
    largura com rolagem horizontal (antes: `scrollWidth` 1510 em qualquer largura menor).
  - **Lista de atalhos** (`ui/atalhos.js`, `ui/atalhos.css`): `?` ou o botão ? abrem um `<dialog>` modal com as
    tabelas de 2.3 (legenda e cabeçalho de linha); o diálogo nativo prende o foco, fecha com Esc e devolve o foco.
    Atalhos novos: Ctrl+O (abrir; a tecla é gesto do usuário e o seletor abre) e Alt+1/2/3 (Alt+3 gerando no Preview
    veio na revisão, item 3).
  - **Estado vazio do canvas** (2.5, pendências dos cards 8 e 16): Abrir arquivo (destaque), Abrir do Sankhya e "Novo:"
    A4 retrato, A4 paisagem e subrelatório, em grupos rotulados. O `canvas.js` recebe as ações prontas
    (`semDocumento`), e o `criarNovoRelatorio` devolve as opções.
  - **Pendências de outros cards fechadas:** F2 renomeia na árvore (card 13); rolagem do canvas por documento, também
    quando se volta pela aba XML (card 12); rótulo do arrasto da paleta com tamanho e destino ("Elipse · 100×50 pt em
    band · title") e o contentor de destino realçado (card 8). Desfazer/refazer já estavam visíveis (↶ ↷) desde o
    card 4; com a prioridade, ficam na barra até 800 px (em 600 px, só Arquivo e Sankhya ficam).
  - **Auditoria de UX e acessibilidade** (Playwright no `servidor-dev`, 1600, 1280, 1024 e 800 px, claro e escuro;
    auditor no navegador que mede o contraste de todo texto visível sobre o fundo efetivo, nome acessível de botões,
    abas, itens de menu e de árvore, e rótulo de campos; o auditor foi conferido com um caso fraco injetado):
    - contraste: nenhuma falha AA no estado vazio, com documento e elemento selecionado, no menu ⋯, na lista de
      atalhos, no Abrir do Sankhya, na gaveta de avisos, nas abas XML e Preview, no editor da query, no cadastro de
      dados e no editor de expressão; o `tema.test.mjs` segue conferindo os pares dos tokens;
    - nomes e rótulos: nenhum botão sem nome nem campo sem rótulo;
    - foco: anel de 2 px em todos os focáveis; a árvore usa o realce da linha (já era assim);
    - ordem de Tab: barra (uma parada), passo da grade, zoom, abas de documento, paleta, árvore, abas centrais, canvas
      (Tab percorre os elementos, como 2.3), propriedades; a barra de texto entra só com texto selecionado;
    - diálogos: os nativos prendem o foco e devolvem; o defeito era o `close` atrasado (acima);
    - mantido de propósito: a barra de texto fica visível e desabilitada sem texto (desvio do card 10); o botão
      "⤵ Subrelatório" da faixa aparece desabilitado sem documento.
  - **Sankhya local** (Oracle, WildFly não reiniciado; roteiro `_ext/irw-card18/ponta-a-ponta.mjs` fora do
    repositório): componente de teste "iReportWeb" implantado pelos serviços do Construtor e autorizado pelo MailHog,
    aberto no `Dashboard.html5` (iframe real, moldura nativa retirada). Estado vazio com os cinco botões; Abrir do
    Sankhya listou 50 relatórios; Ctrl+O abriu o seletor do sistema; larguras como acima; ⋯ com o foco dentro e Esc
    devolvendo ao ⋯; `?` abre e Esc fecha a lista. Único erro de página: `ZUd`, do GWT do Sankhya. No 4.36 local o
    menu do Sankhya é um painel flutuante (~360 px) por cima da área de trabalho: aberto ou fechado, não muda a largura
    do iframe; a largura menor vem da janela, por isso a conferência é por largura. Telas:
    (telas internas, não publicadas).
    **Limpeza conferida na base:** o componente de teste removido; `TSIGEL`, `TSIBIGDG` e `TSIGBI` sem componente de teste;
    nenhum `TSIRFE` novo.
  - **Testes:** `navegador-card18.mjs` (+26 verificações) e 2 no teste da paleta: estado vazio, barra em 1700, 1280,
    1000, 800 e 600 px, ⋯ (inert, parada de Tab, foco, Esc, comando que fecha e devolve o foco, clique fora), lista de
    atalhos, Ctrl+O, Alt+1/2/3, F2, rolagem por documento, rótulo e realce do arrasto e o aceite só com o teclado em
    1000 px (seta na árvore seleciona, setas movem, propriedade pelo campo rotulado, Ctrl+S). Conferidos por mutação
    (rolagem, F2, transbordo, realce e `inert`: cada um derruba as suas). Números: suíte do iReportWeb 264/264 sem
    ignorados (JAVA e IRW_JR_LIB); Chrome 602/602 em 10 rodadas seguidas; `npm test` 258 passam, nenhuma falha e 52
    ignorados (sem as variáveis); prettier da raiz: só os três `.md` de `docs/` que já não estavam formatados.
  - **Pendências:** o menu do Sankhya não foi aberto por cima do editor dentro do
    `system.jsp` (o componente só abre no `Dashboard.html5` sem um dashboard cadastrado), e por ser flutuante ele não
    muda a largura; o arrasto da paleta não mostra o tamanho ao desenhar a caixa (só no arrasto).
  - **Revisão do card 18** (commits próprios; cada item com verificação que cai sem a correção, conferido por mutação):
    1. **⋯ sempre à vista (médio).** O `display: inline-flex` do `.botao` vencia o `[hidden]` do navegador: o ⋯
       aparecia mesmo sem nada no menu (o teste olhava a propriedade `hidden`, não a tela). Regra `.botao[hidden]
{ display: none }` em `base.css`; o teste usa `checkVisibility()` em 1700 px (sem ⋯) e nas larguras estreitas
       (com ⋯).
    2. **Rolagem por documento pela aba XML (médio-baixo).** Lia-se a rolagem da área escondida (0) ao sair pela aba
       XML, e cada troca acumulava um ouvinte `once`. Agora a rolagem é lida na hora em que o designer deixa de mostrar
       o documento, ainda à vista: no `irw:sair` do designer (para XML ou Preview) e na troca de documento com o
       designer à mostra. Um único ouvinte de `irw:entrar` a devolve ao documento atual, e a troca de documento a
       aplica **antes** de restaurar a aba central (senão o `irw:sair` dessa troca leria o 0 do redesenho). A primeira
       versão da correção guardava pelo evento `scroll`; sob a carga do `npm test` o evento chegava depois da troca e
       a posição se perdia: ficou a leitura síncrona. Teste: rolar A → Alt+2 → B → A → Alt+1 volta A onde estava, sem
       espera nenhuma entre os passos (com o código anterior, volta a 0; sem a leitura na troca ou sem aplicar antes da
       aba central, também).
    3. **Alt+3 com o Preview à vista gera o PDF** (2.3). Na aba já selecionada, o atalho manda `irw:repetir` ao painel;
       a aba Preview responde com o `requestSubmit` do Gerar PDF (nada, se ele estiver desabilitado). Teste: o primeiro
       Alt+3 não pede o PDF; o segundo pede um.
    4. **Réguas no tema novo.** As réguas leem as cores do tema no desenho, e trocar o tema não as redesenhava (ficavam
       claras no tema escuro). Um `MutationObserver` em `data-theme` do `<html>` pede o desenho (`canvas.js`). Teste:
       os pixels da régua mudam ao trocar o tema e voltam iguais ao destrocar. As telas `card18-*` foram refeitas.
    5. **Recolhimento abaixo de 1100 px (2.7): desvio registrado.** A especificação pede a paleta e o inspector numa
       coluna de abas recolhível e as propriedades em gaveta. Fica o comportamento atual: abaixo de 1100 px as laterais
       somem e os botões ◧ (paleta e inspector juntos) e ◨ (propriedades) da barra abrem cada uma como gaveta por cima
       do canvas, uma por vez. Motivo: numa tela estreita a coluna de abas fixa tiraria 24 a 28 px do canvas o tempo
       todo para repetir o que os dois botões da barra já fazem, e separar paleta e inspector em abas mexeria na
       paleta, que o card 19 está alterando. Acrescentado agora: Esc dentro da gaveta a fecha e devolve o foco ao botão
       dela (quem já tratou o Esc, como o campo desfazendo a digitação, tem prioridade). Teste no Chrome.
    6. O gap da barra é lido do CSS (`columnGap`), sem a constante duplicada.
    7. `.barra-ferramentas` numa regra só (o `position: relative` entrou na regra principal).
    8. Código morto: o retorno `{abrir, dialogo}` de `criarListaDeAtalhos` (sem uso), a classe `mais` sem CSS e a
       regra `.destino-da-paleta`, que repetia a `.destino-do-arrasto`: o realce passou a uma regra só em `canvas.css`
       (só a cor de fundo, para a banda não perder a grade), e a `.destino-do-arrasto` guarda só o `position`.
    9. **Esc com o foco no próprio ⋯** fecha o menu (o ouvinte estava só no painel). O clique fora fecha sem puxar o
       foco. Teste no Chrome.
    10. **Ctrl+O e Alt+1/2/3 em campos (2.3).** Alt+1/2/3 perderam o `emTexto` e seguem a 2.3 (ignorados em campos):
        num campo, Alt com o teclado numérico digita caracteres (Alt+0169). Teste: Alt+2 num campo não troca a aba nem
        consome a tecla. **Desvio mantido:** Ctrl+O vale também em campos e no editor XML, como o Ctrl+S, porque o
        padrão do navegador (abrir um arquivo no lugar da página) tiraria o ERP da aba.
    - **Nits:** a lista de atalhos diz que Alt+3 gera no Preview; o README cita Alt+3, o Esc das gavetas e o ⋯ só
      quando falta lugar.
    - **Sankhya local, de novo** (componentes de teste, este com o zip final, ambos removidos; WildFly não
      reiniciado): ⋯ invisível em 1600 px e
      visível em 1280, 1024 e 800, sem rolagem horizontal; réguas mudam com o tema; estado vazio, Abrir do Sankhya (50
      relatórios), Ctrl+O, ⋯ e lista de atalhos como antes. Único erro de página: `ZUd`, do GWT. Base conferida:
      `TSIGDG`, `TSIGEL`, `TSIBIGDG` e `TSIGBI` sem componente de teste; nenhum `TSIRFE` novo.
    - **Números da revisão:** suíte do iReportWeb 264/264 sem ignorados (JAVA e IRW_JR_LIB); Chrome 608/608 (+6
      verificações) em todas as rodadas com o código final, inclusive três dentro do `npm test`; `npm test` 258
      passam, nenhuma falha e 52 ignorados; prettier da raiz: só os três `.md` de `docs/` de antes.

### iReportWeb 19 (opcional): gráficos e barcode

- **Objetivo.** Criar e editar `pieChart`, `barChart` e `lineChart` com `categoryDataset`/`pieDataset`, e barcode
  barbecue.
- **Arquivos:** `app/nucleo/fabrica.js`, `app/nucleo/propriedades-def.js`.
- **Depende de:** 8 e 10. **Leva E.**
- **Registro da implementação (desvios e acréscimos):**
  - **Tipos oferecidos e evidência dos jars** (`sankhyaw.ear!/lib` do Sankhya 4.36 local): `jfreechart-1.0.3.jar` e
    `jcommon-1.0.0.jar` (gráficos), `barbecue-1.1.jar`, `barcode4j-2.0.jar` com `batik-*.jar` e
    `xml-apis-ext-1.3.04.jar` (o barcode4j do JR 4.0.0 desenha por SVG: sem o batik, o fill falha com
    "ClassNotFoundException: org.apache.batik.bridge.UserAgent"). Também há `zxing-2.3.0`, mas o `components.xsd` do
    4.0.0 não tem QRCode (só barbecue, Codabar, Code128, Code39, DataMatrix, EAN128, EAN13, EAN8, Interleaved2Of5,
    PDF417, POSTNET, RoyalMailCustomer, UPCA, UPCE, USPSIntelligentMail), então QR não é oferecido. Na paleta:
    **Gráfico de pizza, Gráfico de barras, Gráfico de linhas e Código de barras** (barbecue Code128; o tipo muda pelo
    painel entre os 28 do esquema, EAN13 inclusive). Os componentes do barcode4j ficam editáveis quando colados.
  - **Padrões de criação** (provados na sonda, sem atributo posterior ao 4.0.0): `<chart evaluationTime="Report">` com
    o `reportElement` (200×150), sem `chartTitle`/`chartLegend` vazios; pizza com `keyExpression` `"Item"` e
    `valueExpression` `Integer.valueOf(1)` direto no `pieDataset` (o `pieSeries` não existe na DTD); barras e linhas
    com um `categorySeries` (`"Serie 1"`, `"Categoria"`, `Integer.valueOf(1)`); `<plot/>` no plot. O valor do gráfico
    tem class `java.lang.Number` no 4.0.0: o literal `1` não serve em Java, e o `valueExpression` nunca leva `class`
    (o 4.0.0 recusa). "Report" porque com "Now" o gráfico no título sai vazio. Código de barras: `componentElement`
    200×50 com `<jr:barbecue xmlns:jr="…/components" type="Code128">` e `<jr:codeExpression>"123456789"`; sem
    `xsi:schemaLocation`, que o carregador não exige (sonda).
  - **DTD × namespace:** gráfico vale nos dois vocabulários; código de barras só com namespace. Com DTD, a paleta recusa
    com aviso ("…só aceita componentes (componentElement) em arquivo com namespace (XSD), e este usa DTD") e nada muda.
    `fabrica.recusaDeCriacao(doc, tipo)` é conferida **antes** de abrir o passo: um erro dentro de
    `documentos.editar` restaura a raiz e deixava a seleção com a banda solta (o Enter seguinte não criava nada; achado
    pelo teste do Chrome).
  - **Gráfico como elemento (desvio: toca arquivos de outros cards).** O `reportElement` do gráfico fica dentro do
    `<chart>`, e até aqui gráfico nenhum aparecia no canvas, no arrasto, no colar nem na regra de elemento fora da
    banda. `relatorio.reportElementDe(no)` é a fonte única (o `<chart>` em si não é elemento), usada em
    `relatorio` (`elementos`, `geometria`, Subir/Descer), `geometria` (`definirGeometria`, ordem z),
    `fragmento` (colar), `selecao`, `avisos` e `canvas` (cores). Uma linha cada.
  - **Canvas:** gráfico e código de barras como ícone e legenda (◔ pizza, ▥ barras, ∿ linhas com "dataset principal"
    ou "subDataset X"; código de barras com faixas e o tipo e a expressão), sem desenhar dados; o texto do arquivo entra
    por `textContent`. Os outros tipos de gráfico continuam hachurados com o nome da tag (agora visíveis). O inspector
    (card 9) não ganhou ícone próprio: mostra o nó genérico ▨ com a tag.
  - **Dataset do gráfico:** principal ou um subDataset existente, pela propriedade "Dataset" (`select` com
    "principal (padrão)" e os nomes da raiz). `fabrica.definirDatasetDoGrafico` cria `<dataset><datasetRun
subDataset="X"><connectionExpression>$P{REPORT_CONNECTION}` (sem a conexão a query do subDataset não roda) e, de
    volta ao principal, tira o `datasetRun` e o `<dataset>` que ficar vazio (o XML volta byte a byte). As expressões não
    mudam: a regra `referencia-inexistente` (card 13) aponta as que o dataset novo não tem. Criar subDataset continua
    só pela aba XML.
  - **Propriedades** (`propriedades-def.js`): as comuns (Posição, Elemento, Borda, Impressão, Avançado) partem do
    `<chart>` com **os mesmos ids** dos outros elementos, então a seleção múltipla gráfico + texto grava cada nó no
    caminho dele; grupo **Gráfico** com título, subtítulo, legenda, Dataset, as expressões (pizza: chave, valor, rótulo,
    circular; barras e linhas: série, categoria, valor, rótulo do **primeiro** `categorySeries`, rótulos dos eixos,
    orientação, e mostrar valores/linhas/pontos). Chave, valor, série e categoria são obrigatórias (o 4.0.0 não compila
    sem elas). Grupo **Código de barras** com o Código (obrigatório) e todos os atributos que o esquema dá ao componente
    (barbecue ou barcode4j: tipo, texto, dígito, larguras, rotação, avaliação). Os caminhos aceitam nome qualificado
    (`c:barbecue/c:codeExpression`); o nó criado vai para o namespace e o prefixo do componente
    (`esquema.posicaoDeInsercao` também aceita o nome qualificado).
  - **ƒx:** o editor de expressão usa `datasetDaPropriedade(no, propriedade)`: o dataset do nó mais fundo que já
    existe no caminho (`dados.datasetDosFilhos`). A expressão do gráfico ligado ao subDataset lista os campos dele
    mesmo antes de existir (o rótulo, por exemplo); antes, o contexto era o do nó selecionado (o principal).
  - **Sonda:** `Sonda.java` exporta o PDF depois do fill (o JFreeChart e os códigos de barras só desenham na
    exportação). Os jars acima foram copiados do ear para `IRW_JR_LIB`; o teste falha (não pula) se faltarem.
  - **Testes:** `graficos.test.mjs` (10: estrutura nos dois vocabulários e sem regra nova, código de barras e recusa com
    DTD, dataset principal ↔ subDataset, contexto das referências e do ƒx, propriedades do gráfico e do código de barras
    com barcode4j colado, colar, nenhuma edição fora do 4.0.0 e a **sonda**: os 3 gráficos no principal e no
    subDataset, barbecue Code128 e EAN13 e barcode4j Code128 carregam, compilam, preenchem e exportam em Java, Groovy e
    DTD, com fonte de dados fixa no subDataset (3 linhas) e com a conexão do relatório). `fabrica.test.mjs` e o teste
    da fábrica no Chrome deixam o código de barras de fora na `etiqueta_produto`. Chrome (`navegador-card19.mjs`, 16 verificações):
    paleta, Enter seguido, ícones, um passo de desfazer, Dataset pelo painel com a legenda do canvas, X no `<chart>`, ƒx
    com os campos do subDataset, recusa com DTD, gráfico sem `xmlns` com DTD e XSS do nome do subDataset; o relatório
    editado vai à sonda.
  - **Sankhya local** (12/12/2026, Oracle, roteiro `_ext/irw-card19/ponta-a-ponta.mjs` fora do repositório; WildFly não
    reiniciado; componentes de teste "iReportWeb", removidos): relatório gerado pela fábrica e pelas propriedades
    (pizza e barras de `TGFCAB` por `TIPMOV`, linhas pelo subDataset `PorEmpresa` com query própria, código de
    barras com texto) abre com os quatro ícones, compila sem erro e gera o PDF de 1 página com os dados. Único erro de
    página: `ZUd`, do GWT do Sankhya. Telas: (telas internas, não publicadas). **Base
    conferida:** `TSIGDG`, `TSIGEL`, `TSIBIGDG`, `TSIGBI` e `TSIDSG` sem componente de teste, nenhum título com
    "iReportWeb".
  - **Pendências:** várias séries no painel (só a primeira; as outras pela aba XML), `datasetParameter` do
    subDataset do gráfico (aba XML), `resetType`/`incrementType` do `<dataset>` (aba XML), criar subDataset pela
    interface, ícone do gráfico no inspector, barcode4j e os outros tipos de gráfico na paleta.
  - **Quedas intermitentes do card 16 no Chrome:** a causa era o fechamento atrasado dos diálogos, corrigido no card 18;
    ver o registro do card 18. O orçamento de tempo virtual volta a 60 s na integração.
  - **Revisão do card 19** (commits próprios; cada item com teste que falha sem a correção, conferido por mutação):
    1. **Seleção múltipla campo de texto + gráfico (médio).** `propriedadesComuns` usava a enumeração do primeiro nó:
       `evaluationTime="Auto"` (do textField) ia para o `<chart>`, que o 4.0.0 recusa. Agora intersecta as listas de
       valores dos nós (o tipo vem do primeiro que tem lista) e a validação recusa o resto.
    2. **Colar gráfico ligado a subDataset (baixo-médio).** As expressões eram conferidas no dataset principal do
       destino (aviso falso de `$F{}` ausente). Cada expressão usa `nomesDoDataset(datasetDoContexto(no))`; as das
       células do crosstab (null) ficam fora; o aviso cita o subDataset.
    3. **REPORT_MAX_COUNT nos datasetRun (baixo-médio).** `limitarLinhasDosSubrelatorios` (`index.jsp`, só ASCII) põe
       também um `datasetParameter` `REPORT_MAX_COUNT` = 500 em cada `JRDesignDatasetRun` de gráfico, crosstab,
       `jr:table` e `jr:list` (vale sobre o do usuário e sobre o mapa de parâmetros). Isso fecha o "avaliado e não
       feito" da revisão do card 15. `index-jsp.test.mjs`: subDataset de 10 mil linhas lê 500 no gráfico (10001 sem a
       correção) e na `jr:table` (50 páginas sem a correção). Limite: gráfico ou tabela dentro de `jr:list` ou de
       célula de crosstab não é visitado pelo `JRElementsVisitor` do 4.0.0.
    4. **Chrome da recusa prévia da paleta:** o Enter seguinte, sem clicar de novo na banda, cria o gráfico (sem a
       `recusaDeCriacao` na paleta, nada é criado).
    5. **Sonda das propriedades do painel:** gráficos e código de barras com todas as propriedades gravadas pelo painel
       (valores de exemplo do tipo do JR) carregam e compilam em XSD Java, XSD Groovy e DTD. Só compilar: o painel grava
       `customizerClass` e `theme` como texto livre, que o fill carregaria.
    6. **PDF417 duplicado:** o `components.xsd` repete o valor no `type` do barbecue; os valores das enumerações saem
       sem repetição (o esquema gerado continua igual ao XSD).
    7. **Mensagens do colar** citam o elemento dono (`pieChart`, `jr:table`) em vez de `<chart>` ou `<dataset>`. A
       lista de avisos já mostrava o gráfico (`noSelecionavel` sobe do `<chart>`).

### Dependências e paralelismo

```
1 ── 2 ─┬─ 3 ─┐
        ├─ 4 ─┼─ 7 (3,4) ; 8 (3,4) ; 9 (3,4) ; 10 (3,4) ; 12 (4)
        ├─ 5  │
        └─ 6 ─┴─ 11 (3,4,6)
D: 13 (8,9) ; 14 (10) ; 15 (6,11) ; 16 (11,12)
E: 17 (6,13) ; 18 (9,10,11) ; 19 (8,10)
```

| Leva | Cards em paralelo                                                         | Arquivos em comum                                                                                               |
| ---- | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| A    | 1 → 2 (sequenciais; a sonda de estáticos do 2 pode começar junto com o 1) | —                                                                                                               |
| B    | 3, 4, 5, 6                                                                | uma linha em `principal.js` (4, 5); `canvas.js` só no 4; `index.jsp` só no 6                                    |
| C    | 7, 8, 9, 10, 11, 12                                                       | `geometria.js` só no 7; `arquivo.js` só no 11; os demais em arquivos próprios, mais uma linha em `principal.js` |
| D    | 13, 14, 15, 16                                                            | `index.jsp` só no 15                                                                                            |
| E    | 17, 18, 19                                                                | 18 toca `base.css` e `layout.js`: fazer depois de 17 e 19                                                       |

A partir da leva B, **usar worktrees**, uma por card da leva. O conflito previsto é só a linha de registro em
`principal.js`, resolvida no merge.

---

## 4. Decisões

### Decisões tomadas (usuário, 11/12/2026)

- **D1. Executar código no servidor (compilar e preview):** **ligado, com a regra de permissão.** Limites e
  auditoria conforme 1.6. O usuário aceitou o risco residual: expressão Java/Groovy pode rodar DDL ou abrir outra
  conexão, e o rollback não desfaz isso.
- **D2. Critério de permissão:** **tela Relatórios Formatados**, com permissão de inclusão ou alteração, ou ser SUP.
  Falha fechado: sem API de permissão confiável, só o SUP.
- **D3. Gravar em TSIRFA:** **abrir e gravar pelo `service.sbr`** com a sessão do usuário, cópia de segurança antes
  e envio bloqueado se houver erro de compatibilidade. Sem caminho alternativo pelo JSP.
- **D3, refinamento (card 16, 12/12/2026):** a leitura é pelo `service.sbr`; a gravação, pelo
  `/mge/uploadArquivoServlet.mge`, o caminho da própria tela Relatórios Formatados: mesma sessão, permissões do
  usuário e sem SQL no JSP, que é o objetivo da D3. O editor lista só os relatórios que o usuário vê na tela
  Relatórios Formatados e grava pelo mesmo caminho da tela; outros serviços não são usados. Condições: envios
  serializados e conferidos depois de salvar; leitura só de NURFE que o usuário lista pela tela; aviso de que o ERP
  devolve o JRXML reescrito; conflito também pelo `DHALTER`; relatórios de teste removidos (registro do card 16).
- **D4. Comentários e linhas em branco:** **preservar.** Remover só no envio ao Sankhya, se o card 16 provar que
  quebram o cadastro.
- **D5. Linguagem padrão de relatório novo:** **java.** A linguagem dos arquivos abertos é preservada.
- **D6. Implantação:** **manual**, pelo Construtor de Componentes de BI.

### Decisões em aberto

Nenhuma que mude o desenho. A gravação em TSIRFA, que podia voltar ao usuário conforme a sonda do card 16, foi
resolvida como refinamento da D3 (acima).

A API de permissão do card 6 foi confirmada (1.6), então o critério "só SUP" ficou só como falha fechada.

---

## 5. Revisão crítica independente: o que foi feito com cada item

| #   | Item                                               | Situação                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --- | -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | sem fallback de usuário pela thread                | aceito (1.6, regra 1; aceite do card 6)                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 2   | XSS armazenado                                     | aceito (1.2; cards 2 e 16)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 3   | `podeExecutar`                                     | aceito. O card 6 confirmou o recurso `br.com.sankhya.core.cfg.RelFormatados` pelo próprio ERP (ligado às entidades `Relatorio` e `ArquivoRelatorio`) e a API `MGEAuthorizationManager` com as siglas `I`/`A`; falha fechada implementada e testada (1.6).                                                                                                                                                                                                                                                       |
| 4   | JRXML com DTD                                      | aceito (1.3, 1.4; cards 1, 3 e 8). Com DTD, a validação no servidor é a do próprio `JRXmlLoader` pela DTD (`validar-carga`).                                                                                                                                                                                                                                                                                                                                                                                    |
| 5   | estáticos e import map                             | aceito (1.7; card 2). Ressalva: a página não é Latin-1. O `contentType` é UTF-8, e só o fonte do JSP fica restrito ao Latin-1. Mesmo assim, o `@charset "UTF-8"` foi adotado porque não custa nada.                                                                                                                                                                                                                                                                                                             |
| 6   | `$P{}`, `$P!{}` e SQL Server                       | aceito. O fallback `WHERE 1=0` foi retirado, e não só corrigido: o `getMetaData()` dos dois drivers já não executa a query. Também foi incluído `$X{}`.                                                                                                                                                                                                                                                                                                                                                         |
| 7   | `INTO` e `OPENROWSET`/`OPENQUERY`/`OPENDATASOURCE` | aceito, com `REVOKE` e `DBMS_`/`UTL_` acrescentados                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| 8   | limites do preview                                 | aceito: thread dedicada, `Thread.stop` como último recurso, vaga liberada só no término, 409 e 503                                                                                                                                                                                                                                                                                                                                                                                                              |
| 9   | dependências                                       | aceito. O histórico passou para o card 1, o que resolve a aba XML. A criação de campo usa a fábrica (13 depende de 8). A sonda Java passou para o card 1.                                                                                                                                                                                                                                                                                                                                                       |
| 10  | contrato de documentos no card 1                   | aceito (1.3)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 11  | card 1 grande e validador XSD no cliente           | **parcialmente aceito.** O card 1 foi dividido em 1 e 2. A validação completa ficou no servidor (`validar-carga`) e o cliente não valida ordem nem cardinalidade. **Recusado:** tirar do cliente o esquema gerado e a checagem de "atributo ou elemento existe no 4.0.0". O JSON é necessário de qualquer forma para a ordem de inserção e para as enumerações das propriedades. A checagem é uma consulta a um conjunto e pega construções do Studio também no fluxo só-download, que não passa pelo servidor. |
| 12  | rascunho em IndexedDB                              | aceito (2.5)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 13  | gravação em TSIRFA                                 | aceito: sonda no início do card 16 e plano B pelo JSP retirado, em coerência com D3                                                                                                                                                                                                                                                                                                                                                                                                                             |
| 14  | Salvar para documento do Sankhya                   | aceito (2.4)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 15  | lacunas de UX e cortes                             | aceito (2.2, 2.3, 2.8)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 16  | `node --test` com pasta                            | aceito e conferido: com a pasta, falha no Node 24; com glob entre aspas, funciona                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 17  | interruptor de sistema                             | aceito no desenho (retirado); **revisto no card 15** por decisão de projeto: voltou como propriedade de sistema lida a cada requisição (1.6), além da permissão e da remoção do componente                                                                                                                                                                                                                                                                                                                      |
| 18  | Alt+setas                                          | aceito. Também trocados Ctrl+1/2/3 (troca de guia do Chrome, que a página não intercepta) por Alt+1/2/3, e F5 (recarregar) por Alt+3.                                                                                                                                                                                                                                                                                                                                                                           |

---

## 6. Estado final (integração de 12/12/2026)

Todos os cards (1 a 19) foram integrados na branch `ireportweb` do repositório do HUB Workbench. Em 14/12/2026 o
projeto passou a ter repositório próprio, com o histórico da pasta `iReportWeb/` (`git subtree split`): nos registros
dos cards, caminhos `iReportWeb/...`, "raiz" e `.worktrees/` se referem ao repositório antigo, e os comandos valem
aqui a partir da raiz (`npm test`, `npm run empacotar`, `npm run dev`). O detalhe de cada um, com testes e revisão, está no registro do
card (seção 3); esta seção resume o que foi entregue, os desvios do desenho e o que ficou pendente.

Na publicação do repositório (14/12/2026), as telas citadas nos registros ficaram de fora, porque
foram tiradas com as amostras antigas e com a base local de desenvolvimento (documentos internos, não publicados). As
imagens públicas, feitas com as amostras fictícias, estão em `docs/imagens/`.

### Entregue por card

| Card | Entregue                                                                                                                                                                                       |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | Núcleo: leitura e gravação do JRXML com round-trip sem perda, modelo do relatório, documentos, histórico (desfazer/refazer) e a sonda do JR 4.0.0.                                             |
| 2    | Casca do dashboard, empacotamento (`empacotar.mjs`) e implantação pelo Construtor de Componentes de BI; canvas com bandas e elementos.                                                         |
| 3    | Compatibilidade no cliente: dois vocabulários (XSD e DTD), regras essenciais, conversão do Studio 6 e recusa do JRXML 7.                                                                       |
| 4    | Geometria: seleção, mover e redimensionar, snap, guias, teclado e zoom.                                                                                                                        |
| 5    | Aba XML com aplicação da pendência e cursor no erro.                                                                                                                                           |
| 6    | Backend base no `index.jsp`: sessão, permissão (`podeExecutar`), `validar-carga`, dicionário e `metadados-query`.                                                                              |
| 7    | Alinhar, distribuir, tamanho, ordem z e área de transferência.                                                                                                                                 |
| 8    | Paleta e fábrica de elementos (arrastar, desenhar a caixa, Enter no item).                                                                                                                     |
| 9    | Report Inspector (árvore).                                                                                                                                                                     |
| 10   | Painel de propriedades e barra de texto.                                                                                                                                                       |
| 11   | Avisos e barra de status, salvar por origem e rascunho no IndexedDB.                                                                                                                           |
| 12   | Abas de documento e navegação para subrelatórios.                                                                                                                                              |
| 13   | Cadastro de campos, parâmetros, variáveis, grupos e estilos, com renomear que atualiza os usos.                                                                                                |
| 14   | Editor de expressões (ƒx) com lista do dataset, trechos e verificação enquanto se digita.                                                                                                      |
| 15   | Compilar e preview PDF no servidor, com limites (500 linhas, 50 páginas, 30 s), auditoria e interruptor.                                                                                       |
| 16   | Relatórios Formatados do Sankhya: abrir pelo `service.sbr`, salvar pelo servlet da própria tela, com cópia de segurança e conferência.                                                         |
| 17   | Editor da query com dicionário e Ler campos (`metadados-query`).                                                                                                                               |
| 18   | Acabamento de UX: barra com ⋯ Mais, lista de atalhos, estado vazio completo, rolagem por documento, réguas por tema, auditoria de contraste e foco, correção do `close` atrasado dos diálogos. |
| 19   | Gráficos de pizza, barras e linhas e código de barras (barbecue) na paleta, com grupos próprios no painel e dataset do gráfico.                                                                |

### Desvios do desenho

Cada um está justificado no registro do card citado.

- **Dois vocabulários no esquema** (XSD e DTD) em vez de um só (card 3); regra da altura do groupHeader com
  `splitType="Immediate"` diferente da pedida na revisão (card 3).
- **Barra de texto** sempre visível e desabilitada sem texto na seleção (card 10).
- **Rascunho** 2 s depois da mudança, e não a cada 30 s (card 11).
- **Categoria Grupos** sempre visível no inspector, para o Novo do primeiro grupo (card 13).
- **Editor de expressões** grava pelo `editar` do canvas, e não pelo `gravar(texto)` do contrato, para expressão e
  class mudarem num passo só (card 14).
- **Fill** com `JRFiller.createFiller` na thread dedicada, e não `AsynchronousFillHandle` (card 15).
- **Gravação em TSIRFA** pelo servlet de upload da tela Relatórios Formatados (refinamento da D3, card 16).
- **Query:** sem escolha de dataset dentro do diálogo; o dataset vem da seleção (card 17).
- **Barra de ferramentas** por prioridade, com o menu ⋯ Mais, em vez de grupos que viram menus abaixo de 1100 px; abaixo
  de 1100 px, paleta e inspector (◧) e propriedades (◨) viram gavetas em vez da coluna de abas; Ctrl+O vale também em
  campos (card 18).
- **Gráfico como elemento:** `relatorio.reportElementDe` passou a ser a fonte única do `reportElement`, tocando
  arquivos de outros cards (card 19).

### Pendências conhecidas

Lista única; nenhuma impede o uso descrito no README.

1. **SQL Server real:** nada foi testado num Sankhya com SQL Server. A `metadados-query` (Ler campos) está desligada
   nesse dialeto até o roteiro de validação do SQL Server (documento interno, não publicado) provar que o `getMetaData` do driver
   descreve sem executar; o preview no SQL Server também não foi exercitado (cards 6, 15 e 17).
2. **Permissão com um usuário sem acesso:** a base local não tem usuário sem permissão em Relatórios Formatados com
   senha conhecida. O `podeExecutar`, a recusa do compilar e preview e a leitura só de relatórios que o usuário lista
   foram provados pela API real e por dublês, não com um segundo usuário logado (cards 6, 15
   e 16).
3. **Gráficos:** várias séries no painel (só a primeira; as outras pela aba XML), `datasetParameter` do subDataset do
   gráfico, `resetType`/`incrementType` do `<dataset>`, criar subDataset pela interface, ícone próprio do gráfico no
   inspector, barcode4j e os outros tipos de gráfico na paleta (card 19). QR Code não existe no JR 4.0.0.
4. **Query:** formatação do SQL (opcional, não feita); escolher o dataset dentro do diálogo e "Editar query" no menu
   do inspector; `$X{}` fora da contagem de usos e da regra `referencia-inexistente`, embora o diálogo avise o
   parâmetro ausente (cards 13 e 17).
5. **Renomear um campo** não muda a coluna da query: o `field` que deixa de bater com o SQL fica nulo no fill, sem
   aviso (card 13; o Ler campos mostra a diferença).
6. **Inspector:** Renomear e Excluir de subDataset e scriptlet só pela aba XML (card 13).
7. **Rascunho:** dois documentos locais com o mesmo nome dividem a chave (só o primeiro grava); documento malformado
   não tem rascunho (card 11).
8. **REPORT_MAX_COUNT** não alcança gráfico ou tabela dentro de `jr:list` ou de célula de crosstab, que o
   `JRElementsVisitor` do 4.0.0 não visita (card 19, revisão item 3).
9. **Metaspace:** as classes geradas a cada compilação ficam no Metaspace do WildFly (risco registrado na pesquisa de
   compatibilidade, documento interno, não publicado; card 15).
10. **Menu do Sankhya sobre o editor:** não conferido dentro do `system.jsp` (o componente só abre pelo
    `Dashboard.html5` sem dashboard cadastrado); por ser flutuante no 4.36, não muda a largura (card 18).
11. **Arrasto da paleta:** o tamanho aparece no arrasto, mas não ao desenhar a caixa (card 18).
12. **Relatórios de outros tipos** (nota, boleto…) ficam de fora, como na tela Relatórios Formatados (card 16).
13. **Nome de arquivo acentuado** não pode ser salvo no Sankhya (o envio da tela troca o nome); o editor recusa e
    oferece Baixar cópia (card 16).
