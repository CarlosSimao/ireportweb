import './ambiente-dom.mjs';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { caminhoDoNo, filho, filhos, noPeloCaminho } from '../index/app/nucleo/dom.js';
import { definirAlturaDaBanda } from '../index/app/nucleo/geometria.js';
import {
  adicionarSecao,
  elementos,
  geometria,
  irmaoDeTroca,
  pagina,
  secoes,
  trocarComIrmao,
} from '../index/app/nucleo/relatorio.js';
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

function abrirAmostra(nome) {
  return analisarJrxml(decodificarJrxml(readFileSync(join(PASTA_DAS_AMOSTRAS, nome))));
}

const COM_GRUPOS_FRAME_E_ELEMENTGROUP = `<?xml version="1.0" encoding="UTF-8"?>
<jasperReport xmlns="http://jasperreports.sourceforge.net/jasperreports" name="r">
	<group name="G1">
		<groupExpression><![CDATA[1]]></groupExpression>
		<groupHeader><band height="11"/></groupHeader>
		<groupFooter><band height="12"/></groupFooter>
	</group>
	<group name="G2">
		<groupHeader><band height="21"/><band height="22"/></groupHeader>
		<groupFooter><band height="23"/></groupFooter>
	</group>
	<title>
		<band height="100">
			<staticText><reportElement x="1" y="2" width="30" height="4"/><text><![CDATA[a]]></text></staticText>
			<elementGroup>
				<line><reportElement x="5" y="6" width="7" height="0"/></line>
				<elementGroup>
					<rectangle><reportElement x="8" y="9" width="10" height="11"/></rectangle>
				</elementGroup>
			</elementGroup>
			<frame>
				<reportElement x="40" y="50" width="60" height="40"/>
				<textField><reportElement x="3" y="4" width="5" height="6"/></textField>
			</frame>
			<componentElement>
				<reportElement x="0" y="90" width="10" height="10"/>
				<jr:list xmlns:jr="http://jasperreports.sourceforge.net/jasperreports/components"/>
			</componentElement>
			<desconhecido><reportElement x="0" y="0" width="1" height="1"/></desconhecido>
		</band>
	</title>
	<detail><band height="31"/><band height="32"/></detail>
	<noData><band height="5"/></noData>
</jasperReport>`;

function resumo(lista) {
  return lista.map(({ secao, grupo, indice, altura, yNaPagina }) => [
    secao,
    grupo,
    indice,
    altura,
    yNaPagina,
  ]);
}

test('secoes: ordem do designer com cabeçalhos dos grupos, várias bandas e rodapés em ordem inversa', () => {
  const doc = analisarJrxml(COM_GRUPOS_FRAME_E_ELEMENTGROUP);
  // Sem topMargin, vale o padrão 30 do XSD 4.0.0.
  assert.deepEqual(resumo(secoes(doc)), [
    ['title', null, 0, 100, 30],
    ['groupHeader', 'G1', 0, 11, 130],
    ['groupHeader', 'G2', 0, 21, 141],
    ['groupHeader', 'G2', 1, 22, 162],
    ['detail', null, 0, 31, 184],
    ['detail', null, 1, 32, 215],
    ['groupFooter', 'G2', 0, 23, 247],
    ['groupFooter', 'G1', 0, 12, 270],
    ['noData', null, 0, 5, 282],
  ]);
});

test('secoes: amostra real com background vazio, grupo e detail com duas bandas', () => {
  const doc = abrirAmostra('pedido_venda.jrxml');
  const topo = Number(doc.documentElement.getAttribute('topMargin'));
  const lista = secoes(doc);
  assert.deepEqual(
    lista.map(({ secao, grupo, altura }) => [secao, grupo, altura]),
    [
      ['background', null, 0],
      ['title', null, 236],
      ['groupHeader', 'PEDIDO', 18],
      ['detail', null, 30],
      ['detail', null, 34],
      ['groupFooter', 'PEDIDO', 80],
      ['pageFooter', null, 16],
      ['summary', null, 52],
    ],
  );
  assert.equal(lista[0].yNaPagina, topo);
  assert.equal(lista.at(-1).yNaPagina, topo + 236 + 18 + 30 + 34 + 80 + 16);
  assert.equal(lista[1].no.localName, 'band');
});

