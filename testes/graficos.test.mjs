// Card 19: gráficos (pizza, barras, linhas) e código de barras (barbecue). Fábrica com os padrões do JR 4.0.0,
// gráfico como elemento (reportElement dentro do <chart>), dataset principal ou subDataset, propriedades do painel
// (comuns no <chart>, grupo Gráfico e Código de barras), contexto do editor de expressão, colar, recusa do
// componente com DTD e a sonda: cada gráfico e código de barras criado carrega, compila, preenche e exporta o PDF no
// JR 4.0.0 com os jars do servidor (JFreeChart 1.0.3, barbecue 1.1, barcode4j 2.0 e batik), também no subDataset.

import './ambiente-dom.mjs';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  MOTIVO_SEM_SONDA,
  sondaDisponivel,
  validarNoJr400,
} from '../ferramentas/validar-jr400.mjs';
import { verificarCompatibilidade } from '../index/app/nucleo/compatibilidade.js';
import { datasetDoContexto } from '../index/app/nucleo/dados.js';
import { filho, filhos } from '../index/app/nucleo/dom.js';
import { definicoesDoContexto } from '../index/app/nucleo/expressao.js';
import {
  codigoDeBarrasDe,
  criar,
  definirDatasetDoGrafico,
  novoRelatorio,
  subDatasetDoGrafico,
} from '../index/app/nucleo/fabrica.js';
import {
  adequarAoDestino,
  elementosDoFragmento,
  fragmentoDosElementos,
} from '../index/app/nucleo/fragmento.js';
import {
  datasetDaPropriedade,
  gravarPropriedade,
  lerPropriedade,
  opcoesDoDocumento,
  propriedadePorId,
  propriedadesComuns,
  propriedadesDe,
  validarValor,
} from '../index/app/nucleo/propriedades-def.js';
import { elementos, geometria, reportElementDe, secoes } from '../index/app/nucleo/relatorio.js';
import {
  analisarJrxml,
  codificarJrxml,
  decodificarJrxml,
  serializarJrxml,
} from '../index/app/nucleo/xml.js';

const PASTA_DAS_AMOSTRAS = join(dirname(fileURLToPath(import.meta.url)), 'amostras');
const GRAFICOS = ['pieChart', 'barChart', 'lineChart'];
const PLOTS = { pieChart: 'piePlot', barChart: 'barPlot', lineChart: 'linePlot' };
const CONJUNTOS = {
  pieChart: 'pieDataset',
  barChart: 'categoryDataset',
  lineChart: 'categoryDataset',
};
const NS_COMPONENTES = 'http://jasperreports.sourceforge.net/jasperreports/components';
const DOCTYPE =
  '<!DOCTYPE jasperReport PUBLIC "-//JasperReports//DTD Report Design//EN" "http://jasperreports.sourceforge.net/dtds/jasperreport.dtd">';
const SUBDATASET =
  '\t<subDataset name="DS">\n\t\t<field name="NOME" class="java.lang.String"/>\n\t</subDataset>\n';
// Os jars do servidor que a sonda precisa para desenhar gráfico e código de barras (sankhyaw.ear!/lib).
const JARS_DOS_COMPONENTES = [
  'jfreechart-1.0.3.jar',
  'jcommon-1.0.0.jar',
  'barbecue-1.1.jar',
  'barcode4j-2.0.jar',
  'batik-bridge.jar',
];
// barcode4j colado de outro relatório (o editor cria só o barbecue, mas edita os dois).
const CODE128_DO_BARCODE4J = `<componentElement>
	<reportElement x="0" y="0" width="200" height="50"/>
	<jr:Code128 xmlns:jr="${NS_COMPONENTES}" moduleWidth="1.0">
		<jr:codeExpression><![CDATA["123456789"]]></jr:codeExpression>
	</jr:Code128>
</componentElement>`;

function abrirAmostra(nome) {
  return analisarJrxml(decodificarJrxml(readFileSync(join(PASTA_DAS_AMOSTRAS, nome))));
}

// A4 novo (Java, com namespace) com o subDataset DS; groovy: language="groovy".
function relatorioNovo({ groovy = false } = {}) {
  const texto = novoRelatorio('a4-retrato')
    .replace('\t<background>', `${SUBDATASET}\t<background>`)
    .replace('language="java"', `language="${groovy ? 'groovy' : 'java'}"`);
  return analisarJrxml(texto);
}

