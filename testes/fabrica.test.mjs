import './ambiente-dom.mjs';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { filho, filhos } from '../index/app/nucleo/dom.js';
import {
  conversoesParaJr400,
  verificarCompatibilidade,
} from '../index/app/nucleo/compatibilidade.js';
import { criarDocumentos } from '../index/app/nucleo/documentos.js';
import {
  ELEMENTOS_DA_PALETA,
  TIPOS_DA_PALETA,
  campoDeTexto,
  criar,
  inserir,
  novoRelatorio,
} from '../index/app/nucleo/fabrica.js';
import { elementos, geometria, secoes } from '../index/app/nucleo/relatorio.js';
import {
  analisarJrxml,
  codificarJrxml,
  decodificarJrxml,
  serializarJrxml,
} from '../index/app/nucleo/xml.js';
import {
  MOTIVO_SEM_SONDA,
  sondaDisponivel,
  validarNoJr400,
} from '../ferramentas/validar-jr400.mjs';

const PASTA_DAS_AMOSTRAS = join(dirname(fileURLToPath(import.meta.url)), 'amostras');
// Uma com namespace (XSD, Groovy) e a etiqueta com DOCTYPE (vocabulário da DTD).
const AMOSTRAS = ['pedido_venda.jrxml', 'etiqueta_produto.jrxml'];
const MODELOS = ['a4-retrato', 'a4-paisagem', 'subrelatorio'];
const NS = 'http://jasperreports.sourceforge.net/jasperreports';
// Campos, parâmetros e variáveis de classes que o textFieldExpression aceita e que não aceita.
const ORIGENS = `<jasperReport xmlns="${NS}" name="r">
<parameter name="P_DATA" class="java.sql.Timestamp"/>
<parameter name="P_OBJ" class="java.lang.Object"/>
<field name="VALOR" class="java.math.BigDecimal"/>
<field name="NOME"/>
<field name="DIA" class="java.sql.Date"/>
<variable name="TOTAL" class="java.lang.Integer" calculation="Count"/>
<detail><band height="20"/></detail></jasperReport>`;

// Componentes (código de barras): o JR 4.0.0 não os aceita em arquivo com DTD (card 19).
const SO_COM_NAMESPACE = ELEMENTOS_DA_PALETA.filter(({ tag }) => tag === 'componentElement').map(
  ({ tipo }) => tipo,
);

function tiposDaPaleta(doc) {
  return doc.documentElement.namespaceURI
    ? TIPOS_DA_PALETA
    : TIPOS_DA_PALETA.filter((tipo) => !SO_COM_NAMESPACE.includes(tipo));
}

function abrirAmostra(nome) {
  return analisarJrxml(decodificarJrxml(readFileSync(join(PASTA_DAS_AMOSTRAS, nome))));
}

function bandaComEspaco(doc) {
  return secoes(doc).find(({ altura }) => altura >= 100).no;
}

// Ocorrências por regra: criar um elemento não pode acrescentar nenhuma (aceite 1).
function contagemPorRegra(doc) {
  const contagem = {};
  for (const { regra } of verificarCompatibilidade(doc))
    contagem[regra] = (contagem[regra] ?? 0) + 1;
  return contagem;
}

function relerSerializado(doc) {
  return analisarJrxml(serializarJrxml(doc));
}

