// Fábrica de elementos e relatórios novos (card 8, DESENHO.md 1.5): padrões que carregam e compilam no JR 4.0.0 e
// seguem a convenção do Sankhya. Sem uuid, textAdjust nem paragraph; textFieldExpression sempre com class; imagem e
// subrelatório pelos parâmetros que o ERP injeta (PDIR_MODELO e SUBREPORT_DIR). Nós no namespace do documento (nulo
// com DTD) e na posição que o esquema exige, com o recuo do arquivo.
// Card 19: gráficos de pizza, barras e linhas (JFreeChart 1.0.3 do servidor) e código de barras barbecue, com
// expressões literais que compilam e preenchem em Java e Groovy; o dataset do gráfico é o principal ou um subDataset.

import {
  NS_JASPER,
  criarElemento,
  definirTextoCdata,
  ehElemento,
  filho,
  filhos,
  namespaceDoDocumento,
} from './dom.js';
import { NS_COMPONENTES, definicao, nomeQualificado, posicaoDeInsercao } from './esquema.js';
import {
  alturaMaximaDaBanda,
  definirAlturaDaBanda,
  removerElementos,
  tamanhoDoContentor,
} from './geometria.js';
import { reportElementDe } from './relatorio.js';

const NO_TEXTO = 3;
const RECUO_PADRAO = '\t';
const SO_ESPACO = /^\s*$/;
const CLASSE_STRING = 'java.lang.String';

// Elementos da paleta do iReport 4.0.1, na ordem dela: a fonte única dos tipos, dos rótulos e ícones da paleta e do
// tamanho ao soltar sem desenhar (largura null: a quebra ocupa a largura do contentor).
export const ELEMENTOS_DA_PALETA = [
  { tipo: 'staticText', rotulo: 'Texto fixo', icone: 'T', width: 100, height: 20 },
  { tipo: 'textField', rotulo: 'Campo de texto', icone: '$', width: 100, height: 20 },
  { tipo: 'image', rotulo: 'Imagem', icone: '▣', width: 100, height: 50 },
  { tipo: 'line', rotulo: 'Linha', icone: '╱', width: 100, height: 1 },
  { tipo: 'rectangle', rotulo: 'Retângulo', icone: '▢', width: 100, height: 50 },
  { tipo: 'ellipse', rotulo: 'Elipse', icone: '◯', width: 100, height: 50 },
  { tipo: 'frame', rotulo: 'Frame', icone: '▤', width: 200, height: 100 },
  { tipo: 'subreport', rotulo: 'Subrelatório', icone: '⧉', width: 200, height: 100 },
  { tipo: 'break', rotulo: 'Quebra', icone: '⤓', width: null, height: 1 },
  { tipo: 'pieChart', rotulo: 'Gráfico de pizza', icone: '◔', width: 200, height: 150 },
  { tipo: 'barChart', rotulo: 'Gráfico de barras', icone: '▥', width: 200, height: 150 },
  { tipo: 'lineChart', rotulo: 'Gráfico de linhas', icone: '∿', width: 200, height: 150 },
  // O código de barras é um componentElement com o jr:barbecue dentro (tag: o nó criado na banda).
  {
    tipo: 'barbecue',
    tag: 'componentElement',
    rotulo: 'Código de barras',
    icone: '⦀',
    width: 200,
    height: 50,
  },
];
export const TIPOS_DA_PALETA = ELEMENTOS_DA_PALETA.map(({ tipo }) => tipo);