test('secoes funciona em documento com DTD (sem namespace)', () => {
  const lista = secoes(abrirAmostra('etiqueta_produto.jrxml'));
  assert.ok(lista.length > 0);
  assert.ok(lista.some((item) => item.secao === 'title' && item.altura > 0));
});

test('elementos: elementGroup transparente, frame como elemento e desconhecidos incluídos', () => {
  const doc = analisarJrxml(COM_GRUPOS_FRAME_E_ELEMENTGROUP);
  const banda = secoes(doc)[0].no;
  const lista = elementos(banda);
  assert.deepEqual(
    lista.map((elemento) => elemento.localName),
    ['staticText', 'line', 'rectangle', 'frame', 'componentElement', 'desconhecido'],
  );
  const frame = lista[3];
  assert.deepEqual(
    elementos(frame).map((elemento) => elemento.localName),
    ['textField'],
  );
  assert.deepEqual(geometria(elementos(frame)[0]), { x: 3, y: 4, width: 5, height: 6 });
  assert.deepEqual(geometria(lista[2]), { x: 8, y: 9, width: 10, height: 11 });
});

test('elementos e geometria nas amostras com crosstab e jr:table', () => {
  for (const nome of ['vendas_crosstab.jrxml', 'estoque_tabela.jrxml']) {
    const doc = abrirAmostra(nome);
    const nomes = secoes(doc).flatMap((item) =>
      elementos(item.no).map((elemento) => elemento.localName),
    );
    assert.ok(nomes.includes(nome.includes('crosstab') ? 'crosstab' : 'componentElement'), nome);
  }
});

test('filhos comparam o namespace do documento: jr:list não é confundido com elemento do relatório', () => {
  const doc = analisarJrxml(COM_GRUPOS_FRAME_E_ELEMENTGROUP);
  const componente = elementos(secoes(doc)[0].no)[4];
  assert.equal(filho(componente, 'list'), null);
  assert.equal(filhos(componente).length, 2);
});

test('caminhoDoNo e noPeloCaminho reencontram o mesmo nó', () => {
  const doc = analisarJrxml(COM_GRUPOS_FRAME_E_ELEMENTGROUP);
  const textField = elementos(elementos(secoes(doc)[0].no)[3])[0];
  assert.equal(noPeloCaminho(doc, caminhoDoNo(textField)), textField);
  assert.equal(noPeloCaminho(doc, [999]), null);
  assert.throws(() => caminhoDoNo(doc.createElementNS(null, 'solto')));
});

test('valor não inteiro em altura, margem ou coordenada vale o padrão, sem NaN nas posições', () => {
  const doc =
    analisarJrxml(`<jasperReport xmlns="http://jasperreports.sourceforge.net/jasperreports" name="r" topMargin="abc">
	<title><band height="1.5"><staticText><reportElement x="x" y="" width="10" height="2e1"/></staticText></band></title>
	<detail><band height="7"/></detail>
</jasperReport>`);
  assert.deepEqual(resumo(secoes(doc)), [
    ['title', null, 0, 0, 30],
    ['detail', null, 0, 7, 30],
  ]);
  const elemento = elementos(secoes(doc)[0].no)[0];
  assert.deepEqual(geometria(elemento), { x: 0, y: 0, width: 10, height: 0 });
  assert.equal(
    secoes(analisarJrxml(doc.documentElement.toString().replace('abc', '+5')))[0].yNaPagina,
    5,
  );
});

test('pagina: tamanho e margens do relatório, com os padrões do XSD para ausente ou inválido', () => {
  assert.deepEqual(pagina(abrirAmostra('modelo_vazio_a4.jrxml')), {
    pageWidth: 595,
    pageHeight: 842,
    leftMargin: 20,
    rightMargin: 20,
    topMargin: 20,
    bottomMargin: 20,
  });
  const semAtributos = analisarJrxml(
    '<jasperReport xmlns="http://jasperreports.sourceforge.net/jasperreports" name="r" pageWidth="1.5"/>',
  );
  assert.deepEqual(pagina(semAtributos), {
    pageWidth: 595,
    pageHeight: 842,
    leftMargin: 20,
    rightMargin: 20,
    topMargin: 30,
    bottomMargin: 30,
  });
});