for (const amostra of AMOSTRAS) {
  test(`cada elemento da paleta no ${amostra}: namespace do documento, ordem do esquema e nenhuma regra nova`, () => {
    for (const tipo of tiposDaPaleta(abrirAmostra(amostra))) {
      const doc = abrirAmostra(amostra);
      const antes = contagemPorRegra(doc);
      const banda = bandaComEspaco(doc);
      const no = criar(banda, tipo, { x: 10, y: 5 });
      assert.equal(no.parentNode, banda);
      assert.equal(no.namespaceURI || null, doc.documentElement.namespaceURI || null);
      const texto = serializarJrxml(doc);
      assert.doesNotMatch(texto, /xmlns=""/, tipo);
      assert.equal(texto.match(/xmlns="/g)?.length ?? 0, amostra.startsWith('etiqueta') ? 0 : 1);
      assert.deepEqual(contagemPorRegra(relerSerializado(doc)), antes, tipo);
      assert.deepEqual(conversoesParaJr400(doc), [], tipo);
      assert.ok(!/uuid|textAdjust|paragraph/.test(texto), tipo);
    }
  });
}

test('padrões de criação: class String no textField, convenção do Sankhya na imagem e no subreport', () => {
  const doc = abrirAmostra('etiqueta_produto.jrxml');
  const banda = bandaComEspaco(doc);
  const campo = criar(banda, 'textField');
  assert.equal(filho(campo, 'textFieldExpression').getAttribute('class'), 'java.lang.String');
  const imagem = criar(banda, 'image');
  assert.equal(filho(imagem, 'imageExpression').textContent, '$P{PDIR_MODELO} + "logo.png"');
  assert.equal(imagem.getAttribute('onErrorType'), 'Blank');
  const primeiro = criar(banda, 'subreport');
  const segundo = criar(banda, 'subreport');
  assert.equal(filho(primeiro, 'reportElement').getAttribute('key'), 'subrelatorio');
  assert.equal(filho(segundo, 'reportElement').getAttribute('key'), 'subrelatorio2');
  assert.equal(
    filho(segundo, 'subreportExpression').textContent,
    '$P{SUBREPORT_DIR} + "subrelatorio2.jasper"',
  );
  assert.equal(filho(primeiro, 'connectionExpression').textContent, '$P{REPORT_CONNECTION}');
  const parametros = filhos(doc.documentElement, 'parameter').map((p) => p.getAttribute('name'));
  assert.equal(parametros.filter((nome) => nome === 'PDIR_MODELO').length, 1);
  assert.equal(parametros.filter((nome) => nome === 'SUBREPORT_DIR').length, 1);
  // O parâmetro novo entra depois dos outros, antes da queryString.
  const ultimoParametro = filhos(doc.documentElement, 'parameter').at(-1);
  assert.equal(
    filhos(doc.documentElement)[filhos(doc.documentElement).indexOf(ultimoParametro) + 1].localName,
    'queryString',
  );
});

test('linha desenhada subindo: direction="BottomUp" só na linha', () => {
  const doc = analisarJrxml(novoRelatorio('a4-retrato'));
  const titulo = secoes(doc).find(({ secao }) => secao === 'title').no;
  const subindo = criar(titulo, 'line', { x: 0, y: 0, width: 50, height: 30, direcao: 'BottomUp' });
  assert.equal(subindo.getAttribute('direction'), 'BottomUp');
  assert.equal(criar(titulo, 'line').hasAttribute('direction'), false);
  assert.equal(
    criar(titulo, 'rectangle', { direcao: 'BottomUp' }).hasAttribute('direction'),
    false,
  );
});

test('recuo: o elemento novo entra com o recuo dos irmãos e sem linha em branco', () => {
  const doc = analisarJrxml(`<?xml version="1.0" encoding="UTF-8"?>
<jasperReport xmlns="${NS}" name="r">
	<title>
		<band height="40">
			<line>
				<reportElement x="0" y="0" width="10" height="1"/>
			</line>
		</band>
	</title>
	<detail>
		<band height="30"/>
	</detail>
</jasperReport>
`);
  const [titulo, detalhe] = secoes(doc).map(({ no }) => no);
  criar(titulo, 'staticText', { x: 1, y: 2 });
  criar(detalhe, 'rectangle');
  assert.equal(
    serializarJrxml(doc),
    `<?xml version="1.0" encoding="UTF-8"?>
<jasperReport xmlns="${NS}" name="r">
	<title>
		<band height="40">
			<line>
				<reportElement x="0" y="0" width="10" height="1"/>
			</line>
			<staticText>
				<reportElement x="1" y="2" width="100" height="20"/>
				<textElement/>
				<text><![CDATA[Texto fixo]]></text>
			</staticText>
		</band>
	</title>
	<detail>
		<band height="50">
			<rectangle>
				<reportElement x="0" y="0" width="100" height="50"/>
			</rectangle>
		</band>
	</detail>
</jasperReport>
`,
  );
});

test('limites: posição e tamanho dentro do contentor; banda baixa cresce até o elemento', () => {
  const doc =
    analisarJrxml(`<jasperReport xmlns="${NS}" name="r" pageWidth="200" columnWidth="160" leftMargin="20" rightMargin="20">
<title><band height="30"><frame><reportElement x="10" y="0" width="60" height="25"/></frame></band></title>
<detail><band height="0"/></detail></jasperReport>`);
  const [titulo, detalhe] = secoes(doc).map(({ no }) => no);
  const largura = 160;
  const noFim = criar(titulo, 'staticText', { x: 150, y: 25 });
  assert.deepEqual(geometria(noFim), { x: largura - 100, y: 10, width: 100, height: 20 });
  const [frame] = elementos(titulo);
  const noFrame = criar(frame, 'ellipse', { x: 5, y: 5 });
  assert.equal(noFrame.parentNode, frame);
  assert.deepEqual(geometria(noFrame), { x: 0, y: 0, width: 60, height: 25 });
  const quebra = criar(titulo, 'break', { x: 40, y: 3 });
  assert.deepEqual(geometria(quebra), { x: 0, y: 3, width: largura, height: 1 });
  const linha = criar(detalhe, 'line', { x: 0, y: 0 });
  assert.equal(detalhe.getAttribute('height'), '1');
  assert.deepEqual(geometria(linha), { x: 0, y: 0, width: 100, height: 1 });
  assert.deepEqual(
    verificarCompatibilidade(relerSerializado(doc))
      .filter((o) => o.severidade === 'erro')
      .map((o) => `${o.regra}: ${o.mensagem}`),
    [],
  );
});

test('campoDeTexto: expressão e class vêm do campo, parâmetro ou variável', () => {
  const doc = analisarJrxml(ORIGENS);
  const origem = (tipo, nome) =>
    filhos(doc.documentElement, tipo).find((no) => no.getAttribute('name') === nome);
  const resumo = (no) => {
    const expressao = filho(no, 'textFieldExpression');
    return [expressao.getAttribute('class'), expressao.textContent];
  };
  assert.deepEqual(resumo(campoDeTexto(origem('field', 'VALOR'))), [
    'java.math.BigDecimal',
    '$F{VALOR}',
  ]);
  assert.deepEqual(resumo(campoDeTexto(origem('field', 'NOME'))), ['java.lang.String', '$F{NOME}']);
  assert.deepEqual(resumo(campoDeTexto(origem('field', 'DIA'))), ['java.util.Date', '$F{DIA}']);
  assert.deepEqual(resumo(campoDeTexto(origem('parameter', 'P_DATA'))), [
    'java.sql.Timestamp',
    '$P{P_DATA}',
  ]);
  assert.deepEqual(resumo(campoDeTexto(origem('parameter', 'P_OBJ'))), [
    'java.lang.String',
    '$P{P_OBJ} == null ? null : $P{P_OBJ}.toString()',
  ]);
  assert.deepEqual(resumo(campoDeTexto(origem('variable', 'TOTAL'))), [
    'java.lang.Integer',
    '$V{TOTAL}',
  ]);
  const banda = secoes(doc)[0].no;
  const campo = inserir(banda, campoDeTexto(origem('field', 'VALOR')), { x: 3, y: 0 });
  assert.equal(campo.parentNode, banda);
  assert.deepEqual(
    verificarCompatibilidade(relerSerializado(doc))
      .filter((o) => o.severidade === 'erro')
      .map((o) => `${o.regra}: ${o.mensagem}`),
    [],
  );
  assert.throws(() => campoDeTexto(banda), /não é campo/);
});

test('novo relatório: abre sem conversão, sem erro nem aviso de compatibilidade', () => {
  for (const modelo of MODELOS) {
    const documentos = criarDocumentos();
    const documento = documentos.abrir({
      nome: `${modelo}.jrxml`,
      texto: novoRelatorio(modelo),
      origem: { tipo: 'local' },
    });
    assert.deepEqual(documento.conversoes, [], modelo);
    assert.equal(documento.alterado, false);
    assert.deepEqual(verificarCompatibilidade(documento.doc), [], modelo);
    assert.equal(documento.doc.documentElement.getAttribute('language'), 'java');
  }
  const paisagem = analisarJrxml(novoRelatorio('a4-paisagem')).documentElement;
  assert.equal(paisagem.getAttribute('pageWidth'), '842');
  assert.equal(paisagem.getAttribute('columnWidth'), '802');
  assert.throws(() => novoRelatorio('carta'), /desconhecido/);
});

test('sonda JR 4.0.0: cada elemento criado (com namespace e com DTD) e os relatórios novos carregam e compilam', (contexto) => {
  if (!sondaDisponivel()) {
    contexto.skip(MOTIVO_SEM_SONDA);
    return;
  }
  const pasta = mkdtempSync(join(tmpdir(), 'irw-fabrica-'));
  const caminhos = [];
  const gravar = (nome, doc) => {
    const caminho = join(pasta, nome);
    writeFileSync(caminho, codificarJrxml(doc));
    caminhos.push(caminho);
  };
  for (const amostra of AMOSTRAS) {
    for (const tipo of tiposDaPaleta(abrirAmostra(amostra))) {
      const doc = abrirAmostra(amostra);
      criar(bandaComEspaco(doc), tipo, { x: 10, y: 5 });
      gravar(`${tipo}-${amostra}`, doc);
    }
    // Dentro de frame (nos dois vocabulários): quebra, imagem, subreport e a linha que sobe.
    const doc = abrirAmostra(amostra);
    const frame = criar(bandaComEspaco(doc), 'frame', { x: 10, y: 5 });
    for (const tipo of ['break', 'image', 'subreport']) criar(frame, tipo, { x: 5, y: 5 });
    criar(frame, 'line', { x: 0, y: 0, width: 40, height: 20, direcao: 'BottomUp' });
    gravar(`frame-${amostra}`, doc);
  }
  for (const modelo of MODELOS) {
    const doc = analisarJrxml(novoRelatorio(modelo));
    const detalhe = secoes(doc).find(({ secao }) => secao === 'detail').no;
    for (const tipo of TIPOS_DA_PALETA) criar(detalhe, tipo, { x: 0, y: 0 });
    const frame = elementos(detalhe).find((no) => no.localName === 'frame');
    criar(frame, 'staticText', { x: 5, y: 5 });
    gravar(`${modelo}.jrxml`, analisarJrxml(novoRelatorio(modelo)));
    gravar(`${modelo}-com-elementos.jrxml`, doc);
  }
  // Um campo de texto por origem, em Java: a class escolhida (ou o toString) compila.
  const doc = analisarJrxml(ORIGENS);
  const banda = secoes(doc)[0].no;
  for (const origem of filhos(doc.documentElement).filter((no) => no.localName !== 'detail')) {
    inserir(banda, campoDeTexto(origem));
  }
  gravar('campos-de-texto.jrxml', doc);
  const resultados = validarNoJr400(caminhos);
  assert.equal(resultados.length, caminhos.length);
  assert.deepEqual(
    resultados.filter((resultado) => !resultado.ok),
    [],
  );
});

// PNG 1×1 para a pasta de modelos.
const PNG_MINIMO = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

test('sonda JR 4.0.0: imagem nova (onErrorType="Blank") preenche com e sem o logo; com Error, sem o logo falha', (contexto) => {
  if (!sondaDisponivel()) {
    contexto.skip(MOTIVO_SEM_SONDA);
    return;
  }
  const pasta = mkdtempSync(join(tmpdir(), 'irw-imagem-'));
  const comLogo = mkdtempSync(join(tmpdir(), 'irw-modelos-'));
  const semLogo = mkdtempSync(join(tmpdir(), 'irw-modelos-'));
  writeFileSync(join(comLogo, 'logo.png'), PNG_MINIMO);
  const doc = analisarJrxml(novoRelatorio('a4-retrato'));
  const imagem = criar(secoes(doc).find(({ secao }) => secao === 'title').no, 'image');
  const comBlank = join(pasta, 'imagem-blank.jrxml');
  writeFileSync(comBlank, codificarJrxml(doc));
  imagem.removeAttribute('onErrorType');
  const comError = join(pasta, 'imagem-error.jrxml');
  writeFileSync(comError, codificarJrxml(doc));
  const situacao = (resultados) => resultados.map(({ ok, etapa }) => (ok ? 'OK' : etapa));
  assert.deepEqual(situacao(validarNoJr400([comBlank, comError], { pastaDeModelos: comLogo })), [
    'OK',
    'OK',
  ]);
  assert.deepEqual(situacao(validarNoJr400([comBlank, comError], { pastaDeModelos: semLogo })), [
    'OK',
    'fill',
  ]);
});