const TEXTO_FIXO_PADRAO = 'Texto fixo';
const EXPRESSAO_PADRAO_DO_CAMPO = '""';
const PARAMETRO_DO_DIRETORIO_DE_MODELOS = 'PDIR_MODELO';
const PARAMETRO_DO_DIRETORIO_DE_SUBRELATORIOS = 'SUBREPORT_DIR';
const EXPRESSAO_DA_IMAGEM = `$P{${PARAMETRO_DO_DIRETORIO_DE_MODELOS}} + "logo.png"`;
const EXPRESSAO_DA_CONEXAO = '$P{REPORT_CONNECTION}';
const NOME_DO_SUBRELATORIO = 'subrelatorio';
const TIPOS_DE_GRAFICO = ['pieChart', 'barChart', 'lineChart'];
// Avaliado no fim do relatório, o gráfico mostra todas as linhas em qualquer banda (com "Now", no título sairia vazio).
const AVALIACAO_DO_GRAFICO = 'Report';
const EXPRESSAO_DA_CHAVE = '"Item"';
const EXPRESSAO_DA_SERIE = '"Serie 1"';
const EXPRESSAO_DA_CATEGORIA = '"Categoria"';
// O JR 4.0.0 dá a class java.lang.Number ao valor do gráfico: o literal int não serve em Java.
const EXPRESSAO_DO_VALOR = 'Integer.valueOf(1)';
const NS_XMLNS = 'http://www.w3.org/2000/xmlns/';
// Prefixo dos componentes, como o iReport grava (declarado no próprio componente).
const PREFIXO_DOS_COMPONENTES = 'jr';
const TIPO_DO_CODIGO_DE_BARRAS = 'Code128';
const CODIGO_PADRAO = '"123456789"';
const CODIGO_DO_COMPONENTE = 'c:codeExpression';
// pieDataset, categoryDataset, xyDataset...: o dataset de cada tipo de gráfico.
const DATASET_DO_GRAFICO = /Dataset$/;
const MENSAGEM_SEM_NAMESPACE =
  'o JR 4.0.0 só aceita componentes (componentElement) em arquivo com namespace (XSD), e este usa DTD. ' +
  'Crie o código de barras num relatório novo ou com namespace.';
const PREFIXO_DA_REFERENCIA = { field: 'F', parameter: 'P', variable: 'V' };
// Classes que o textFieldExpression do 4.0.0 não aceita, mas que cabem numa que ele aceita.
const CLASSE_ACEITA_NO_LUGAR = {
  'java.sql.Date': 'java.util.Date',
  'java.math.BigInteger': 'java.lang.Number',
};

// Cria o elemento da paleta dentro do contentor (banda ou frame), na posição relativa pedida ({x, y, width?, height?}),
// e devolve o nó. direcao: 'BottomUp' para a linha desenhada de baixo para cima. Imagem e subrelatório declaram o
// parâmetro que usam, se faltar.
export function criar(contentor, tipo, { direcao, ...posicao } = {}) {
  const doc = contentor.ownerDocument;
  const recusa = recusaDeCriacao(doc, tipo);
  if (recusa) throw new Error(recusa);
  const no = novoElemento(doc, tipo);
  if (tipo === 'line' && direcao) no.setAttribute('direction', direcao);
  if (tipo === 'image') garantirParametro(doc, PARAMETRO_DO_DIRETORIO_DE_MODELOS);
  if (tipo === 'subreport') garantirParametro(doc, PARAMETRO_DO_DIRETORIO_DE_SUBRELATORIOS);
  return inserir(contentor, no, posicao);
}

// Campo de texto para um field, parameter ou variable (arrastar do inspector, card 13), ainda fora do relatório:
// quem chama o põe no contentor com inserir(). A class vem da origem, ou cai numa que o 4.0.0 aceita.
export function campoDeTexto(origem) {
  const prefixo = PREFIXO_DA_REFERENCIA[origem.localName];
  if (!prefixo) throw new Error(`${origem.localName} não é campo, parâmetro nem variável.`);
  const referencia = `$${prefixo}{${origem.getAttribute('name')}}`;
  const no = novoElemento(origem.ownerDocument, 'textField');
  const expressao = filhos(no).find((filho) => ehElemento(filho, 'textFieldExpression'));
  const classeDaOrigem = origem.getAttribute('class') || CLASSE_STRING;
  const aceitas = definicao(expressao).atributos.class.valores;
  const classe = aceitas.includes(classeDaOrigem)
    ? classeDaOrigem
    : CLASSE_ACEITA_NO_LUGAR[classeDaOrigem];
  // Sem class equivalente, o valor vira texto: o cast direto para String não compila em Java (card 3).
  expressao.setAttribute('class', classe ?? CLASSE_STRING);
  definirTextoCdata(
    expressao,
    classe ? referencia : `${referencia} == null ? null : ${referencia}.toString()`,
  );
  return no;
}

