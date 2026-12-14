// Propriedades do painel (card 10, DESENHO.md 2.2) e a leitura e gravação delas no DOM do JRXML.
// Cada propriedade aponta um atributo, ou o conteúdo (CDATA) de um nó, por um caminho de filhos a partir do nó
// selecionado. Tipo, enumeração, padrão e obrigatoriedade vêm do esquema do JR 4.0.0 do documento (xsd ou dtd,
// esquema.js): o que o vocabulário do documento não tem não aparece, e nenhuma gravação cria atributo ou nó fora
// dele. Nós novos entram na posição que o esquema exige, e atributos novos na ordem do esquema.

import { FAMILIAS_DO_SERVIDOR } from './compatibilidade.js';
import { CLASSES_SUGERIDAS, datasetDe, datasetDosFilhos, validarClasse } from './dados.js';
import { criarElemento, definirTextoCdata, ehElemento, filho, filhos } from './dom.js';
import {
  NS_COMPONENTES,
  definicao,
  definicaoPorNome,
  nomeQualificado,
  posicaoDeInsercao,
  qualificar,
} from './esquema.js';
import { codigoDeBarrasDe, conjuntoDoGrafico, definirDatasetDoGrafico } from './fabrica.js';
import {
  alturaMaximaDaBanda,
  alturaMinimaDaBanda,
  contentorDoElemento,
  removerElementos,
  tamanhoDoContentor,
} from './geometria.js';
import { ehInteiroDoJava, geometria, pagina, reportElementDe } from './relatorio.js';

const NO_ELEMENTO = 1;
const NO_TEXTO = 3;
const GRUPOS = {
  pagina: 'Página',
  relatorio: 'Relatório',
  banda: 'Banda',
  posicao: 'Posição',
  elemento: 'Elemento',
  texto: 'Texto',
  fonte: 'Fonte',
  borda: 'Borda e recuo',
  imagem: 'Imagem',
  linha: 'Linha',
  subrelatorio: 'Subrelatório',
  quebra: 'Quebra',
  impressao: 'Impressão',
  parametro: 'Parâmetro',
  campo: 'Campo',
  variavel: 'Variável',
  grupo: 'Grupo',
  estilo: 'Estilo',
  condicao: 'Estilo condicional',
  grafico: 'Gráfico',
  codigoDeBarras: 'Código de barras',
  avancado: 'Avançado',
};
const BOOLEANOS = ['true', 'false'];
const ATRIBUTO_DO_NOME = 'name';
// O <style> de um conditionalStyle não tem nome nem é o padrão do relatório.
const ATRIBUTOS_SO_DO_ESTILO_COM_NOME = [ATRIBUTO_DO_NOME, 'isDefault'];
const ATRIBUTO_DO_ESTILO_PAI = 'style';
// Bordas antigas e fonte de PDF: existem no 4.0.0, mas não são oferecidas (DESENHO.md 1.5). Nos elementos elas ficam
// em box e font, fora do painel; no style são atributos da raiz.
const ATRIBUTOS_ANTIGOS =
  /^(pdfFontName|pdfEncoding|isPdfEmbedded|(top|left|bottom|right)?[bB]order(Color)?)$/;
const ATRIBUTOS_DA_GEOMETRIA = ['x', 'y', 'width', 'height'];
// Atributos NMTOKEN que o JR 4.0.0 lê com Float.valueOf; os demais NMTOKEN numéricos são Integer.parseInt.
const DECIMAIS = new Set(['lineWidth', 'backgroundAlpha', 'foregroundAlpha', 'minPercentage']);
const NUMERICOS_INTEIROS = new Set(['NMTOKEN', 'int', 'unsignedInt']);
const DECIMAL = /^\d+(\.\d+)?$/;
const COR = /^#[0-9a-f]{6}$/i;
// O esquema permite um dos dois (xs:choice): gravar o outro deixaria o arquivo sem carregar.
const ALTERNATIVAS = {
  connectionExpression: 'dataSourceExpression',
  dataSourceExpression: 'connectionExpression',
};
const LITERAL_JAVA = /^"((?:[^"\\\r\n]|\\.)*)"$/;
const ESCAPES_JAVA = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f' };
const CLASSE_DO_TEXTO = 'java.lang.String';

export const PREDEFINICOES_DE_PAGINA = [
  { nome: 'A4 retrato', largura: 595, altura: 842, orientacao: 'Portrait' },
  { nome: 'A4 paisagem', largura: 842, altura: 595, orientacao: 'Landscape' },
  { nome: 'Carta retrato', largura: 612, altura: 792, orientacao: 'Portrait' },
  { nome: 'Carta paisagem', largura: 792, altura: 612, orientacao: 'Landscape' },
];

function atributo(grupo, rotulo, caminho, nome, extra = {}) {
  return { id: `${caminho.join('/')}@${nome}`, grupo, rotulo, caminho, atributo: nome, ...extra };
}

function conteudo(grupo, rotulo, caminho, tipo = 'expressao', extra = {}) {
  return { id: caminho.join('/'), grupo, rotulo, caminho, conteudo: true, tipo, ...extra };
}

const RAIZ = [];
const REPORT_ELEMENT = ['reportElement'];
const TEXT_ELEMENT = ['textElement'];
const FONT = ['textElement', 'font'];
const BOX = ['box'];
const CANETA_DA_LINHA = ['graphicElement', 'pen'];

const DA_PAGINA = [
  atributo(GRUPOS.pagina, 'Largura', RAIZ, 'pageWidth', { minimo: 1 }),
  atributo(GRUPOS.pagina, 'Altura', RAIZ, 'pageHeight', { minimo: 1 }),
  atributo(GRUPOS.pagina, 'Orientação', RAIZ, 'orientation'),
  atributo(GRUPOS.pagina, 'Margem esquerda', RAIZ, 'leftMargin', { minimo: 0 }),
  atributo(GRUPOS.pagina, 'Margem direita', RAIZ, 'rightMargin', { minimo: 0 }),
  atributo(GRUPOS.pagina, 'Margem superior', RAIZ, 'topMargin', { minimo: 0 }),
  atributo(GRUPOS.pagina, 'Margem inferior', RAIZ, 'bottomMargin', { minimo: 0 }),
  atributo(GRUPOS.pagina, 'Colunas', RAIZ, 'columnCount', { minimo: 1 }),
  atributo(GRUPOS.pagina, 'Largura da coluna', RAIZ, 'columnWidth', { minimo: 1 }),
  atributo(GRUPOS.pagina, 'Espaço entre colunas', RAIZ, 'columnSpacing', { minimo: 0 }),
  atributo(GRUPOS.pagina, 'Ordem de impressão', RAIZ, 'printOrder'),
  atributo(GRUPOS.pagina, 'Direção das colunas', RAIZ, 'columnDirection'),
];

