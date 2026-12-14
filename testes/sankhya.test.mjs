// Cliente dos Relatórios Formatados (app/ui/sankhya-servico.js, card 16): montagem e leitura das chamadas do
// service.sbr e do uploadArquivoServlet, base64 do ERP sem perda e o dublê do servidor-dev.

import './ambiente-dom.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { iniciarServidor } from '../ferramentas/servidor-dev.mjs';
import { decodificarJrxml } from '../index/app/nucleo/xml.js';
import {
  ErroDoSankhya,
  RECURSO_DOS_RELATORIOS,
  bytesDoBase64,
  conteudoEquivalente,
  enviarArquivo,
  lerArquivos,
  lerArquivosDaResposta,
  lerLista,
  listarRelatorios,
  pedidoDaLista,
  pedidoDoRelatorio,
} from '../index/app/ui/sankhya-servico.js';

const PASTA_DAS_AMOSTRAS = join(dirname(fileURLToPath(import.meta.url)), 'amostras');
const fetchOriginal = globalThis.fetch;
globalThis.location = new URL('http://sankhya.teste/mge/html5component/1/index.jsp');
afterEach(() => {
  globalThis.fetch = fetchOriginal;
});

// Base64 como o Base64Impl do ERP: quebra de linha a cada 76 caracteres.
const base64DoErp = (bytes) =>
  Buffer.from(bytes)
    .toString('base64')
    .match(/.{1,76}/g)
    .join('\n');

function registrarPedidos(respostas) {
  const pedidos = [];
  globalThis.fetch = async (url, opcoes = {}) => {
    pedidos.push({ url: new URL(url), opcoes });
    const resposta = respostas.shift();
    if (resposta instanceof Error) throw resposta;
    const { corpo, tipo = 'application/json' } = resposta;
    const cru = typeof corpo === 'string' || corpo instanceof Uint8Array;
    return new Response(cru ? corpo : JSON.stringify(corpo), {
      headers: { 'Content-Type': tipo },
    });
  };
  return pedidos;
}

async function rejeitaCom(promessa, motivo, trecho) {
  await assert.rejects(promessa, (erro) => {
    assert.ok(erro instanceof ErroDoSankhya, erro?.stack);
    assert.equal(erro.motivo, motivo);
    if (trecho) assert.match(erro.message, trecho);
    return true;
  });
}

test('lista: critério da tela, texto e número só como parâmetro', () => {
  const porTexto = pedidoDaLista({ busca: "  O'Brien; DROP  ", pagina: 2 }).dataSet;
  assert.equal(porTexto.rootEntity, 'Relatorio');
  assert.equal(porTexto.offsetPage, '2');
  assert.equal(
    porTexto.criteria.expression.$,
    "(this.TIPO = 'RU' OR this.TIPO IS NULL) AND UPPER(this.DESCRICAO) LIKE UPPER(?) ESCAPE '\\'",
  );
  assert.deepEqual(porTexto.criteria.parameter, [{ $: "%O'Brien; DROP%", type: 'S' }]);
  // % e _ digitados são texto, não curinga (ESCAPE conferido no Sankhya local); a própria \ também é escapada.
  assert.deepEqual(pedidoDaLista({ busca: 'IRW_TESTE 100% a\\b' }).dataSet.criteria.parameter, [
    { $: '%IRW\\_TESTE 100\\% a\\\\b%', type: 'S' },
  ]);
  const porNumero = pedidoDaLista({ busca: '169' }).dataSet;
  assert.match(porNumero.criteria.expression.$, /ESCAPE '\\' OR this\.NURFE = \?\)$/);
  assert.deepEqual(porNumero.criteria.parameter, [
    { $: '%169%', type: 'S' },
    { $: '169', type: 'I' },
  ]);
  assert.equal(pedidoDaLista({}).dataSet.criteria.parameter[0].$, '%%');
});

