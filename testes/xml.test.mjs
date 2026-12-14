import './ambiente-dom.mjs';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  NS_JASPER,
  caminhoDoNo,
  criarElemento,
  definirTextoCdata,
  filho,
  namespaceDoDocumento,
  noPeloCaminho,
} from '../index/app/nucleo/dom.js';
import { elementos } from '../index/app/nucleo/relatorio.js';
import { secoes } from '../index/app/nucleo/relatorio.js';
import {
  ErroDeAbertura,
  ErroDeXml,
  analisarJrxml,
  codificarJrxml,
  decodificarJrxml,
  finalDeLinhaDe,
  posicaoDaLinhaEColuna,
  serializarJrxml,
} from '../index/app/nucleo/xml.js';
import {
  MOTIVO_SEM_SONDA,
  sondaDisponivel,
  validarNoJr400,
} from '../ferramentas/validar-jr400.mjs';
import { diferencasCanonicas } from './comparar-xml.mjs';

const PASTA_DAS_AMOSTRAS = join(dirname(fileURLToPath(import.meta.url)), 'amostras');
const AMOSTRAS = readdirSync(PASTA_DAS_AMOSTRAS).filter((nome) => nome.endsWith('.jrxml'));
// As 3 amostras de 1.8 (pedido_venda vem com o sub Itens).
const AMOSTRAS_DA_SONDA = [
  'pedido_venda.jrxml',
  'Itens.jrxml',
  'catalogo_com_imagem.jrxml',
  'modelo_vazio_a4.jrxml',
  'referencias.jrxml',
];
const DOCTYPE_DA_ETIQUETA =
  '<!DOCTYPE jasperReport PUBLIC "//JasperReports//DTD Report Design//EN" "http://jasperreports.sourceforge.net/dtds/jasperreport.dtd">';
const SYSTEM_ID_JR = 'http://jasperreports.sourceforge.net/dtds/jasperreport.dtd';
const DECLARACAO_UTF8 = '<?xml version="1.0" encoding="UTF-8"?>';
const BOM_UTF8 = [0xef, 0xbb, 0xbf];
const CABECALHO_JR = 'xmlns="http://jasperreports.sourceforge.net/jasperreports"';

function bytesDaAmostra(nome) {
  return readFileSync(join(PASTA_DAS_AMOSTRAS, nome));
}

function abrirAmostra(nome) {
  const texto = decodificarJrxml(bytesDaAmostra(nome));
  return { texto, doc: analisarJrxml(texto) };
}

function reabrir(bytes) {
  return analisarJrxml(decodificarJrxml(bytes));
}

function raizJasper(atributos = '') {
  return `<?xml version="1.0"?><jasperReport ${CABECALHO_JR} name="r"${atributos}/>`;
}

for (const nome of AMOSTRAS) {
  test(`ida e volta com equivalência canônica: ${nome}`, () => {
    const { texto, doc } = abrirAmostra(nome);
    const bytes = codificarJrxml(doc, finalDeLinhaDe(texto));
    assert.deepEqual(diferencasCanonicas(doc, reabrir(bytes)), []);
    assert.deepEqual(diferencasCanonicas(abrirAmostra(nome).doc, reabrir(bytes)), []);
  });
}

// Identidade textual (1.4) nos arquivos do iReport. Única diferença aceita, só no Node: o @xmldom/xmldom 0.8
// descarta CDATA vazio (<x><![CDATA[]]></x> vira <x/>); o Chrome o mantém, e o JR 4.0.0 aceita as duas formas (sonda).
// Ficam só com a equivalência canônica: a etiqueta_produto (estilo do iReport 2/3, um atributo por linha) e referencias.jrxml, em que
// &#xa; volta como &#10; e &#10;/&#9; em texto voltam como quebra e tabulação literais (mesmo conteúdo).
const CDATA_VAZIO = /<(\w+)><!\[CDATA\[\]\]><\/\1>/g;
const SEM_IDENTIDADE_TEXTUAL = ['etiqueta_produto.jrxml', 'referencias.jrxml'];
for (const nome of AMOSTRAS.filter((amostra) => !SEM_IDENTIDADE_TEXTUAL.includes(amostra))) {
  test(`ida e volta com identidade textual: ${nome}`, () => {
    const { texto, doc } = abrirAmostra(nome);
    assert.equal(serializarJrxml(doc, finalDeLinhaDe(texto)), texto.replace(CDATA_VAZIO, '<$1/>'));
  });
}

