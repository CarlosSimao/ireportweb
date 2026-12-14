// Cliente das ações do index.jsp (app/ui/servidor.js): URL, cabeçalho CSRF, método, corpo e erros.

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { iniciarServidor } from '../ferramentas/servidor-dev.mjs';
import {
  ErroDoServidor,
  dicionario,
  metadadosDaQuery,
  sessao,
  validarCarga,
} from '../index/app/ui/servidor.js';

const fetchOriginal = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = fetchOriginal;
});

function registrarPedidos(respostas) {
  const pedidos = [];
  globalThis.fetch = async (url, opcoes) => {
    pedidos.push({ url: new URL(url), opcoes });
    const { status = 200, corpo } = respostas.shift();
    return new Response(typeof corpo === 'string' ? corpo : JSON.stringify(corpo), { status });
  };
  return pedidos;
}

test('cliente: cada ação vai ao index.jsp com o cabeçalho X-iReportWeb; corpo só por POST', async () => {
  const pedidos = registrarPedidos([
    { corpo: { sucesso: true, codUsu: 0 } },
    { corpo: { sucesso: true, valido: true } },
    { corpo: { sucesso: true, tabelas: [] } },
    { corpo: { sucesso: true, campos: [] } },
  ]);
  assert.equal((await sessao()).codUsu, 0);
  const bytes = new TextEncoder().encode('<jasperReport/>');
  await validarCarga('Relatório 1.jrxml', bytes);
  await dicionario({ prefixo: 'TGF' });
  await metadadosDaQuery({
    sql: 'SELECT ação FROM T',
    padroes: { ORDEM: '"A"' },
    valores: { FILTRO: '1=1' },
  });

  for (const { url, opcoes } of pedidos) {
    assert.match(url.pathname, /\/index\/index\.jsp$/);
    assert.equal(opcoes.headers['X-iReportWeb'], '1');
    assert.equal(opcoes.cache, 'no-store');
  }
  assert.equal(pedidos[0].url.searchParams.get('acao'), 'sessao');
  assert.equal(pedidos[0].opcoes.method, undefined, 'sem corpo é GET');
  assert.equal(pedidos[1].opcoes.method, 'POST');
  assert.equal(pedidos[1].url.searchParams.get('nome'), 'Relatório 1.jrxml');
  assert.equal(pedidos[1].opcoes.body, bytes);
  assert.equal(pedidos[2].url.searchParams.get('prefixo'), 'TGF');
  const metadados = pedidos[3];
  assert.deepEqual(Object.fromEntries(metadados.url.searchParams), {
    acao: 'metadados-query',
    'padrao.ORDEM': '"A"',
    'valor.FILTRO': '1=1',
  });
  assert.equal(
    new TextDecoder().decode(metadados.opcoes.body),
    'SELECT ação FROM T',
    'SQL em UTF-8 no corpo',
  );
});

test('cliente: sucesso false e resposta sem JSON viram ErroDoServidor com o status', async () => {
  registrarPedidos([
    { status: 401, corpo: { sucesso: false, erro: 'Sessão do Sankhya não encontrada.' } },
    { status: 502, corpo: '<html><body><h1>Proxy Error</h1></body></html>' },
  ]);
  await assert.rejects(
    sessao(),
    (erro) => erro instanceof ErroDoServidor && erro.status === 401 && /Sessão/.test(erro.message),
  );
  await assert.rejects(sessao(), /HTTP 502\): Proxy Error/);
});

test('cliente: página de login (HTML com 200 ou 3xx) é sessão ausente, com status 401 (card 11)', async () => {
  registrarPedidos([
    { status: 200, corpo: '<html><body><form id="login">Entrar no Sankhya</form></body></html>' },
    { status: 302, corpo: '<html><body>Moved</body></html>' },
  ]);
  for (let vez = 0; vez < 2; vez++) {
    await assert.rejects(
      sessao(),
      (erro) =>
        erro instanceof ErroDoServidor &&
        erro.status === 401 &&
        /página de login/.test(erro.message),
    );
  }
});

test('cliente: toda chamada tem prazo (AbortSignal.timeout) e o estouro tem mensagem própria (card 11)', async () => {
  let sinal = null;
  globalThis.fetch = async (_url, opcoes) => {
    sinal = opcoes.signal;
    throw new DOMException('signal timed out', 'TimeoutError');
  };
  await assert.rejects(
    validarCarga('a.jrxml', new Uint8Array()),
    (erro) =>
      erro instanceof ErroDoServidor &&
      erro.status === null &&
      erro.message === 'O servidor não respondeu em 30 s.',
  );
  assert.ok(sinal instanceof AbortSignal && !sinal.aborted);
});

test('servidor-dev: dublês das ações exigem o cabeçalho, como o JSP', async () => {
  const servidor = await iniciarServidor(0);
  const jsp = `http://127.0.0.1:${servidor.address().port}/index/index.jsp`;
  try {
    assert.equal((await fetchOriginal(`${jsp}?acao=sessao`)).status, 403);
    const resposta = await fetchOriginal(`${jsp}?acao=sessao`, {
      headers: { 'X-iReportWeb': '1' },
    });
    assert.equal((await resposta.json()).dialeto, 'oracle');
    const desconhecida = await fetchOriginal(`${jsp}?acao=x`, { headers: { 'X-iReportWeb': '1' } });
    assert.equal(desconhecida.status, 400);
    // Card 17: o dicionário filtra pelo prefixo e a metadados-query pede o valor do $P!{} sem padrão nem valor.
    const acao = async (busca, corpo) =>
      (
        await fetchOriginal(`${jsp}?${busca}`, {
          method: corpo ? 'POST' : 'GET',
          headers: { 'X-iReportWeb': '1' },
          body: corpo,
        })
      ).json();
    assert.deepEqual(
      (await acao('acao=dicionario&prefixo=TGFP')).tabelas.map(({ nome }) => nome),
      ['TGFPAR', 'TGFPRO'],
    );
    assert.deepEqual(
      (await acao('acao=dicionario&tabela=TGFCAB&prefixo=VLR')).colunas.map(({ nome }) => nome),
      ['VLRNOTA'],
    );
    const sql = 'SELECT * FROM TGFCAB ORDER BY $P!{ORDEM}';
    assert.deepEqual((await acao('acao=metadados-query', sql)).precisaDeValor, ['ORDEM']);
    const campos = (await acao('acao=metadados-query&valor.ORDEM=1', sql)).campos;
    assert.deepEqual(campos[0], { nome: 'NUNOTA', classe: 'java.math.BigDecimal', tipo: 'NUMBER' });
  } finally {
    servidor.close();
  }
});