// Põe um elemento novo no contentor, na ordem do esquema e com o recuo do arquivo. A posição e o tamanho ficam dentro
// do contentor (limites do card 4); banda mais baixa que o elemento cresce até o máximo que o JR 4.0.0 compila.
export function inserir(contentor, no, { x = 0, y = 0, width, height } = {}) {
  const reportElement = reportElementDe(no);
  const pedido = {
    width: width ?? Number(reportElement.getAttribute('width')),
    height: height ?? Number(reportElement.getAttribute('height')),
  };
  if (ehElemento(contentor, 'band')) acomodarNaBanda(contentor, pedido.height);
  const espaco = tamanhoDoContentor(contentor);
  const largura = Math.max(0, Math.min(pedido.width, espaco.width));
  const altura = Math.max(0, Math.min(pedido.height, espaco.height));
  const geometria = {
    x: ehElemento(no, 'break') ? 0 : limitar(x, espaco.width - largura),
    y: limitar(y, espaco.height - altura),
    width: ehElemento(no, 'break') ? espaco.width : largura,
    height: altura,
  };
  for (const [atributo, valor] of Object.entries(geometria)) {
    reportElement.setAttribute(atributo, String(Math.round(valor)));
  }
  inserirComRecuo(contentor, no);
  return no;
}

// Texto de um relatório novo (DESENHO.md 2.5): A4 retrato ou paisagem, ou subrelatório sem margens. Java, com
// namespace e splitType="Stretch" nas bandas, como o iReport 4.0.1 gera.
export function novoRelatorio(modelo) {
  const pagina = MODELOS_DE_RELATORIO[modelo];
  if (!pagina) throw new Error(`Modelo de relatório desconhecido: ${modelo}.`);
  const { nome, largura, altura, margem, orientacao, bandas } = pagina;
  const orientacaoNoArquivo = orientacao ? ` orientation="${orientacao}"` : '';
  const secoes = bandas.map(
    ([secao, alturaDaBanda]) =>
      `\t<${secao}>\n\t\t<band height="${alturaDaBanda}" splitType="Stretch"/>\n\t</${secao}>\n`,
  );
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    `<jasperReport xmlns="${NS_JASPER}" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"` +
    ` xsi:schemaLocation="${NS_JASPER} http://jasperreports.sourceforge.net/xsd/jasperreport.xsd"` +
    ` name="${nome}" language="java" pageWidth="${largura}" pageHeight="${altura}"${orientacaoNoArquivo}` +
    ` columnWidth="${largura - 2 * margem}" leftMargin="${margem}" rightMargin="${margem}"` +
    ` topMargin="${margem}" bottomMargin="${margem}">\n` +
    `${secoes.join('')}</jasperReport>\n`
  );
}

// Bandas de um relatório A4 vazio; o subrelatório fica só com cabeçalho de coluna, detalhe e sumário.
const BANDAS_DO_A4 = [
  ['background', 0],
  ['title', 79],
  ['pageHeader', 35],
  ['columnHeader', 20],
  ['detail', 125],
  ['columnFooter', 45],
  ['pageFooter', 54],
  ['summary', 42],
];
const MODELOS_DE_RELATORIO = {
  'a4-retrato': { nome: 'relatorio', largura: 595, altura: 842, margem: 20, bandas: BANDAS_DO_A4 },
  'a4-paisagem': {
    nome: 'relatorio',
    largura: 842,
    altura: 595,
    margem: 20,
    orientacao: 'Landscape',
    bandas: BANDAS_DO_A4,
  },
  subrelatorio: {
    nome: 'subrelatorio',
    largura: 555,
    altura: 802,
    margem: 0,
    bandas: [
      ['columnHeader', 20],
      ['detail', 20],
      ['summary', 20],
    ],
  },
};

// Motivo de o tipo não poder ser criado no documento, ou null. Componente (componentElement) não existe no
// vocabulário da DTD. A paleta confere antes de editar, para não abrir um passo que vai falhar.
export function recusaDeCriacao(doc, tipo) {
  const componente =
    ELEMENTOS_DA_PALETA.find((elemento) => elemento.tipo === tipo)?.tag === 'componentElement';
  return componente && namespaceDoDocumento(doc) === null ? MENSAGEM_SEM_NAMESPACE : null;
}