test('grava sempre UTF-8 com declaração própria e o final de linha do original', () => {
  const { texto, doc } = abrirAmostra('modelo_vazio_a4.jrxml');
  const saida = serializarJrxml(doc, finalDeLinhaDe(texto));
  assert.equal(finalDeLinhaDe(texto), '\r\n');
  assert.ok(saida.startsWith(`${DECLARACAO_UTF8}\r\n<jasperReport`));
  assert.ok(!/\r(?!\n)/.test(saida), 'não pode sobrar \\r solto');
  assert.ok(!/(?<!\r)\n/.test(saida), 'todo \\n vem depois de \\r');
  assert.ok(serializarJrxml(doc, '\n').startsWith(`${DECLARACAO_UTF8}\n`));
  assert.ok(!serializarJrxml(doc, '\n').includes('\r'));
});

function valoresComReferencias(doc) {
  const callouts = Array.from(doc.documentElement.childNodes).find(
    (no) => no.nodeType === 1 && no.getAttribute('name') === 'ireport.callouts',
  );
  const textoFixo = elementos(doc.getElementsByTagName('band')[0])[0];
  return { atributo: callouts.getAttribute('value'), texto: filho(textoFixo, 'text').textContent };
}

for (const finalDeLinha of ['\n', '\r\n']) {
  test(`referências de caractere sobrevivem à gravação (final ${JSON.stringify(finalDeLinha)})`, () => {
    const { doc } = abrirAmostra('referencias.jrxml');
    const original = valoresComReferencias(doc);
    assert.equal(
      original.atributo,
      '##Thu Dec 11 23:00:00 BRT 2026\ncallouts.1.text=Linha 1\nLinha 2\ttab\rfim\ncallouts.1.bounds=10,10,150,50',
    );
    assert.equal(original.texto, 'Antes\r\ndepois\rsó CR\ttab\nfim');
    const saida = serializarJrxml(doc, finalDeLinha);
    assert.ok(
      saida.includes('Linha 1&#10;Linha 2&#9;tab&#13;fim&#10;callouts'),
      'atributo mantém as referências',
    );
    assert.ok(saida.includes('Antes&#13;'), 'texto mantém &#13;');
    // Todo \r cru da saída é do final de linha; o da referência sai como &#13;.
    assert.ok(
      !saida.replaceAll(finalDeLinha, '\n').includes('\r'),
      'nenhum \r cru fora das quebras',
    );
    assert.deepEqual(valoresComReferencias(reabrir(new TextEncoder().encode(saida))), original);
  });
}

test('ISO-8859-1 com acento é lido pela declaração e gravado em UTF-8', () => {
  const { doc } = abrirAmostra('etiqueta_produto.jrxml');
  const bytes = codificarJrxml(doc, '\n');
  const saida = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  assert.ok(saida.includes('CONFERÊNCIA DE PREÇOS: ASSINATURA DO RESPONSÁVEL'));
  assert.ok(saida.startsWith(DECLARACAO_UTF8));
  assert.ok(!saida.includes('encoding="ISO-8859-1"'), 'a declaração original não pode voltar');
});

test('arquivo com DTD preserva DOCTYPE e comentário anterior à raiz, sem namespace', () => {
  const { doc } = abrirAmostra('etiqueta_produto.jrxml');
  assert.equal(namespaceDoDocumento(doc), null);
  const saida = serializarJrxml(doc, '\n');
  const [declaracao, comentario, doctype, inicioDaRaiz] = saida.split('\n');
  assert.equal(declaracao, DECLARACAO_UTF8);
  assert.equal(comentario, '<!-- Created with iReport - A designer for JasperReports -->');
  assert.equal(
    doctype,
    '<!DOCTYPE jasperReport PUBLIC "//JasperReports//DTD Report Design//EN" "http://jasperreports.sourceforge.net/dtds/jasperreport.dtd">',
  );
  assert.ok(inicioDaRaiz.startsWith('<jasperReport name="etiqueta_produto"'));
});

