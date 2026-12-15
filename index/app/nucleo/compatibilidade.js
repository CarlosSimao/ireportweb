// Compatibilidade com o JasperReports 4.0.0 do servidor (DESENHO.md 1.5): conversões aplicadas ao abrir e regras
// essenciais. A validação completa é a do servidor (validar-carga); aqui fica o que é barato e vale fora dele.
// As mensagens podem conter texto do arquivo (nomes, valores): exibir só por textContent.

import {
  SUFIXO_DA_VARIAVEL_DO_GRUPO,
  VARIAVEIS_EMBUTIDAS_DO_RELATORIO,
  VARIAVEIS_EMBUTIDAS_DO_SUBDATASET,
  datasetDoContexto,
  referenciasInexistentes,
} from './dados.js';
import { ehElemento, filho, filhos } from './dom.js';
import { definicao, nomeQualificado } from './esquema.js';
import { alturaMaximaDaBanda } from './geometria.js';
import { ehInteiroDoJava, elementos, geometria, pagina, secoes } from './relatorio.js';

const NO_ELEMENTO = 1;
const NO_TEXTO = 3;
const NO_COMENTARIO = 8;
const NS_XMLNS = 'http://www.w3.org/2000/xmlns/';
const NS_XSI = 'http://www.w3.org/2001/XMLSchema-instance';

// ---------------------------------------------------------------------------------------------------------------
// Conversões ao abrir
// ---------------------------------------------------------------------------------------------------------------

const LINE_SPACING_DO_JR400 = ['Single', '1_1_2', 'Double'];

// Lista as construções do Studio que o JR 4.0.0 recusa, cada uma com {no, mensagem, aplicar()}. Nada muda no
// documento até aplicar() ser chamado: documentos.js aplica todas num único passo do histórico.
export function conversoesParaJr400(doc) {
  return todosOsElementos(doc).flatMap((no) =>
    [
      converterUuid,
      converterTextAdjust,
      converterKind,
      converterParagraph,
      converterPatternExpression,
      converterTamanhoFracionado,
    ]
      .map((converter) => converter(no))
      .filter(Boolean),
  );
}

function converterUuid(no) {
  if (!no.hasAttribute('uuid')) return null;
  return {
    no,
    mensagem: `uuid removido de ${no.localName}: o JR 4.0.0 não aceita o atributo.`,
    aplicar: () => no.removeAttribute('uuid'),
  };
}

function converterTextAdjust(no) {
  if (!no.hasAttribute('textAdjust')) return null;
  const valor = no.getAttribute('textAdjust');
  if (valor === 'StretchHeight') {
    return {
      no,
      mensagem: 'textAdjust="StretchHeight" convertido em isStretchWithOverflow="true".',
      aplicar: () => {
        no.removeAttribute('textAdjust');
        no.setAttribute('isStretchWithOverflow', 'true');
      },
    };
  }
  return {
    no,
    mensagem: `textAdjust="${valor}" removido: não há equivalente no JR 4.0.0.`,
    aplicar: () => no.removeAttribute('textAdjust'),
  };
}

function converterKind(no) {
  if (!ehElemento(no, 'reportElement') || !no.hasAttribute('kind')) return null;
  return {
    no,
    mensagem: 'kind removido do reportElement: o JR 4.0.0 não aceita o atributo.',
    aplicar: () => no.removeAttribute('kind'),
  };
}

// lineSpacing Single/1_1_2/Double vai para o pai (textElement ou style); o resto do paragraph não tem equivalente.
function converterParagraph(no) {
  if (!ehElemento(no, 'paragraph')) return null;
  const pai = no.parentNode;
  const lineSpacing = no.getAttribute('lineSpacing');
  const aproveitado = LINE_SPACING_DO_JR400.includes(lineSpacing) ? lineSpacing : null;
  const descartados = [
    ...Array.from(no.attributes, (atributo) => atributo.name).filter(
      (nome) => !(nome === 'lineSpacing' && aproveitado),
    ),
    ...filhos(no).map((filhoDoParagraph) => filhoDoParagraph.localName),
  ];
  const detalhes = [
    aproveitado && `lineSpacing="${aproveitado}" passou para o ${pai.localName}`,
    descartados.length && `descartado sem equivalente no JR 4.0.0: ${descartados.join(', ')}`,
  ].filter(Boolean);
  return {
    no: pai,
    mensagem: ['paragraph removido', ...detalhes].join('; ') + '.',
    aplicar: () => {
      if (aproveitado) pai.setAttribute('lineSpacing', aproveitado);
      pai.removeChild(no);
    },
  };
}

