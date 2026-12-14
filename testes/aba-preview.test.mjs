// Card 15 no cliente: parâmetros pedidos, subrelatórios abertos enviados juntos, erros do servidor ligados ao nó e o
// corpo/PDF de compilar e preview (app/ui/aba-preview.js e app/ui/servidor.js).

import './ambiente-dom.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { criarDocumentos } from '../index/app/nucleo/documentos.js';
import {
  arquivosParaEnviar,
  mensagemDaFalhaDoServidor,
  noDoErro,
  ocorrenciasDosErros,
  parametrosDoFormulario,
} from '../index/app/ui/aba-preview.js';
import { ErroDoServidor, compilar, empacotarArquivos, preview } from '../index/app/ui/servidor.js';

const PASTA_DAS_AMOSTRAS = join(dirname(fileURLToPath(import.meta.url)), 'amostras');
const amostra = (nome) => readFileSync(join(PASTA_DAS_AMOSTRAS, nome));
const NS = 'http://jasperreports.sourceforge.net/jasperreports';

const fetchOriginal = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = fetchOriginal;
});

function abrir(documentos, nome, texto) {
  return documentos.abrir({ nome, texto: String(texto), origem: { tipo: 'local' } });
}

const COM_PARAMETROS = `<jasperReport xmlns="${NS}" name="p">
<parameter name="PK_NUNOTA" class="java.math.BigDecimal" isForPrompting="false"/>
<parameter name="P_INICIO" class="java.sql.Timestamp"><parameterDescription><![CDATA[Data inicial]]></parameterDescription></parameter>
<parameter name="INTERNO" class="java.lang.String" isForPrompting="false"/>
<parameter name="TITULO"><defaultValueExpression><![CDATA["Relatório"]]></defaultValueExpression></parameter>
<parameter name="SUBREPORT_DIR" class="java.lang.String"/>
<parameter name="PDIR_MODELO" class="java.lang.String"/>
<field name="VALOR" class="java.math.BigDecimal"/>
<detail><band height="40">
<textField><reportElement x="0" y="0" width="100" height="20"/><textFieldExpression class="java.lang.String"><![CDATA[$F{VALOR}.foo()]]></textFieldExpression></textField>
<textField><reportElement x="0" y="20" width="100" height="20"/><textFieldExpression class="java.lang.String"><![CDATA[$F{VALOR}.foo()]]></textFieldExpression></textField>
</band></detail></jasperReport>`;

test('parâmetros pedidos: isForPrompting e PK_/P_ do Sankhya; SUBREPORT_DIR e PDIR_MODELO ficam com o servidor', () => {
  const documentos = criarDocumentos();
  const { doc } = abrir(documentos, 'p.jrxml', COM_PARAMETROS);
  assert.deepEqual(parametrosDoFormulario(doc), [
    { nome: 'PK_NUNOTA', classe: 'java.math.BigDecimal', descricao: '', padrao: '' },
    { nome: 'P_INICIO', classe: 'java.sql.Timestamp', descricao: 'Data inicial', padrao: '' },
    { nome: 'TITULO', classe: 'java.lang.String', descricao: '', padrao: '"Relatório"' },
  ]);
});

test('subrelatórios abertos vão juntos (pelo nome da expressão, em profundidade); os não abertos voltam como ausentes', () => {
  const documentos = criarDocumentos();
  const capa = abrir(documentos, 'pedido_venda.jrxml', amostra('pedido_venda.jrxml'));
  abrir(documentos, 'Itens.jrxml', amostra('Itens.jrxml'));
  const { arquivos, ausentes } = arquivosParaEnviar(capa, documentos);
  assert.deepEqual(
    arquivos.map(({ nome }) => nome),
    ['pedido_venda', 'Itens'],
  );
  assert.deepEqual(ausentes, ['Itens_mat.jrxml']);
  assert.match(new TextDecoder().decode(arquivos[1].bytes), /name="Itens"/);
});

