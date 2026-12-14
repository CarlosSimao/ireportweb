// Card 10: propriedades (propriedades-def.js). Gravação e remoção só do atributo ou nó, na ordem do esquema; borda
// por lado; enumerações do esquema; nada fora do vocabulário do documento (xsd ou dtd); seleção múltipla; herdado do
// estilo; transformação texto fixo ↔ campo de texto; e a sonda: JRXML editado pelas propriedades, com namespace e
// com DTD, carrega e compila no JR 4.0.0.

import './ambiente-dom.mjs';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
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
import { filho, filhos } from '../index/app/nucleo/dom.js';
import { definicao, definicaoPorNome } from '../index/app/nucleo/esquema.js';
import {
  PREDEFINICOES_DE_PAGINA,
  aplicarPredefinicaoDePagina,
  gravarPropriedade,
  lerPropriedade,
  propriedadePorId,
  propriedadesComuns,
  propriedadesDe,
  transformarTexto,
  validarValor,
} from '../index/app/nucleo/propriedades-def.js';
import { elementos, secoes } from '../index/app/nucleo/relatorio.js';
import {
  analisarJrxml,
  codificarJrxml,
  decodificarJrxml,
  serializarJrxml,
} from '../index/app/nucleo/xml.js';

const PASTA_DAS_AMOSTRAS = join(dirname(fileURLToPath(import.meta.url)), 'amostras');
const NS = 'http://jasperreports.sourceforge.net/jasperreports';
const DOCTYPE =
  '<!DOCTYPE jasperReport PUBLIC "//JasperReports//DTD Report Design//EN" "http://jasperreports.sourceforge.net/dtds/jasperreport.dtd">';

function abrirAmostra(nome) {
  return analisarJrxml(decodificarJrxml(readFileSync(join(PASTA_DAS_AMOSTRAS, nome))));
}

function relatorio(corpo, { dtd = false, atributos = '' } = {}) {
  const raiz = dtd
    ? `${DOCTYPE}\n<jasperReport name="r" ${atributos}>`
    : `<jasperReport xmlns="${NS}" name="r" ${atributos}>`;
  return analisarJrxml(
    `<?xml version="1.0" encoding="UTF-8"?>\n${raiz}\n${corpo}\n</jasperReport>\n`,
  );
}

const TEXTO_FIXO = `\t<title>
\t\t<band height="40">
\t\t\t<staticText>
\t\t\t\t<reportElement x="0" y="0" width="100" height="20"/>
\t\t\t\t<textElement>
\t\t\t\t\t<font size="10"/>
\t\t\t\t</textElement>
\t\t\t\t<text><![CDATA[Olá]]></text>
\t\t\t</staticText>
\t\t</band>
\t</title>`;

function gravar(no, id, valor) {
  const propriedade = propriedadePorId(no, id);
  assert.ok(propriedade, `propriedade ${id} em ${no.localName}`);
  gravarPropriedade(no, propriedade, valor);
}

function ler(no, id) {
  return lerPropriedade(no, propriedadePorId(no, id));
}

function linhasMudadas(antes, depois) {
  const linhasAntes = antes.split('\n');
  return depois.split('\n').filter((linha, indice) => linha !== linhasAntes[indice]);
}

function primeiro(doc, nome) {
  return doc.getElementsByTagName(nome)[0];
}

test('editar uma propriedade grava só aquele atributo, na ordem do esquema', () => {
  const doc = relatorio(TEXTO_FIXO);
  const texto = primeiro(doc, 'staticText');
  const antes = serializarJrxml(doc);
  gravar(texto, 'reportElement@mode', 'Opaque');
  gravar(texto, 'textElement/font@isBold', 'true');
  const depois = serializarJrxml(doc);
  assert.deepEqual(linhasMudadas(antes, depois), [
    '\t\t\t\t<reportElement mode="Opaque" x="0" y="0" width="100" height="20"/>',
    '\t\t\t\t\t<font size="10" isBold="true"/>',
  ]);
  assert.equal(depois.split('\n').length, antes.split('\n').length);
});