// Só o patternExpression do JasperReports: o c:patternExpression do barcode4j existe no 4.0.0.
function converterPatternExpression(no) {
  if (!ehElemento(no, 'patternExpression')) return null;
  const pai = no.parentNode;
  const pattern = pai.getAttribute('pattern');
  const situacao = pattern
    ? `o pattern estático "${pattern}" foi mantido`
    : 'não há pattern estático';
  return {
    no: pai,
    mensagem: `patternExpression removido (o JR 4.0.0 só aceita pattern estático); ${situacao}.`,
    aplicar: () => pai.removeChild(no),
  };
}

// O Studio grava tamanho de fonte fracionado ("10.5"); o JR 4.0.0 lê com Integer.parseInt e recusa o arquivo.
const TAMANHO_FRACIONADO = /^\d*\.\d+$/;
const ATRIBUTO_DE_TAMANHO = new Map([
  ['jr:font', 'size'],
  ['jr:style', 'fontSize'],
]);

function converterTamanhoFracionado(no) {
  const atributo = ATRIBUTO_DE_TAMANHO.get(nomeQualificado(no));
  const valor = atributo && no.getAttribute(atributo);
  if (!valor || !TAMANHO_FRACIONADO.test(valor)) return null;
  const arredondado = String(Math.round(Number(valor)));
  return {
    no,
    mensagem: `${atributo}="${valor}" arredondado para ${arredondado}: o JR 4.0.0 só aceita tamanho inteiro.`,
    aplicar: () => no.setAttribute(atributo, arredondado),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Regras essenciais
// ---------------------------------------------------------------------------------------------------------------

const DEFINICOES_COM_NOME_UNICO_POR_DATASET = ['parameter', 'field', 'variable', 'group'];
const PADDINGS = ['padding', 'topPadding', 'leftPadding', 'bottomPadding', 'rightPadding'];
const CELULAS_DA_TABELA = [
  'tableHeader',
  'tableFooter',
  'columnHeader',
  'columnFooter',
  'detailCell',
  'cell',
];
// Atributos que o JR 4.0.0 lê com Integer.parseInt, pelo nome qualificado do elemento.
const ATRIBUTOS_INTEIROS = new Map([
  [
    'jr:jasperReport',
    [
      'pageWidth',
      'pageHeight',
      'columnCount',
      'columnWidth',
      'columnSpacing',
      'leftMargin',
      'rightMargin',
      'topMargin',
      'bottomMargin',
    ],
  ],
  ['jr:band', ['height']],
  ['jr:reportElement', ['x', 'y', 'width', 'height']],
  ['jr:font', ['size']],
  ['jr:style', ['fontSize', ...PADDINGS]],
  ['jr:box', PADDINGS],
  ['c:column', ['width']],
  ['c:columnGroup', ['width']],
  ...CELULAS_DA_TABELA.map((celula) => [`c:${celula}`, ['height']]),
]);
const SINTAXE_POSTERIOR_AO_JAVA_15 = [
  { padrao: /<\s*>/, nome: 'diamond <>' },
  { padrao: /->/, nome: 'lambda ->' },
  { padrao: /\btry\s*\(/, nome: 'try-with-resources' },
  { padrao: /::/, nome: 'referência de método ::' },
  { padrao: /\b0[bB][01]/, nome: 'literal binário 0b' },
  { padrao: /\b\d[\d_]*_\d/, nome: 'número com _' },
];
// Literais e comentários Java, para que "<>" ou "->" dentro de uma string não contem.
const LITERAIS_E_COMENTARIOS = /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g;
const REFERENCIA_SIMPLES = /^\$([FV])\{([^}]+)\}$/;
const CLASSE_PADRAO = 'java.lang.String';
// Sem class, o valor é convertido para String. Destas classes o cast compila; das outras, não (em Java).
const CLASSES_QUE_ACEITAM_STRING = new Set([
  CLASSE_PADRAO,
  'java.lang.Object',
  'java.lang.CharSequence',
  'java.lang.Comparable',
  'java.io.Serializable',
]);
const CAMINHO_LOCAL_EM_LITERAL = /"(?:[A-Za-z]:(?:\\\\|\/)|\/home\/)/;
const EXPRESSAO_DO_SUBREPORT = /^\$P\{SUBREPORT_DIR\}\s*\+\s*"([^"\\]+)\.jasper"$/;
// Famílias das extensões de fonte do servidor: skw-ireport-pdf-fonts.jar e jasperreports-fonts-4.0.0.jar.
export const FAMILIAS_DO_SERVIDOR = new Set([
  'Arial',
  'Arial Black',
  'Arial Narrow',
  'Book Antiqua',
  'Calibri',
  'Calibri Light',
  'Comic Sans MS',
  'Courier New',
  'Georgia',
  'Kontor',
  'Tahoma',
  'Times New Roman',
  'Verdana',
  'c39hrp48dhtt',
  'DejaVu Sans',
  'DejaVu Sans Mono',
  'DejaVu Serif',
  'SansSerif',
  'Serif',
  'Monospaced',
]);
const LINHA_EM_BRANCO = /\n[ \t]*\n/;