function novoElemento(doc, tipo) {
  const tamanho = ELEMENTOS_DA_PALETA.find((elemento) => elemento.tipo === tipo);
  if (!tamanho) throw new Error(`Elemento desconhecido na paleta: ${tipo}.`);
  const no = criarElemento(doc, tamanho.tag ?? tipo);
  // No gráfico, o reportElement fica no <chart>, o primeiro filho.
  const dono = TIPOS_DE_GRAFICO.includes(tipo) ? adicionar(no, 'chart') : no;
  if (dono !== no) dono.setAttribute('evaluationTime', AVALIACAO_DO_GRAFICO);
  const reportElement = adicionar(dono, 'reportElement');
  if (tipo === 'subreport') reportElement.setAttribute('key', nomeDeSubrelatorioLivre(doc));
  reportElement.setAttribute('x', '0');
  reportElement.setAttribute('y', '0');
  reportElement.setAttribute('width', String(tamanho.width ?? 0));
  reportElement.setAttribute('height', String(tamanho.height));
  CONTEUDO_POR_TIPO[tipo]?.(no, reportElement);
  return no;
}

const CONTEUDO_POR_TIPO = {
  staticText(no) {
    adicionar(no, 'textElement');
    definirTextoCdata(adicionar(no, 'text'), TEXTO_FIXO_PADRAO);
  },
  textField(no) {
    adicionar(no, 'textElement');
    const expressao = adicionar(no, 'textFieldExpression');
    expressao.setAttribute('class', CLASSE_STRING);
    definirTextoCdata(expressao, EXPRESSAO_PADRAO_DO_CAMPO);
  },
  // Logo ausente na pasta de modelos deixa a imagem em branco em vez de derrubar o relatório.
  image(no) {
    no.setAttribute('onErrorType', 'Blank');
    const expressao = adicionar(no, 'imageExpression');
    expressao.setAttribute('class', CLASSE_STRING);
    definirTextoCdata(expressao, EXPRESSAO_DA_IMAGEM);
  },
  // Pizza: chave e valor direto no pieDataset (o pieSeries não existe na DTD).
  pieChart(no) {
    const dataset = adicionar(no, 'pieDataset');
    definirTextoCdata(adicionar(dataset, 'keyExpression'), EXPRESSAO_DA_CHAVE);
    definirTextoCdata(adicionar(dataset, 'valueExpression'), EXPRESSAO_DO_VALOR);
    adicionar(adicionar(no, 'piePlot'), 'plot');
  },
  barChart(no) {
    adicionarSerieDeCategorias(no);
    adicionar(adicionar(no, 'barPlot'), 'plot');
  },
  lineChart(no) {
    adicionarSerieDeCategorias(no);
    adicionar(adicionar(no, 'linePlot'), 'plot');
  },
  // jr:barbecue com o prefixo declarado nele, como o iReport grava; o xsi:schemaLocation não é preciso (sonda).
  barbecue(no) {
    const componente = adicionarComponente(no, 'barbecue');
    componente.setAttribute('type', TIPO_DO_CODIGO_DE_BARRAS);
    definirTextoCdata(adicionarComponente(componente, 'codeExpression'), CODIGO_PADRAO);
  },
  // Convenção do ERP: key igual ao nome do arquivo em TSIRFA e $P{SUBREPORT_DIR} + "<key>.jasper" (card 3).
  subreport(no, reportElement) {
    definirTextoCdata(adicionar(no, 'connectionExpression'), EXPRESSAO_DA_CONEXAO);
    const expressao = adicionar(no, 'subreportExpression');
    expressao.setAttribute('class', CLASSE_STRING);
    const arquivo = reportElement.getAttribute('key');
    definirTextoCdata(
      expressao,
      `$P{${PARAMETRO_DO_DIRETORIO_DE_SUBRELATORIOS}} + "${arquivo}.jasper"`,
    );
  },
};

function adicionar(pai, nome) {
  return pai.appendChild(criarElemento(pai.ownerDocument, nome));
}