// O mesmo relatório com DOCTYPE (vocabulário da DTD: sem componentElement nem splitType).
function relatorioComDtd() {
  return analisarJrxml(`<?xml version="1.0" encoding="UTF-8"?>
${DOCTYPE}
<jasperReport name="dtd" language="java" pageWidth="595" pageHeight="842" columnWidth="555" leftMargin="20" rightMargin="20" topMargin="20" bottomMargin="20">
${SUBDATASET}	<summary>
		<band height="42"/>
	</summary>
</jasperReport>
`);
}

function sumario(doc) {
  return secoes(doc).find(({ secao }) => secao === 'summary').no;
}

function contagemPorRegra(doc) {
  const contagem = {};
  for (const { regra } of verificarCompatibilidade(doc))
    contagem[regra] = (contagem[regra] ?? 0) + 1;
  return contagem;
}

function gravar(no, id, valor) {
  const propriedade = propriedadePorId(no, id);
  assert.ok(propriedade, `propriedade ${id} em ${no.localName}`);
  gravarPropriedade(no, propriedade, valor);
}

function ler(no, id) {
  return lerPropriedade(no, propriedadePorId(no, id)).valor;
}

function caminho(no, ...nomes) {
  return nomes.reduce((atual, nome) => atual && filho(atual, nome), no);
}

for (const [rotulo, abrir] of [
  ['pedido_venda (XSD, Groovy)', () => abrirAmostra('pedido_venda.jrxml')],
  ['etiqueta_produto (DTD)', () => abrirAmostra('etiqueta_produto.jrxml')],
]) {
  test(`gráficos no ${rotulo}: estrutura do JR 4.0.0, reportElement no <chart>, elemento do designer e nenhuma regra nova`, () => {
    for (const tipo of GRAFICOS) {
      const doc = abrir();
      const antes = contagemPorRegra(doc);
      const banda = secoes(doc).find(({ altura }) => altura >= 100).no;
      const grafico = criar(banda, tipo, { x: 10, y: 5 });
      assert.deepEqual(
        filhos(grafico).map((no) => no.localName),
        ['chart', CONJUNTOS[tipo], PLOTS[tipo]],
      );
      const chart = filho(grafico, 'chart');
      assert.equal(chart.getAttribute('evaluationTime'), 'Report');
      assert.equal(reportElementDe(grafico), filho(chart, 'reportElement'));
      assert.equal(reportElementDe(chart), null, 'o <chart> não é elemento');
      assert.deepEqual(geometria(grafico), { x: 10, y: 5, width: 200, height: 150 });
      assert.ok(elementos(banda).includes(grafico));
      const texto = serializarJrxml(doc);
      assert.doesNotMatch(
        texto,
        /valueExpression class=/,
        'o 4.0.0 recusa class no valor do gráfico',
      );
      assert.doesNotMatch(texto, /xmlns=""/);
      assert.deepEqual(contagemPorRegra(analisarJrxml(texto)), antes, tipo);
    }
  });
}

test('código de barras: jr:barbecue Code128 com o prefixo declarado nele; com DTD é recusado sem mudar o documento', () => {
  const doc = relatorioNovo();
  const banda = sumario(doc);
  const elemento = criar(banda, 'barbecue', { x: 0, y: 0 });
  assert.equal(elemento.localName, 'componentElement');
  const componente = codigoDeBarrasDe(elemento);
  assert.equal(componente.namespaceURI, NS_COMPONENTES);
  assert.equal(componente.getAttribute('type'), 'Code128');
  assert.deepEqual(geometria(elemento), { x: 0, y: 0, width: 200, height: 50 });
  const texto = serializarJrxml(doc);
  assert.match(
    texto,
    /\n\t\t\t<componentElement>\n\t\t\t\t<reportElement x="0" y="0" width="200" height="50"\/>\n\t\t\t\t<jr:barbecue xmlns:jr="http:\/\/jasperreports.sourceforge.net\/jasperreports\/components" type="Code128">\n\t\t\t\t\t<jr:codeExpression><!\[CDATA\["123456789"\]\]><\/jr:codeExpression>\n\t\t\t\t<\/jr:barbecue>\n\t\t\t<\/componentElement>/,
  );
  assert.deepEqual(contagemPorRegra(analisarJrxml(texto)), {});
  // jr:table não é código de barras.
  const tabela = abrirAmostra('estoque_tabela.jrxml').getElementsByTagName('componentElement')[0];
  assert.equal(codigoDeBarrasDe(tabela), null);

  const comDtd = relatorioComDtd();
  const original = serializarJrxml(comDtd);
  assert.throws(() => criar(sumario(comDtd), 'barbecue'), /namespace \(XSD\), e este usa DTD/);
  assert.equal(serializarJrxml(comDtd), original);
});