const DO_RELATORIO = [
  atributo(GRUPOS.relatorio, 'Nome', RAIZ, 'name'),
  atributo(GRUPOS.relatorio, 'Linguagem', RAIZ, 'language', { sugestoes: ['java', 'groovy'] }),
  atributo(GRUPOS.relatorio, 'Sem dados', RAIZ, 'whenNoDataType'),
  atributo(GRUPOS.relatorio, 'Título em página própria', RAIZ, 'isTitleNewPage'),
  atributo(GRUPOS.relatorio, 'Sumário em página própria', RAIZ, 'isSummaryNewPage'),
  atributo(
    GRUPOS.relatorio,
    'Sumário com cabeçalho e rodapé',
    RAIZ,
    'isSummaryWithPageHeaderAndFooter',
  ),
  atributo(GRUPOS.relatorio, 'Rodapé de coluna flutuante', RAIZ, 'isFloatColumnFooter'),
  atributo(GRUPOS.relatorio, 'Ignorar paginação', RAIZ, 'isIgnorePagination'),
  atributo(GRUPOS.relatorio, 'Recurso ausente', RAIZ, 'whenResourceMissingType'),
];

const DA_BANDA = [
  atributo(GRUPOS.banda, 'Altura', RAIZ, 'height', { minimo: 0 }),
  atributo(GRUPOS.banda, 'Quebra da banda', RAIZ, 'splitType'),
  conteudo(GRUPOS.banda, 'Imprimir quando', ['printWhenExpression']),
];

const DE_POSICAO = [
  atributo(GRUPOS.posicao, 'X', REPORT_ELEMENT, 'x'),
  atributo(GRUPOS.posicao, 'Y', REPORT_ELEMENT, 'y'),
  atributo(GRUPOS.posicao, 'Largura', REPORT_ELEMENT, 'width', { minimo: 0 }),
  atributo(GRUPOS.posicao, 'Altura', REPORT_ELEMENT, 'height', { minimo: 0 }),
  atributo(GRUPOS.posicao, 'Posicionamento', REPORT_ELEMENT, 'positionType'),
  atributo(GRUPOS.posicao, 'Esticar', REPORT_ELEMENT, 'stretchType'),
];

const DO_ELEMENTO = [
  atributo(GRUPOS.elemento, 'Chave', REPORT_ELEMENT, 'key'),
  atributo(GRUPOS.elemento, 'Estilo', REPORT_ELEMENT, 'style', { tipo: 'estilo' }),
  atributo(GRUPOS.elemento, 'Modo', REPORT_ELEMENT, 'mode', { estilo: 'mode' }),
  atributo(GRUPOS.elemento, 'Cor da frente', REPORT_ELEMENT, 'forecolor', {
    estilo: 'forecolor',
    padrao: '#000000',
  }),
  atributo(GRUPOS.elemento, 'Cor de fundo', REPORT_ELEMENT, 'backcolor', {
    estilo: 'backcolor',
    padrao: '#FFFFFF',
  }),
];

const DE_TEXTO = [
  conteudo(GRUPOS.texto, 'Texto', ['text'], 'textoLongo'),
  conteudo(GRUPOS.texto, 'Expressão', ['textFieldExpression']),
  atributo(GRUPOS.texto, 'Classe', ['textFieldExpression'], 'class'),
  atributo(GRUPOS.texto, 'Padrão', RAIZ, 'pattern', { estilo: 'pattern' }),
  atributo(GRUPOS.texto, 'Esticar com o texto', RAIZ, 'isStretchWithOverflow'),
  atributo(GRUPOS.texto, 'Em branco se nulo', RAIZ, 'isBlankWhenNull', {
    estilo: 'isBlankWhenNull',
    padrao: 'false',
  }),
  atributo(GRUPOS.texto, 'Alinhamento horizontal', TEXT_ELEMENT, 'textAlignment', {
    estilo: 'hAlign',
    padrao: 'Left',
  }),
  atributo(GRUPOS.texto, 'Alinhamento vertical', TEXT_ELEMENT, 'verticalAlignment', {
    estilo: 'vAlign',
    padrao: 'Top',
  }),
  atributo(GRUPOS.texto, 'Rotação', TEXT_ELEMENT, 'rotation', {
    estilo: 'rotation',
    padrao: 'None',
  }),
  atributo(GRUPOS.texto, 'Espaçamento entre linhas', TEXT_ELEMENT, 'lineSpacing', {
    estilo: 'lineSpacing',
    padrao: 'Single',
  }),
  atributo(GRUPOS.texto, 'Marcação', TEXT_ELEMENT, 'markup', {
    estilo: 'markup',
    sugestoes: ['none', 'styled', 'html', 'rtf'],
  }),
  atributo(GRUPOS.texto, 'Texto com estilo', TEXT_ELEMENT, 'isStyledText', {
    estilo: 'isStyledText',
  }),
];

const DA_FONTE = [
  atributo(GRUPOS.fonte, 'Fonte', FONT, 'fontName', {
    estilo: 'fontName',
    padrao: 'SansSerif',
    sugestoes: [...FAMILIAS_DO_SERVIDOR],
  }),
  atributo(GRUPOS.fonte, 'Tamanho', FONT, 'size', { estilo: 'fontSize', padrao: '10', minimo: 1 }),
  atributo(GRUPOS.fonte, 'Negrito', FONT, 'isBold', { estilo: 'isBold', padrao: 'false' }),
  atributo(GRUPOS.fonte, 'Itálico', FONT, 'isItalic', { estilo: 'isItalic', padrao: 'false' }),
  atributo(GRUPOS.fonte, 'Sublinhado', FONT, 'isUnderline', {
    estilo: 'isUnderline',
    padrao: 'false',
  }),
  atributo(GRUPOS.fonte, 'Tachado', FONT, 'isStrikeThrough', {
    estilo: 'isStrikeThrough',
    padrao: 'false',
  }),
];

