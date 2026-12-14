import './ambiente-dom.mjs';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { filho, filhos } from '../index/app/nucleo/dom.js';
import {
  adequarAoDestino,
  elementosDoFragmento,
  fragmentoDosElementos,
} from '../index/app/nucleo/fragmento.js';
import {
  ErroDeLimite,
  aplicarGeometrias,
  bandasForaDoLimite,
  conferirLimiteDasBandas,
  alturaMaximaDaBanda,
  alturaMinimaDaBanda,
  areaDoElemento,
  caixaAbsoluta,
  contentorDoElemento,
  contentorNoPonto,
  definirAlturaDaBanda,
  definirGeometria,
  deslocar,
  colocarNoContentor,
  encaixarMovimento,
  geometriasAlinhadas,
  geometriasComMesmoTamanho,
  geometriasDistribuidas,
  limitarDeslocamento,
  limitesDoDeslocamento,
  linhasDeEncaixe,
  moverParaContentor,
  ordemMuda,
  origemDoContentor,
  paraRelativa,
  redimensionarPelaAlca,
  redimensionarPorTeclado,
  recusaDoContentor,
  removerElementos,
  reordenar,
  semDescendentesDeOutros,
  tamanhoPorTeclado,
} from '../index/app/nucleo/geometria.js';
import { elementos, geometria, secoes } from '../index/app/nucleo/relatorio.js';
import {
  ErroDeXml,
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
const TOLERANCIA = 4;

// title em y 30 (topMargin) e detail em y 130; a banda começa em x 20 (leftMargin).
const RELATORIO = `<?xml version="1.0" encoding="UTF-8"?>
<jasperReport xmlns="http://jasperreports.sourceforge.net/jasperreports" name="r" pageWidth="595" leftMargin="20" rightMargin="20" topMargin="30">
	<title>
		<band height="100">
			<staticText>
				<reportElement x="10" y="5" width="100" height="20"/>
				<text><![CDATA[a]]></text>
			</staticText>
			<elementGroup>
				<rectangle>
					<reportElement x="200" y="40" width="50" height="30"/>
				</rectangle>
			</elementGroup>
			<frame>
				<reportElement x="300" y="10" width="200" height="80"/>
				<textField>
					<reportElement x="5" y="6" width="50" height="10"/>
					<textFieldExpression><![CDATA["a"]]></textFieldExpression>
				</textField>
				<frame>
					<reportElement x="100" y="20" width="60" height="40"/>
					<line>
						<reportElement x="1" y="2" width="30" height="0"/>
					</line>
				</frame>
			</frame>
		</band>
	</title>
	<detail>
		<band height="50">
			<staticText>
				<reportElement x="0" y="0" width="40" height="10"/>
				<text><![CDATA[b]]></text>
			</staticText>
		</band>
	</detail>
</jasperReport>
`;

function abrir() {
  const doc = analisarJrxml(RELATORIO);
  const banda = (secao) => secoes(doc).find((item) => item.secao === secao).no;
  const titulo = banda('title');
  const [texto, retangulo, frame] = elementos(titulo);
  const [campo, frameInterno] = elementos(frame);
  const [linha] = elementos(frameInterno);
  return {
    doc,
    titulo,
    detalhe: banda('detail'),
    texto,
    retangulo,
    frame,
    campo,
    frameInterno,
    linha,
  };
}

function abrirAmostra(nome) {
  const texto = decodificarJrxml(readFileSync(join(PASTA_DAS_AMOSTRAS, nome)));
  return { texto, doc: analisarJrxml(texto) };
}

function encaixe(linhas, grade = null) {
  return { linhas, tolerancia: TOLERANCIA, grade };
}

// Linhas que mudaram entre dois textos com o mesmo número de linhas.
function linhasDiferentes(antes, depois) {
  const a = antes.split('\n');
  const b = depois.split('\n');
  assert.equal(a.length, b.length, 'a edição mudou o número de linhas');
  return a.flatMap((linha, indice) => (linha === b[indice] ? [] : [[linha, b[indice]]]));
}

function semGeometria(linha) {
  return linha.replace(/ (x|y|width|height)="-?\d+"/g, '');
}

test('contentor: banda, elementGroup transparente e frame (inclusive frame dentro de frame)', () => {
  const { titulo, texto, retangulo, frame, campo, frameInterno, linha } = abrir();
  assert.equal(contentorDoElemento(texto), titulo);
  assert.equal(contentorDoElemento(retangulo), titulo);
  assert.equal(contentorDoElemento(campo), frame);
  assert.equal(contentorDoElemento(linha), frameInterno);
});

test('conversão absoluta/relativa: banda empilhada, frame e frame dentro de frame', () => {
  const { titulo, detalhe, texto, retangulo, frame, campo, frameInterno, linha } = abrir();
  assert.deepEqual(origemDoContentor(titulo), { x: 20, y: 30 });
  assert.deepEqual(origemDoContentor(detalhe), { x: 20, y: 130 });
  assert.deepEqual(origemDoContentor(frame), { x: 320, y: 40 });
  assert.deepEqual(origemDoContentor(frameInterno), { x: 420, y: 60 });
  assert.deepEqual(caixaAbsoluta(texto), { x: 30, y: 35, width: 100, height: 20 });
  assert.deepEqual(caixaAbsoluta(retangulo), { x: 220, y: 70, width: 50, height: 30 });
  assert.deepEqual(caixaAbsoluta(campo), { x: 325, y: 46, width: 50, height: 10 });
  assert.deepEqual(caixaAbsoluta(linha), { x: 421, y: 62, width: 30, height: 0 });
  assert.deepEqual(paraRelativa(frame, { x: 325, y: 46 }), { x: 5, y: 6 });
  assert.deepEqual(paraRelativa(frameInterno, { x: 421, y: 62 }), { x: 1, y: 2 });
});

test('contentor no ponto: o frame mais interno, a banda, ou nada fora das bandas e na margem', () => {
  const { doc, titulo, detalhe, frame, frameInterno } = abrir();
  assert.equal(contentorNoPonto(doc, { x: 330, y: 50 }), frame);
  assert.equal(contentorNoPonto(doc, { x: 425, y: 65 }), frameInterno);
  assert.equal(contentorNoPonto(doc, { x: 50, y: 40 }), titulo);
  assert.equal(contentorNoPonto(doc, { x: 50, y: 140 }), detalhe);
  assert.equal(contentorNoPonto(doc, { x: 5, y: 40 }), null);
  assert.equal(contentorNoPonto(doc, { x: 50, y: 500 }), null);
});

test('linhas de encaixe: bordas e centros dos irmãos, bordas da banda e da página, sem os ignorados', () => {
  const { titulo, texto } = abrir();
  const { verticais, horizontais } = linhasDeEncaixe(titulo, [texto]);
  assert.deepEqual(verticais, [0, 20, 220, 245, 270, 320, 420, 520, 575, 595]);
  assert.deepEqual(horizontais, [30, 40, 70, 80, 85, 100, 120, 130]);
  assert.ok(linhasDeEncaixe(titulo, []).verticais.includes(80));
});

test('snap ao mover: borda de outro elemento, centro, grade e prioridade do elemento sobre a grade', () => {
  const { titulo, texto } = abrir();
  const caixa = caixaAbsoluta(texto);
  const linhas = linhasDeEncaixe(titulo, [texto]);
  // Direita do texto (130 + 88 = 218) encosta na esquerda do retângulo (220).
  const naBorda = encaixarMovimento(caixa, { dx: 88, dy: 0.4 }, encaixe(linhas));
  assert.equal(naBorda.dx, 90);
  assert.ok(naBorda.guias.verticais.includes(220));
  // Centro do texto (80 + 163 = 243) encosta no centro do retângulo (245).
  assert.equal(encaixarMovimento(caixa, { dx: 163, dy: 0 }, encaixe(linhas)).dx, 165);
  // Longe de qualquer linha: a esquerda vai à grade de 10 contada da banda (x 43 → 40, ou seja, 20 na banda).
  const grade = { origem: origemDoContentor(titulo), passo: 10 };
  assert.equal(encaixarMovimento(caixa, { dx: 13, dy: 0 }, encaixe(linhas, grade)).dx, 10);
  // Perto de uma linha (topo 42 contra 40 do frame), a linha vence a grade.
  assert.equal(encaixarMovimento(caixa, { dx: 0, dy: 7 }, encaixe(linhas, grade)).dy, 5);
  // Fora da tolerância e sem grade, só arredonda.
  assert.equal(encaixarMovimento(caixa, { dx: 83.6, dy: 0 }, encaixe(linhas)).dx, 84);
});

test('snap desligado (Alt): só arredonda, sem guias', () => {
  const { texto } = abrir();
  const solto = encaixarMovimento(caixaAbsoluta(texto), { dx: 88.2, dy: 0 }, null);
  assert.deepEqual(solto, { dx: 88, dy: 0, guias: { verticais: [], horizontais: [] } });
});

test('redimensionar: alças, snap só na borda mexida, proporção no canto e tamanho mínimo', () => {
  const { titulo, texto, linha } = abrir();
  const caixa = caixaAbsoluta(texto);
  const linhas = linhasDeEncaixe(titulo, [texto]);
  const solto = { encaixe: null };
  assert.deepEqual(redimensionarPelaAlca(caixa, 'se', { dx: 10, dy: 5 }, solto).caixa, {
    x: 30,
    y: 35,
    width: 110,
    height: 25,
  });
  assert.deepEqual(redimensionarPelaAlca(caixa, 'nw', { dx: -10, dy: -5 }, solto).caixa, {
    x: 20,
    y: 30,
    width: 110,
    height: 25,
  });
  // A esquerda passou da direita: fica com 1 pt, colada na direita, que não se mexe.
  assert.deepEqual(redimensionarPelaAlca(caixa, 'w', { dx: 200, dy: 0 }, solto).caixa, {
    x: 129,
    y: 35,
    width: 1,
    height: 20,
  });
  assert.deepEqual(
    redimensionarPelaAlca(caixa, 'se', { dx: 100, dy: 0 }, { encaixe: null, proporcional: true })
      .caixa,
    { x: 30, y: 35, width: 200, height: 40 },
  );
  const comSnap = redimensionarPelaAlca(
    caixa,
    'e',
    { dx: 88, dy: 30 },
    { encaixe: encaixe(linhas) },
  );
  assert.deepEqual(comSnap.caixa, { x: 30, y: 35, width: 190, height: 20 });
  assert.ok(comSnap.guias.verticais.includes(220));
  // Linha de altura 0: a alça lateral não força altura mínima.
  assert.equal(
    redimensionarPelaAlca(caixaAbsoluta(linha), 'e', { dx: 10, dy: 0 }, solto).caixa.height,
    0,
  );
  assert.throws(() => redimensionarPelaAlca(caixa, 'x', { dx: 0, dy: 0 }, solto), /Alça/);
});

test('gravar geometria: só os atributos que mudaram, em inteiros; ausente com o padrão continua ausente', () => {
  const doc = analisarJrxml(
    '<jasperReport xmlns="http://jasperreports.sourceforge.net/jasperreports" name="r"><title><band height="20"><line><reportElement width="10" height="0"/></line></band></title></jasperReport>',
  );
  const linha = elementos(filhos(filho(doc.documentElement, 'title'), 'band')[0])[0];
  const reportElement = filho(linha, 'reportElement');
  definirGeometria(linha, { x: 0, y: 0, width: 10.4, height: 0 });
  assert.equal(reportElement.hasAttribute('x'), false);
  assert.equal(reportElement.hasAttribute('y'), false);
  definirGeometria(linha, { x: 3 });
  assert.equal(reportElement.getAttribute('x'), '3');
  assert.throws(() => definirGeometria(linha, { y: Number.NaN }), /inválido/);
  redimensionarPorTeclado(linha, -50, 0);
  assert.deepEqual(geometria(linha), { x: 3, y: 0, width: 1, height: 0 });
});

test('aceite 1: mover e redimensionar no pedido_venda mudam só x/y/width/height no XML', () => {
  const { doc } = abrirAmostra('pedido_venda.jrxml');
  // Base: o próprio documento serializado sem edição (o @xmldom/xmldom troca CDATA vazio por <x/>, ver xml.test).
  const antes = serializarJrxml(doc, '\n');
  const titulo = secoes(doc).find((item) => item.secao === 'title').no;
  const [primeiro, segundo] = elementos(titulo);
  deslocar(primeiro, 7, -3);
  definirGeometria(segundo, { width: 500, height: 90 });
  const diferentes = linhasDiferentes(antes, serializarJrxml(doc, '\n'));
  assert.equal(diferentes.length, 2);
  for (const [antes, depois] of diferentes) assert.equal(semGeometria(depois), semGeometria(antes));
  assert.match(diferentes[0][1], / x="7" y="67" /);
  assert.match(diferentes[1][1], / width="500" height="90"/);
});

test('aceite 3: dentro de frame as coordenadas gravadas são relativas ao frame', () => {
  // As amostras não têm frame: vale o relatório do teste, com frame dentro de frame.
  const { frameInterno: frame, linha: interno } = abrir();
  const antes = caixaAbsoluta(interno);
  deslocar(interno, 4, 2);
  const depois = caixaAbsoluta(interno);
  assert.deepEqual([depois.x - antes.x, depois.y - antes.y], [4, 2]);
  assert.deepEqual(paraRelativa(frame, depois), {
    x: Number(filho(interno, 'reportElement').getAttribute('x')),
    y: Number(filho(interno, 'reportElement').getAttribute('y')),
  });
});

test('aceite 5: a banda não fica menor que o elemento mais baixo (inclusive o de dentro de elementGroup)', () => {
  const { titulo, detalhe, frame } = abrir();
  assert.equal(alturaMinimaDaBanda(titulo), 90);
  assert.equal(definirAlturaDaBanda(titulo, 50), 90);
  assert.equal(titulo.getAttribute('height'), '90');
  assert.equal(definirAlturaDaBanda(titulo, 120.4), 120);
  assert.equal(definirAlturaDaBanda(detalhe, -5), 10);
  definirGeometria(frame, { y: 0, height: 10 });
  assert.equal(alturaMinimaDaBanda(titulo), 70, 'agora o retângulo do elementGroup é o mais baixo');
});

test('excluir: tira o elemento e o recuo, e filho de frame excluído sai junto', () => {
  const { doc, titulo, texto, frame, campo } = abrir();
  assert.deepEqual(semDescendentesDeOutros([campo, frame, texto]), [frame, texto]);
  const removidos = removerElementos([texto, campo, frame]);
  assert.deepEqual(removidos, [texto, frame]);
  assert.equal(elementos(titulo).length, 1);
  const saida = serializarJrxml(doc, '\n');
  assert.match(saida, /<band height="100">\n\t\t\t<elementGroup>/);
  assert.doesNotMatch(saida, /\n\s*\n/);
});

test('sonda JR 4.0.0: JRXML com elementos movidos e redimensionados e banda alterada carrega e compila', (contexto) => {
  if (!sondaDisponivel()) {
    contexto.skip(MOTIVO_SEM_SONDA);
    return;
  }
  const pasta = mkdtempSync(join(tmpdir(), 'irw-geometria-'));
  const caminhos = ['pedido_venda.jrxml', 'etiqueta_produto.jrxml', 'Itens.jrxml'].map((nome) => {
    const { doc } = abrirAmostra(nome);
    const bandas = secoes(doc).filter(({ no }) => elementos(no).length);
    for (const { no: banda } of bandas) {
      const [primeiro, segundo] = elementos(banda);
      deslocar(primeiro, 3, 1);
      if (segundo) redimensionarPorTeclado(segundo, 5, 2);
      definirAlturaDaBanda(banda, alturaMinimaDaBanda(banda));
    }
    const caminho = join(pasta, nome);
    writeFileSync(caminho, codificarJrxml(doc));
    return caminho;
  });
  // Frame dentro de frame (as amostras não têm): filho movido e frame interno redimensionado.
  const { doc, campo, frameInterno, titulo } = abrir();
  deslocar(campo, 2, 3);
  redimensionarPorTeclado(frameInterno, 10, 5);
  definirAlturaDaBanda(titulo, alturaMinimaDaBanda(titulo));
  const caminhoDoFrame = join(pasta, 'frames.jrxml');
  writeFileSync(caminhoDoFrame, codificarJrxml(doc));
  caminhos.push(caminhoDoFrame);
  const resultados = validarNoJr400(caminhos);
  assert.equal(resultados.length, caminhos.length);
  assert.deepEqual(
    resultados.filter((resultado) => !resultado.ok),
    [],
  );
});

test('limites do contentor: o grupo anda só até a borda de cada contentor (banda e frame)', () => {
  const { texto, campo } = abrir();
  assert.deepEqual(limitesDoDeslocamento([texto]), {
    dxMin: -10,
    dxMax: 445,
    dyMin: -5,
    dyMax: 75,
  });
  // O campo está no frame (200 × 80), em x 5 e y 6, com 50 × 10.
  assert.deepEqual(limitesDoDeslocamento([texto, campo]), {
    dxMin: -5,
    dxMax: 145,
    dyMin: -5,
    dyMax: 64,
  });
  const limites = limitesDoDeslocamento([texto]);
  assert.deepEqual(limitarDeslocamento({ dx: -50, dy: 500 }, limites), { dx: -10, dy: 75 });
  const caixa = caixaAbsoluta(texto);
  assert.equal(encaixarMovimento(caixa, { dx: -50, dy: 0 }, null, limites).dx, -10);
  // Com snap: o encaixe não leva para fora (a borda da página, x 0, fica fora da banda).
  const linhas = linhasDeEncaixe(contentorDoElemento(texto), [texto]);
  assert.equal(encaixarMovimento(caixa, { dx: -28, dy: 0 }, encaixe(linhas), limites).dx, -10);
});

test('limites do contentor: quem já está fora não é empurrado, mas não sai mais', () => {
  const { texto } = abrir();
  definirGeometria(texto, { x: -3 });
  const limites = limitesDoDeslocamento([texto]);
  assert.equal(limites.dxMin, 0);
  assert.equal(limitarDeslocamento({ dx: -5, dy: 0 }, limites).dx, 0);
  assert.equal(limitarDeslocamento({ dx: 5, dy: 0 }, limites).dx, 5);
});

test('alça não passa da borda do contentor', () => {
  const { titulo, texto, campo, frame } = abrir();
  const areaDaBanda = { ...origemDoContentor(titulo), width: 555, height: 100 };
  const { caixa } = redimensionarPelaAlca(
    caixaAbsoluta(texto),
    'se',
    { dx: 1000, dy: 1000 },
    {
      encaixe: null,
      area: areaDaBanda,
    },
  );
  assert.deepEqual(caixa, { x: 30, y: 35, width: 545, height: 95 });
  const noFrame = redimensionarPelaAlca(
    caixaAbsoluta(campo),
    'nw',
    { dx: -50, dy: -50 },
    {
      encaixe: null,
      area: { ...origemDoContentor(frame), width: 200, height: 80 },
    },
  ).caixa;
  assert.deepEqual(noFrame, { x: 320, y: 40, width: 55, height: 16 });
});

test('Ctrl+setas: reduzir nunca aumenta (linha de altura 0) e crescer para na borda do contentor', () => {
  const { linha, campo } = abrir();
  redimensionarPorTeclado(linha, 0, -1);
  assert.deepEqual(geometria(linha), { x: 1, y: 2, width: 30, height: 0 });
  assert.deepEqual(
    tamanhoPorTeclado({ x: 0, y: 0, width: 1, height: 1 }, areaDoElemento(linha), -1, -1),
    {
      x: 0,
      y: 0,
      width: 1,
      height: 1,
    },
  );
  // Campo no frame (200 × 80) em x 5: cresce até 195 de largura e não mais.
  redimensionarPorTeclado(campo, 1000, 1000);
  assert.deepEqual(geometria(campo), { x: 5, y: 6, width: 195, height: 74 });
  redimensionarPorTeclado(campo, 10, 0);
  assert.equal(geometria(campo).width, 195);
});

// Página 842 com margens 30 (782 livres). Moldura da página (pageHeader + columnHeader + columnFooter + pageFooter)
// = 20 + 15 + 10 + 25 = 70.
function relatorioDeBandas({ atributos = '', splitDoDetalhe = '' } = {}) {
  return analisarJrxml(`<?xml version="1.0" encoding="UTF-8"?>
<jasperReport xmlns="http://jasperreports.sourceforge.net/jasperreports" name="bandas" pageWidth="595" pageHeight="842" columnWidth="555" leftMargin="20" rightMargin="20" topMargin="30" bottomMargin="30"${atributos}>
	<group name="G">
		<groupExpression><![CDATA[1]]></groupExpression>
		<groupHeader><band height="12"/></groupHeader>
		<groupFooter><band height="14"/></groupFooter>
	</group>
	<background><band height="0"/></background>
	<title><band height="100"/></title>
	<pageHeader><band height="20"/></pageHeader>
	<columnHeader><band height="15"/></columnHeader>
	<detail>
		<band height="50"/>
		<band height="60"${splitDoDetalhe}>
			<staticText>
				<reportElement x="0" y="0" width="40" height="5"/>
				<text><![CDATA[x]]></text>
			</staticText>
		</band>
	</detail>
	<columnFooter><band height="10"/></columnFooter>
	<pageFooter><band height="25"/></pageFooter>
	<lastPageFooter><band height="40"/></lastPageFooter>
	<summary><band height="70"/></summary>
	<noData><band height="5"/></noData>
</jasperReport>
`);
}

function bandaDe(doc, secao, indice = 0) {
  return secoes(doc).filter((item) => item.secao === secao)[indice].no;
}

test('altura máxima da banda pela regra do JRVerifier 4.0.0', () => {
  const doc = relatorioDeBandas();
  // title: a regra dos grupos soma o title (sem title em página própria): 782 − 70 − 14 = 698.
  assert.equal(alturaMaximaDaBanda(bandaDe(doc, 'title')), 698);
  assert.equal(alturaMaximaDaBanda(bandaDe(doc, 'detail', 1)), 712);
  assert.equal(alturaMaximaDaBanda(bandaDe(doc, 'groupHeader')), 612);
  assert.equal(alturaMaximaDaBanda(bandaDe(doc, 'groupFooter')), 612);
  // summary, noData e background só disputam com as margens.
  assert.equal(alturaMaximaDaBanda(bandaDe(doc, 'summary')), 782);
  assert.equal(alturaMaximaDaBanda(bandaDe(doc, 'noData')), 782);
  assert.equal(alturaMaximaDaBanda(bandaDe(doc, 'background')), 782);
  // pageHeader: o pior caso é o rodapé do grupo com o title: 782 − 100 − 15 − 14 − 10 − 25 = 618.
  assert.equal(alturaMaximaDaBanda(bandaDe(doc, 'pageHeader')), 618);
  // lastPageFooter: só com cabeçalhos e rodapé da coluna: 782 − 20 − 15 − 10 = 737.
  assert.equal(alturaMaximaDaBanda(bandaDe(doc, 'lastPageFooter')), 737);
  assert.equal(definirAlturaDaBanda(bandaDe(doc, 'title'), 99999), 698);
});

test('altura máxima: title em página própria e splitType="Immediate"', () => {
  const novaPagina = relatorioDeBandas({ atributos: ' isTitleNewPage="true"' });
  assert.equal(alturaMaximaDaBanda(bandaDe(novaPagina, 'title')), 782);
  assert.equal(alturaMaximaDaBanda(bandaDe(novaPagina, 'groupHeader')), 712);
  // Com Immediate, a regra usa o fundo do elemento mais alto (5): a banda pode crescer sem limite do verificador.
  const imediata = relatorioDeBandas({ splitDoDetalhe: ' splitType="Immediate"' });
  assert.equal(alturaMaximaDaBanda(bandaDe(imediata, 'detail', 1)), Infinity);
});

test('sonda JR 4.0.0: banda na altura máxima compila e com 1 a mais é recusada', (contexto) => {
  if (!sondaDisponivel()) {
    contexto.skip(MOTIVO_SEM_SONDA);
    return;
  }
  const pasta = mkdtempSync(join(tmpdir(), 'irw-bandas-'));
  const casos = [
    ['title'],
    ['pageHeader'],
    ['detail', 1],
    ['groupHeader'],
    ['groupFooter'],
    ['lastPageFooter'],
    ['summary'],
    ['noData'],
    ['background'],
    ['title', 0, { atributos: ' isTitleNewPage="true"' }],
    ['groupHeader', 0, { atributos: ' isTitleNewPage="true"' }],
    // isIgnorePagination não muda a regra no 4.0.0.
    ['title', 0, { atributos: ' isIgnorePagination="true"' }],
  ];
  const arquivos = casos.flatMap(([secao, indice = 0, opcoes = {}], numero) => {
    const nome = `${numero}-${secao}`;
    const noMaximo = relatorioDeBandas(opcoes);
    const maxima = definirAlturaDaBanda(bandaDe(noMaximo, secao, indice), 99999);
    const acima = relatorioDeBandas(opcoes);
    bandaDe(acima, secao, indice).setAttribute('height', String(maxima + 1));
    return [
      { caminho: join(pasta, `${nome}-maximo.jrxml`), doc: noMaximo, deveCompilar: true },
      { caminho: join(pasta, `${nome}-acima.jrxml`), doc: acima, deveCompilar: false },
    ];
  });
  // splitType="Immediate" sem limite do verificador: 2000 compila.
  const imediata = relatorioDeBandas({ splitDoDetalhe: ' splitType="Immediate"' });
  definirAlturaDaBanda(bandaDe(imediata, 'detail', 1), 2000);
  arquivos.push({ caminho: join(pasta, 'imediata.jrxml'), doc: imediata, deveCompilar: true });
  for (const { caminho, doc } of arquivos) writeFileSync(caminho, codificarJrxml(doc));
  const resultados = validarNoJr400(arquivos.map(({ caminho }) => caminho));
  const errados = resultados.filter(
    (resultado, indice) =>
      resultado.ok !== arquivos[indice].deveCompilar ||
      (!resultado.ok && !/do not fit/.test(resultado.mensagem)),
  );
  assert.deepEqual(errados, []);
});

// ---------------------------------------------------------------------------------------------------------------
// Card 7: alinhar, mesmo tamanho, distribuir, ordem z, troca de contentor e área de transferência
// ---------------------------------------------------------------------------------------------------------------

const xyDe = (no) => [geometria(no).x, geometria(no).y];

test('alinhar pelo principal: bordas, centros e elemento de outro contentor preso ao dele', () => {
  const { texto, retangulo, campo } = abrir();
  const pelo = (lado, referencia) =>
    geometriasAlinhadas([texto, retangulo, campo], lado, caixaAbsoluta(referencia));
  const esquerda = pelo('esquerda', retangulo);
  assert.equal(esquerda.get(texto).x, 200);
  assert.equal(esquerda.has(retangulo), false, 'a referência não muda');
  // O campo está no frame (x absoluto 325): x 220 na página seria −100 no frame; para na borda (0).
  assert.equal(esquerda.get(campo).x, 0);
  assert.equal(pelo('centroHorizontal', texto).get(retangulo).x, 35);
  assert.equal(pelo('direita', retangulo).get(texto).x, 150);
  assert.equal(pelo('topo', texto).get(retangulo).y, 5);
  assert.equal(pelo('centroVertical', retangulo).get(texto).y, 45);
  // Base do texto em 25: o retângulo (altura 30) iria a −5 e para no topo da banda.
  assert.equal(pelo('base', texto).get(retangulo).y, 0);
  assert.throws(() => geometriasAlinhadas([texto], 'meio'), /Alinhamento desconhecido/);
});

test('alinhar à banda (ou ao frame de cada um) e aplicar grava só x/y', () => {
  const { doc, texto, campo } = abrir();
  const direita = geometriasAlinhadas([texto, campo], 'direita');
  assert.deepEqual(direita.get(texto), { x: 455, y: 5, width: 100, height: 20 });
  assert.equal(direita.get(campo).x, 150, 'o campo vai à direita do frame dele');
  assert.equal(geometriasAlinhadas([texto], 'centroVertical').get(texto).y, 40);
  assert.equal(geometriasAlinhadas([texto], 'centroHorizontal').get(texto).x, 228);
  const antes = serializarJrxml(doc);
  aplicarGeometrias(direita);
  assert.deepEqual(
    linhasDiferentes(antes, serializarJrxml(doc)).map(([a, b]) => [
      semGeometria(a),
      semGeometria(b),
    ]),
    [
      ['\t\t\t\t<reportElement/>', '\t\t\t\t<reportElement/>'],
      ['\t\t\t\t\t<reportElement/>', '\t\t\t\t\t<reportElement/>'],
    ],
  );
});

test('mesmo tamanho: largura, altura ou os dois, crescendo só até a borda do contentor', () => {
  const { texto, retangulo, campo } = abrir();
  const largura = geometriasComMesmoTamanho([texto, retangulo], ['width'], geometria(retangulo));
  assert.deepEqual(largura.get(texto), { x: 10, y: 5, width: 50, height: 20 });
  assert.equal(largura.has(retangulo), false);
  const ambos = geometriasComMesmoTamanho([retangulo], ['width', 'height'], geometria(texto));
  assert.deepEqual(ambos.get(retangulo), { x: 200, y: 40, width: 100, height: 20 });
  // O frame tem largura 200 e o campo está em x 5: cresce até 195.
  const noFrame = geometriasComMesmoTamanho([campo], ['width'], { width: 300, height: 0 });
  assert.equal(noFrame.get(campo).width, 195);
  assert.equal(noFrame.get(campo).height, 10, 'só a largura muda');
});

test('distribuir: espaços iguais entre o primeiro e o último, que ficam parados', () => {
  const { texto, retangulo, frame } = abrir();
  // x 10 (l 100), 200 (l 50) e 300 (l 200): espaço livre 140, dois vãos de 70.
  const horizontal = geometriasDistribuidas([frame, retangulo, texto], 'x');
  assert.deepEqual([...horizontal.keys()], [retangulo]);
  assert.equal(horizontal.get(retangulo).x, 180);
  assert.equal(geometriasDistribuidas([texto, retangulo], 'x').size, 0, 'com menos de 3, nada');
  const vertical = geometriasDistribuidas([texto, retangulo, frame], 'y');
  // Pelo início em y: texto (5), frame (10), retângulo (40, base 70). Vãos negativos; o frame para no topo da banda.
  assert.equal(vertical.get(frame).y, 0);
  assert.equal(vertical.has(texto) || vertical.has(retangulo), false);
});

test('ordem z: frente e trás entre os irmãos, mantendo o recuo do XML', () => {
  const { doc, titulo, texto, frame, retangulo } = abrir();
  assert.equal(ordemMuda([frame], 'frente'), false, 'o frame já é o último');
  assert.equal(ordemMuda([retangulo], 'tras'), false, 'sozinho no elementGroup');
  assert.equal(ordemMuda([texto], 'tras'), false);
  assert.equal(ordemMuda([texto], 'frente'), true);
  reordenar([texto], 'frente');
  assert.deepEqual(
    filhos(titulo).map((no) => no.localName),
    ['elementGroup', 'frame', 'staticText'],
  );
  const saida = serializarJrxml(doc);
  assert.match(saida, /<band height="100">\n\t\t\t<elementGroup>/);
  assert.match(saida, /\t\t\t<\/frame>\n\t\t\t<staticText>\n/);
  assert.match(saida, /<\/staticText>\n\t\t<\/band>/);
  reordenar([frame, texto], 'tras');
  assert.deepEqual(
    filhos(titulo).map((no) => no.localName),
    ['frame', 'staticText', 'elementGroup'],
    'os selecionados mantêm a ordem entre si',
  );
  assert.match(serializarJrxml(doc), /<band height="100">\n\t\t\t<frame>/);
  assert.throws(() => ordemMuda([texto], 'cima'), /Sentido desconhecido/);
});

test('troca de contentor: banda para banda, banda para frame e frame para banda, com x/y relativo', () => {
  const { doc, titulo, detalhe, texto, frame, campo } = abrir();
  moverParaContentor([texto], detalhe, { dx: 0, dy: 100 });
  assert.equal(contentorDoElemento(texto), detalhe);
  assert.deepEqual(xyDe(texto), [10, 5]);
  assert.equal(filhos(detalhe).at(-1), texto, 'entra por cima dos outros');
  moverParaContentor([texto], frame, { dx: 300, dy: -90 });
  assert.equal(contentorDoElemento(texto), frame);
  assert.deepEqual(xyDe(texto), [10, 5]);
  moverParaContentor([campo], titulo, { dx: 0, dy: 0 });
  assert.equal(contentorDoElemento(campo), titulo);
  assert.deepEqual(xyDe(campo), [305, 16]);
  assert.match(
    serializarJrxml(doc),
    /<\/frame>\n\t\t\t<textField>\n\t\t\t\t<reportElement x="305" y="16"[^\n]*\n\t\t\t\t<textFieldExpression>[^\n]*\n\t\t\t<\/textField>\n\t\t<\/band>/,
  );
});

test('troca de contentor: o grupo é empurrado para dentro do destino; recusa o que não cabe ou o próprio frame', () => {
  const { titulo, detalhe, texto, frame, frameInterno, campo } = abrir();
  // Base em 30 + 5 + 140 + 20 = 195 > 130 + 50: o y relativo 45 vira 30.
  moverParaContentor([texto], detalhe, { dx: 0, dy: 140 });
  assert.deepEqual(xyDe(texto), [10, 30]);
  assert.equal(recusaDoContentor(detalhe, [campo]), null);
  assert.match(recusaDoContentor(frame, [frame]), /dentro dele mesmo/);
  assert.match(recusaDoContentor(frameInterno, [frame]), /dentro dele mesmo/);
  assert.match(
    recusaDoContentor(detalhe, [frame]),
    /Não cabe: os elementos ocupam 200 × 80 pt, e a banda tem 555 × 50 pt/,
  );
  const ponto = { x: 400, y: 50 };
  assert.equal(contentorNoPonto(titulo.ownerDocument, ponto), frame);
  assert.equal(contentorNoPonto(titulo.ownerDocument, ponto, [frame]), titulo);
});

// Texto como o Jaspersoft Studio copia: uuid, textAdjust e sem namespace declarado.
const DO_STUDIO = `<staticText>
	<reportElement x="0" y="60" width="80" height="20" uuid="0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0"/>
	<textElement><font size="10.5"/></textElement>
	<text><![CDATA[Total]]></text>
</staticText>
<textField textAdjust="StretchHeight">
	<reportElement x="90" y="60" width="80" height="20" uuid="1f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0"/>
	<textFieldExpression><![CDATA["x"]]></textFieldExpression>
</textField>`;

const COM_DTD = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE jasperReport PUBLIC "//JasperReports//DTD Report Design//EN" "http://jasperreports.sourceforge.net/dtds/jasperreport.dtd">
<jasperReport name="dtd" pageWidth="595" leftMargin="20" rightMargin="20" topMargin="30">
	<detail>
		<band height="50"/>
	</detail>
</jasperReport>
`;

test('copiar: elementos em ordem do documento, com x/y relativo ao contentor do primeiro', () => {
  const { texto, campo } = abrir();
  const fragmento = fragmentoDosElementos([campo, texto]);
  const [primeiro, segundo] = fragmento.split('\n<');
  assert.match(
    primeiro,
    /^<staticText xmlns="http:\/\/jasperreports\.sourceforge\.net\/jasperreports">/,
  );
  assert.match(segundo, /^textField xmlns="[^"]+">\s*<reportElement x="305" y="16"/);
  assert.deepEqual(xyDe(campo), [5, 6], 'o original não muda');
});

test('aceites 2, 3 e 4: colar adota o namespace do destino, ajusta o y, sem uuid e com as conversões', () => {
  const doc = analisarJrxml(COM_DTD);
  const banda = secoes(doc)[0].no;
  const { elementos: colados, conversoes } = elementosDoFragmento(DO_STUDIO, doc);
  assert.equal(colados.length, 2);
  assert.equal(conversoes.length, 4);
  assert.equal(recusaDoContentor(banda, colados), null);
  colocarNoContentor(banda, colados);
  const saida = serializarJrxml(doc);
  assert.doesNotMatch(saida, /xmlns|uuid|textAdjust/);
  assert.match(saida, /isStretchWithOverflow="true"/);
  assert.match(saida, /<font size="11"\/>/);
  // y 60 + 20 não cabe na banda de 50: o grupo sobe para 30.
  assert.deepEqual(colados.map(xyDe), [
    [0, 30],
    [90, 30],
  ]);
  assert.match(saida, /<band height="50">\n\t\t\t<staticText>\n\t\t\t\t<reportElement/);
  assert.match(saida, /<\/textField>\n\t\t<\/band>/);
  // E de volta para um arquivo com namespace, sem xmlns próprio em cada elemento.
  const { doc: comNamespace, detalhe } = abrir();
  const voltando = elementosDoFragmento(fragmentoDosElementos(colados), comNamespace).elementos;
  colocarNoContentor(detalhe, voltando);
  assert.equal(serializarJrxml(comNamespace).match(/xmlns=/g).length, 1);
});

test('colar: texto que não é XML lança ErroDeXml; texto sem elemento devolve lista vazia', () => {
  const { doc } = abrir();
  assert.throws(() => elementosDoFragmento('<staticText>', doc), ErroDeXml);
  assert.throws(() => elementosDoFragmento('<line></rectangle>', doc), ErroDeXml);
  assert.deepEqual(elementosDoFragmento('só texto', doc).elementos, []);
  assert.deepEqual(
    elementosDoFragmento('<?xml version="1.0"?><field name="A"/>', doc).elementos,
    [],
  );
  const { elementos: colados } = elementosDoFragmento(
    '<?xml version="1.0"?>\n<line><reportElement x="1" y="1" width="9" height="0"/></line>',
    doc,
  );
  assert.equal(colados.length, 1);
});

// Elementos sem expressão nem estilo: colados em outro relatório, compilam sem depender de campo ou estilo de lá.
function semDependencias(no) {
  const tipos = ['staticText', 'line', 'rectangle', 'ellipse'];
  return tipos.includes(no.localName) && !filho(no, 'reportElement').hasAttribute('style');
}

// Alinha, iguala o tamanho, distribui e reordena os elementos de cada banda com 3 ou mais, e move o primeiro de uma
// banda para outra onde caiba.
function editarComComandosDeLayout(doc) {
  const bandas = secoes(doc).map(({ no }) => no);
  for (const banda of bandas) {
    const lista = semDescendentesDeOutros(elementos(banda));
    if (lista.length < 3) continue;
    const principal = lista.at(-1);
    aplicarGeometrias(geometriasAlinhadas(lista, 'esquerda', caixaAbsoluta(principal)));
    aplicarGeometrias(geometriasComMesmoTamanho(lista, ['width'], geometria(principal)));
    aplicarGeometrias(geometriasDistribuidas(lista, 'y'));
    aplicarGeometrias(geometriasAlinhadas(lista.slice(0, 1), 'base'));
    reordenar(lista.slice(0, 2), 'frente');
    reordenar(lista.slice(-1), 'tras');
  }
  for (const origem of bandas) {
    const [movido] = elementos(origem).filter(semDependencias);
    const destino =
      movido && bandas.find((banda) => banda !== origem && !recusaDoContentor(banda, [movido]));
    if (!destino) continue;
    moverParaContentor([movido], destino, { dx: 0, dy: 0 });
    return;
  }
}

// Cola na primeira banda em que o fragmento cabe.
function colarEm(doc, texto) {
  const { elementos: colados } = elementosDoFragmento(texto, doc);
  const banda = secoes(doc).find(({ no }) => !recusaDoContentor(no, colados));
  assert.ok(banda, 'nenhuma banda recebe o fragmento');
  colocarNoContentor(banda.no, colados);
}

test('sonda JR 4.0.0: alinhados, colados, reordenados e movidos de banda carregam e compilam', (contexto) => {
  if (!sondaDisponivel()) {
    contexto.skip(MOTIVO_SEM_SONDA);
    return;
  }
  const pasta = mkdtempSync(join(tmpdir(), 'irw-layout-'));
  const comNamespace = abrirAmostra('pedido_venda.jrxml').doc;
  const comDtd = abrirAmostra('etiqueta_produto.jrxml').doc;
  const itens = abrirAmostra('Itens.jrxml').doc;
  // Até 3 textos fixos da banda mais baixa que os tiver (as do pedido podem ser mais largas que o espaço da etiqueta).
  const deCada = (doc) =>
    fragmentoDosElementos(
      secoes(doc)
        .sort((a, b) => a.altura - b.altura)
        .map(({ no }) =>
          elementos(no).filter((el) => semDependencias(el) && el.localName === 'staticText'),
        )
        .find((lista) => lista.length)
        .slice(0, 3),
    );
  const daEtiqueta = deCada(comDtd);
  const doOrcamento = deCada(comNamespace);
  for (const doc of [comNamespace, comDtd, itens]) editarComComandosDeLayout(doc);
  colarEm(comNamespace, daEtiqueta);
  colarEm(comNamespace, DO_STUDIO);
  colarEm(comDtd, doOrcamento);
  colarEm(comDtd, DO_STUDIO);
  // Frame com filho, colado num relatório com DTD.
  const { doc: geral, frame } = abrir();
  colarEm(comDtd, fragmentoDosElementos([frame]));
  colarEm(itens, DO_STUDIO);
  const caminhos = [
    ['pedido_venda.jrxml', comNamespace],
    ['etiqueta_produto.jrxml', comDtd],
    ['Itens.jrxml', itens],
    ['geral.jrxml', geral],
  ].map(([nome, doc]) => {
    const caminho = join(pasta, nome);
    writeFileSync(caminho, codificarJrxml(doc));
    return caminho;
  });
  const saidaDaEtiqueta = serializarJrxml(comDtd);
  assert.doesNotMatch(saidaDaEtiqueta, /xmlns|uuid/);
  const resultados = validarNoJr400(caminhos);
  assert.equal(resultados.length, caminhos.length);
  assert.deepEqual(
    resultados.filter((resultado) => !resultado.ok),
    [],
  );
});

test('linha de altura 0 conta como 1 no limite do contentor (achado da sonda numa amostra com DTD)', () => {
  const { linha, frameInterno } = abrir();
  // frame interno de altura 40: a base da linha vai a 39, e não a 40, que o JR 4.0.0 recusa na compilação.
  assert.equal(geometriasAlinhadas([linha], 'base').get(linha).y, 39);
  assert.equal(limitesDoDeslocamento([linha]).dyMax, 37);
  assert.equal(contentorDoElemento(linha), frameInterno);
});

// ---------------------------------------------------------------------------------------------------------------
// Revisão do card 7
// ---------------------------------------------------------------------------------------------------------------

// Elementos de outro relatório: estilo, grupos e campos que o destino (RELATORIO, sem nada declarado) não tem.
const COM_REFERENCIAS = `<textField evaluationTime="Group" evaluationGroup="Pedido">
	<reportElement style="X" x="0" y="0" width="80" height="12" printWhenGroupChanges="Pedido"/>
	<textFieldExpression><![CDATA["Pág. " + $F{NUNOTA} + $P{EMPRESA} + $V{PAGE_NUMBER} + $P{REPORT_LOCALE} + $V{TOTAL}]]></textFieldExpression>
</textField>
<staticText>
	<reportElement style="Titulo" x="90" y="0" width="80" height="12"/>
	<text><![CDATA[Total]]></text>
</staticText>`;

const COM_TABELA = `<componentElement>
	<reportElement x="0" y="0" width="200" height="40"/>
	<jr:table>
		<datasetRun subDataset="Itens"><dataSourceExpression><![CDATA[$P{REPORT_DATA_SOURCE}]]></dataSourceExpression></datasetRun>
		<jr:column width="200"><jr:detailCell height="20"><textField><reportElement x="0" y="0" width="200" height="20"/><textFieldExpression><![CDATA[$F{CODPROD}]]></textFieldExpression></textField></jr:detailCell></jr:column>
	</jr:table>
</componentElement>`;

test('colar de outro relatório: estilo e grupos ausentes saem com mensagem; campos ausentes só avisam', () => {
  const { doc } = abrir();
  const estilo = doc.createElementNS(doc.documentElement.namespaceURI, 'style');
  estilo.setAttribute('name', 'Titulo');
  doc.documentElement.insertBefore(estilo, doc.documentElement.firstChild);
  const { elementos: colados } = elementosDoFragmento(COM_REFERENCIAS, doc);
  const { ajustes, avisos, recusa } = adequarAoDestino(colados, doc);
  assert.equal(recusa, null);
  assert.deepEqual(ajustes, [
    'style="X" removido de textField: o estilo não existe neste relatório.',
    'evaluationGroup="Pedido" removido de textField (e evaluationTime="Group" voltou ao padrão): o grupo não existe neste relatório.',
    'printWhenGroupChanges="Pedido" removido de textField: o grupo não existe neste relatório.',
  ]);
  assert.deepEqual(avisos, [
    'O relatório não declara $F{NUNOTA}, $P{EMPRESA}, $V{TOTAL}: a compilação falha até que existam.',
  ]);
  const [campo, texto] = colados;
  assert.equal(campo.hasAttribute('evaluationTime'), false);
  assert.equal(
    filho(texto, 'reportElement').getAttribute('style'),
    'Titulo',
    'o estilo que existe fica',
  );
});

test('colar componente com subDataset que o destino não tem: recusa, sem mudar nada', () => {
  const { doc } = abrir();
  const { elementos: colados } = elementosDoFragmento(COM_TABELA, doc);
  const { recusa, avisos } = adequarAoDestino(colados, doc);
  assert.match(recusa, /^O subDataset "Itens" \(de jr:table\) não existe neste relatório/);
  assert.deepEqual(avisos, []);
  // O $F{CODPROD} de dentro da tabela é do subDataset: com ele declarado, não há aviso.
  const subDataset = doc.createElementNS(doc.documentElement.namespaceURI, 'subDataset');
  subDataset.setAttribute('name', 'Itens');
  doc.documentElement.insertBefore(subDataset, doc.documentElement.firstChild);
  assert.deepEqual(adequarAoDestino(colados, doc), { ajustes: [], avisos: [], recusa: null });
});

test('colar com DOCTYPE ou entidade: ErroDeXml e nenhum elemento', () => {
  const { doc } = abrir();
  const linha = '<line><reportElement x="0" y="0" width="9" height="0"/></line>';
  for (const texto of [
    `<!DOCTYPE line [<!ENTITY e "a">]>${linha}`,
    `<!ENTITY xxe SYSTEM "file:///c:/windows/win.ini">${linha}`,
    `<!doctype x SYSTEM "http://exemplo.invalido/x.dtd">${linha}`,
    `<staticText><reportElement x="0" y="0" width="9" height="9"/><text>&xxe;</text></staticText>`,
  ]) {
    assert.throws(() => elementosDoFragmento(texto, doc), ErroDeXml, texto);
  }
});

// detail com splitType="Immediate" mais alta que a página: compila porque a quebra é no elemento mais baixo (y 0,
// altura 10). Sem ele, a quebra vai a 920 e passa do espaço da página (842 − 30 − 30).
const BANDA_IMEDIATA = `<?xml version="1.0" encoding="UTF-8"?>
<jasperReport xmlns="http://jasperreports.sourceforge.net/jasperreports" name="imediata" pageWidth="595" pageHeight="842" leftMargin="20" rightMargin="20" topMargin="30" bottomMargin="30">
	<detail>
		<band height="1000" splitType="Immediate">
			<staticText>
				<reportElement x="0" y="0" width="100" height="10"/>
				<text><![CDATA[topo]]></text>
			</staticText>
			<staticText>
				<reportElement x="0" y="900" width="100" height="20"/>
				<text><![CDATA[fundo]]></text>
			</staticText>
		</band>
	</detail>
</jasperReport>
`;

test('limite das bandas: tirar ou mover o elemento que segura a quebra de uma banda Immediate é recusado', () => {
  const doc = analisarJrxml(BANDA_IMEDIATA);
  const banda = secoes(doc)[0].no;
  const [topo, fundo] = elementos(banda);
  assert.deepEqual(bandasForaDoLimite(doc), []);
  const foraAntes = bandasForaDoLimite(doc);
  deslocar(fundo, 0, 10);
  assert.doesNotThrow(() => conferirLimiteDasBandas(doc, foraAntes));
  removerElementos([topo]);
  assert.deepEqual(bandasForaDoLimite(doc), [banda]);
  assert.throws(
    () => conferirLimiteDasBandas(doc, foraAntes),
    (erro) =>
      erro instanceof ErroDeLimite &&
      erro.message ===
        'Nada mudou: a banda detail (altura 1000) passaria da altura que o JR 4.0.0 compila (máximo 782, splitType="Immediate").',
  );
  assert.doesNotThrow(
    () => conferirLimiteDasBandas(doc, [banda]),
    'quem já estava fora não impede',
  );
});

test('sonda JR 4.0.0: colado sem estilo e grupo de origem compila; banda Immediate sem o elemento de cima não', (contexto) => {
  if (!sondaDisponivel()) {
    contexto.skip(MOTIVO_SEM_SONDA);
    return;
  }
  const pasta = mkdtempSync(join(tmpdir(), 'irw-revisao-7-'));
  const semCampos = COM_REFERENCIAS.replace(
    /\$F\{NUNOTA\} \+ \$P\{EMPRESA\} \+ |\+ \$V\{TOTAL\}/g,
    '',
  );
  const arquivos = [
    ['pedido_venda.jrxml', abrirAmostra('pedido_venda.jrxml').doc],
    ['etiqueta_produto.jrxml', abrirAmostra('etiqueta_produto.jrxml').doc],
  ].map(([nome, doc]) => {
    const { elementos: colados } = elementosDoFragmento(semCampos, doc);
    const { recusa, avisos } = adequarAoDestino(colados, doc);
    assert.equal(recusa, null);
    assert.deepEqual(avisos, []);
    const banda = secoes(doc).find(({ no }) => !recusaDoContentor(no, colados)).no;
    colocarNoContentor(banda, colados);
    return { nome, doc, ok: true };
  });
  // O mesmo fragmento sem adequarAoDestino: o JR 4.0.0 não carrega (style="X" e o grupo não existem).
  const semAdequar = abrirAmostra('pedido_venda.jrxml').doc;
  const { elementos: crus } = elementosDoFragmento(semCampos, semAdequar);
  colocarNoContentor(secoes(semAdequar).find(({ no }) => !recusaDoContentor(no, crus)).no, crus);
  arquivos.push({ nome: 'sem-adequar.jrxml', doc: semAdequar, ok: false });
  const imediata = analisarJrxml(BANDA_IMEDIATA);
  arquivos.push({ nome: 'imediata.jrxml', doc: imediata, ok: true });
  const semTopo = analisarJrxml(BANDA_IMEDIATA);
  removerElementos([elementos(secoes(semTopo)[0].no)[0]]);
  arquivos.push({ nome: 'imediata-sem-topo.jrxml', doc: semTopo, ok: false });
  const caminhos = arquivos.map(({ nome, doc }) => {
    const caminho = join(pasta, nome);
    writeFileSync(caminho, codificarJrxml(doc));
    return caminho;
  });
  const resultados = validarNoJr400(caminhos);
  assert.deepEqual(
    resultados.map(({ ok }) => ok),
    arquivos.map(({ ok }) => ok),
    JSON.stringify(resultados),
  );
});