test('BOM UTF-8 é retirado na leitura', () => {
  const bytes = Buffer.concat([Buffer.from(BOM_UTF8), bytesDaAmostra('modelo_vazio_a4.jrxml')]);
  const texto = decodificarJrxml(bytes);
  assert.ok(texto.startsWith('<?xml'));
  assert.deepEqual(
    diferencasCanonicas(analisarJrxml(texto), abrirAmostra('modelo_vazio_a4.jrxml').doc),
    [],
  );
  assert.ok(analisarJrxml('\uFEFF' + texto).documentElement);
});

test('ISO-8859-1 é Latin-1 de verdade: 0x80-0x9F não viram os caracteres do windows-1252', () => {
  const comCodigo = (encoding, byte) =>
    Uint8Array.from([
      ...new TextEncoder().encode(
        `<?xml version="1.0" encoding="${encoding}"?><jasperReport ${CABECALHO_JR} name="`,
      ),
      byte,
      ...new TextEncoder().encode('"/>'),
    ]);
  const nomeDaRaiz = (bytes) => reabrir(bytes).documentElement.getAttribute('name');
  assert.equal(nomeDaRaiz(comCodigo('ISO-8859-1', 0x80)), '\u0080');
  assert.equal(nomeDaRaiz(comCodigo('latin1', 0x93)), '\u0093');
  assert.equal(nomeDaRaiz(comCodigo('ISO-8859-1', 0xe7)), 'ç');
  assert.equal(nomeDaRaiz(comCodigo('windows-1252', 0x80)), '€');
});

test('sem declaração de encoding, vale UTF-8', () => {
  const texto = decodificarJrxml(
    new TextEncoder().encode(`<jasperReport ${CABECALHO_JR} name="ação"/>`),
  );
  assert.equal(analisarJrxml(texto).documentElement.getAttribute('name'), 'ação');
});

test('codificação desconhecida é recusada com mensagem', () => {
  const bytes = new TextEncoder().encode(
    '<?xml version="1.0" encoding="x-inexistente"?><jasperReport/>',
  );
  assert.throws(() => decodificarJrxml(bytes), ErroDeAbertura);
});

test('bytes que não batem com a codificação declarada são recusados, sem trocar por "�"', () => {
  const latin1DeclaradoComoUtf8 = Uint8Array.from([
    ...new TextEncoder().encode('<?xml version="1.0" encoding="UTF-8"?><jasperReport name="a'),
    0xe7,
    ...new TextEncoder().encode('"/>'),
  ]);
  assert.throws(() => decodificarJrxml(latin1DeclaradoComoUtf8), /não está em utf-8/);
});

test('recusa raiz diferente de jasperReport', () => {
  assert.throws(
    () => analisarJrxml('<relatorio/>'),
    (erro) => erro instanceof ErroDeAbertura && /raiz/.test(erro.message),
  );
});

test('recusa JRXML 7 (raiz sem namespace e sem DOCTYPE)', () => {
  assert.throws(
    () => analisarJrxml('<jasperReport name="r" language="java"><title/></jasperReport>'),
    (erro) => erro instanceof ErroDeAbertura && /JRXML 7/.test(erro.message),
  );
});

test('recusa namespace desconhecido na raiz', () => {
  assert.throws(() => analisarJrxml('<jasperReport xmlns="urn:outro"/>'), ErroDeAbertura);
});

test('DOCTYPE: aceita só a DTD do JasperReports, com os identificadores públicos do corpus', () => {
  const comDoctype = (doctype, prologo = '<?xml version="1.0"?>') =>
    `${prologo}${doctype}<jasperReport name="r"/>`;
  for (const publicId of [
    '-//JasperReports//DTD Report Design//EN',
    '//JasperReports//DTD Report Design//EN',
    '-//JasperReports//DTD JasperReport//EN',
  ]) {
    assert.ok(
      analisarJrxml(comDoctype(`<!DOCTYPE jasperReport PUBLIC "${publicId}" "${SYSTEM_ID_JR}">`)),
    );
  }
  assert.ok(
    analisarJrxml(comDoctype(DOCTYPE_DA_ETIQUETA, '<?xml version="1.0"?>\n<!-- c --><?pi x?>\n')),
  );
  assert.ok(
    analisarJrxml(
      comDoctype(
        `<!DOCTYPE jasperReport PUBLIC '-//JasperReports//DTD Report Design//EN' '${SYSTEM_ID_JR}' >`,
      ),
    ),
  );
});