const LADOS_DA_BORDA = [
  ['pen', 'Borda', 'padding', 'Recuo'],
  ['topPen', 'Borda superior', 'topPadding', 'Recuo superior'],
  ['leftPen', 'Borda esquerda', 'leftPadding', 'Recuo esquerdo'],
  ['bottomPen', 'Borda inferior', 'bottomPadding', 'Recuo inferior'],
  ['rightPen', 'Borda direita', 'rightPadding', 'Recuo direito'],
];

const DA_BORDA = [
  ...LADOS_DA_BORDA.map(([, , recuo, rotulo]) =>
    atributo(GRUPOS.borda, rotulo, BOX, recuo, { estilo: recuo, minimo: 0 }),
  ),
  ...LADOS_DA_BORDA.flatMap(([caneta, rotulo]) => [
    atributo(GRUPOS.borda, `${rotulo}: espessura`, [...BOX, caneta], 'lineWidth', { minimo: 0 }),
    atributo(GRUPOS.borda, `${rotulo}: estilo`, [...BOX, caneta], 'lineStyle'),
    atributo(GRUPOS.borda, `${rotulo}: cor`, [...BOX, caneta], 'lineColor'),
  ]),
];

const DA_IMAGEM = [
  conteudo(GRUPOS.imagem, 'Expressão', ['imageExpression']),
  atributo(GRUPOS.imagem, 'Classe', ['imageExpression'], 'class'),
  atributo(GRUPOS.imagem, 'Escala', RAIZ, 'scaleImage', { estilo: 'scaleImage' }),
  atributo(GRUPOS.imagem, 'Alinhamento horizontal', RAIZ, 'hAlign', { estilo: 'hAlign' }),
  atributo(GRUPOS.imagem, 'Alinhamento vertical', RAIZ, 'vAlign', { estilo: 'vAlign' }),
  atributo(GRUPOS.imagem, 'Em caso de erro', RAIZ, 'onErrorType'),
  atributo(GRUPOS.imagem, 'Carregar só ao exibir', RAIZ, 'isLazy'),
  atributo(GRUPOS.imagem, 'Usar cache', RAIZ, 'isUsingCache'),
];

const DA_LINHA = [
  atributo(GRUPOS.linha, 'Espessura', CANETA_DA_LINHA, 'lineWidth', { minimo: 0 }),
  atributo(GRUPOS.linha, 'Estilo', CANETA_DA_LINHA, 'lineStyle'),
  atributo(GRUPOS.linha, 'Cor', CANETA_DA_LINHA, 'lineColor'),
  atributo(GRUPOS.linha, 'Preenchimento', ['graphicElement'], 'fill', { estilo: 'fill' }),
  atributo(GRUPOS.linha, 'Direção', RAIZ, 'direction'),
  atributo(GRUPOS.linha, 'Raio', RAIZ, 'radius', { estilo: 'radius', minimo: 0 }),
];

const DO_SUBRELATORIO = [
  conteudo(GRUPOS.subrelatorio, 'Expressão', ['subreportExpression']),
  atributo(GRUPOS.subrelatorio, 'Classe', ['subreportExpression'], 'class'),
  conteudo(GRUPOS.subrelatorio, 'Mapa de parâmetros', ['parametersMapExpression']),
  conteudo(GRUPOS.subrelatorio, 'Conexão', ['connectionExpression']),
  conteudo(GRUPOS.subrelatorio, 'Fonte de dados', ['dataSourceExpression']),
  atributo(GRUPOS.subrelatorio, 'Usar cache', RAIZ, 'isUsingCache'),
  atributo(GRUPOS.subrelatorio, 'Esticar até o fim', RAIZ, 'runToBottom'),
];

const DA_QUEBRA = [atributo(GRUPOS.quebra, 'Tipo', RAIZ, 'type')];

const DE_IMPRESSAO = [
  conteudo(GRUPOS.impressao, 'Imprimir quando', [...REPORT_ELEMENT, 'printWhenExpression']),
  atributo(GRUPOS.impressao, 'Imprimir valores repetidos', REPORT_ELEMENT, 'isPrintRepeatedValues'),
  atributo(GRUPOS.impressao, 'Remover linha em branco', REPORT_ELEMENT, 'isRemoveLineWhenBlank'),
  atributo(
    GRUPOS.impressao,
    'Imprimir na primeira banda inteira',
    REPORT_ELEMENT,
    'isPrintInFirstWholeBand',
  ),
  atributo(
    GRUPOS.impressao,
    'Imprimir quando o detalhe transbordar',
    REPORT_ELEMENT,
    'isPrintWhenDetailOverflows',
  ),
  atributo(
    GRUPOS.impressao,
    'Imprimir quando o grupo mudar',
    REPORT_ELEMENT,
    'printWhenGroupChanges',
    { tipo: 'grupo' },
  ),
  atributo(GRUPOS.impressao, 'Avaliação', RAIZ, 'evaluationTime'),
  atributo(GRUPOS.impressao, 'Grupo da avaliação', RAIZ, 'evaluationGroup', { tipo: 'grupo' }),
];

// Gráficos (card 19). Os caminhos do dataset e do plot partem do nó do gráfico (pieChart, barChart...), e não do
// <chart> em que ficam as propriedades comuns do elemento (noGrafico). Chave, valor, série e categoria são obrigatórias: sem elas o JR 4.0.0
// não compila. Com várias séries, o painel edita a primeira (as outras, pela aba XML).
const OBRIGATORIA = { noGrafico: true, obrigatorio: true };
const NO_GRAFICO = { noGrafico: true };

function grafico(rotulo, caminho, nome, extra = {}) {
  return atributo(GRUPOS.grafico, rotulo, caminho, nome, { ...NO_GRAFICO, ...extra });
}

function expressaoDoGrafico(rotulo, caminho, extra = NO_GRAFICO) {
  return conteudo(GRUPOS.grafico, rotulo, caminho, 'expressao', extra);
}

// Título, subtítulo e legenda ficam no <chart>: partem dele, como as propriedades comuns.
const DO_GRAFICO = [
  conteudo(GRUPOS.grafico, 'Título', ['chartTitle', 'titleExpression']),
  conteudo(GRUPOS.grafico, 'Subtítulo', ['chartSubtitle', 'subtitleExpression']),
  atributo(GRUPOS.grafico, 'Mostrar a legenda', RAIZ, 'isShowLegend'),
  atributo(GRUPOS.grafico, 'Posição da legenda', ['chartLegend'], 'position'),
];