test('dataset do gráfico: principal ↔ subDataset com a conexão do relatório; o <dataset> vazio sai', () => {
  const doc = relatorioNovo();
  const pizza = criar(sumario(doc), 'pieChart');
  const original = serializarJrxml(doc);
  assert.equal(subDatasetDoGrafico(pizza), null);
  definirDatasetDoGrafico(pizza, 'DS');
  const execucao = caminho(pizza, 'pieDataset', 'dataset', 'datasetRun');
  assert.equal(execucao.getAttribute('subDataset'), 'DS');
  assert.equal(filho(execucao, 'connectionExpression').textContent, '$P{REPORT_CONNECTION}');
  assert.equal(
    filhos(filho(pizza, 'pieDataset'))[0].localName,
    'dataset',
    'dataset antes das expressões',
  );
  assert.equal(subDatasetDoGrafico(pizza), 'DS');
  assert.deepEqual(contagemPorRegra(doc), {});
  definirDatasetDoGrafico(pizza, null);
  assert.equal(serializarJrxml(doc), original, 'volta ao principal sem sobra no XML');
  assert.throws(() => definirDatasetDoGrafico(pizza, 'OUTRO'), /não tem o subDataset OUTRO/);

  // <dataset> com atributo fica, sem o datasetRun.
  const barras = criar(sumario(doc), 'barChart');
  definirDatasetDoGrafico(barras, 'DS');
  caminho(barras, 'categoryDataset', 'dataset').setAttribute('resetType', 'Report');
  definirDatasetDoGrafico(barras, null);
  const dataset = caminho(barras, 'categoryDataset', 'dataset');
  assert.equal(dataset.getAttribute('resetType'), 'Report');
  assert.equal(filhos(dataset).length, 0);
});

test('referências do gráfico: o dataset do subDataset vale para as expressões (regra e editor), também antes de existirem', () => {
  const doc = relatorioNovo();
  const pizza = criar(sumario(doc), 'pieChart');
  gravar(pizza, 'pieDataset/keyExpression', '$F{NOME}');
  const referencias = () =>
    verificarCompatibilidade(doc).filter(({ regra }) => regra === 'referencia-inexistente');
  assert.equal(referencias().length, 1, 'NOME não existe no principal');
  gravar(pizza, 'pieDataset/dataset/datasetRun@subDataset', 'DS');
  assert.equal(referencias().length, 0);
  const subDataset = filhos(doc.documentElement, 'subDataset')[0];
  assert.equal(datasetDoContexto(caminho(pizza, 'pieDataset', 'keyExpression')), subDataset);
  // labelExpression ainda não existe: o editor de expressão abre com os campos do subDataset.
  const rotulo = propriedadePorId(pizza, 'pieDataset/labelExpression');
  assert.equal(caminho(pizza, 'pieDataset', 'labelExpression'), null);
  assert.equal(datasetDaPropriedade(pizza, rotulo), subDataset);
  const definicoes = definicoesDoContexto(pizza, datasetDaPropriedade(pizza, rotulo));
  assert.equal(definicoes.nome, 'subDataset DS');
  assert.deepEqual(
    definicoes.campos.map(({ nome }) => nome),
    ['NOME'],
  );
  // O "Imprimir quando" e o título valem no dataset de fora.
  const titulo = propriedadePorId(pizza, 'chartTitle/titleExpression');
  assert.equal(datasetDaPropriedade(pizza, titulo), doc.documentElement);
});