const ORDEM = `<?xml version="1.0" encoding="UTF-8"?>
<jasperReport xmlns="http://jasperreports.sourceforge.net/jasperreports" name="r">
	<parameter name="P1"/>
	<parameter name="P2"/>
	<queryString><![CDATA[select 1]]></queryString>
	<field name="F1"/>
	<field name="F2"/>
	<!-- comentário entre campos -->
	<field name="F3"/>
	<title>
		<band height="50">
			<staticText><reportElement x="0" y="0" width="10" height="10"/><text><![CDATA[a]]></text></staticText>
			<line><reportElement x="0" y="20" width="10" height="0"/></line><rectangle><reportElement x="0" y="30" width="5" height="5"/></rectangle>
			<elementGroup>
				<ellipse><reportElement x="0" y="40" width="5" height="5"/></ellipse>
			</elementGroup>
		</band>
	</title>
	<detail><band height="11"/><band height="12"/></detail>
</jasperReport>`;

function nomes(pai, tag) {
  return filhos(pai, tag).map((no) => no.getAttribute('name'));
}

test('Subir e Descer trocam só com o irmão do mesmo tipo e mantêm o recuo', () => {
  const doc = analisarJrxml(ORDEM);
  const raiz = doc.documentElement;
  const [p1, p2] = filhos(raiz, 'parameter');
  const [f1, , f3] = filhos(raiz, 'field');
  assert.equal(irmaoDeTroca(p1, -1), null, 'primeiro não sobe');
  assert.equal(irmaoDeTroca(p2, 1), null, 'parameter não passa do queryString');
  assert.equal(irmaoDeTroca(f1, -1), null, 'field não passa do queryString');
  assert.equal(trocarComIrmao(p1, 1), true);
  assert.deepEqual(nomes(raiz, 'parameter'), ['P2', 'P1']);
  assert.equal(trocarComIrmao(f3, -1), true, 'o comentário no caminho não impede');
  assert.deepEqual(nomes(raiz, 'field'), ['F1', 'F3', 'F2']);
  assert.equal(trocarComIrmao(f1, -1), false);
  const esperado = ORDEM.replace('"P1"/>\n\t<parameter name="P2"', '"P2"/>\n\t<parameter name="P1"')
    .replace('"F2"/>', '"F3"/>')
    .replace('<field name="F3"/>\n\t<title>', '<field name="F2"/>\n\t<title>');
  assert.equal(serializarJrxml(doc, '\n'), `${esperado}\n`);
});

test('Subir e Descer em elementos (ordem z) e bandas: só entre vizinhos, sem atravessar elementGroup', () => {
  const doc = analisarJrxml(ORDEM);
  const raiz = doc.documentElement;
  const titulo = filho(filho(raiz, 'title'), 'band');
  const [texto, linha, retangulo] = elementos(titulo);
  assert.equal(irmaoDeTroca(retangulo, 1), null, 'elementGroup no caminho');
  assert.equal(
    irmaoDeTroca(filho(titulo, 'elementGroup'), -1),
    null,
    'elementGroup não é elemento gráfico',
  );
  assert.equal(trocarComIrmao(linha, 1), true, 'vizinhos sem texto entre eles');
  assert.equal(trocarComIrmao(texto, 1), true);
  assert.deepEqual(
    elementos(titulo).map((no) => no.localName),
    ['rectangle', 'staticText', 'line', 'ellipse'],
  );
  const saida = serializarJrxml(doc, '\n');
  assert.match(saida, /<band height="50">\n\t\t\t<rectangle>.*<\/rectangle>\n\t\t\t<staticText>/);
  assert.match(saida, /<\/staticText><line>/);
  const [, segunda] = filhos(filho(raiz, 'detail'), 'band');
  assert.equal(trocarComIrmao(segunda, -1), true);
  assert.deepEqual(
    filhos(filho(raiz, 'detail'), 'band').map((banda) => banda.getAttribute('height')),
    ['12', '11'],
  );
  assert.equal(irmaoDeTroca(filho(raiz, 'title'), 1), null, 'seção não troca com outra seção');
});