test('DOCTYPE: recusa o que está fora da lista branca, inclusive com ">" num literal antes de "["', () => {
  const recusados = [
    '<!DOCTYPE jasperReport [<!ENTITY x SYSTEM "file:///etc/passwd">]><jasperReport>&x;</jasperReport>',
    `<!DOCTYPE jasperReport PUBLIC "a>b" "${SYSTEM_ID_JR}" [<!ENTITY x SYSTEM "file:///etc/passwd">]><jasperReport>&x;</jasperReport>`,
    `<!DOCTYPE jasperReport PUBLIC "-//JasperReports//DTD Report Design//EN" "${SYSTEM_ID_JR}" [ <!ATTLIST jasperReport a CDATA "1"> ]><jasperReport/>`,
    `<!DOCTYPE jasperReport SYSTEM "${SYSTEM_ID_JR}"><jasperReport/>`,
    '<!DOCTYPE jasperReport PUBLIC "-//JasperReports//DTD Report Design//EN" "http://outro/jasperreport.dtd"><jasperReport/>',
    `<!DOCTYPE outro PUBLIC "-//JasperReports//DTD Report Design//EN" "${SYSTEM_ID_JR}"><outro/>`,
    `<!-- comentário --><!DOCTYPE jasperReport PUBLIC "x" "${SYSTEM_ID_JR}"><jasperReport/>`,
  ];
  for (const texto of recusados) {
    assert.throws(() => analisarJrxml(texto), ErroDeAbertura, texto);
  }
});

test('"<!ENTITY" dentro de CDATA é só texto e não impede a abertura', () => {
  const texto = `<jasperReport ${CABECALHO_JR}><title><band height="1"><staticText><reportElement x="0" y="0" width="1" height="1"/><text><![CDATA[<!ENTITY x "y">]]></text></staticText></band></title></jasperReport>`;
  assert.ok(analisarJrxml(texto));
});

test('XML malformado gera ErroDeXml com linha e coluna', () => {
  assert.throws(
    () =>
      analisarJrxml(
        `<jasperReport ${CABECALHO_JR}>\n<title>\n<band x="1></band></title></jasperReport>`,
      ),
    (erro) => erro instanceof ErroDeXml && erro.linha === 3 && Number.isInteger(erro.coluna),
  );
  assert.ok(analisarJrxml(raizJasper()).documentElement);
});

test('elemento chamado parsererror num JRXML válido é conteúdo, e não erro do parser', () => {
  const doc = analisarJrxml(
    `<jasperReport ${CABECALHO_JR}><parsererror>x</parsererror><title><band height="1"/></title></jasperReport>`,
  );
  assert.equal(doc.getElementsByTagName('parsererror').length, 1);
});

test('linha e coluna do ErroDeXml apontam o trecho com erro no texto', () => {
  const texto = `<jasperReport ${CABECALHO_JR}>\n<title>\n<band x="1></band></title></jasperReport>`;
  const erro = (() => {
    try {
      analisarJrxml(texto);
    } catch (falha) {
      return falha;
    }
  })();
  const posicao = posicaoDaLinhaEColuna(texto, erro.linha, erro.coluna);
  assert.equal(texto.lastIndexOf('\n', posicao - 1), texto.indexOf('<band') - 1, 'na linha 3');
  assert.ok(posicao >= texto.indexOf('<band'));

  const linhas = 'ab\ncde\n\nf';
  assert.equal(posicaoDaLinhaEColuna(linhas, 1, 1), 0);
  assert.equal(posicaoDaLinhaEColuna(linhas, 2, 2), 4);
  assert.equal(posicaoDaLinhaEColuna(linhas, 2, 99), 6, 'coluna além do fim fica no fim da linha');
  assert.equal(posicaoDaLinhaEColuna(linhas, 3, 5), 7, 'linha vazia');
  assert.equal(posicaoDaLinhaEColuna(linhas, 4), 8, 'sem coluna: início da linha');
  assert.equal(posicaoDaLinhaEColuna(linhas, 9, 1), linhas.length, 'linha além do fim do texto');
});