test('propriedades do gráfico: comuns no <chart> com os ids dos outros elementos, grupo Gráfico e Dataset', () => {
  const doc = relatorioNovo();
  const banda = sumario(doc);
  const pizza = criar(banda, 'pieChart');
  const propriedades = propriedadesDe(pizza);
  const ids = propriedades.map(({ id }) => id);
  assert.equal(new Set(ids).size, ids.length, 'sem propriedade repetida no Avançado');
  const doGrupo = (grupo) =>
    propriedades.filter((propriedade) => propriedade.grupo === grupo).map(({ rotulo }) => rotulo);
  assert.deepEqual(doGrupo('Gráfico'), [
    'Título',
    'Subtítulo',
    'Mostrar a legenda',
    'Posição da legenda',
    'Dataset',
    'Chave',
    'Valor',
    'Rótulo',
    'Circular',
  ]);
  assert.ok(doGrupo('Avançado').includes('customizerClass'));
  assert.ok(!doGrupo('Avançado').includes('isShowLegend'));
  // Posição e avaliação ficam no <chart>.
  gravar(pizza, 'reportElement@x', '30');
  assert.equal(caminho(pizza, 'chart', 'reportElement').getAttribute('x'), '30');
  assert.equal(ler(pizza, '@evaluationTime'), 'Report');
  gravar(pizza, 'chartTitle/titleExpression', '"Vendas"');
  assert.deepEqual(
    filhos(filho(pizza, 'chart')).map((no) => no.localName),
    ['reportElement', 'chartTitle'],
  );
  // Chave obrigatória; Dataset com os subDatasets do relatório.
  assert.ok(validarValor(propriedadePorId(pizza, 'pieDataset/keyExpression'), '').erro);
  const dataset = propriedadePorId(pizza, 'pieDataset/dataset/datasetRun@subDataset');
  assert.equal(dataset.tipo, 'subdataset');
  assert.equal(dataset.obrigatorio, false);
  assert.deepEqual(opcoesDoDocumento(pizza, 'subdataset'), ['DS']);
  assert.deepEqual(lerPropriedade(pizza, dataset).herdado, {
    valor: 'principal',
    origem: 'padrão',
  });
  gravarPropriedade(pizza, dataset, 'DS');
  assert.equal(subDatasetDoGrafico(pizza), 'DS');
  gravarPropriedade(pizza, dataset, null);
  assert.equal(caminho(pizza, 'pieDataset', 'dataset'), null);
  // Barras: orientação do esquema e série no primeiro categorySeries.
  const barras = criar(banda, 'barChart', { x: 250 });
  const orientacao = propriedadePorId(barras, 'barPlot/plot@orientation');
  assert.deepEqual(orientacao.valores, ['Horizontal', 'Vertical']);
  gravarPropriedade(barras, orientacao, 'Horizontal');
  gravar(barras, 'categoryDataset/categorySeries/seriesExpression', '"Total"');
  assert.equal(
    caminho(barras, 'categoryDataset', 'categorySeries', 'seriesExpression').textContent,
    '"Total"',
  );
  // Seleção múltipla com um texto: o X grava em cada um pelo caminho dele.
  const texto = criar(banda, 'staticText', { x: 0, y: 0 });
  const [x] = propriedadesComuns([pizza, texto]).filter(({ id }) => id === 'reportElement@x');
  assert.ok(x);
  for (const no of [pizza, texto]) gravarPropriedade(no, x, '7');
  assert.equal(geometria(pizza).x, 7);
  assert.equal(geometria(texto).x, 7);
  assert.equal(filho(texto, 'chart'), null);
  assert.deepEqual(contagemPorRegra(doc), {});
});

test('propriedades do código de barras: Código obrigatório e os atributos do esquema do componente', () => {
  const doc = relatorioNovo();
  const elemento = criar(sumario(doc), 'barbecue');
  const propriedades = propriedadesDe(elemento).filter(({ grupo }) => grupo === 'Código de barras');
  assert.deepEqual(
    propriedades.map(({ rotulo }) => rotulo),
    [
      'Código',
      'Tipo',
      'Mostrar o texto',
      'Dígito verificador',
      'Largura da barra',
      'Altura da barra',
      'Avaliação',
      'Grupo da avaliação',
      'Rotação',
    ],
  );
  const codigo = propriedadePorId(elemento, 'c:barbecue/c:codeExpression');
  assert.equal(codigo.obrigatorio, true);
  assert.ok(validarValor(codigo, '').erro);
  const tipo = propriedadePorId(elemento, 'c:barbecue@type');
  assert.equal(tipo.tipo, 'enumeracao');
  assert.ok(tipo.valores.includes('EAN13'));
  gravarPropriedade(elemento, tipo, 'EAN13');
  gravar(elemento, 'c:barbecue@drawText', 'true');
  assert.ok(validarValor(propriedadePorId(elemento, 'c:barbecue@barWidth'), '-1').erro);
  assert.equal(propriedadePorId(elemento, 'c:barbecue@evaluationGroup').tipo, 'grupo');
  // A expressão recriada entra no namespace e com o prefixo do componente.
  const componente = codigoDeBarrasDe(elemento);
  componente.removeChild(filhos(componente)[0]);
  gravarPropriedade(elemento, codigo, '"789123456789"');
  assert.match(
    serializarJrxml(doc),
    /<jr:barbecue xmlns:jr="[^"]+" type="EAN13" drawText="true">\s*<jr:codeExpression><!\[CDATA\["789123456789"\]\]><\/jr:codeExpression>/,
  );
  assert.deepEqual(contagemPorRegra(doc), {});

  // barcode4j: orientação e largura do módulo do esquema dele.
  const [code128] = elementosDoFragmento(CODE128_DO_BARCODE4J, doc).elementos;
  sumario(doc).appendChild(code128);
  assert.deepEqual(propriedadePorId(code128, 'c:Code128@orientation').valores, [
    '0',
    '90',
    '180',
    '270',
  ]);
  assert.equal(propriedadePorId(code128, 'c:Code128@moduleWidth').tipo, 'decimal');
  assert.equal(ler(code128, 'c:Code128/c:codeExpression'), '"123456789"');
});