test('principal do Sankhya leva só os subrelatórios abertos do mesmo NURFE (local e outro relatório com o mesmo nome ficam de fora)', () => {
  const documentos = criarDocumentos();
  const doSankhya = (nurfe) => ({
    tipo: 'sankhya',
    nurfe,
    sequencia: 1,
    dhalter: null,
    base64: '',
  });
  const itens = (nome) => String(amostra('Itens.jrxml')).replace('name="Itens"', `name="${nome}"`);
  abrir(documentos, 'Itens.jrxml', itens('Itens_local'));
  documentos.abrir({ nome: 'Itens.jrxml', texto: itens('Itens_901'), origem: doSankhya(901) });
  const capa = documentos.abrir({
    nome: 'pedido_venda.jrxml',
    texto: String(amostra('pedido_venda.jrxml')),
    origem: doSankhya(900),
  });
  assert.deepEqual(arquivosParaEnviar(capa, documentos).ausentes, [
    'Itens.jrxml',
    'Itens_mat.jrxml',
  ]);
  documentos.abrir({ nome: 'itens.jrxml', texto: itens('Itens_900'), origem: doSankhya(900) });
  const { arquivos } = arquivosParaEnviar(capa, documentos);
  assert.deepEqual(
    arquivos.map(({ nome }) => nome),
    ['pedido_venda', 'Itens'],
  );
  assert.match(new TextDecoder().decode(arquivos[1].bytes), /name="Itens_900"/);
});

test('erros do servidor: a k-ésima expressão igual, o nome da definição, a linha do XML e o arquivo do sub', () => {
  const documentos = criarDocumentos();
  const documento = abrir(documentos, 'p.jrxml', COM_PARAMETROS);
  const expressoes = documento.doc.getElementsByTagNameNS(NS, 'textFieldExpression');
  const ocorrencias = ocorrenciasDosErros(documento, [
    {
      arquivo: 'p',
      expressao: '$F{VALOR}.foo()',
      mensagem: 'm1',
      linhaDaExpressao: 1,
      colunaDaExpressao: 11,
    },
    { arquivo: 'p', expressao: ' $F{VALOR}.foo() ', mensagem: 'm2' },
    { arquivo: 'p', nome: 'VALOR', mensagem: 'm3' },
    { arquivo: 'p', linha: 4, coluna: 7, mensagem: 'm4' },
    { arquivo: 'Itens', expressao: '$F{X}', mensagem: 'm5', linha: 3 },
    { arquivo: null, expressao: 'nada', mensagem: 'm6' },
  ]);
  assert.equal(ocorrencias[0].no, expressoes[0]);
  assert.equal(ocorrencias[0].mensagem, 'm1 (linha 1, coluna 11 da expressão)');
  assert.equal(
    ocorrencias[1].no,
    expressoes[1],
    'a segunda ocorrência do mesmo texto vai para o segundo elemento',
  );
  assert.equal(ocorrencias[2].no.getAttribute('name'), 'VALOR');
  assert.deepEqual(ocorrencias[3], { mensagem: 'm4', linha: 4, coluna: 7 });
  assert.deepEqual(
    ocorrencias[4],
    { mensagem: 'Itens.jrxml: m5' },
    'do sub: sem nó nem linha deste arquivo',
  );
  assert.equal(ocorrencias[5].no, null);
  assert.equal(noDoErro(documento.doc, {}), null);
});

test('mensagens de falha: 401 é sessão, 404 é servidor ausente; o resto é a do servidor', () => {
  assert.match(mensagemDaFalhaDoServidor(new ErroDoServidor('x', 401)), /Sessão do Sankhya/);
  assert.match(mensagemDaFalhaDoServidor(new ErroDoServidor('x', 404)), /indisponível/);
  assert.equal(
    mensagemDaFalhaDoServidor(new ErroDoServidor('Preview anterior ainda em execução.', 409)),
    'Preview anterior ainda em execução.',
  );
  assert.match(mensagemDaFalhaDoServidor(new TypeError('Failed to fetch')), /Failed to fetch/);
});

