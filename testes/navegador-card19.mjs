// Card 19 na interface real (chamado por navegador.mjs): gráficos de pizza, barras e linhas e código de barras pela
// paleta (Enter na banda selecionada), um passo de desfazer cada, ícone e legenda no canvas, Dataset do gráfico pelo
// painel (subDataset com a legenda do canvas), ƒx com os campos do subDataset antes de a expressão existir, posição
// gravada no <chart>, recusa do código de barras com DTD e XSS do nome do subDataset e do código. O relatório editado
// vai para `baixados` (sonda no navegador.test).

const NS = 'http://jasperreports.sourceforge.net/jasperreports';
const PAGINA = `pageWidth="595" pageHeight="842" columnWidth="555" leftMargin="20" rightMargin="20" topMargin="20" bottomMargin="20"`;
const XSS = '<img src=x onerror=alert(19)>';

const RELATORIO = `<?xml version="1.0" encoding="UTF-8"?>
<jasperReport xmlns="${NS}" name="graficos19" language="java" ${PAGINA}>
	<subDataset name="DS">
		<field name="NOME" class="java.lang.String"/>
	</subDataset>
	<subDataset name="${XSS.replaceAll('<', '&lt;')}"/>
	<summary>
		<band height="400"/>
	</summary>
</jasperReport>
`;

const COM_DTD = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE jasperReport PUBLIC "-//JasperReports//DTD Report Design//EN" "http://jasperreports.sourceforge.net/dtds/jasperreport.dtd">
<jasperReport name="dtd19" ${PAGINA}>
	<summary>
		<band height="400"/>
	</summary>