test('limpar o campo remove o atributo; o obrigatório recusa vazio', () => {
  const doc = relatorio(TEXTO_FIXO);
  const texto = primeiro(doc, 'staticText');
  const antes = serializarJrxml(doc);
  const tamanho = propriedadePorId(texto, 'textElement/font@size');
  gravarPropriedade(texto, tamanho, validarValor(tamanho, '  ').valor);
  assert.equal(linhasMudadas(antes, serializarJrxml(doc)).join(), '\t\t\t\t\t<font/>');
  assert.deepEqual(ler(texto, 'textElement/font@size'), {
    valor: null,
    herdado: { valor: '10', origem: 'padrão' },
  });
  assert.match(validarValor(propriedadePorId(texto, 'reportElement@x'), '').erro, /Obrigatório/);
  assert.equal(propriedadePorId(texto, 'reportElement@x').obrigatorio, true);
});

test('nó novo entra na posição do esquema e com o recuo dos irmãos (borda por lado)', () => {
  const doc = relatorio(TEXTO_FIXO);
  const texto = primeiro(doc, 'staticText');
  gravar(texto, 'box/bottomPen@lineWidth', '1.5');
  gravar(texto, 'box/topPen@lineColor', '#FF0000');
  gravar(texto, 'box/leftPen@lineStyle', 'Dashed');
  gravar(texto, 'box@leftPadding', '2');
  gravar(texto, 'reportElement/printWhenExpression', '$V{PAGE_NUMBER} == 1');
  const saida = serializarJrxml(doc);
  assert.match(
    saida,
    /<reportElement x="0" y="0" width="100" height="20">\s*<printWhenExpression><!\[CDATA\[\$V\{PAGE_NUMBER\} == 1\]\]><\/printWhenExpression>\s*<\/reportElement>\n\t\t\t\t<box leftPadding="2"><topPen lineColor="#FF0000"\/><leftPen lineStyle="Dashed"\/><bottomPen lineWidth="1.5"\/><\/box>\n\t\t\t\t<textElement>/,
  );
  assert.doesNotMatch(saida, /\n[ \t]*\n/);
  // Só a caneta do lado; as outras não aparecem.
  assert.equal(filhos(filho(texto, 'box')).length, 3);
  gravar(texto, 'box/topPen@lineColor', null);
  assert.equal(filho(filho(texto, 'box'), 'topPen').hasAttribute('lineColor'), false);
  gravar(texto, 'reportElement/printWhenExpression', null);
  assert.match(serializarJrxml(doc), /<reportElement x="0" y="0" width="100" height="20"\/>/);
});

test('as enumerações e os padrões vêm do esquema do documento', () => {
  for (const dtd of [false, true]) {
    const doc = relatorio(TEXTO_FIXO, { dtd });
    for (const no of [primeiro(doc, 'staticText'), doc.documentElement, primeiro(doc, 'band')]) {
      for (const propriedade of propriedadesDe(no)) {
        if (propriedade.conteudo) continue;
        const nome = propriedade.caminho.length ? `jr:${propriedade.caminho.at(-1)}` : null;
        const esquema = (nome ? definicaoPorNome(doc, nome) : definicao(no)).atributos[
          propriedade.atributo
        ];
        if (esquema.valores) assert.deepEqual(propriedade.valores, esquema.valores, propriedade.id);
        if (propriedade.tipo === 'enumeracao') assert.ok(esquema.valores, propriedade.id);
      }
    }
  }
});

test('só atributos do vocabulário do documento: splitType e isSummaryWithPageHeaderAndFooter não existem com DTD', () => {
  const ids = (doc, no) => propriedadesDe(no).map(({ id }) => id);
  const xsd = relatorio(TEXTO_FIXO);
  const dtd = relatorio(TEXTO_FIXO, { dtd: true });
  assert.ok(ids(xsd, primeiro(xsd, 'band')).includes('@splitType'));
  assert.ok(!ids(dtd, primeiro(dtd, 'band')).includes('@splitType'));
  assert.ok(ids(xsd, xsd.documentElement).includes('@isSummaryWithPageHeaderAndFooter'));
  assert.ok(!ids(dtd, dtd.documentElement).includes('@isSummaryWithPageHeaderAndFooter'));
  // pdfFontName e as bordas antigas do box existem no 4.0.0, mas o painel não oferece.
  assert.ok(!ids(xsd, primeiro(xsd, 'staticText')).some((id) => /pdf|Border/.test(id)));
});