test('cliente: compilar e preview mandam "<nome>\\n<tamanho>\\n<bytes>" por arquivo, param.X e prazo maior; PDF vira Blob', async () => {
  const pedidos = [];
  const respostas = [
    new Response(JSON.stringify({ sucesso: true, erros: [] })),
    new Response(new Uint8Array([0x25, 0x50, 0x44, 0x46]), {
      headers: { 'Content-Type': 'application/pdf', 'X-iReportWeb-Paginas': '3' },
    }),
    new Response(JSON.stringify({ sucesso: false, erro: 'Preview anterior ainda em execução.' }), {
      status: 409,
    }),
  ];
  globalThis.fetch = async (url, opcoes) => {
    pedidos.push({ url: new URL(url), opcoes });
    return respostas.shift();
  };
  const arquivos = [
    { nome: 'Relatório', bytes: new TextEncoder().encode('<a/>') },
    { nome: 'Itens', bytes: new Uint8Array([1, 2]) },
  ];
  assert.deepEqual(await compilar(arquivos), { sucesso: true, erros: [] });
  const pdf = await preview(arquivos, { P_ID: '12,5' });
  assert.equal(pdf.paginas, 3);
  assert.equal(await pdf.pdf.text(), '%PDF');
  await assert.rejects(preview(arquivos), (erro) => erro.status === 409);
  const corpo = Buffer.from(pedidos[0].opcoes.body);
  assert.deepEqual(
    corpo,
    Buffer.concat([Buffer.from('Relatório\n4\n<a/>Itens\n2\n'), Buffer.from([1, 2])]),
  );
  assert.deepEqual(Buffer.from(empacotarArquivos(arquivos)), corpo);
  assert.equal(pedidos[0].url.searchParams.get('acao'), 'compilar');
  assert.equal(pedidos[0].url.searchParams.get('nome'), 'Relatório');
  assert.equal(pedidos[1].url.searchParams.get('param.P_ID'), '12,5');
  assert.equal(pedidos[1].opcoes.method, 'POST');
  assert.equal(pedidos[1].opcoes.headers['X-iReportWeb'], '1');
});

test('cliente: o prazo de compilar e preview é 60 s, com a mensagem própria', async () => {
  globalThis.fetch = async () => {
    throw new DOMException('signal timed out', 'TimeoutError');
  };
  await assert.rejects(
    compilar([{ nome: 'a', bytes: new Uint8Array() }]),
    (erro) =>
      erro instanceof ErroDoServidor && erro.message === 'O servidor não respondeu em 60 s.',
  );
});

test('subrelatório aberto com nome que o servidor não grava (parênteses, dispositivo do Windows) fica de fora e é avisado', () => {
  const documentos = criarDocumentos();
  const sub = (nome) =>
    `<subreport><reportElement x="0" y="0" width="10" height="10"/><subreportExpression class="java.lang.String"><![CDATA[$P{SUBREPORT_DIR} + "${nome}.jasper"]]></subreportExpression></subreport>`;
  const principal = abrir(
    documentos,
    'Pedido (cópia).jrxml',
    `<jasperReport xmlns="${NS}" name="p"><detail><band height="40">${sub('Itens (1)')}${sub('CON')}${sub('Itens')}</band></detail></jasperReport>`,
  );
  for (const nome of ['Itens (1)', 'CON', 'Itens']) {
    abrir(documentos, `${nome}.jrxml`, `<jasperReport xmlns="${NS}" name="s"/>`);
  }
  const { arquivos, ausentes, recusados } = arquivosParaEnviar(principal, documentos);
  assert.deepEqual(
    arquivos.map(({ nome }) => nome),
    ['Pedido (cópia)', 'Itens'],
    'o principal com parênteses vai (o servidor aceita)',
  );
  assert.deepEqual(recusados, ['Itens (1).jrxml', 'CON.jrxml']);
  assert.deepEqual(ausentes, []);
});