// O subDataset do datasetRun; vazio é o dataset principal (gravarPropriedade troca pelo definirDatasetDoGrafico).
function datasetDoGrafico(conjunto) {
  return grafico('Dataset', [conjunto, 'dataset', 'datasetRun'], 'subDataset', {
    tipo: 'subdataset',
    obrigatorio: false,
    padrao: 'principal',
  });
}

const SERIE = ['categoryDataset', 'categorySeries'];

function doPlotDeCategorias(plot) {
  return [
    expressaoDoGrafico('Rótulo do eixo das categorias', [plot, 'categoryAxisLabelExpression']),
    expressaoDoGrafico('Rótulo do eixo dos valores', [plot, 'valueAxisLabelExpression']),
    grafico('Orientação', [plot, 'plot'], 'orientation'),
  ];
}

const DO_TIPO_DE_GRAFICO = {
  pieChart: [
    expressaoDoGrafico('Chave', ['pieDataset', 'keyExpression'], OBRIGATORIA),
    expressaoDoGrafico('Valor', ['pieDataset', 'valueExpression'], OBRIGATORIA),
    expressaoDoGrafico('Rótulo', ['pieDataset', 'labelExpression']),
    grafico('Circular', ['piePlot'], 'isCircular'),
  ],
  barChart: [
    ...expressoesDaSerie(),
    ...doPlotDeCategorias('barPlot'),
    grafico('Mostrar os valores', ['barPlot'], 'isShowLabels'),
  ],
  lineChart: [
    ...expressoesDaSerie(),
    ...doPlotDeCategorias('linePlot'),
    grafico('Mostrar as linhas', ['linePlot'], 'isShowLines'),
    grafico('Mostrar os pontos', ['linePlot'], 'isShowShapes'),
  ],
};

function expressoesDaSerie() {
  return [
    expressaoDoGrafico('Série', [...SERIE, 'seriesExpression'], OBRIGATORIA),
    expressaoDoGrafico('Categoria', [...SERIE, 'categoryExpression'], OBRIGATORIA),
    expressaoDoGrafico('Valor', [...SERIE, 'valueExpression'], OBRIGATORIA),
    expressaoDoGrafico('Rótulo', [...SERIE, 'labelExpression']),
  ];
}

function doGrafico(no) {
  const conjunto = conjuntoDoGrafico(no);
  const tipo = Object.keys(DO_TIPO_DE_GRAFICO).find((nome) => ehElemento(no, nome));
  return [
    ...DO_GRAFICO,
    ...(conjunto ? [datasetDoGrafico(conjunto.localName)] : []),
    ...(tipo ? DO_TIPO_DE_GRAFICO[tipo] : []),
  ];
}

// Código de barras (card 19): a expressão e todos os atributos que o esquema dá ao componente (barbecue ou barcode4j).
const ROTULOS_DO_CODIGO_DE_BARRAS = {
  type: 'Tipo',
  drawText: 'Mostrar o texto',
  checksumRequired: 'Dígito verificador',
  checksumMode: 'Dígito verificador',
  barWidth: 'Largura da barra',
  barHeight: 'Altura da barra',
  rotation: 'Rotação',
  orientation: 'Orientação',
  moduleWidth: 'Largura do módulo',
  textPosition: 'Posição do texto',
  quietZone: 'Margem',
  verticalQuietZone: 'Margem vertical',
  evaluationTime: 'Avaliação',
  evaluationGroup: 'Grupo da avaliação',
};
const EXTRA_DO_ATRIBUTO_DO_CODIGO = { evaluationGroup: { tipo: 'grupo' } };

function doCodigoDeBarras(componente) {
  const caminho = [nomeQualificado(componente)];
  const atributos = definicao(componente).atributos;
  return [
    conteudo(GRUPOS.codigoDeBarras, 'Código', [...caminho, 'c:codeExpression'], 'expressao', {
      obrigatorio: true,
    }),
    ...Object.entries(atributos).map(([nome, { tipo }]) =>
      atributo(GRUPOS.codigoDeBarras, ROTULOS_DO_CODIGO_DE_BARRAS[nome] ?? nome, caminho, nome, {
        ...(tipo === 'unsignedInt' ? { minimo: 0 } : {}),
        ...EXTRA_DO_ATRIBUTO_DO_CODIGO[nome],
      }),
    ),
  ];
}

// Definições do cadastro de dados (card 13). O name fica fora do painel: muda só pelo Renomear, que atualiza os usos.
const CLASSE = { tipo: 'classe', sugestoes: CLASSES_SUGERIDAS };

const DO_PARAMETRO = [
  atributo(GRUPOS.parametro, 'Classe', RAIZ, 'class', CLASSE),
  atributo(GRUPOS.parametro, 'Pedir ao usuário', RAIZ, 'isForPrompting'),
  conteudo(GRUPOS.parametro, 'Descrição', ['parameterDescription'], 'texto'),
  conteudo(GRUPOS.parametro, 'Valor padrão', ['defaultValueExpression']),
];

const DO_CAMPO = [
  atributo(GRUPOS.campo, 'Classe', RAIZ, 'class', CLASSE),
  conteudo(GRUPOS.campo, 'Descrição', ['fieldDescription'], 'texto'),
];

const DA_VARIAVEL = [
  atributo(GRUPOS.variavel, 'Classe', RAIZ, 'class', CLASSE),
  atributo(GRUPOS.variavel, 'Cálculo', RAIZ, 'calculation'),
  atributo(GRUPOS.variavel, 'Zerar em', RAIZ, 'resetType'),
  atributo(GRUPOS.variavel, 'Grupo que zera', RAIZ, 'resetGroup', { tipo: 'grupo' }),
  atributo(GRUPOS.variavel, 'Incrementar em', RAIZ, 'incrementType'),
  atributo(GRUPOS.variavel, 'Grupo que incrementa', RAIZ, 'incrementGroup', { tipo: 'grupo' }),
  conteudo(GRUPOS.variavel, 'Expressão', ['variableExpression']),
  conteudo(GRUPOS.variavel, 'Valor inicial', ['initialValueExpression']),
];