// {id, severidade, verificar(doc) → [{no, mensagem}]}. Rodam sobre o documento inteiro; cada ocorrência leva o nó,
// para a interface selecionar o elemento.
export const regras = [
  { id: 'esquema', severidade: 'erro', verificar: verificarEsquema },
  { id: 'numero-invalido', severidade: 'erro', verificar: verificarNumeros },
  { id: 'elemento-fora-da-banda', severidade: 'erro', verificar: verificarElementosForaDaBanda },
  {
    id: 'banda-maior-que-a-pagina',
    severidade: 'erro',
    verificar: verificarBandasMaioresQueAPagina,
  },
  { id: 'colunas-maiores-que-a-pagina', severidade: 'erro', verificar: verificarLarguraDasColunas },
  { id: 'variavel-embutida', severidade: 'erro', verificar: verificarVariaveisEmbutidas },
  { id: 'nome-duplicado', severidade: 'erro', verificar: verificarNomesDuplicados },
  // Card 13: $P/$P!/$F/$V{} e atributos (style, grupos, toVariable, sortField, datasetParameter) sem definição.
  { id: 'referencia-inexistente', severidade: 'erro', verificar: referenciasInexistentes },
  { id: 'java-posterior-ao-1.5', severidade: 'aviso', verificar: verificarSintaxeJava },
  { id: 'class-ausente-java', severidade: 'erro', verificar: verificarClassAusenteEmJava },
  { id: 'cifra-em-gstring-groovy', severidade: 'erro', verificar: verificarCifraEmGString },
  { id: 'class-ausente', severidade: 'aviso', verificar: verificarClassAusenteEmGroovy },
  { id: 'y-negativo', severidade: 'aviso', verificar: verificarYNegativo },
  { id: 'imagem-com-caminho-local', severidade: 'aviso', verificar: verificarImagensLocais },
  { id: 'subreport-fora-da-convencao', severidade: 'aviso', verificar: verificarSubreports },
  { id: 'fonte-fora-do-servidor', severidade: 'aviso', verificar: verificarFontes },
  {
    id: 'comentario-ou-linha-em-branco',
    severidade: 'aviso',
    verificar: verificarComentariosELinhasEmBranco,
  },
];

// [{regra, severidade, no, mensagem}] de todas as regras.
export function verificarCompatibilidade(doc) {
  return regras.flatMap(({ id, severidade, verificar }) =>
    verificar(doc).map((ocorrencia) => ({ regra: id, severidade, ...ocorrencia })),
  );
}

// Só o elemento desconhecido mais externo é apontado: os filhos dele seriam ruído.
function verificarEsquema(doc) {
  const ocorrencias = [];
  const visitar = (no) => {
    const definicaoDoNo = definicao(no);
    if (!definicaoDoNo) {
      ocorrencias.push({ no, mensagem: `O elemento ${no.nodeName} não existe no JR 4.0.0.` });
      return;
    }
    ocorrencias.push(...atributosForaDoEsquema(no, definicaoDoNo.atributos));
    filhos(no).forEach(visitar);
  };
  visitar(doc.documentElement);
  return ocorrencias;
}

function atributosForaDoEsquema(no, atributosDoEsquema) {
  const ocorrencias = [];
  for (const atributo of Array.from(no.attributes)) {
    if (atributo.namespaceURI === NS_XMLNS || atributo.namespaceURI === NS_XSI) continue;
    const descricao =
      !atributo.namespaceURI &&
      Object.prototype.hasOwnProperty.call(atributosDoEsquema, atributo.name)
        ? atributosDoEsquema[atributo.name]
        : null;
    if (!descricao) {
      ocorrencias.push({
        no,
        mensagem: `O atributo ${atributo.name} não existe em ${no.localName} no JR 4.0.0.`,
      });
    } else if (descricao.valores && !descricao.valores.includes(atributo.value)) {
      ocorrencias.push({
        no,
        mensagem: `${atributo.name}="${atributo.value}" não é aceito no JR 4.0.0 (${descricao.valores.join(', ')}).`,
      });
    }
  }
  return ocorrencias;
}

