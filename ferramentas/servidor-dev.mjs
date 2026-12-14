// Servidor HTTP estático para desenvolver e testar fora do Sankhya (DESENHO.md 1.7).
// Uso: node ferramentas/servidor-dev.mjs [porta]   (padrão 8765; abre em http://localhost:<porta>/)
// Serve a pasta do projeto inteira: "/" é a casca dev.html, "/index/..." o que vai no zip e "/testes/..." as amostras
// e a página de testes no navegador. Só escuta em 127.0.0.1.
// "/index/index.jsp?acao=..." responde com dublês das ações do backend (app/ui/servidor.js), exigindo o cabeçalho
// X-iReportWeb como o JSP real. O dicionário tem umas tabelas fixas e filtra pelo prefixo; a metadados-query devolve
// colunas fixas da TGFCAB e, como o JSP, pede o valor dos $P!{} sem valor digitado nem padrão (sem banco nenhum).
// Compilar responde sem erro e o preview recusa (sem JasperReports aqui).
// "/mge/service.sbr", "/mge/uploadArquivoServlet.mge" e "/dubles/sankhya" são o dublê do Sankhya (card 16,
// dubles-sankhya.mjs).

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { responderDubleDoSankhya } from './dubles-sankhya.mjs';

const PASTA_DO_PROJETO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CASCA = '/ferramentas/dev.html';
const PORTA_PADRAO = 8765;
const ENDERECO = '127.0.0.1';
const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript',
  '.mjs': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.jrxml': 'application/xml',
};

function arquivoDoPedido(url) {
  const caminho = decodeURIComponent(new URL(url, 'http://local').pathname);
  const relativo = normalize(caminho === '/' ? CASCA : caminho).replace(/^[\\/]+/, '');
  const absoluto = resolve(PASTA_DO_PROJETO, relativo);
  return absoluto.startsWith(PASTA_DO_PROJETO + sep) ? absoluto : null;
}

const JSP = '/index/index.jsp';
const DUBLES_DO_BACKEND = {
  sessao: {
    sucesso: true,
    codUsu: 0,
    nome: 'DESENVOLVIMENTO',
    dialeto: 'oracle',
    podeExecutar: false,
  },
  'validar-carga': { sucesso: true, valido: true },
  dicionario: dicionarioDublado,
  'metadados-query': metadadosDublados,
  // Card 15: sem JasperReports aqui. Compilar responde sem erro; o preview, que precisa do banco, recusa.
  compilar: { sucesso: true, erros: [] },
  preview: {
    sucesso: false,
    erro: 'Preview só no Sankhya: o servidor de desenvolvimento não tem o JasperReports.',
  },
};

const TABELAS_DO_DUBLE = [
  { nome: 'TGFCAB', descricao: 'Cabeçalho da Nota' },
  { nome: 'TGFITE', descricao: 'Itens da Nota' },
  { nome: 'TGFPAR', descricao: 'Parceiros' },
  { nome: 'TGFPRO', descricao: 'Produtos' },
];
const COLUNAS_DO_DUBLE = [
  { nome: 'NUNOTA', descricao: 'Nro. Único', tipo: 'I', opcoes: [] },
  { nome: 'DTNEG', descricao: 'Dt. Negociação', tipo: 'D', opcoes: [] },
  { nome: 'CODPARC', descricao: 'Parceiro', tipo: 'I', opcoes: [] },
  { nome: 'TIPMOV', descricao: 'Tipo de Movimento', tipo: 'S', opcoes: [] },
  { nome: 'VLRNOTA', descricao: 'Vlr. Nota', tipo: 'F', opcoes: [] },
];
const CAMPOS_DO_DUBLE = [
  { nome: 'NUNOTA', classe: 'java.math.BigDecimal', tipo: 'NUMBER' },
  { nome: 'DTNEG', classe: 'java.sql.Timestamp', tipo: 'DATE' },
  { nome: 'CODPARC', classe: 'java.math.BigDecimal', tipo: 'NUMBER' },
  { nome: 'TIPMOV', classe: 'java.lang.String', tipo: 'VARCHAR2' },
  { nome: 'VLRNOTA', classe: 'java.lang.Double', tipo: 'FLOAT' },
];
const PARAMETRO_DE_TEXTO = /\$P!\{([^}]*)\}/g;