const DO_GRUPO = [
  conteudo(GRUPOS.grupo, 'Expressão', ['groupExpression']),
  atributo(GRUPOS.grupo, 'Nova página', RAIZ, 'isStartNewPage'),
  atributo(GRUPOS.grupo, 'Nova coluna', RAIZ, 'isStartNewColumn'),
  atributo(GRUPOS.grupo, 'Reiniciar o número da página', RAIZ, 'isResetPageNumber'),
  atributo(GRUPOS.grupo, 'Repetir o cabeçalho em cada página', RAIZ, 'isReprintHeaderOnEachPage'),
  atributo(GRUPOS.grupo, 'Altura mínima para nova página', RAIZ, 'minHeightToStartNewPage', {
    minimo: 0,
  }),
  atributo(GRUPOS.grupo, 'Posição do rodapé', RAIZ, 'footerPosition'),
  atributo(GRUPOS.grupo, 'Manter junto', RAIZ, 'keepTogether'),
];

// Os demais atributos do estilo (fonte, cores, alinhamento...) vêm do esquema, com o nome do atributo.
const DO_ESTILO = [
  atributo(GRUPOS.estilo, 'Estilo pai', RAIZ, ATRIBUTO_DO_ESTILO_PAI, { tipo: 'estilo' }),
  atributo(GRUPOS.estilo, 'Padrão do relatório', RAIZ, 'isDefault'),
];

const DA_DEFINICAO = {
  parameter: DO_PARAMETRO,
  field: DO_CAMPO,
  variable: DA_VARIAVEL,
  group: DO_GRUPO,
};

// Atributos do <style> no esquema do documento, sem os antigos (DESENHO.md 1.5), o nome, o isDefault e o estilo pai.
function atributosDoEstilo(doc, grupo, caminho) {
  return Object.keys(definicaoPorNome(doc, 'jr:style')?.atributos ?? {})
    .filter(
      (nome) =>
        !ATRIBUTOS_SO_DO_ESTILO_COM_NOME.includes(nome) &&
        nome !== ATRIBUTO_DO_ESTILO_PAI &&
        !ATRIBUTOS_ANTIGOS.test(nome),
    )
    .map((nome) => atributo(grupo, nome, caminho, nome));
}

function doEstilo(doc) {
  return [...DO_ESTILO, ...atributosDoEstilo(doc, GRUPOS.estilo, RAIZ)];
}

// conditionalStyle: a condição e os atributos do estilo aplicado quando ela vale (o <style> sem nome dentro dele).
function doEstiloCondicional(doc) {
  return [
    conteudo(GRUPOS.condicao, 'Condição', ['conditionExpression']),
    ...atributosDoEstilo(doc, GRUPOS.condicao, ['style']),
  ];
}

// Grupos próprios de cada tipo de elemento, entre os comuns (DESENHO.md 3, card 10).
const DO_TIPO = {
  staticText: DE_TEXTO,
  textField: DE_TEXTO,
  image: DA_IMAGEM,
  line: DA_LINHA,
  rectangle: DA_LINHA,
  ellipse: DA_LINHA,
  subreport: DO_SUBRELATORIO,
  break: DA_QUEBRA,
};

function candidatas(no) {
  if (ehElemento(no, 'jasperReport')) return [...DA_PAGINA, ...DO_RELATORIO];
  if (ehElemento(no, 'band')) return DA_BANDA;
  if (ehElemento(no, 'style')) return doEstilo(no.ownerDocument);
  if (ehElemento(no, 'conditionalStyle')) return doEstiloCondicional(no.ownerDocument);
  const definicaoDoNo = Object.keys(DA_DEFINICAO).find((nome) => ehElemento(no, nome));
  if (definicaoDoNo) return DA_DEFINICAO[definicaoDoNo];
  if (!reportElementDe(no)) return [];
  const tipo = Object.keys(DO_TIPO).find((nome) => ehElemento(no, nome));
  const codigoDeBarras = codigoDeBarrasDe(no);
  return [
    ...DE_POSICAO,
    ...DO_ELEMENTO,
    ...(tipo ? DO_TIPO[tipo] : []),
    ...(filho(no, 'chart') ? doGrafico(no) : []),
    ...(codigoDeBarras ? doCodigoDeBarras(codigoDeBarras) : []),
    ...DA_FONTE,
    ...DA_BORDA,
    ...DE_IMPRESSAO,
  ];
}

// "Avançado" (DESENHO.md 1.5): os demais atributos que o esquema dá ao nó e ao reportElement dele. Nas definições
// (parâmetro, campo, variável, estilo, grupo...), o name fica de fora: muda só pelo Renomear do cadastro de dados
// (card 13), que atualiza as expressões e os usos.
function avancadas(no, cobertas) {
  const ehDefinicao =
    !ehElemento(no, 'jasperReport') && !ehElemento(no, 'band') && !reportElementDe(no);
  const caminhos = reportElementDe(no) ? [RAIZ, REPORT_ELEMENT] : [RAIZ];
  return caminhos.flatMap((caminho) =>
    Object.keys(definicaoDoAlvo(baseDoElemento(no), caminho)?.atributos ?? {})
      .filter(
        (nome) => !(ehDefinicao && (nome === ATRIBUTO_DO_NOME || ATRIBUTOS_ANTIGOS.test(nome))),
      )
      .map((nome) => atributo(GRUPOS.avancado, nome, caminho, nome))
      .filter(({ id }) => !cobertas.has(id)),
  );
}

// Propriedades editáveis do nó, já com tipo, enumeração, padrão e obrigatoriedade do esquema do documento, na
// ordem dos grupos. Definições têm o grupo do tipo (card 13) e o "Avançado"; outros nós, nada.
export function propriedadesDe(no) {
  const lista = candidatas(no);
  const cobertas = new Set(lista.map(({ id }) => id));
  return [...lista, ...avancadas(no, cobertas)]
    .map((propriedade) => resolver(no, propriedade))
    .filter(Boolean);
}

// Seleção múltipla: só as propriedades que todos os nós têm, com a definição do primeiro e a lista de valores que
// todos aceitam.
export function propriedadesComuns(nos) {
  const [primeiro, ...outros] = nos;
  if (!primeiro) return [];
  const dosOutros = outros.map((no) => new Map(propriedadesDe(no).map((item) => [item.id, item])));
  return propriedadesDe(primeiro)
    .filter(({ id }) => dosOutros.every((mapa) => mapa.has(id)))
    .map((propriedade) =>
      comValoresComuns(
        propriedade,
        dosOutros.map((mapa) => mapa.get(propriedade.id)),
      ),
    );
}