function adicionarSerieDeCategorias(grafico) {
  const serie = adicionar(adicionar(grafico, 'categoryDataset'), 'categorySeries');
  definirTextoCdata(adicionar(serie, 'seriesExpression'), EXPRESSAO_DA_SERIE);
  definirTextoCdata(adicionar(serie, 'categoryExpression'), EXPRESSAO_DA_CATEGORIA);
  definirTextoCdata(adicionar(serie, 'valueExpression'), EXPRESSAO_DO_VALOR);
}

function adicionarComponente(pai, nome) {
  const doc = pai.ownerDocument;
  const no = doc.createElementNS(NS_COMPONENTES, `${PREFIXO_DOS_COMPONENTES}:${nome}`);
  if (ehElemento(pai, 'componentElement')) {
    no.setAttributeNS(NS_XMLNS, `xmlns:${PREFIXO_DOS_COMPONENTES}`, NS_COMPONENTES);
  }
  return pai.appendChild(no);
}

// ---------------------------------------------------------------------------------------------------------------
// Dataset do gráfico (card 19)
// ---------------------------------------------------------------------------------------------------------------

// O <pieDataset>, <categoryDataset>... do gráfico, ou null (o multiAxisChart só tem os gráficos de dentro).
export function conjuntoDoGrafico(grafico) {
  return (
    filhos(grafico).find(
      (no) => DATASET_DO_GRAFICO.test(no.localName) && ehElemento(no, no.localName),
    ) ?? null
  );
}

// Nome do subDataset que alimenta o gráfico, ou null para o dataset principal.
export function subDatasetDoGrafico(grafico) {
  return execucaoDoGrafico(grafico)?.getAttribute('subDataset') ?? null;
}

// O componente de código de barras do componentElement (jr:barbecue ou os do barcode4j: jr:Code128, jr:EAN13...), pelo
// esquema: o que tem codeExpression. null em outro nó ou componente (jr:table, jr:list).
export function codigoDeBarrasDe(no) {
  if (!ehElemento(no, 'componentElement')) return null;
  return (
    filhos(no).find((componente) =>
      definicao(componente)?.filhos.some((grupo) => grupo.includes(CODIGO_DO_COMPONENTE)),
    ) ?? null
  );
}

function execucaoDoGrafico(grafico) {
  const conjunto = conjuntoDoGrafico(grafico);
  const dataset = conjunto && filho(conjunto, 'dataset');
  return (dataset && filho(dataset, 'datasetRun')) ?? null;
}

// Liga o gráfico a um subDataset pelo nome, com a conexão do relatório (como o subrelatório: sem ela a query do
// subDataset não roda), ou de volta ao principal (null), tirando o datasetRun e o <dataset> que ficar vazio. As
// expressões não mudam: a regra referencia-inexistente aponta as que o dataset novo não tem.
export function definirDatasetDoGrafico(grafico, nome) {
  const conjunto = conjuntoDoGrafico(grafico);
  if (!conjunto) throw new Error(`${grafico.localName} não tem dataset para trocar.`);
  const dataset = filho(conjunto, 'dataset');
  const execucao = dataset && filho(dataset, 'datasetRun');
  if (nome === null) {
    if (execucao) removerElementos([execucao]);
    if (dataset && !filhos(dataset).length && !dataset.attributes.length) {
      removerElementos([dataset]);
    }
    return;
  }
  const doc = grafico.ownerDocument;
  if (!filhos(doc.documentElement, 'subDataset').some((no) => no.getAttribute('name') === nome)) {
    throw new Error(`O relatório não tem o subDataset ${nome}.`);
  }
  if (execucao) {
    execucao.setAttribute('subDataset', nome);
    return;
  }
  const novaExecucao = criarElemento(doc, 'datasetRun');
  novaExecucao.setAttribute('subDataset', nome);
  definirTextoCdata(adicionar(novaExecucao, 'connectionExpression'), EXPRESSAO_DA_CONEXAO);
  if (dataset) {
    inserirComRecuo(dataset, novaExecucao);
    return;
  }
  const novoDataset = criarElemento(doc, 'dataset');
  novoDataset.appendChild(novaExecucao);
  inserirComRecuo(conjunto, novoDataset);
}