</jasperReport>
`;

const GRAFICOS = ['pieChart', 'barChart', 'lineChart'];

export async function testarCard19({
  verificar,
  esperar,
  tecla,
  clicar,
  dispensarAvisos,
  baixados,
}) {
  const { documentos } = await import('/index/app/nucleo/documentos.js');
  const { serializarJrxml } = await import('/index/app/nucleo/xml.js');
  for (const aberto of documentos.lista()) documentos.fechar(aberto.id);
  const app = document.querySelector('.app');
  const documento = documentos.abrir({
    nome: 'graficos19.jrxml',
    texto: RELATORIO,
    origem: { tipo: 'local' },
  });
  dispensarAvisos(app);
  const item = (tipo) => app.querySelector(`.paleta-item[data-tipo="${tipo}"]`);
  const canvas = app.querySelector('.canvas-rolagem');
  const ferramentas = { verificar, esperar, tecla, clicar, app, item, canvas, documentos };

  verificar(
    'card 19: paleta com gráfico de pizza, barras, linhas e código de barras',
    [...GRAFICOS, 'barbecue'].every((tipo) => item(tipo) && !item(tipo).disabled),
  );
  const original = serializarJrxml(documento.doc);
  inserirPeloEnter(ferramentas, [...GRAFICOS, 'barbecue']);
  verificarCanvas(ferramentas, documento);
  const antesDoDesfazer = serializarJrxml(documento.doc);
  documentos.desfazer(documento.id);
  verificar(
    'card 19: cada criação é um passo de desfazer (o código de barras sai sozinho)',
    documento.doc.getElementsByTagName('componentElement').length === 0 &&
      documento.doc.getElementsByTagName('lineChart').length === 1,
  );
  documentos.refazer(documento.id);
  verificar('card 19: refazer devolve o XML', serializarJrxml(documento.doc) === antesDoDesfazer);

  await testarPainelDoGrafico(ferramentas, documento);
  await testarFxNoSubDataset(ferramentas, documento);
  baixados.push({ nome: 'graficos19.jrxml', texto: serializarJrxml(documento.doc) });
  for (let passos = 0; passos < 20 && documento.historico.podeDesfazer(); passos++) {
    documentos.desfazer(documento.id);
  }
  verificar(
    'card 19: desfazer tudo volta ao XML aberto',
    serializarJrxml(documento.doc) === original,
  );
  testarComDtd(ferramentas, serializarJrxml);
  verificar(
    'card 19: XSS do nome do subDataset e do código só como texto',
    !app.querySelector('img[src="x"]') && !document.querySelector('img[onerror]'),
  );
  for (const aberto of documentos.lista()) documentos.fechar(aberto.id);
  dispensarAvisos(app);
}

// Banda do sumário selecionada pelo nome dela, e Enter em cada item: o elemento novo fica selecionado, e o Enter
// seguinte cai no mesmo contentor (10,10; 20,20...).
function inserirPeloEnter({ tecla, clicar, app, item }, tipos) {
  clicar(app.querySelector('.divisor-rotulo'));
  for (const tipo of tipos) {
    item(tipo).focus();
    tecla(item(tipo), 'Enter');
  }
}

function verificarCanvas({ verificar, app }, documento) {
  const caixa = (classe) => app.querySelector(`.elemento-${classe}`);
  const pizza = caixa('pieChart');
  verificar(
    'card 19: gráfico no canvas com ícone, tipo e dataset (sem hachura de desconhecido)',
    pizza?.querySelector('.icone-do-componente')?.textContent === '◔' &&
      pizza.querySelector('.rotulo').textContent === 'Gráfico de pizza' &&
      pizza.querySelector('.detalhe').textContent === 'dataset principal' &&
      pizza.getAttribute('aria-label').startsWith('pieChart') &&
      caixa('barChart') &&
      caixa('lineChart') &&
      !app.querySelector('.elemento-desconhecido'),
    pizza?.outerHTML,
  );
  const codigo = caixa('codigo-de-barras');
  verificar(
    'card 19: código de barras no canvas com o tipo e o código',
    codigo?.querySelector('.rotulo').textContent === 'Code128' &&
      codigo.querySelector('.detalhe').textContent === '"123456789"' &&
      codigo.getAttribute('aria-label').startsWith('jr:barbecue'),
    codigo?.outerHTML,
  );
  const selecionado = app.querySelector('.elemento.selecionado');
  const posicoes = ['pieChart', 'barChart', 'lineChart'].map((tipo) =>
    documento.doc
      .getElementsByTagName(tipo)[0]
      .getElementsByTagName('reportElement')[0]
      .getAttribute('x'),
  );
  verificar(
    'card 19: Enter seguido na mesma banda (0, 10, 20) e o último criado selecionado',
    posicoes.join() === '0,10,20' && selecionado === codigo,
    posicoes,
  );
}

async function testarPainelDoGrafico({ verificar, esperar, tecla, app, canvas }, documento) {
  canvas.focus();
  tecla(canvas, 'Escape');
  tecla(canvas, 'Tab');
  const campo = (id) => document.getElementById(`irw-prop-${id}`);
  await esperar(() => campo('pieDataset-dataset-datasetRun-subDataset'));
  const dataset = campo('pieDataset-dataset-datasetRun-subDataset');
  const opcoes = [...(dataset?.options ?? [])].map((opcao) => opcao.textContent);
  verificar(
    'card 19: painel do gráfico com o Dataset (principal e os subDatasets, nome como texto)',
    opcoes.join('|') === `principal (padrão)|DS|${XSS}`,
    opcoes,
  );
  dataset.value = 'DS';
  dataset.dispatchEvent(new Event('change', { bubbles: true }));
  const execucao = () => documento.doc.getElementsByTagName('datasetRun')[0];
  await esperar(
    () => app.querySelector('.elemento-pieChart .detalhe')?.textContent === 'subDataset DS',
  );
  verificar(
    'card 19: Dataset DS grava o datasetRun com a conexão e o canvas mostra o subDataset',
    execucao()?.getAttribute('subDataset') === 'DS' &&
      execucao().textContent.includes('$P{REPORT_CONNECTION}') &&
      app.querySelector('.elemento-pieChart .detalhe')?.textContent === 'subDataset DS',
  );
  const x = campo('reportElement-x');
  x.value = '40';
  x.dispatchEvent(new Event('change', { bubbles: true }));
  const chart = documento.doc.getElementsByTagName('chart')[0];
  verificar(
    'card 19: X do painel grava o reportElement dentro do <chart>',
    chart.getElementsByTagName('reportElement')[0].getAttribute('x') === '40',
  );
  // O nome com XSS no canvas só como texto (o detalhe do dataset).
  await esperar(() => campo('pieDataset-dataset-datasetRun-subDataset'));
  const outro = campo('pieDataset-dataset-datasetRun-subDataset');
  outro.value = XSS;
  outro.dispatchEvent(new Event('change', { bubbles: true }));
  await esperar(
    () => app.querySelector('.elemento-pieChart .detalhe')?.textContent === `subDataset ${XSS}`,
  );
  verificar(
    'card 19: subDataset com XSS no nome aparece como texto no canvas',
    app.querySelector('.elemento-pieChart .detalhe')?.textContent === `subDataset ${XSS}`,
  );
  await esperar(() => campo('pieDataset-dataset-datasetRun-subDataset'));
  const deVolta = campo('pieDataset-dataset-datasetRun-subDataset');
  deVolta.value = 'DS';
  deVolta.dispatchEvent(new Event('change', { bubbles: true }));
}

// labelExpression ainda não existe: o ƒx abre com o contexto e os campos do subDataset do gráfico.
async function testarFxNoSubDataset({ verificar, esperar }, documento) {
  await esperar(() => document.getElementById('irw-prop-pieDataset-labelExpression-fx'));
  document.getElementById('irw-prop-pieDataset-labelExpression-fx').click();
  const dialogo = document.querySelector('dialog.dialogo-expressao, dialog:has(#irw-expr-texto)');
  await esperar(() => dialogo?.open);
  const contexto = dialogo.querySelector('.expr-contexto').textContent;
  const lista = [...document.getElementById('irw-expr-lista').options].map((o) => o.textContent);
  verificar(
    'card 19: ƒx da expressão do gráfico lista os campos do subDataset (antes de ela existir)',
    contexto.includes('subDataset DS') && lista.includes('NOME · String'),
    `${contexto} ${lista.join('|')}`,
  );
  document.getElementById('irw-expr-texto').value = '$F{NOME}';
  document.getElementById('irw-expr-aplicar').click();
  const rotulo = documento.doc.getElementsByTagName('labelExpression')[0];
  verificar(
    'card 19: Aplicar grava a expressão no pieDataset',
    !dialogo.open &&
      rotulo?.textContent === '$F{NOME}' &&
      rotulo.parentNode.localName === 'pieDataset',
  );
}

function testarComDtd({ verificar, app, item, tecla, clicar, documentos }, serializarJrxml) {
  const comDtd = documentos.abrir({
    nome: 'dtd19.jrxml',
    texto: COM_DTD,
    origem: { tipo: 'local' },
  });
  clicar(app.querySelector('.divisor-rotulo'));
  item('barbecue').focus();
  tecla(item('barbecue'), 'Enter');
  verificar(
    'card 19: com DTD o código de barras é recusado com aviso e nada muda',
    comDtd.doc.getElementsByTagName('componentElement').length === 0 &&
      !comDtd.alterado &&
      app.querySelector('.avisos').textContent.includes('DTD'),
  );
  // Sem clicar de novo: a recusa conferida antes de editar deixa a banda selecionada no documento (revisão, item 4).
  item('pieChart').focus();
  tecla(item('pieChart'), 'Enter');
  const texto = serializarJrxml(comDtd.doc);
  verificar(
    'card 19: depois da recusa, o Enter seguinte cria o gráfico na mesma banda (DTD, sem namespace)',
    comDtd.doc.getElementsByTagName('pieChart').length === 1 && !/xmlns/.test(texto),
    `${comDtd.doc.getElementsByTagName('pieChart').length} ${app.querySelector('.avisos').textContent} ${texto}`,
  );
}