// Valor válido de exemplo para cada tipo; estilo e grupo precisam de nome existente e ficam de fora.
function valorDeExemplo({ tipo, valores, minimo }) {
  const porTipo = {
    inteiro: String(Math.max(minimo ?? 1, 1)),
    decimal: '1',
    cor: '#123456',
    booleano: 'true',
    enumeracao: valores?.[0],
  };
  return tipo in porTipo ? porTipo[tipo] : 'x';
}

test('nenhuma edição produz atributo ou elemento fora do JR 4.0.0 (todas as amostras, xsd e dtd)', () => {
  const amostras = readdirSync(PASTA_DAS_AMOSTRAS).filter((nome) => nome !== 'xss.jrxml');
  for (const nome of amostras) {
    const doc = abrirAmostra(nome);
    const nos = [doc.documentElement, ...secoes(doc).flatMap(({ no }) => [no, ...elementos(no)])];
    for (const no of nos) {
      for (const propriedade of propriedadesDe(no)) {
        if (['estilo', 'grupo'].includes(propriedade.tipo)) continue;
        if (propriedade.id === 'dataSourceExpression') continue; // alternativa de connectionExpression
        const { valor, erro } = validarValor(propriedade, valorDeExemplo(propriedade));
        assert.equal(erro, undefined, `${nome} ${propriedade.id}`);
        gravarPropriedade(no, propriedade, valor);
      }
    }
    const erros = verificarCompatibilidade(doc).filter(({ regra }) =>
      ['esquema', 'numero-invalido'].includes(regra),
    );
    assert.deepEqual(
      erros.map(({ mensagem }) => mensagem),
      [],
      nome,
    );
  }
});

test('a alternativa do esquema é recusada: conexão e fonte de dados no mesmo subrelatório', () => {
  const doc =
    relatorio(`<title><band height="40"><subreport><reportElement x="0" y="0" width="10" height="10"/>
<connectionExpression><![CDATA[$P{REPORT_CONNECTION}]]></connectionExpression></subreport></band></title>`);
  const subrelatorio = primeiro(doc, 'subreport');
  assert.throws(() => gravar(subrelatorio, 'dataSourceExpression', 'x'), /aceita só um dos dois/);
  assert.equal(filho(subrelatorio, 'dataSourceExpression'), null);
});