// O mesmo id pode ter enumerações diferentes: evaluationTime="Auto" vale no textField e não no <chart> do gráfico
// (card 19). Fica só o que todos aceitam, e a validação recusa o resto.
function comValoresComuns(propriedade, outras) {
  const comLista = [propriedade, ...outras].filter(({ valores }) => valores);
  if (!comLista.length) return propriedade;
  const valores = comLista.reduce(
    (comuns, { valores: daOutra }) => comuns.filter((valor) => daOutra.includes(valor)),
    comLista[0].valores,
  );
  return { ...propriedade, tipo: comLista[0].tipo, valores };
}

export function propriedadePorId(no, id) {
  return propriedadesDe(no).find((propriedade) => propriedade.id === id) ?? null;
}

function resolver(no, propriedade) {
  const inicio = inicioDoCaminho(no, propriedade);
  if (!caminhoPermitido(inicio, propriedade.caminho)) return null;
  if (propriedade.conteudo) return propriedade;
  const esquema = definicaoDoAlvo(inicio, propriedade.caminho)?.atributos[propriedade.atributo];
  if (!esquema) return null;
  const tipo = propriedade.tipo ?? tipoDoAtributo(propriedade.atributo, esquema);
  return {
    ...propriedade,
    tipo,
    // O components.xsd do 4.0.0 lista PDF417 duas vezes no type do barbecue.
    valores: esquema.valores
      ? [...new Set(esquema.valores)]
      : tipo === 'booleano'
        ? BOOLEANOS
        : null,
    padrao: propriedade.padrao ?? esquema.padrao ?? null,
    obrigatorio: propriedade.obrigatorio ?? Boolean(esquema.obrigatorio),
  };
}

// As propriedades comuns do elemento (posição, cores, borda, impressão, "Avançado") partem do <chart> nos gráficos,
// onde ficam o reportElement, o box e a avaliação; as do grupo Gráfico (noGrafico) partem do próprio gráfico. Os ids
// são os mesmos dos outros elementos: a seleção múltipla grava cada nó pelo caminho dele.
function baseDoElemento(no) {
  return filho(no, 'chart') ?? no;
}

function inicioDoCaminho(no, propriedade) {
  return propriedade.noGrafico ? no : baseDoElemento(no);
}

// Filho pelo nome qualificado (jr:band ou só band, no namespace do documento; c:codeExpression, dos componentes).
function filhoPeloNome(pai, nome) {
  const qualificado = qualificar(nome);
  return filhos(pai).find((candidato) => nomeQualificado(candidato) === qualificado) ?? null;
}

// Nó novo do caminho: no namespace do documento, ou no dos componentes com o prefixo do componente pai.
function criarPeloNome(pai, nome) {
  if (!nome.startsWith('c:')) return criarElemento(pai.ownerDocument, nome);
  const local = nome.slice('c:'.length);
  return pai.ownerDocument.createElementNS(
    NS_COMPONENTES,
    pai.prefix ? `${pai.prefix}:${local}` : local,
  );
}

// Dataset em que a expressão da propriedade é avaliada, também antes de ela existir: o do nó mais fundo que já existe
// no caminho (no gráfico ligado a um subDataset, o pieDataset já leva a ele). Para o editor de expressão (card 14).
export function datasetDaPropriedade(no, propriedade) {
  let atual = inicioDoCaminho(no, propriedade);
  for (const nome of propriedade.caminho) {
    const proximo = filhoPeloNome(atual, nome);
    if (!proximo) break;
    atual = proximo;
  }
  return datasetDosFilhos(atual);
}

function tipoDoAtributo(nome, { tipo, valores }) {
  if (valores) return valores.join() === BOOLEANOS.join() ? 'booleano' : 'enumeracao';
  if (tipo === 'boolean') return 'booleano';
  if (/color$/i.test(nome)) return 'cor';
  if (tipo === 'double' || DECIMAIS.has(nome)) return 'decimal';
  return NUMERICOS_INTEIROS.has(tipo) ? 'inteiro' : 'texto';
}

// Cada passo do caminho precisa ser filho aceito pelo esquema do passo anterior.
function caminhoPermitido(no, caminho) {
  let atual = definicao(no);
  for (const nome of caminho) {
    if (!atual?.filhos.some((grupo) => grupo.includes(qualificar(nome)))) return false;
    atual = definicaoPorNome(no.ownerDocument, qualificar(nome));
  }
  return Boolean(atual);
}

function definicaoDoAlvo(no, caminho) {
  return caminho.length
    ? definicaoPorNome(no.ownerDocument, qualificar(caminho.at(-1)))
    : definicao(no);
}

// Nomes que valem nos tipos "estilo" (os do relatório) e "grupo" (os do dataset do nó: o relatório ou o
// subDataset em que ele está). O estilo pai de um estilo não pode ser ele mesmo nem um que herda dele (ciclo).
export function opcoesDoDocumento(no, tipo) {
  if (tipo === 'subdataset') return nomesDe(filhos(no.ownerDocument.documentElement, 'subDataset'));
  if (tipo !== 'estilo') return nomesDe(filhos(datasetDe(no), 'group'));
  const estilos = filhos(no.ownerDocument.documentElement, 'style');
  if (!ehElemento(no, 'style')) return nomesDe(estilos);
  return nomesDe(estilos.filter((estilo) => !herdaDe(estilo, no, estilos)));
}

function nomesDe(nos) {
  return nos.map((no) => no.getAttribute('name')).filter(Boolean);
}

// O estilo é o alvo ou o tem na cadeia de estilos pais (com ciclo já no arquivo, para na repetição).
function herdaDe(estilo, alvo, estilos) {
  const vistos = new Set();
  for (let atual = estilo; atual && !vistos.has(atual);) {
    if (atual === alvo) return true;
    vistos.add(atual);
    const pai = atual.getAttribute('style');
    atual = pai ? estilos.find((candidato) => candidato.getAttribute('name') === pai) : null;
  }
  return false;
}

// {valor: texto explícito ou null, herdado: {valor, origem} ou null}. O herdado só é calculado sem valor explícito:
// vem do estilo do elemento (ou do estilo padrão do relatório), com a cadeia de estilos pais, ou do padrão do JR.
export function lerPropriedade(no, propriedade) {
  const alvo = noDoCaminho(inicioDoCaminho(no, propriedade), propriedade.caminho, false);
  if (propriedade.conteudo) return { valor: alvo ? alvo.textContent : null, herdado: null };
  const valor = alvo?.hasAttribute(propriedade.atributo)
    ? alvo.getAttribute(propriedade.atributo)
    : null;
  return { valor, herdado: valor === null ? valorHerdado(no, propriedade) : null };
}