test('adicionarSecao cria a seção e a banda na posição do esquema, no recuo do arquivo', () => {
  const doc = abrirAmostra('pedido_venda.jrxml');
  const raiz = doc.documentElement;
  const banda = adicionarSecao(raiz, 'pageHeader');
  banda.setAttribute('height', '20');
  assert.equal(banda.parentNode.parentNode, raiz);
  assert.match(
    serializarJrxml(doc, '\n'),
    /<\/title>\n\t<pageHeader>\n\t\t<band height="20"\/>\n\t<\/pageHeader>\n\t<detail>/,
  );
  adicionarSecao(raiz, 'noData').setAttribute('height', '5');
  assert.match(
    serializarJrxml(doc, '\n'),
    /<\/summary>\n\t<noData>\n\t\t<band height="5"\/>\n\t<\/noData>\n<\/jasperReport>/,
  );
  assert.throws(() => adicionarSecao(raiz, 'pageHeader'), /já tem banda/);
  assert.deepEqual(
    secoes(doc).map(({ secao }) => secao),
    [
      'background',
      'title',
      'pageHeader',
      'groupHeader',
      'detail',
      'detail',
      'groupFooter',
      'pageFooter',
      'summary',
      'noData',
    ],
  );
});

test('adicionarSecao: seção vazia existente, grupo e documento com DTD', () => {
  const doc =
    analisarJrxml(`<jasperReport xmlns="http://jasperreports.sourceforge.net/jasperreports" name="r">
	<group name="G">
		<groupExpression><![CDATA[1]]></groupExpression>
		<groupFooter><band height="3"/></groupFooter>
	</group>
	<title/>
</jasperReport>`);
  const raiz = doc.documentElement;
  const grupo = filho(raiz, 'group');
  adicionarSecao(grupo, 'groupHeader');
  adicionarSecao(raiz, 'title');
  assert.equal(
    serializarJrxml(doc, '\n'),
    `<?xml version="1.0" encoding="UTF-8"?>
<jasperReport xmlns="http://jasperreports.sourceforge.net/jasperreports" name="r">
	<group name="G">
		<groupExpression><![CDATA[1]]></groupExpression>
		<groupHeader>
			<band/>
		</groupHeader>
		<groupFooter><band height="3"/></groupFooter>
	</group>
	<title>
		<band/>
	</title>
</jasperReport>
`,
  );
  const etiqueta = abrirAmostra('etiqueta_produto.jrxml');
  const banda = adicionarSecao(etiqueta.documentElement, 'lastPageFooter');
  assert.equal(banda.namespaceURI, null, 'sem namespace, como o resto do arquivo com DTD');
  assert.equal(banda.parentNode.previousSibling.previousSibling.localName, 'pageFooter');
  const umaLinha = analisarJrxml(
    '<jasperReport xmlns="http://jasperreports.sourceforge.net/jasperreports" name="r"><detail/></jasperReport>',
  );
  adicionarSecao(umaLinha.documentElement, 'title');
  assert.match(serializarJrxml(umaLinha, '\n'), /name="r"><title><band\/><\/title><detail\/>/);
});

test('sonda JR 4.0.0: seções adicionadas e irmãos trocados carregam e compilam', (contexto) => {
  if (!sondaDisponivel()) {
    contexto.skip(MOTIVO_SEM_SONDA);
    return;
  }
  const pasta = mkdtempSync(join(tmpdir(), 'irw-inspector-'));
  contexto.after(() => rmSync(pasta, { recursive: true, force: true }));
  const ALTURA = 20;
  const caminhos = ['pedido_venda.jrxml', 'etiqueta_produto.jrxml'].map((nome) => {
    const doc = abrirAmostra(nome);
    const raiz = doc.documentElement;
    for (const secao of [
      'pageHeader',
      'columnHeader',
      'columnFooter',
      'lastPageFooter',
      'noData',
    ]) {
      const existente = filho(raiz, secao);
      if (existente && filho(existente, 'band')) continue;
      definirAlturaDaBanda(adicionarSecao(raiz, secao), ALTURA);
    }
    assert.equal(trocarComIrmao(filhos(raiz, 'parameter')[0], 1), true, `parameter em ${nome}`);
    assert.equal(trocarComIrmao(filhos(raiz, 'field')[0], 1), true, `field em ${nome}`);
    const comVizinho = secoes(doc)
      .flatMap(({ no }) => elementos(no))
      .find((no) => irmaoDeTroca(no, 1));
    assert.equal(trocarComIrmao(comVizinho, 1), true, `elemento em ${nome}`);
    const caminho = join(pasta, nome);
    writeFileSync(caminho, codificarJrxml(doc));
    return caminho;
  });
  const resultados = validarNoJr400(caminhos);
  assert.equal(resultados.length, caminhos.length);
  assert.deepEqual(
    resultados.filter((resultado) => !resultado.ok),
    [],
  );
});