// "10.5" e "2147483648" passam no XSD (NMTOKEN, unsignedInt) e falham ao carregar (NumberFormatException).
function verificarNumeros(doc) {
  return todosOsElementos(doc).flatMap((no) =>
    (ATRIBUTOS_INTEIROS.get(nomeQualificado(no)) ?? [])
      .filter((nome) => no.hasAttribute(nome) && !ehInteiroDoJava(no.getAttribute(nome)))
      .map((nome) => ({
        no,
        mensagem: `${nome}="${no.getAttribute(nome)}" precisa ser um número inteiro de até 2147483647.`,
      })),
  );
}

// Banda com altura inválida já sai em numero-invalido; medir contra o padrão 0 só daria ruído.
function verificarElementosForaDaBanda(doc) {
  const comAlturaValida = secoes(doc).filter(
    (secao) => !secao.no.hasAttribute('height') || ehInteiroDoJava(secao.no.getAttribute('height')),
  );
  return comAlturaValida.flatMap((secao) =>
    elementos(secao.no)
      .filter((elemento) => fundoDoElemento(elemento) > secao.altura)
      .map((elemento) => ({
        no: elemento,
        mensagem: `O elemento vai até y=${fundoDoElemento(elemento)}, abaixo da banda ${secao.secao} (altura ${secao.altura}).`,
      })),
  );
}

function fundoDoElemento(elemento) {
  const { y, height } = geometria(elemento);
  return y + height;
}

// A conta é a do JRVerifier 4.0.0, numa fonte só: geometria.alturaMaximaDaBanda (DESENHO.md 1.5). Quando uma soma
// passa da página, cada banda dela acima do próprio máximo (com as outras como estão) é apontada.
function verificarBandasMaioresQueAPagina(doc) {
  return secoes(doc).flatMap((secao) => {
    const maxima = alturaMaximaDaBanda(secao.no);
    if (secao.altura <= maxima) return [];
    return [
      {
        no: secao.no,
        mensagem: `A banda ${secao.secao} (altura ${secao.altura}) passa da altura que o JR 4.0.0 aceita com as outras bandas como estão (${Math.max(0, maxima)}).`,
      },
    ];
  });
}

function verificarLarguraDasColunas(doc) {
  const raiz = doc.documentElement;
  const { pageWidth, leftMargin, rightMargin } = pagina(doc);
  const quantidade = inteiroOuPadraoDoEsquema(raiz, 'columnCount');
  const espaco = inteiroOuPadraoDoEsquema(raiz, 'columnSpacing');
  const largura = inteiroOuPadraoDoEsquema(raiz, 'columnWidth');
  const total = largura * quantidade + espaco * (quantidade - 1) + leftMargin + rightMargin;
  if (total <= pageWidth) return [];
  return [
    {
      no: raiz,
      mensagem: `Colunas e margens somam ${total}, mais que a largura da página (${pageWidth}).`,
    },
  ];
}

function verificarVariaveisEmbutidas(doc) {
  const raiz = doc.documentElement;
  const datasets = [
    { no: raiz, embutidas: VARIAVEIS_EMBUTIDAS_DO_RELATORIO },
    ...filhos(raiz, 'subDataset').map((no) => ({
      no,
      embutidas: VARIAVEIS_EMBUTIDAS_DO_SUBDATASET,
    })),
  ];
  return datasets.flatMap(({ no, embutidas }) => {
    const dosGrupos = filhos(no, 'group').map(
      (grupo) => grupo.getAttribute('name') + SUFIXO_DA_VARIAVEL_DO_GRUPO,
    );
    return filhos(no, 'variable')
      .filter((variavel) => [...embutidas, ...dosGrupos].includes(variavel.getAttribute('name')))
      .map((variavel) => ({
        no: variavel,
        mensagem: `A variável ${variavel.getAttribute('name')} já existe embutida no JasperReports.`,
      }));
  });
}