function nomeDeSubrelatorioLivre(doc) {
  const usados = new Set(
    Array.from(doc.getElementsByTagName('reportElement'), (no) => no.getAttribute('key')),
  );
  let numero = 1;
  const nome = () => (numero === 1 ? NOME_DO_SUBRELATORIO : `${NOME_DO_SUBRELATORIO}${numero}`);
  while (usados.has(nome())) numero++;
  return nome();
}

// O ERP injeta o valor; sem a declaração, a expressão não compila ("Parameter not found").
function garantirParametro(doc, nome) {
  const raiz = doc.documentElement;
  if (filhos(raiz, 'parameter').some((no) => no.getAttribute('name') === nome)) return;
  const parametro = criarElemento(doc, 'parameter');
  parametro.setAttribute('name', nome);
  parametro.setAttribute('class', CLASSE_STRING);
  parametro.setAttribute('isForPrompting', 'false');
  inserirComRecuo(raiz, parametro);
}

// A banda mais baixa que o elemento cresce até a altura dele, sem passar do máximo do JR 4.0.0 (card 4).
function acomodarNaBanda(banda, alturaDoElemento) {
  const atual = tamanhoDoContentor(banda).height;
  if (atual >= alturaDoElemento) return;
  definirAlturaDaBanda(
    banda,
    Math.max(atual, Math.min(alturaDoElemento, alturaMaximaDaBanda(banda))),
  );
}

function limitar(valor, maximo) {
  return Math.max(0, Math.min(Math.round(valor), maximo));
}

// Insere na posição do esquema, com quebra de linha e o recuo dos irmãos (ou o do pai mais um nível), e recua o
// interior do nó novo do mesmo jeito: o arquivo continua legível na aba XML e no diff.
export function inserirComRecuo(pai, no) {
  const doc = pai.ownerDocument;
  const unidade = unidadeDeRecuo(doc);
  const recuoDoPai = recuoAntes(pai);
  const recuoDoFilho = recuoDosFilhos(pai) ?? recuoDoPai + unidade;
  const quebra = (recuo) => doc.createTextNode(`\n${recuo}`);
  recuarInterior(no, recuoDoFilho, unidade);
  const referencia = posicaoDeInsercao(pai, nomeQualificado(no));
  if (referencia) {
    pai.insertBefore(no, referencia);
    pai.insertBefore(quebra(recuoDoFilho), referencia);
    return;
  }
  const ultimo = pai.lastChild;
  const fechamento = ehSoEspaco(ultimo) ? ultimo : null;
  pai.insertBefore(quebra(recuoDoFilho), fechamento);
  pai.insertBefore(no, fechamento);
  if (!ultimo) pai.appendChild(quebra(recuoDoPai));
}

function recuarInterior(no, recuo, unidade) {
  const internos = filhos(no);
  if (!internos.length) return;
  for (const interno of internos) {
    no.insertBefore(no.ownerDocument.createTextNode(`\n${recuo}${unidade}`), interno);
    recuarInterior(interno, recuo + unidade, unidade);
  }
  no.appendChild(no.ownerDocument.createTextNode(`\n${recuo}`));
}

// Recuo de um nível: o do primeiro filho da raiz (tabulação no iReport).
function unidadeDeRecuo(doc) {
  const [primeiro] = filhos(doc.documentElement);
  return (primeiro && recuoAntes(primeiro)) || RECUO_PADRAO;
}

function recuoDosFilhos(pai) {
  const comRecuo = filhos(pai).find((filho) => ehSoEspaco(filho.previousSibling));
  return comRecuo ? recuoAntes(comRecuo) : null;
}

// Espaço depois da última quebra de linha do texto que vem antes do nó ('' sem quebra).
function recuoAntes(no) {
  const anterior = no.previousSibling;
  if (!ehSoEspaco(anterior) || !anterior.data.includes('\n')) return '';
  return anterior.data.slice(anterior.data.lastIndexOf('\n') + 1);
}

function ehSoEspaco(no) {
  return Boolean(no) && no.nodeType === NO_TEXTO && SO_ESPACO.test(no.data);
}