test('validação antes de gravar: inteiro do Java, mínimo, decimal e cor', () => {
  const doc = relatorio(TEXTO_FIXO);
  const texto = primeiro(doc, 'staticText');
  const tamanho = propriedadePorId(texto, 'textElement/font@size');
  assert.match(validarValor(tamanho, '10.5').erro, /inteiro/);
  assert.match(validarValor(tamanho, '2147483648').erro, /inteiro/);
  assert.match(validarValor(tamanho, '0').erro, /mínimo é 1/);
  assert.deepEqual(validarValor(tamanho, ' +12 '), { valor: '12' });
  const espessura = propriedadePorId(texto, 'box/pen@lineWidth');
  assert.deepEqual(validarValor(espessura, '0.75'), { valor: '0.75' });
  assert.match(validarValor(espessura, '-1').erro, /número/);
  const cor = propriedadePorId(texto, 'reportElement@forecolor');
  assert.deepEqual(validarValor(cor, '#ff00aa'), { valor: '#FF00AA' });
  assert.match(validarValor(cor, 'red').erro, /#RRGGBB/);
  assert.match(validarValor(propriedadePorId(texto, 'reportElement@mode'), 'Opaco').erro, /Opaque/);
});

test('valor herdado: estilo do elemento, cadeia de estilos, estilo padrão e padrão do JR', () => {
  const doc = relatorio(
    `<style name="base" fontSize="9" isDefault="true"/>
<style name="titulo" style="base" isBold="true"/>
<title><band height="40">
<staticText><reportElement x="0" y="0" width="10" height="10" style="titulo"/><text><![CDATA[a]]></text></staticText>
<staticText><reportElement x="0" y="10" width="10" height="10"/><text><![CDATA[b]]></text></staticText>
</band></title>`,
  );
  const [comEstilo, semEstilo] = Array.from(doc.getElementsByTagName('staticText'));
  assert.deepEqual(ler(comEstilo, 'textElement/font@isBold').herdado, {
    valor: 'true',
    origem: 'estilo titulo',
  });
  assert.deepEqual(ler(comEstilo, 'textElement/font@size').herdado, {
    valor: '9',
    origem: 'estilo base',
  });
  assert.deepEqual(ler(semEstilo, 'textElement/font@size').herdado, {
    valor: '9',
    origem: 'estilo base',
  });
  assert.deepEqual(ler(semEstilo, 'textElement/font@isBold').herdado, {
    valor: 'false',
    origem: 'padrão',
  });
});

test('seleção múltipla: só as propriedades comuns', () => {
  const doc = abrirAmostra('pedido_venda.jrxml');
  const ids = (nos) => propriedadesComuns(nos).map(({ id }) => id);
  const textos = [primeiro(doc, 'staticText'), primeiro(doc, 'textField')];
  const comuns = ids(textos);
  assert.ok(comuns.includes('textElement/font@size'));
  assert.ok(comuns.includes('box/leftPen@lineColor'));
  assert.ok(!comuns.includes('text') && !comuns.includes('textFieldExpression'));
  const comImagem = ids([...textos, primeiro(doc, 'image')]);
  assert.ok(comImagem.includes('reportElement@x'));
  assert.ok(!comImagem.some((id) => id.startsWith('textElement')));
  assert.deepEqual(ids([]), []);
});

// Integração com o inspector (card 9): a definição selecionada na árvore vai para o painel. O name fica de fora
// (muda só pelo Renomear do card 13, que atualiza os usos); o card 13 deu a cada tipo um grupo próprio, e o resto do
// esquema continua editável no "Avançado".
test('definições do inspector: grupo do tipo e Avançado, sem o name', () => {
  const doc = relatorio(
    '<style name="base" fontSize="9"/>\n<parameter name="P" class="java.lang.String"/>\n' +
      '<group name="G"><groupExpression><![CDATA[1]]></groupExpression></group>',
  );
  const ids = (no) => propriedadesDe(no).map(({ id }) => id);
  for (const nome of ['style', 'parameter', 'group']) {
    const no = primeiro(doc, nome);
    assert.ok(ids(no).length > 0, nome);
    assert.ok(!ids(no).includes('@name'), nome);
    assert.ok(
      propriedadesDe(no).every(({ grupo }) =>
        [{ style: 'Estilo', parameter: 'Parâmetro', group: 'Grupo' }[nome], 'Avançado'].includes(
          grupo,
        ),
      ),
      nome,
    );
  }
  assert.ok(ids(primeiro(doc, 'parameter')).includes('@class'));
  assert.ok(ids(primeiro(doc, 'group')).includes('@isStartNewPage'));
  const estilo = primeiro(doc, 'style');
  gravar(estilo, '@fontSize', '12');
  assert.ok(!ids(estilo).some((id) => /order|pdf/i.test(id)));
  assert.equal(estilo.getAttribute('fontSize'), '12');
  assert.ok(ids(doc.documentElement).includes('@name'));
});

test('transformar texto fixo em campo de texto e de volta (java e groovy)', () => {
  const texto = 'R$ "10" \\ fim\nlinha 2';
  for (const [linguagem, literal] of [
    ['java', '"R$ \\"10\\" \\\\ fim\\nlinha 2"'],
    ['groovy', '"R\\$ \\"10\\" \\\\ fim\\nlinha 2"'],
  ]) {
    const doc = relatorio(TEXTO_FIXO, { atributos: `language="${linguagem}"` });
    gravar(primeiro(doc, 'staticText'), 'text', texto);
    const campo = transformarTexto(primeiro(doc, 'staticText'));
    assert.equal(campo.localName, 'textField');
    const expressao = filho(campo, 'textFieldExpression');
    assert.equal(expressao.getAttribute('class'), 'java.lang.String');
    assert.equal(expressao.textContent, literal);
    assert.ok(filho(campo, 'textElement') && filho(campo, 'reportElement'));
    const devolta = transformarTexto(campo);
    assert.equal(devolta.localName, 'staticText');
    assert.equal(filho(devolta, 'text').textContent, texto);
  }
});

test('campo de texto com expressão e hyperlink vira texto fixo sem o que o texto fixo não aceita', () => {
  const doc = relatorio(`\t<title>
\t\t<band height="40">
\t\t\t<textField isBlankWhenNull="true" hyperlinkType="Reference">
\t\t\t\t<reportElement x="0" y="0" width="100" height="20"/>
\t\t\t\t<textFieldExpression class="java.lang.Integer"><![CDATA[$V{PAGE_NUMBER}]]></textFieldExpression>
\t\t\t\t<hyperlinkReferenceExpression><![CDATA["http://x"]]></hyperlinkReferenceExpression>
\t\t\t</textField>
\t\t</band>
\t</title>`);
  const novo = transformarTexto(primeiro(doc, 'textField'));
  assert.equal(novo.attributes.length, 0);
  assert.equal(filho(novo, 'text').textContent, '$V{PAGE_NUMBER}');
  const saida = serializarJrxml(doc);
  assert.match(
    saida,
    /<staticText>\n\t\t\t\t<reportElement x="0" y="0" width="100" height="20"\/>\n\t\t\t\t<text><!\[CDATA\[\$V\{PAGE_NUMBER\}\]\]><\/text>\n\t\t\t<\/staticText>/,
  );
  assert.deepEqual(
    verificarCompatibilidade(doc).filter(({ regra }) => regra === 'esquema'),
    [],
  );
});

test('predefinição de página: tamanho, orientação e largura da coluna; o que não muda fica ausente', () => {
  const doc = relatorio(TEXTO_FIXO, {
    atributos: 'leftMargin="20" rightMargin="20" columnWidth="555"',
  });
  const raiz = doc.documentElement;
  const paisagem = PREDEFINICOES_DE_PAGINA.find(({ nome }) => nome === 'A4 paisagem');
  aplicarPredefinicaoDePagina(raiz, paisagem);
  assert.deepEqual(
    ['pageWidth', 'pageHeight', 'orientation', 'columnWidth'].map((nome) =>
      raiz.getAttribute(nome),
    ),
    ['842', '595', 'Landscape', '802'],
  );
  const retrato = PREDEFINICOES_DE_PAGINA.find(({ nome }) => nome === 'A4 retrato');
  const outro = relatorio(TEXTO_FIXO, { atributos: 'columnWidth="555"' });
  aplicarPredefinicaoDePagina(outro.documentElement, retrato);
  assert.equal(outro.documentElement.hasAttribute('orientation'), false);
  assert.equal(outro.documentElement.hasAttribute('pageWidth'), false);
  // Atributos novos na ordem do esquema; columnWidth, que já existia, muda no lugar.
  assert.match(
    serializarJrxml(doc),
    /name="r" pageWidth="842" pageHeight="595" orientation="Landscape" leftMargin="20" rightMargin="20" columnWidth="802">/,
  );
});

// Edições típicas do painel e da barra de texto num arquivo real.
function editarPelasPropriedades(doc) {
  const [texto, outroTexto] = Array.from(doc.getElementsByTagName('staticText'));
  gravar(texto, 'textElement/font@size', '9');
  gravar(texto, 'textElement/font@isUnderline', 'true');
  gravar(texto, 'textElement@textAlignment', 'Right');
  gravar(texto, 'reportElement@forecolor', '#FF0000');
  gravar(texto, 'reportElement@positionType', 'Float');
  gravar(texto, 'reportElement@isRemoveLineWhenBlank', 'true');
  gravar(texto, 'reportElement/printWhenExpression', 'Boolean.TRUE');
  gravar(texto, 'box/leftPen@lineWidth', '1.5');
  gravar(texto, 'box/leftPen@lineColor', '#00FF00');
  gravar(texto, 'box@topPadding', '1');
  const campo = primeiro(doc, 'textField');
  gravar(campo, 'textElement/font@isBold', 'true');
  gravar(campo, '@isStretchWithOverflow', 'true');
  gravar(campo, '@isBlankWhenNull', 'true');
  gravar(outroTexto, 'text', 'Preço em R$ "real"');
  transformarTexto(outroTexto);
  transformarTexto(Array.from(doc.getElementsByTagName('textField')).at(-1));
  const banda = secoes(doc).find(({ no }) => elementos(no).length).no;
  const quebra = propriedadePorId(banda, '@splitType');
  if (quebra) gravarPropriedade(banda, quebra, 'Prevent');
  gravar(doc.documentElement, '@whenNoDataType', 'AllSectionsNoDetail');
}

test('sonda JR 4.0.0: JRXML editado pelas propriedades, com namespace e com DTD, carrega e compila', (contexto) => {
  if (!sondaDisponivel()) {
    contexto.skip(MOTIVO_SEM_SONDA);
    return;
  }
  const pasta = mkdtempSync(join(tmpdir(), 'irw-propriedades-'));
  const caminhos = ['pedido_venda.jrxml', 'etiqueta_produto.jrxml', 'Itens.jrxml'].map((nome) => {
    const doc = abrirAmostra(nome);
    editarPelasPropriedades(doc);
    assert.deepEqual(
      verificarCompatibilidade(doc)
        .filter(({ regra }) => ['esquema', 'numero-invalido'].includes(regra))
        .map(({ mensagem }) => mensagem),
      [],
    );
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

test('limites do card 4 na validação: banda entre a altura mínima e a máxima; geometria dentro do contentor', () => {
  const doc = relatorio(
    `<title><band height="60">
<staticText><reportElement x="10" y="5" width="100" height="20"/><text><![CDATA[a]]></text></staticText>
<frame><reportElement x="200" y="0" width="50" height="40"/>
<staticText><reportElement x="5" y="5" width="20" height="10"/><text><![CDATA[b]]></text></staticText>
</frame>
<staticText><reportElement x="540" y="0" width="100" height="20"/><text><![CDATA[fora]]></text></staticText>
</band></title>`,
    { atributos: 'pageHeight="842" topMargin="30" bottomMargin="30"' },
  );
  const banda = primeiro(doc, 'band');
  const [noBanda, noFrame, fora] = Array.from(doc.getElementsByTagName('staticText'));
  const validar = (no, id, texto) => validarValor(propriedadePorId(no, id), texto, no);
  assert.match(validar(banda, '@height', '39').erro, /mínimo é 40/);
  assert.match(validar(banda, '@height', '783').erro, /máximo é 782/);
  assert.deepEqual(validar(banda, '@height', '782'), { valor: '782' });
  assert.match(validar(noBanda, 'reportElement@x', '456').erro, /máximo é 455.*da banda/);
  assert.match(validar(noBanda, 'reportElement@y', '-1').erro, /mínimo é 0/);
  assert.match(validar(noBanda, 'reportElement@height', '56').erro, /máximo é 55/);
  assert.match(validar(noFrame, 'reportElement@width', '46').erro, /máximo é 45.*do frame/);
  assert.deepEqual(validar(noFrame, 'reportElement@width', '45'), { valor: '45' });
  // Quem já está fora (540 + 100 > 555) não é puxado para dentro, mas não sai mais.
  assert.deepEqual(validar(fora, 'reportElement@x', '540'), { valor: '540' });
  assert.match(validar(fora, 'reportElement@x', '541').erro, /máximo é 540/);
  assert.deepEqual(validar(fora, 'reportElement@x', '400'), { valor: '400' });
  // Sem o nó, só o mínimo da propriedade.
  assert.deepEqual(validarValor(propriedadePorId(noBanda, 'reportElement@x'), '9999'), {
    valor: '9999',
  });
});