// Parâmetros, campos, variáveis e grupos são únicos por dataset; estilos, no relatório.
function verificarNomesDuplicados(doc) {
  const raiz = doc.documentElement;
  const listas = [
    ...[raiz, ...filhos(raiz, 'subDataset')].flatMap((dataset) =>
      DEFINICOES_COM_NOME_UNICO_POR_DATASET.map((tipo) => filhos(dataset, tipo)),
    ),
    filhos(raiz, 'style'),
  ];
  return listas.flatMap(repetidos).map((no) => ({
    no,
    mensagem: `Já existe ${no.localName} com o nome ${no.getAttribute('name')}.`,
  }));
}

function repetidos(nos) {
  const vistos = new Set();
  return nos.filter((no) => {
    const nome = no.getAttribute('name');
    const repetido = vistos.has(nome);
    vistos.add(nome);
    return repetido;
  });
}

// Heurística: o JDT do servidor compila em nível 1.5. Relatórios Groovy aceitam essa sintaxe e ficam de fora.
function verificarSintaxeJava(doc) {
  if (!ehRelatorioJava(doc)) return [];
  return expressoes(doc).flatMap((no) =>
    sintaxePosteriorAoJava15(no.textContent).map((nome) => ({
      no,
      mensagem: `A expressão usa ${nome}, que o compilador do servidor (Java 1.5) recusa.`,
    })),
  );
}

// Nomes das construções posteriores ao Java 1.5 na expressão, fora de strings e comentários (heurística).
export function sintaxePosteriorAoJava15(expressao) {
  const codigo = expressao.replace(LITERAIS_E_COMENTARIOS, '""');
  return SINTAXE_POSTERIOR_AO_JAVA_15.filter(({ padrao }) => padrao.test(codigo)).map(
    ({ nome }) => nome,
  );
}