test('colar: gráfico e código de barras copiados entram no destino com namespace', () => {
  const origem = relatorioNovo();
  const pizza = criar(sumario(origem), 'pieChart');
  const codigo = criar(sumario(origem), 'barbecue', { x: 250 });
  const texto = fragmentoDosElementos([pizza, codigo]);
  const destino = relatorioNovo();
  const { elementos: colados } = elementosDoFragmento(texto, destino);
  assert.deepEqual(
    colados.map((no) => no.localName),
    ['pieChart', 'componentElement'],
  );
  assert.ok(codigoDeBarrasDe(colados[1]));
});

test('revisão 1: seleção múltipla campo de texto + gráfico só oferece a avaliação que os dois aceitam (sem "Auto")', () => {
  const doc = relatorioNovo();
  const banda = sumario(doc);
  const pizza = criar(banda, 'pieChart');
  const campo = criar(banda, 'textField', { x: 250 });
  assert.ok(propriedadePorId(campo, '@evaluationTime').valores.includes('Auto'));
  for (const selecao of [
    [campo, pizza],
    [pizza, campo],
  ]) {
    const avaliacao = propriedadesComuns(selecao).find(({ id }) => id === '@evaluationTime');
    assert.ok(avaliacao, 'a avaliação continua comum');
    assert.ok(!avaliacao.valores.includes('Auto'), avaliacao.valores.join());
    assert.ok(avaliacao.valores.includes('Report'));
    assert.ok(validarValor(avaliacao, 'Auto').erro);
  }
  const avaliacao = propriedadesComuns([campo, pizza]).find(({ id }) => id === '@evaluationTime');
  for (const no of [campo, pizza]) gravarPropriedade(no, avaliacao, 'Page');
  assert.equal(filho(pizza, 'chart').getAttribute('evaluationTime'), 'Page');
  assert.equal(campo.getAttribute('evaluationTime'), 'Page');
  assert.deepEqual(contagemPorRegra(doc), {});
});

test('revisão 2: colar gráfico ligado a subDataset confere as expressões no subDataset (sem aviso falso)', () => {
  const origem = relatorioNovo();
  const pizza = criar(sumario(origem), 'pieChart');
  definirDatasetDoGrafico(pizza, 'DS');
  gravar(pizza, 'pieDataset/keyExpression', '$F{NOME}');
  const destino = relatorioNovo();
  const colar = () => {
    const { elementos: colados } = elementosDoFragmento(fragmentoDosElementos([pizza]), destino);
    return adequarAoDestino(colados, destino);
  };
  assert.deepEqual(colar(), { ajustes: [], avisos: [], recusa: null });
  // Campo que o subDataset não tem continua avisado, com o subDataset no texto.
  gravar(pizza, 'pieDataset/labelExpression', '$F{SEM_ESSE}');
  assert.deepEqual(colar().avisos, [
    'O relatório não declara $F{SEM_ESSE} (subDataset DS): a compilação falha até que existam.',
  ]);
});

test('revisão 6: a lista de tipos do barbecue não repete valor (o XSD repete PDF417)', () => {
  const doc = relatorioNovo();
  const { valores } = propriedadePorId(criar(sumario(doc), 'barbecue'), 'c:barbecue@type');
  assert.equal(valores.filter((valor) => valor === 'PDF417').length, 1);
  assert.equal(new Set(valores).size, valores.length);
});