function dicionarioDublado(url) {
  const prefixo = url.searchParams.get('prefixo') ?? '';
  const tabela = url.searchParams.get('tabela');
  const comPrefixo = (lista) => lista.filter(({ nome }) => nome.startsWith(prefixo));
  if (tabela === null)
    return { sucesso: true, tabelas: comPrefixo(TABELAS_DO_DUBLE), truncado: false };
  const colunas = tabela === 'TGFCAB' ? comPrefixo(COLUNAS_DO_DUBLE) : [];
  return { sucesso: true, colunas, truncado: false };
}

function metadadosDublados(url, corpo) {
  const temValor = (nome) =>
    url.searchParams.has(`valor.${nome}`) || url.searchParams.has(`padrao.${nome}`);
  const precisaDeValor = [
    ...new Set([...corpo.matchAll(PARAMETRO_DE_TEXTO)].map(([, nome]) => nome.trim())),
  ].filter((nome) => !temValor(nome));
  return precisaDeValor.length
    ? { sucesso: true, precisaDeValor }
    : { sucesso: true, campos: CAMPOS_DO_DUBLE };
}

// Mesma ordem do JSP: cabeçalho (403) e ação conhecida (400). Sem sessão nem banco: o dublê responde pela URL e pelo
// corpo (UTF-8).
async function responderAcao(pedido, resposta, url) {
  const duble = DUBLES_DO_BACKEND[url.searchParams.get('acao')];
  const partes = [];
  for await (const parte of pedido) partes.push(parte);
  const [status, corpo] =
    pedido.headers['x-ireportweb'] !== '1'
      ? [403, { sucesso: false, erro: 'Requisição recusada: não veio da tela do iReportWeb.' }]
      : duble
        ? [
            200,
            typeof duble === 'function'
              ? duble(url, Buffer.concat(partes).toString('utf8'))
              : duble,
          ]
        : [400, { sucesso: false, erro: 'Ação desconhecida.' }];
  resposta
    .writeHead(status, {
      'Content-Type': 'application/json;charset=UTF-8',
      'Cache-Control': 'no-store',
    })
    .end(JSON.stringify(corpo));
}

async function responder(pedido, resposta) {
  const url = URL.canParse(pedido.url, 'http://local') ? new URL(pedido.url, 'http://local') : null;
  if (url?.pathname === JSP && url.searchParams.has('acao')) {
    await responderAcao(pedido, resposta, url);
    return;
  }
  if (url && responderDubleDoSankhya(pedido, resposta, url)) return;
  let arquivo;
  try {
    arquivo = arquivoDoPedido(pedido.url);
  } catch {
    // URL com escape inválido (decodeURIComponent lança): o servidor responde 400 e continua de pé.
    resposta.writeHead(400).end();
    return;
  }
  if (!arquivo) {
    resposta.writeHead(403).end();
    return;
  }
  try {
    const conteudo = await readFile(arquivo);
    const tipo = TIPOS[extname(arquivo)] ?? 'application/octet-stream';
    resposta.writeHead(200, { 'Content-Type': tipo, 'Cache-Control': 'no-store' }).end(conteudo);
  } catch (erro) {
    const status = erro.code === 'ENOENT' || erro.code === 'EISDIR' ? 404 : 500;
    resposta.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' }).end(erro.message);
  }
}

// Porta 0 escolhe uma livre; a promessa devolve o servidor já escutando.
export function iniciarServidor(porta = PORTA_PADRAO) {
  const servidor = createServer((pedido, resposta) => void responder(pedido, resposta));
  return new Promise((resolver, rejeitar) => {
    servidor.once('error', rejeitar);
    servidor.listen(porta, ENDERECO, () => resolver(servidor));
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const servidor = await iniciarServidor(Number(process.argv[2] ?? PORTA_PADRAO));
  console.log(
    `iReportWeb em http://localhost:${servidor.address().port}/ (pasta ${PASTA_DO_PROJETO}${sep})`,
  );
}