// O que vale sem o valor explícito: {valor, origem} ou null.
export function valorHerdado(no, { estilo, padrao }) {
  const doEstilo = estilo ? valorDoEstilo(no, estilo) : null;
  if (doEstilo) return doEstilo;
  return padrao === null || padrao === undefined ? null : { valor: padrao, origem: 'padrão' };
}

function valorDoEstilo(no, nomeNoEstilo) {
  const estilos = filhos(no.ownerDocument.documentElement, 'style');
  const porNome = (nome) => estilos.find((estilo) => estilo.getAttribute('name') === nome);
  const nomeDoEstilo = reportElementDe(no)?.getAttribute('style');
  let estilo = nomeDoEstilo
    ? porNome(nomeDoEstilo)
    : estilos.find((candidato) => candidato.getAttribute('isDefault') === 'true');
  const vistos = new Set();
  while (estilo && !vistos.has(estilo)) {
    vistos.add(estilo);
    if (estilo.hasAttribute(nomeNoEstilo)) {
      return {
        valor: estilo.getAttribute(nomeNoEstilo),
        origem: `estilo ${estilo.getAttribute('name')}`,
      };
    }
    const pai = estilo.getAttribute('style');
    estilo = pai ? porNome(pai) : null;
  }
  return null;
}

// Confere o texto digitado antes de gravar. {valor} pronto para gravar (null = remover) ou {erro}.
// no: os limites que dependem do nó (limitesDoNo) entram na conta dos inteiros.
export function validarValor(propriedade, texto, no = null) {
  const valor = propriedade.conteudo ? texto : texto.trim();
  if (valor === '') {
    return propriedade.obrigatorio ? { erro: 'Obrigatório no JR 4.0.0.' } : { valor: null };
  }
  const validar = VALIDACOES[propriedade.tipo];
  return validar ? validar(valor, { ...propriedade, ...limitesDoNo(no, propriedade) }) : { valor };
}

const VALIDACOES = {
  inteiro(valor, limites) {
    if (!ehInteiroDoJava(valor))
      return { erro: 'Use um número inteiro (o JR 4.0.0 recusa fração).' };
    return foraDosLimites(Number(valor), limites) ?? { valor: String(Number(valor)) };
  },
  decimal(valor, limites) {
    if (!DECIMAL.test(valor)) return { erro: 'Use um número, com ponto para a fração.' };
    return foraDosLimites(Number(valor), limites) ?? { valor };
  },
  cor: (valor) =>
    COR.test(valor) ? { valor: valor.toUpperCase() } : { erro: 'Use a cor no formato #RRGGBB.' },
  classe: (valor) => {
    const erro = validarClasse(valor);
    return erro ? { erro } : { valor };
  },
  enumeracao: (valor, { valores }) => valorDaLista(valor, valores),
  booleano: (valor, { valores }) => valorDaLista(valor, valores),
};

function foraDosLimites(numero, { minimo, maximo, motivoDoMinimo = '', motivoDoMaximo = '' }) {
  if (minimo !== undefined && numero < minimo)
    return { erro: `O mínimo é ${minimo}${motivoDoMinimo}.` };
  if (maximo !== undefined && numero > maximo)
    return { erro: `O máximo é ${maximo}${motivoDoMaximo}.` };
  return null;
}

// Os mesmos limites do designer (card 4): a banda entre a altura mínima e a máxima (geometria.js, fonte única);
// x, y, largura e altura dentro da banda ou do frame. Quem já está fora não é puxado para dentro, mas não sai mais:
// o valor atual sempre cabe. Se o conteúdo já passa da altura máxima, vale a mínima.
function limitesDoNo(no, propriedade) {
  if (!no) return {};
  if (propriedade.id === '@height' && ehElemento(no, 'band')) return limitesDaBanda(no);
  const contentor = propriedade.id.startsWith('reportElement@') && contentorDoElemento(no);
  if (!contentor || !ATRIBUTOS_DA_GEOMETRIA.includes(propriedade.atributo)) return {};
  const area = tamanhoDoContentor(contentor);
  const atual = geometria(no);
  const espaco = {
    x: area.width - atual.width,
    y: area.height - atual.height,
    width: area.width - atual.x,
    height: area.height - atual.y,
  }[propriedade.atributo];
  const valorAtual = atual[propriedade.atributo];
  const nome = ehElemento(contentor, 'frame') ? 'do frame' : 'da banda';
  return {
    minimo: Math.min(propriedade.minimo ?? 0, valorAtual),
    maximo: Math.max(espaco, valorAtual),
    motivoDoMinimo: `: o elemento sairia ${nome}`,
    motivoDoMaximo: `: o elemento sairia ${nome}`,
  };
}

function limitesDaBanda(banda) {
  const minimo = alturaMinimaDaBanda(banda);
  const maxima = alturaMaximaDaBanda(banda);
  return {
    minimo,
    maximo: Number.isFinite(maxima) ? Math.max(minimo, maxima) : undefined,
    motivoDoMinimo: ': o conteúdo da banda vai até aí',
    motivoDoMaximo: ': o JR 4.0.0 recusa banda mais alta nesta página',
  };
}

function valorDaLista(valor, valores) {
  return valores.includes(valor) ? { valor } : { erro: `Use um de: ${valores.join(', ')}.` };
}

// valor null remove o atributo (ou o nó, se a propriedade é o conteúdo dele); os nós do caminho ficam.
export function gravarPropriedade(no, propriedade, valor) {
  if (propriedade.tipo === 'subdataset') {
    definirDatasetDoGrafico(no, valor);
    return;
  }
  if (valor === null) {
    removerPropriedade(no, propriedade);
    return;
  }
  const alvo = noDoCaminho(inicioDoCaminho(no, propriedade), propriedade.caminho, true);
  if (propriedade.conteudo) definirTextoCdata(alvo, valor);
  else definirAtributoNaOrdem(alvo, propriedade.atributo, valor);
}

function removerPropriedade(no, propriedade) {
  const alvo = noDoCaminho(inicioDoCaminho(no, propriedade), propriedade.caminho, false);
  if (!alvo) return;
  if (propriedade.conteudo) removerElementos([alvo]);
  else alvo.removeAttribute(propriedade.atributo);
}