test('revisão 7: mensagens do colar citam o gráfico, e não o <chart> ou o <dataset>', () => {
  const origem = relatorioNovo();
  const pizza = criar(sumario(origem), 'pieChart');
  filho(pizza, 'chart').setAttribute('evaluationGroup', 'G');
  const sem = analisarJrxml(novoRelatorio('a4-retrato'));
  const colar = (destino) =>
    adequarAoDestino(
      elementosDoFragmento(fragmentoDosElementos([pizza]), destino).elementos,
      destino,
    );
  assert.deepEqual(colar(sem).ajustes, [
    'evaluationGroup="G" removido de pieChart: o grupo não existe neste relatório.',
  ]);
  definirDatasetDoGrafico(pizza, 'DS');
  assert.match(colar(sem).recusa, /^O subDataset "DS" \(de pieChart\) não existe neste relatório/);
});

// Cada gráfico (e o código de barras, com namespace) com todas as propriedades do painel gravadas, validadas antes
// como no painel. Os valores servem ao tipo do JR: o valor do gráfico é Number e o "Imprimir quando", Boolean.
function comTodasAsPropriedades(doc) {
  const banda = sumario(doc);
  gravar(banda, '@height', '400');
  const tipos = doc.documentElement.namespaceURI ? [...GRAFICOS, 'barbecue'] : GRAFICOS;
  for (const tipo of tipos) {
    const no = criar(banda, tipo);
    for (const propriedade of propriedadesDe(no)) {
      if (['estilo', 'grupo'].includes(propriedade.tipo)) continue;
      const { valor, erro } = validarValor(propriedade, valorDeExemplo(propriedade), no);
      assert.equal(erro, undefined, `${tipo} ${propriedade.id}`);
      gravarPropriedade(no, propriedade, valor);
    }
  }
  return doc;
}

test('nenhuma edição do gráfico ou do código de barras produz atributo ou elemento fora do JR 4.0.0 (xsd e dtd)', () => {
  for (const doc of [relatorioNovo(), relatorioComDtd()].map(comTodasAsPropriedades)) {
    const erros = verificarCompatibilidade(doc).filter(({ regra }) =>
      ['esquema', 'numero-invalido'].includes(regra),
    );
    assert.deepEqual(
      erros.map(({ mensagem }) => mensagem),
      [],
    );
  }
});

const EXPRESSOES_DE_EXEMPLO = [
  [/printWhenExpression$/, 'Boolean.TRUE'],
  [/valueExpression$/, 'Integer.valueOf(1)'],
  [/codeExpression$/, '"123456789"'],
];

function valorDeExemplo({ id, tipo, valores, minimo }) {
  const expressao = EXPRESSOES_DE_EXEMPLO.find(([padrao]) => padrao.test(id));
  if (tipo === 'expressao' && expressao) return expressao[1];
  const porTipo = {
    inteiro: String(Math.max(minimo ?? 1, 1)),
    decimal: '1',
    cor: '#123456',
    booleano: 'true',
    enumeracao: valores?.[0],
    expressao: '"x"',
    subdataset: 'DS',
  };
  return tipo in porTipo ? porTipo[tipo] : 'x';
}

// ---------------------------------------------------------------------------------------------------------------
// Sonda
// ---------------------------------------------------------------------------------------------------------------