// Em Groovy, "..." é GString: um $ que não abre ${} nem identificador não compila ("illegal string body character
// after dollar sign"). Aspas simples e comentários não interpolam e são pulados; \$ é o escape.
const CIFRA_SOLTA_NA_GSTRING = /\\.|\$(?![{A-Za-z_])/g;

export function temCifraSoltaEmGString(expressao) {
  return (expressao.match(LITERAIS_E_COMENTARIOS) ?? []).some(
    (trecho) =>
      trecho.startsWith('"') &&
      (trecho.match(CIFRA_SOLTA_NA_GSTRING) ?? []).some((achado) => achado === '$'),
  );
}

export const MENSAGEM_DE_CIFRA_SOLTA =
  'Em Groovy, "$" solto dentro de aspas duplas não compila. Escape com \\$ ("R\\$ ") ou use aspas simples (\'R$ \').';

function verificarCifraEmGString(doc) {
  if (!ehRelatorioGroovy(doc)) return [];
  return expressoes(doc)
    .filter((no) => temCifraSoltaEmGString(no.textContent))
    .map((no) => ({
      no,
      mensagem: `${no.localName}: ${MENSAGEM_DE_CIFRA_SOLTA}`,
    }));
}

export function ehRelatorioGroovy(doc) {
  return (doc.documentElement.getAttribute('language') || '').toLowerCase() === 'groovy';
}

// Em Java, o cast para String não compila ("Cannot cast from BigDecimal to String"); provado na sonda.
function verificarClassAusenteEmJava(doc) {
  if (!ehRelatorioJava(doc)) return [];
  return textFieldsSemClass(doc).map(({ no, referencia, classe }) => ({
    no,
    mensagem: `${referencia} é ${classe} e o textFieldExpression não declara class: em Java não compila.`,
  }));
}

// Em Groovy compila, mas o valor vira String e o pattern numérico ou de data não se aplica.
function verificarClassAusenteEmGroovy(doc) {
  if (ehRelatorioJava(doc)) return [];
  return textFieldsSemClass(doc).map(({ no, referencia, classe }) => ({
    no,
    mensagem: `${referencia} é ${classe}, mas o textFieldExpression não declara class: o pattern não se aplica.`,
  }));
}

// textFieldExpression sem class que é só $F{x} ou $V{x} de um tipo que não aceita virar String, resolvido no dataset
// do contexto (o subDataset de jr:table e jr:list, o principal fora deles).
function textFieldsSemClass(doc) {
  return todosOsElementos(doc)
    .filter((no) => ehElemento(no, 'textFieldExpression') && !no.hasAttribute('class'))
    .flatMap((no) => {
      const [referencia, tipo, nome] = no.textContent.trim().match(REFERENCIA_SIMPLES) ?? [];
      const dataset = referencia && datasetDoContexto(no);
      const definicoes = dataset ? filhos(dataset, tipo === 'F' ? 'field' : 'variable') : [];
      const classe = classesPorNome(definicoes).get(nome);
      if (!classe || CLASSES_QUE_ACEITAM_STRING.has(classe)) return [];
      return [{ no, referencia, classe }];
    });
}

export function ehRelatorioJava(doc) {
  return (doc.documentElement.getAttribute('language') || 'java').toLowerCase() === 'java';
}

function classesPorNome(definicoes) {
  return new Map(
    definicoes.map((no) => [no.getAttribute('name'), no.getAttribute('class') || CLASSE_PADRAO]),
  );
}

function verificarYNegativo(doc) {
  return todosOsElementos(doc)
    .filter((no) => ehElemento(no, 'reportElement') && inteiro(no, 'y', 0) < 0)
    .map((no) => ({ no: no.parentNode, mensagem: `y=${no.getAttribute('y')} é negativo.` }));
}

function verificarImagensLocais(doc) {
  return todosOsElementos(doc)
    .filter(
      (no) => ehElemento(no, 'imageExpression') && CAMINHO_LOCAL_EM_LITERAL.test(no.textContent),
    )
    .map((no) => ({
      no: no.parentNode,
      mensagem: 'A imagem aponta para um caminho local, que o servidor não enxerga.',
    }));
}

// Convenção do ERP para associar o subrelatório ao arquivo de TSIRFA: $P{SUBREPORT_DIR} + "X.jasper" e key="X".
function verificarSubreports(doc) {
  return todosOsElementos(doc)
    .filter((no) => ehElemento(no, 'subreport'))
    .filter((no) => {
      const expressao = filho(no, 'subreportExpression')?.textContent.trim() ?? '';
      const [, arquivo] = expressao.match(EXPRESSAO_DO_SUBREPORT) ?? [];
      return !arquivo || filho(no, 'reportElement')?.getAttribute('key') !== arquivo;
    })
    .map((no) => ({
      no,
      mensagem: 'O subreport não segue a convenção $P{SUBREPORT_DIR} + "X.jasper" com key="X".',
    }));
}

function verificarFontes(doc) {
  return todosOsElementos(doc)
    .filter(
      (no) => no.hasAttribute('fontName') && !FAMILIAS_DO_SERVIDOR.has(no.getAttribute('fontName')),
    )
    .map((no) => ({
      no,
      mensagem: `A fonte ${no.getAttribute('fontName')} não está no servidor: no PDF ela é trocada.`,
    }));
}

// D4: a skill diz que comentários e linhas em branco quebram o cadastro; o card 16 confirma. Uma ocorrência por
// comentário e uma só para as linhas em branco.
function verificarComentariosELinhasEmBranco(doc) {
  const ocorrencias = [];
  let temLinhaEmBranco = false;
  const visitar = (no) => {
    for (let atual = no.firstChild; atual; atual = atual.nextSibling) {
      if (atual.nodeType === NO_COMENTARIO) {
        ocorrencias.push({
          no: no.nodeType === NO_ELEMENTO ? no : doc.documentElement,
          mensagem: 'Comentário XML.',
        });
      } else if (
        atual.nodeType === NO_TEXTO &&
        !atual.data.trim() &&
        LINHA_EM_BRANCO.test(atual.data)
      ) {
        temLinhaEmBranco = true;
      } else if (atual.nodeType === NO_ELEMENTO) {
        visitar(atual);
      }
    }
  };
  visitar(doc);
  if (temLinhaEmBranco)
    ocorrencias.push({ no: doc.documentElement, mensagem: 'O arquivo tem linhas em branco.' });
  return ocorrencias;
}

// ---------------------------------------------------------------------------------------------------------------

function todosOsElementos(doc) {
  const lista = [];
  const visitar = (no) => {
    lista.push(no);
    filhos(no).forEach(visitar);
  };
  visitar(doc.documentElement);
  return lista;
}

function expressoes(doc) {
  return todosOsElementos(doc).filter((no) => no.localName.endsWith('Expression'));
}

function inteiroOuPadraoDoEsquema(no, atributo) {
  return inteiro(no, atributo, Number(definicao(no).atributos[atributo].padrao));
}

function inteiro(no, atributo, padrao) {
  const valor = no.getAttribute(atributo);
  return ehInteiroDoJava(valor) ? Number(valor) : padrao;
}