function noDoCaminho(no, caminho, criar) {
  let atual = no;
  for (const nome of caminho) {
    let proximo = filhoPeloNome(atual, nome);
    if (!proximo) {
      if (!criar) return null;
      proximo = criarPeloNome(atual, nome);
      inserirFilho(atual, proximo);
    }
    atual = proximo;
  }
  return atual;
}

// Na posição do esquema e com o mesmo recuo dos irmãos, para o arquivo continuar legível.
function inserirFilho(pai, novo) {
  const alternativa = ALTERNATIVAS[novo.localName];
  if (alternativa && filho(pai, alternativa)) {
    throw new Error(`${pai.localName} já tem ${alternativa}; o JR 4.0.0 aceita só um dos dois.`);
  }
  const referencia = posicaoDeInsercao(pai, nomeQualificado(novo));
  const vizinho = referencia ?? filhos(pai).at(-1);
  const recuo = vizinho?.previousSibling;
  const temRecuo = recuo?.nodeType === NO_TEXTO && !recuo.data.trim();
  if (referencia) {
    pai.insertBefore(novo, referencia);
    if (temRecuo) pai.insertBefore(recuo.cloneNode(), referencia);
    return;
  }
  const depoisDoVizinho = vizinho?.nextSibling ?? null;
  if (temRecuo) pai.insertBefore(recuo.cloneNode(), depoisDoVizinho);
  pai.insertBefore(novo, depoisDoVizinho);
}

// Atributo novo entra na ordem do esquema (como o iReport grava); o que já existe muda no lugar.
function definirAtributoNaOrdem(no, nome, valor) {
  if (no.hasAttribute(nome)) {
    no.setAttribute(nome, valor);
    return;
  }
  const ordem = Object.keys(definicao(no)?.atributos ?? {});
  const posicao = ordem.indexOf(nome);
  const seguintes = Array.from(no.attributes)
    .filter((existente) => ordem.indexOf(existente.name) > posicao)
    .map((existente) => [existente.name, existente.value]);
  seguintes.forEach(([seguinte]) => no.removeAttribute(seguinte));
  no.setAttribute(nome, valor);
  seguintes.forEach(([seguinte, valorDoSeguinte]) => no.setAttribute(seguinte, valorDoSeguinte));
}

// Tamanho, orientação e a largura da coluna recalculada para caber (o JRVerifier recusa coluna maior que a página).
// Grava só o que muda; orientação ausente que já vale o padrão continua ausente.
export function aplicarPredefinicaoDePagina(raiz, { largura, altura, orientacao }) {
  const { leftMargin, rightMargin } = pagina(raiz.ownerDocument);
  const colunas = inteiroOu(raiz.getAttribute('columnCount'), 1);
  const espaco = inteiroOu(raiz.getAttribute('columnSpacing'), 0);
  const larguraDaColuna = Math.floor(
    (largura - leftMargin - rightMargin - espaco * (colunas - 1)) / colunas,
  );
  const novos = {
    pageWidth: String(largura),
    pageHeight: String(altura),
    orientation: orientacao,
    columnWidth: String(larguraDaColuna),
  };
  const padroes = definicao(raiz).atributos;
  for (const [nome, valor] of Object.entries(novos)) {
    const atual = raiz.hasAttribute(nome) ? raiz.getAttribute(nome) : padroes[nome]?.padrao;
    if (atual !== valor) definirAtributoNaOrdem(raiz, nome, valor);
  }
}

function inteiroOu(valor, padrao) {
  return valor && ehInteiroDoJava(valor) && Number(valor) > 0 ? Number(valor) : padrao;
}

// Texto fixo ↔ campo de texto (DESENHO.md 2.3). Troca o nó no lugar e devolve o novo: reportElement, box e
// textElement passam junto; o que o tipo novo não aceita sai (atributos e hyperlinks do textField). O texto vira um
// literal String; de volta, o literal vira texto, e outra expressão fica como está.
export function transformarTexto(no) {
  if (ehElemento(no, 'staticText')) {
    return trocarTipo(no, 'textField', 'text', (texto) => expressaoDoTexto(no, texto));
  }
  if (ehElemento(no, 'textField')) {
    return trocarTipo(no, 'staticText', 'textFieldExpression', (expressao) => {
      const text = criarElemento(no.ownerDocument, 'text');
      definirTextoCdata(text, textoDoLiteral(expressao) ?? expressao);
      return text;
    });
  }
  throw new Error(`${no.localName} não é texto fixo nem campo de texto.`);
}

function expressaoDoTexto(no, texto) {
  const expressao = criarElemento(no.ownerDocument, 'textFieldExpression');
  expressao.setAttribute('class', CLASSE_DO_TEXTO);
  const groovy = no.ownerDocument.documentElement.getAttribute('language') === 'groovy';
  definirTextoCdata(expressao, literalJava(texto, groovy));
  return expressao;
}

function trocarTipo(no, nomeNovo, nomeDoConteudo, criarConteudo) {
  const novo = criarElemento(no.ownerDocument, nomeNovo);
  const aceitos = new Set(definicaoPorNome(no.ownerDocument, `jr:${nomeNovo}`).filhos.flat());
  const antigo = filho(no, nomeDoConteudo);
  const substituto = criarConteudo(antigo ? antigo.textContent : '');
  for (const atual of Array.from(no.childNodes)) {
    if (atual === antigo) novo.appendChild(substituto);
    else if (atual.nodeType !== NO_ELEMENTO || aceitos.has(nomeQualificado(atual)))
      novo.appendChild(atual);
    else if (novo.lastChild?.nodeType === NO_TEXTO && !novo.lastChild.data.trim())
      novo.removeChild(novo.lastChild);
  }
  if (!antigo) inserirFilho(novo, substituto);
  no.parentNode.replaceChild(novo, no);
  return novo;
}

// Em Groovy, "$" abre interpolação dentro de aspas duplas.
function literalJava(texto, groovy) {
  const escapado = texto
    .replace(groovy ? /[\\"$]/g : /[\\"]/g, '\\$&')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\t/g, '\\t');
  return `"${escapado}"`;
}

// null se a expressão não é um único literal String.
function textoDoLiteral(expressao) {
  const literal = LITERAL_JAVA.exec(expressao.trim());
  if (!literal) return null;
  return literal[1].replace(/\\(u[0-9a-fA-F]{4}|.)/g, (_, escape) => {
    if (escape.length > 1) return String.fromCharCode(parseInt(escape.slice(1), 16));
    return ESCAPES_JAVA[escape] ?? escape;
  });
}