// Os três gráficos no principal e no subDataset DS, e o código de barras (se o documento aceita), lado a lado no
// sumário. No subDataset, as expressões usam $V{REPORT_COUNT}, que existe em todo dataset.
function relatorioComTudo(doc, { fonteFixa }) {
  const banda = sumario(doc);
  gravar(banda, '@height', '800');
  const posicao = (indice) => ({ x: (indice % 2) * 260, y: Math.floor(indice / 2) * 160 });
  let indice = 0;
  for (const tipo of GRAFICOS) criar(banda, tipo, posicao(indice++));
  for (const tipo of GRAFICOS) {
    const grafico = criar(banda, tipo, posicao(indice++));
    gravar(grafico, `${CONJUNTOS[tipo]}/dataset/datasetRun@subDataset`, 'DS');
    if (tipo === 'pieChart') {
      gravar(grafico, 'pieDataset/keyExpression', '"Item " + $V{REPORT_COUNT}');
      gravar(grafico, 'pieDataset/valueExpression', '$V{REPORT_COUNT}');
    } else {
      gravar(grafico, 'categoryDataset/categorySeries/categoryExpression', '$V{REPORT_COUNT}');
      gravar(grafico, 'categoryDataset/categorySeries/valueExpression', '$V{REPORT_COUNT}');
      gravar(grafico, `${PLOTS[tipo]}/plot@orientation`, 'Horizontal');
    }
    gravar(grafico, 'chartTitle/titleExpression', '"No subDataset"');
    if (fonteFixa) {
      // Fonte de dados fixa no lugar da conexão: o subDataset preenche 3 linhas sem banco.
      const execucao = caminho(grafico, CONJUNTOS[tipo], 'dataset', 'datasetRun');
      const conexao = filho(execucao, 'connectionExpression');
      const fonte = doc.createElementNS(doc.documentElement.namespaceURI, 'dataSourceExpression');
      fonte.appendChild(
        doc.createCDATASection('new net.sf.jasperreports.engine.JREmptyDataSource(3)'),
      );
      execucao.replaceChild(fonte, conexao);
    }
  }
  if (!doc.documentElement.namespaceURI) return doc;
  const barbecue = criar(banda, 'barbecue', posicao(indice++));
  gravar(barbecue, 'c:barbecue@type', 'EAN13');
  gravar(barbecue, 'c:barbecue/c:codeExpression', '"789123456789"');
  gravar(barbecue, 'c:barbecue@drawText', 'true');
  criar(banda, 'barbecue', posicao(indice++));
  const [code128] = elementosDoFragmento(CODE128_DO_BARCODE4J, doc).elementos;
  gravar(code128, 'reportElement@y', String(posicao(indice).y));
  banda.appendChild(code128);
  return doc;
}

test('sonda JR 4.0.0 (revisão 5): gráficos e código de barras com todas as propriedades do painel editadas carregam e compilam (xsd e dtd)', (contexto) => {
  if (!sondaDisponivel()) {
    contexto.skip(MOTIVO_SEM_SONDA);
    return;
  }
  const pasta = mkdtempSync(join(tmpdir(), 'irw-graficos-painel-'));
  try {
    // Só carregar e compilar: o painel grava customizerClass e theme como texto livre ("x"), que o fill carregaria.
    const caminhos = [
      ['xsd.jrxml', relatorioNovo()],
      ['groovy.jrxml', relatorioNovo({ groovy: true })],
      ['dtd.jrxml', relatorioComDtd()],
    ].map(([nome, doc]) => {
      const arquivo = join(pasta, nome);
      writeFileSync(arquivo, codificarJrxml(comTodasAsPropriedades(doc)));
      return arquivo;
    });
    assert.deepEqual(
      validarNoJr400(caminhos).filter(({ ok }) => !ok),
      [],
    );
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
});

test('sonda JR 4.0.0: cada gráfico e código de barras criado carrega, compila, preenche e exporta (principal e subDataset)', (contexto) => {
  if (!sondaDisponivel()) {
    contexto.skip(MOTIVO_SEM_SONDA);
    return;
  }
  const faltando = JARS_DOS_COMPONENTES.filter(
    (jar) => !existsSync(join(process.env.IRW_JR_LIB, jar)),
  );
  assert.deepEqual(faltando, [], 'copie os jars de sankhyaw.ear!/lib para IRW_JR_LIB');
  const pasta = mkdtempSync(join(tmpdir(), 'irw-graficos-'));
  try {
    const casos = {
      'java.jrxml': relatorioComTudo(relatorioNovo(), { fonteFixa: true }),
      'groovy.jrxml': relatorioComTudo(relatorioNovo({ groovy: true }), { fonteFixa: true }),
      'dtd.jrxml': relatorioComTudo(relatorioComDtd(), { fonteFixa: true }),
      // Como o editor cria: conexão do relatório (nula na sonda, o subDataset fica sem linhas).
      'conexao.jrxml': relatorioComTudo(relatorioNovo(), { fonteFixa: false }),
    };
    const caminhos = Object.entries(casos).map(([nome, doc]) => {
      assert.deepEqual(contagemPorRegra(doc), {}, nome);
      const arquivo = join(pasta, nome);
      writeFileSync(arquivo, codificarJrxml(doc));
      return arquivo;
    });
    const falhas = validarNoJr400(caminhos, { pastaDeModelos: pasta }).filter(({ ok }) => !ok);
    assert.deepEqual(falhas, []);
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
});