test('CDATA com "]]>" é dividido e volta igual', () => {
  const doc = analisarJrxml(raizJasper());
  const texto = criarElemento(doc, 'text');
  doc.documentElement.appendChild(texto);
  definirTextoCdata(texto, 'a]]>b]]>');
  const saida = serializarJrxml(doc);
  assert.ok(saida.includes('<![CDATA[a]]]]><![CDATA[>b]]]]><![CDATA[>]]>'));
  assert.equal(
    filho(reabrir(new TextEncoder().encode(saida)).documentElement, 'text').textContent,
    'a]]>b]]>',
  );
});

function inserirTextoFixo(doc) {
  const banda = secoes(doc).find((secao) => secao.secao === 'title').no;
  const textoFixo = criarElemento(doc, 'staticText');
  const reportElement = criarElemento(doc, 'reportElement');
  for (const [atributo, valor] of Object.entries({ x: '0', y: '0', width: '200', height: '10' })) {
    reportElement.setAttribute(atributo, valor);
  }
  const texto = criarElemento(doc, 'text');
  definirTextoCdata(texto, 'Inserido pelo iReportWeb: ação ]]> fim');
  textoFixo.appendChild(reportElement);
  textoFixo.appendChild(texto);
  banda.appendChild(textoFixo);
  return textoFixo;
}

// Confere o namespace de cada nó criado depois de gravar e reler, e não só o texto da saída.
function namespacesDoTextoFixoRelido(doc, textoFixo) {
  const caminho = caminhoDoNo(textoFixo);
  const relido = noPeloCaminho(reabrir(codificarJrxml(doc)), caminho);
  assert.equal(relido.localName, 'staticText');
  return [relido, filho(relido, 'reportElement'), filho(relido, 'text')].map(
    (no) => no.namespaceURI || null,
  );
}

test('staticText inserido na etiqueta (DTD) mantém o namespace nulo', () => {
  const { doc } = abrirAmostra('etiqueta_produto.jrxml');
  const textoFixo = inserirTextoFixo(doc);
  assert.deepEqual(namespacesDoTextoFixoRelido(doc, textoFixo), [null, null, null]);
  const saida = serializarJrxml(doc);
  assert.ok(!saida.includes('xmlns'), 'nenhum xmlns pode aparecer no arquivo com DTD');
  const reaberto = reabrir(new TextEncoder().encode(saida));
  assert.equal(namespaceDoDocumento(reaberto), null);
  assert.ok(
    saida.includes('<staticText><reportElement x="0" y="0" width="200" height="10"/><text>'),
  );
});

test('staticText inserido em arquivo com namespace não ganha xmlns próprio', () => {
  const { doc } = abrirAmostra('pedido_venda.jrxml');
  const textoFixo = inserirTextoFixo(doc);
  assert.deepEqual(namespacesDoTextoFixoRelido(doc, textoFixo), [NS_JASPER, NS_JASPER, NS_JASPER]);
  const saida = serializarJrxml(doc);
  assert.equal(saida.split('xmlns=').length - 1, 1, 'só a raiz declara o namespace');
});

test('sonda JR 4.0.0: saída das amostras e etiqueta com staticText inserido carregam e compilam', (contexto) => {
  if (!sondaDisponivel()) {
    contexto.skip(MOTIVO_SEM_SONDA);
    return;
  }
  const pasta = mkdtempSync(join(tmpdir(), 'irw-xml-'));
  const caminhos = AMOSTRAS_DA_SONDA.map((nome) => {
    const caminho = join(pasta, nome);
    writeFileSync(caminho, codificarJrxml(abrirAmostra(nome).doc));
    return caminho;
  });
  const etiqueta = abrirAmostra('etiqueta_produto.jrxml').doc;
  inserirTextoFixo(etiqueta);
  const caminhoDaEtiqueta = join(pasta, 'etiqueta_produto.jrxml');
  writeFileSync(caminhoDaEtiqueta, codificarJrxml(etiqueta));
  const resultados = validarNoJr400([...caminhos, caminhoDaEtiqueta]);
  assert.equal(resultados.length, caminhos.length + 1);
  assert.deepEqual(
    resultados.filter((resultado) => !resultado.ok),
    [],
  );
});