test('lista: um registro vem como objeto, vários como lista; hasMoreResult vira temMais', () => {
  const registro = (nurfe, descricao) => ({
    f0: { $: String(nurfe) },
    f1: { $: descricao },
    f2: { $: '12/12/2026 13:16:11' },
    f3: { $: 'SUP' },
  });
  assert.deepEqual(
    lerLista({ entities: { hasMoreResult: 'false', entity: registro(169, 'Um') } }),
    {
      relatorios: [{ nurfe: 169, descricao: 'Um', dhalter: '12/12/2026 13:16:11', usuario: 'SUP' }],
      temMais: false,
    },
  );
  const varios = lerLista({
    entities: { hasMoreResult: 'true', entity: [registro(1, 'A'), registro(2, 'B')] },
  });
  assert.deepEqual(
    varios.relatorios.map(({ nurfe }) => nurfe),
    [1, 2],
  );
  assert.equal(varios.temMais, true);
  assert.deepEqual(lerLista({ entities: { total: '0' } }), { relatorios: [], temMais: false });
});

test('base64 do ERP: os 256 bytes voltam iguais, com as quebras de linha', () => {
  const todos = Uint8Array.from({ length: 256 }, (_, indice) => indice);
  assert.deepEqual(bytesDoBase64(base64DoErp(todos)), todos);
  assert.throws(() => bytesDoBase64('não é base64!'), ErroDoSankhya);
});

test('base64 do ERP: ISO-8859-1 e UTF-8 decodificados sem perda, byte a byte', () => {
  const latin1 = Buffer.from(
    '<?xml version="1.0" encoding="ISO-8859-1"?><jasperReport name="a\xe7\xe3o \xff\x80"/>',
    'latin1',
  );
  const utf8 = Buffer.from(
    '<?xml version="1.0" encoding="UTF-8"?><jasperReport name="ação € ü"/>',
    'utf8',
  );
  const resposta = lerArquivosDaResposta({
    files: {
      dhalter: '2026-12-12 13:16:11.0',
      file: [
        { nome: 'latin1.jrxml', sequencia: '1', $: base64DoErp(latin1) },
        { nome: 'utf8.jrxml', sequencia: '2', $: base64DoErp(utf8) },
      ],
    },
  });
  assert.equal(resposta.dhalter, '2026-12-12 13:16:11.0');
  const [primeiro, segundo] = resposta.arquivos;
  assert.deepEqual(Buffer.from(primeiro.bytes), latin1);
  assert.deepEqual(Buffer.from(segundo.bytes), utf8);
  assert.equal(primeiro.sequencia, 1);
  assert.doesNotMatch(primeiro.base64, /\s/);
  assert.match(decodificarJrxml(primeiro.bytes), /name="ação ÿ\u0080"/);
  assert.match(decodificarJrxml(segundo.bytes), /name="ação € ü"/);
});

test('getReportFiles: um arquivo só vem como objeto; relatório sem arquivos', () => {
  const um = lerArquivosDaResposta({
    files: {
      dhalter: 'x',
      file: { nome: 'a.jrxml', sequencia: '3', $: base64DoErp([60, 97, 47, 62]) },
    },
  });
  assert.deepEqual(
    um.arquivos.map(({ nome, sequencia }) => [nome, sequencia]),
    [['a.jrxml', 3]],
  );
  assert.deepEqual(lerArquivosDaResposta({ files: { dhalter: 'x' } }).arquivos, []);
});

const LISTA_COM_169 = {
  entities: {
    hasMoreResult: 'false',
    entity: {
      f0: { $: '169' },
      f1: { $: 'IRW_TESTE' },
      f2: { $: '12/12/2026 13:16:11' },
      f3: { $: 'SUP' },
    },
  },
};

test('leitura: só do relatório que o usuário lista pela tela Relatórios Formatados', async () => {
  assert.deepEqual(pedidoDoRelatorio(169).dataSet.criteria, {
    expression: { $: "(this.TIPO = 'RU' OR this.TIPO IS NULL) AND this.NURFE = ?" },
    parameter: [{ $: '169', type: 'I' }],
  });
  let pedidos = registrarPedidos([
    { corpo: { status: '1', responseBody: { entities: { total: '0' } } } },
  ]);
  await rejeitaCom(lerArquivos(170), 'acesso', /^O relatório #170 não aparece para você/);
  assert.equal(pedidos.length, 1);
  pedidos = registrarPedidos([]);
  for (const invalido of ['169 OR 1=1', -1, 0, 1.5, undefined])
    await rejeitaCom(lerArquivos(invalido), 'erro', /Número de relatório inválido/);
  assert.equal(pedidos.length, 0);
});

const NS = 'http://jasperreports.sourceforge.net/jasperreports';
const ORIGINAL = `<?xml version="1.0" encoding="ISO-8859-1"?>
<!-- comentário -->
<jasperReport xmlns="${NS}" name="r" language="java">

	<field name="F" class="java.lang.String"/>
	<title><band height="20"><staticText><reportElement x="0" y="0" width="100" height="20"/><text><![CDATA[ação]]></text></staticText></band></title>
</jasperReport>
`;
// Como o JRXmlWriter do ERP devolve: UTF-8, sem comentário nem linha em branco, sem language padrão e com a propriedade.
const REESCRITO = `<?xml version="1.0" encoding="UTF-8"?>
<jasperReport xmlns="${NS}" name="r">
	<property name="ireport.definition"/>
	<field name="F" class="java.lang.String"/>
	<title>
		<band height="20" splitType="Stretch">
			<staticText>
				<reportElement x="0" y="0" width="100" height="20"/>
				<textElement/>
				<text><![CDATA[ação]]></text>
			</staticText>
		</band>
	</title>
</jasperReport>
`;

test('conferência do envio: o reescrito pelo ERP é equivalente; texto, posição ou arquivo trocado não', () => {
  const latin1 = Buffer.from(ORIGINAL, 'latin1');
  const utf8 = (texto) => Buffer.from(texto, 'utf8');
  assert.equal(conteudoEquivalente(latin1, utf8(REESCRITO)), true);
  assert.equal(conteudoEquivalente(utf8(REESCRITO), latin1), true);
  assert.equal(conteudoEquivalente(latin1, utf8(REESCRITO.replace('ação', 'acao'))), false);
  assert.equal(
    conteudoEquivalente(latin1, utf8(REESCRITO.replace('x="0" y="0"', 'x="5" y="0"'))),
    false,
  );
  assert.equal(conteudoEquivalente(latin1, utf8(REESCRITO.replace('name="F"', 'name="G"'))), false);
  assert.equal(conteudoEquivalente(latin1, utf8('não é XML')), false);
});

test('service.sbr: URL, recurso, JSON e sessão do navegador', async () => {
  const pedidos = registrarPedidos([
    { corpo: { status: '1', responseBody: { entities: { hasMoreResult: 'false' } } } },
    { corpo: { status: '1', responseBody: LISTA_COM_169 } },
    { corpo: { status: '1', responseBody: { files: { dhalter: 'd' } } } },
  ]);
  await listarRelatorios({ busca: 'pedido', pagina: 1 });
  const lido = await lerArquivos(169);
  assert.deepEqual(lido.relatorio, {
    nurfe: 169,
    descricao: 'IRW_TESTE',
    dhalter: '12/12/2026 13:16:11',
    usuario: 'SUP',
  });
  const [lista, acesso, arquivos] = pedidos;
  assert.deepEqual(JSON.parse(acesso.opcoes.body).requestBody, pedidoDoRelatorio(169));
  assert.equal(acesso.url.searchParams.get('resourceID'), RECURSO_DOS_RELATORIOS);
  assert.equal(lista.url.origin + lista.url.pathname, 'http://sankhya.teste/mge/service.sbr');
  assert.equal(lista.url.searchParams.get('serviceName'), 'CRUDServiceProvider.loadRecords');
  assert.equal(lista.url.searchParams.get('outputType'), 'json');
  assert.equal(lista.url.searchParams.get('resourceID'), RECURSO_DOS_RELATORIOS);
  assert.equal(lista.opcoes.method, 'POST');
  assert.equal(lista.opcoes.credentials, 'same-origin');
  assert.ok(lista.opcoes.signal instanceof AbortSignal);
  const corpo = JSON.parse(lista.opcoes.body);
  assert.equal(corpo.serviceName, 'CRUDServiceProvider.loadRecords');
  assert.equal(corpo.requestBody.dataSet.offsetPage, '1');
  assert.equal(
    arquivos.url.searchParams.get('serviceName'),
    'VisualizadorRelatorios.getReportFiles',
  );
  assert.deepEqual(JSON.parse(arquivos.opcoes.body).requestBody, { relatorio: { nuRfe: 169 } });
});

test('service.sbr: sem login, erro do ERP, página de login, rede e tempo', async () => {
  registrarPedidos([{ corpo: { status: '3', statusMessage: 'Não autorizado.' } }]);
  await rejeitaCom(lerArquivos(1), 'sessao', /Sessão do Sankhya expirada/);
  registrarPedidos([{ corpo: { status: '0', statusMessage: 'Relatório não existe: PK[99999]' } }]);
  await rejeitaCom(lerArquivos(99999), 'erro', /^Relatório não existe: PK\[99999\]$/);
  registrarPedidos([{ corpo: '<html>login</html>', tipo: 'text/html' }]);
  await rejeitaCom(listarRelatorios({}), 'sessao');
  registrarPedidos([new TypeError('Failed to fetch')]);
  await rejeitaCom(listarRelatorios({}), 'rede', /inacessível/);
  registrarPedidos([new DOMException('tempo', 'TimeoutError')]);
  await rejeitaCom(listarRelatorios({}), 'tempo', /30 s/);
});

const PAGINA_OK = '<script>function onLoadHandler() { var toEval = ""; window.close(); }</script>';
const paginaComErro = (texto) => `<form><span class="uploadArquivo-error">${texto}</span></form>`;

test('envio: carregar com o NURFE e salvar em multipart com os bytes exatos', async () => {
  const pedidos = registrarPedidos([
    { corpo: '<form></form>', tipo: 'text/html' },
    { corpo: PAGINA_OK, tipo: 'text/html' },
  ]);
  const bytes = Uint8Array.from({ length: 256 }, (_, indice) => indice);
  await enviarArquivo(169, 'Relatorio 1.jrxml', bytes);
  const [carregar, salvar] = pedidos;
  assert.equal(carregar.url.pathname, '/mge/uploadArquivoServlet.mge');
  assert.equal(carregar.url.searchParams.get('acao'), 'carregar');
  assert.equal(carregar.url.searchParams.get('nurfe'), '169');
  assert.equal(carregar.opcoes.method, undefined);
  assert.equal(salvar.url.search, '?acao=salvar');
  assert.equal(salvar.opcoes.method, 'POST');
  const arquivo = salvar.opcoes.body.get('conteudo');
  assert.equal(arquivo.name, 'Relatorio 1.jrxml');
  assert.deepEqual(new Uint8Array(await arquivo.arrayBuffer()), bytes);
});

test('envio: erro do servlet legível (sem permissão), sem confirmação é sessão', async () => {
  registrarPedidos([
    {
      corpo: paginaComErro('Usu&aacute;rio <b>sem acesso</b> &amp; tela &#224; &lt;b&gt;'),
      tipo: 'text/html',
    },
  ]);
  // Todas as entidades decodificadas pelo DOMParser (antes só cinco eram trocadas, e &aacute; ficava cru).
  await rejeitaCom(
    enviarArquivo(1, 'a.jrxml', new Uint8Array([1])),
    'erro',
    /^Usuário sem acesso & tela à <b>$/,
  );
  registrarPedidos([
    { corpo: '<form></form>', tipo: 'text/html' },
    {
      corpo: paginaComErro('Somente arquivos no formato ".jrxml" são aceitos.'),
      tipo: 'text/html',
    },
  ]);
  await rejeitaCom(enviarArquivo(1, 'a.txt', new Uint8Array([1])), 'erro', /Somente arquivos/);
  registrarPedidos([
    { corpo: '<form></form>', tipo: 'text/html' },
    { corpo: '<form></form>', tipo: 'text/html' },
  ]);
  await rejeitaCom(enviarArquivo(1, 'a.jrxml', new Uint8Array([1])), 'sessao', /não confirmou/);
  // A página do servlet é ISO-8859-1 (Response.text() leria como UTF-8 e estragaria os acentos).
  registrarPedidos([
    {
      corpo: Buffer.from(
        paginaComErro('Usu\xe1rio sem acesso \xe0 tela Relat\xf3rios Formatados.'),
        'latin1',
      ),
      tipo: 'text/html;charset=ISO-8859-1',
    },
  ]);
  await rejeitaCom(
    enviarArquivo(1, 'a.jrxml', new Uint8Array([1])),
    'erro',
    /^Usuário sem acesso à tela Relatórios Formatados\.$/,
  );
});

test('envio: nome fora do ASCII é recusado antes de qualquer chamada (o servlet trocaria o nome)', async () => {
  const pedidos = registrarPedidos([]);
  for (const nome of ['ação.jrxml', 'relatório €.jrxml', 'tab\t.jrxml'])
    await rejeitaCom(enviarArquivo(1, nome, new Uint8Array([1])), 'erro', /fora do ASCII/);
  assert.equal(pedidos.length, 0);
});

test('envio: um de cada vez (o servlet guarda o NURFE na sessão entre carregar e salvar)', async () => {
  const ordem = [];
  globalThis.fetch = async (url) => {
    const endereco = new URL(url);
    ordem.push(`${endereco.searchParams.get('acao')}${endereco.searchParams.get('nurfe') ?? ''}`);
    await new Promise((resolver) => setTimeout(resolver, 5));
    return new Response(PAGINA_OK);
  };
  await Promise.all([
    enviarArquivo(1, 'a.jrxml', new Uint8Array([1])),
    enviarArquivo(2, 'b.jrxml', new Uint8Array([2])),
  ]);
  assert.deepEqual(ordem, ['carregar1', 'salvar', 'carregar2', 'salvar']);
});

test('dublê do servidor-dev: lista paginada, arquivos e envio byte a byte', async () => {
  const servidor = await iniciarServidor(0);
  const base = `http://127.0.0.1:${servidor.address().port}`;
  globalThis.location = new URL(`${base}/index/index.jsp`);
  const controlar = (consulta) => fetch(`${base}/dubles/sankhya?${consulta}`, { method: 'POST' });
  try {
    await controlar('acao=reiniciar');
    const primeira = await listarRelatorios({ pagina: 0 });
    const segunda = await listarRelatorios({ pagina: 1 });
    assert.equal(primeira.relatorios.length, 50);
    assert.equal(primeira.temMais, true);
    assert.equal(segunda.relatorios.length, 13);
    assert.equal(segunda.temMais, false);
    const [porNumero] = (await listarRelatorios({ busca: '900' })).relatorios;
    assert.equal(porNumero.descricao, 'IRW Pedido de Venda (dev)');
    const { arquivos, dhalter } = await lerArquivos(900);
    assert.deepEqual(
      Buffer.from(arquivos.find(({ nome }) => nome === 'Itens.jrxml').bytes),
      readFileSync(join(PASTA_DAS_AMOSTRAS, 'Itens.jrxml')),
    );
    const latin1 = (await lerArquivos(901)).arquivos[0].bytes;
    assert.match(decodificarJrxml(latin1), /Coração, pão e ação/);
    const enviado = Buffer.concat([
      readFileSync(join(PASTA_DAS_AMOSTRAS, 'Itens.jrxml')),
      Buffer.from('<!-- € -->\n'),
    ]);
    await enviarArquivo(900, 'Itens.jrxml', enviado);
    const guardado = Buffer.from(
      await (await controlar('acao=arquivo&nurfe=900&nome=Itens.jrxml')).arrayBuffer(),
    );
    assert.deepEqual(guardado, enviado);
    const depois = await lerArquivos(900);
    assert.notEqual(depois.dhalter, dhalter);
    assert.equal(depois.arquivos.length, 2);
    await controlar('acao=permissao&valor=0');
    await rejeitaCom(enviarArquivo(900, 'Itens.jrxml', enviado), 'erro', /sem acesso/);
    await controlar('acao=ocultar&nurfe=901');
    await rejeitaCom(lerArquivos(901), 'acesso');
    await controlar('acao=sessao&valor=0');
    await rejeitaCom(lerArquivos(900), 'sessao');
    await rejeitaCom(enviarArquivo(900, 'Itens.jrxml', enviado), 'sessao');
    await rejeitaCom(lerArquivos(1), 'sessao');
  } finally {
    await controlar('acao=reiniciar');
    servidor.close();
    globalThis.location = new URL('http://sankhya.teste/mge/html5component/1/index.jsp');
  }
});
