// Ações do index.jsp (DESENHO.md 1.6). Toda chamada leva o cabeçalho X-iReportWeb, sem o qual o servidor responde 403
// (proteção contra CSRF: outro site não consegue mandá-lo sem CORS). As mensagens de erro vêm do servidor e podem
// conter trechos do arquivo ou da query: a interface as exibe só por textContent.
//
// Respostas (JSON, sempre com `sucesso`):
//   sessao()                      → {codUsu, nome, dialeto: 'oracle'|'sqlserver', podeExecutar}
//   validarCarga(nome, bytes)     → {valido, erros?: [{linha, coluna, mensagem}]}   (linha e coluna podem ser null)
//   dicionario({prefixo})         → {tabelas: [{nome, descricao}], truncado}
//   dicionario({tabela, prefixo}) → {colunas: [{nome, descricao, tipo, opcoes: [{valor, rotulo}]}], truncado}
//     (até 200 itens; prefixo filtra pelo início do nome da tabela ou do campo)
//   metadadosDaQuery({sql, padroes, valores})
//                                 → {campos: [{nome, classe, tipo}]} ou {precisaDeValor: [nome]}
//     padroes: {PARAMETRO: defaultValueExpression}; valores: {PARAMETRO: texto digitado para $P!{}}
//     No SQL Server a ação está desligada no servidor (ErroDoServidor pedindo os campos à mão).
//   compilar(arquivos)            → {erros: [ErroDoRelatorio]}   (vazio: compilou)
//   preview(arquivos, valores)    → {pdf: Blob, paginas} ou {erros: [ErroDoRelatorio]}
//     arquivos: [{nome (sem .jrxml), bytes}], o principal primeiro; valores: {PARAMETRO: texto digitado}.
//     ErroDoRelatorio: {arquivo, mensagem, linha, coluna (no XML, erro de carga), expressao, linhaDaExpressao,
//     colunaDaExpressao, nome (campo/parâmetro/variável)}. Recusa de SQL, prazo e limite de páginas: ErroDoServidor
//     com HTTP 200; sem permissão 403; preview do mesmo usuário em andamento 409; servidor sem vaga 503.
//
// Erros (ErroDoServidor, com status):
// - resposta que não é JSON com HTTP 2xx/3xx ou depois de redirecionamento é a página de login do Sankhya (o filtro de
//   login do *.jsp responde 302 antes do JSP rodar): vira sessão ausente, com status 401, como o 401 do próprio JSP;
// - sem resposta no prazo: status null e mensagem própria (AbortSignal.timeout, que corta também a leitura). O prazo é
//   TEMPO_LIMITE_MS; compilar e preview esperam mais, porque o servidor pode levar 30 s + 10 s de cancelamento + 10 s
//   do Thread.stop antes de responder.

const URL_DO_JSP = new URL('../../index.jsp', import.meta.url);
const CABECALHO_CSRF = 'X-iReportWeb';
const TAMANHO_DO_TRECHO_DE_ERRO = 200;
const TEMPO_LIMITE_MS = 30000;
const HTTP_NAO_AUTENTICADO = 401;
const HTTP_PRIMEIRO_ERRO = 400;
const MENSAGEM_DE_LOGIN =
  'Sessão do Sankhya expirada ou ausente: o servidor devolveu a página de login em vez da resposta.';
const PRAZO_DA_EXECUCAO_MS = 60000;
const TIPO_PDF = 'application/pdf';
const CABECALHO_DE_PAGINAS = 'X-iReportWeb-Paginas';
const mensagemDeTempo = (prazoMs) => `O servidor não respondeu em ${prazoMs / 1000} s.`;

export class ErroDoServidor extends Error {
  constructor(mensagem, status) {
    super(mensagem);
    this.name = 'ErroDoServidor';
    this.status = status;
  }
}

export const sessao = () => chamar('sessao');

export const validarCarga = (nome, bytes) => chamar('validar-carga', { nome }, bytes);

export const dicionario = ({ prefixo = '', tabela }) =>
  chamar('dicionario', tabela !== undefined ? { tabela, prefixo } : { prefixo });

// Corpo de compilar e preview: "<nome>\n<tamanho em bytes>\n<bytes>" por arquivo, o principal primeiro.
export function empacotarArquivos(arquivos) {
  const codificador = new TextEncoder();
  const partes = arquivos.flatMap(({ nome, bytes }) => [
    codificador.encode(`${nome}\n${bytes.length}\n`),
    bytes,
  ]);
  const corpo = new Uint8Array(partes.reduce((total, parte) => total + parte.length, 0));
  let posicao = 0;
  for (const parte of partes) {
    corpo.set(parte, posicao);
    posicao += parte.length;
  }
  return corpo;
}

export const compilar = (arquivos) =>
  chamar('compilar', { nome: arquivos[0].nome }, empacotarArquivos(arquivos), PRAZO_DA_EXECUCAO_MS);

export function preview(arquivos, valores = {}) {
  const parametros = { nome: arquivos[0].nome };
  for (const [nome, texto] of Object.entries(valores)) parametros[`param.${nome}`] = texto;
  return chamar('preview', parametros, empacotarArquivos(arquivos), PRAZO_DA_EXECUCAO_MS);
}

export function metadadosDaQuery({ sql, padroes = {}, valores = {} }) {
  const parametros = {};
  for (const [nome, expressao] of Object.entries(padroes)) parametros[`padrao.${nome}`] = expressao;
  for (const [nome, texto] of Object.entries(valores)) parametros[`valor.${nome}`] = texto;
  return chamar('metadados-query', parametros, new TextEncoder().encode(sql));
}

// Com corpo, POST em text/plain (o JSP lê os bytes como estão; os demais parâmetros vão na URL).
async function chamar(acao, parametros = {}, corpo, prazoMs = TEMPO_LIMITE_MS) {
  const url = new URL(URL_DO_JSP);
  url.search = new URLSearchParams({ acao, ...parametros }).toString();
  const opcoes = {
    cache: 'no-store',
    credentials: 'same-origin',
    headers: { [CABECALHO_CSRF]: '1' },
    signal: AbortSignal.timeout(prazoMs),
  };
  if (corpo !== undefined) {
    opcoes.method = 'POST';
    opcoes.headers['Content-Type'] = 'text/plain;charset=UTF-8';
    opcoes.body = corpo;
  }
  const { resposta, json } = await buscarJson(url, opcoes, prazoMs);
  if (!json.sucesso)
    throw new ErroDoServidor(json.erro ?? `Erro HTTP ${resposta.status}.`, resposta.status);
  return json;
}

async function buscarJson(url, opcoes, prazoMs) {
  try {
    const resposta = await fetch(url, opcoes);
    return { resposta, json: await (ehPdf(resposta) ? lerPdf(resposta) : lerJson(resposta)) };
  } catch (erro) {
    if (erro?.name === 'TimeoutError') throw new ErroDoServidor(mensagemDeTempo(prazoMs), null);
    throw erro;
  }
}

const ehPdf = (resposta) =>
  resposta.ok && (resposta.headers.get('Content-Type') ?? '').startsWith(TIPO_PDF);

async function lerPdf(resposta) {
  return {
    sucesso: true,
    pdf: await resposta.blob(),
    paginas: Number(resposta.headers.get(CABECALHO_DE_PAGINAS)) || null,
  };
}

// Resposta que não é JSON: com 2xx/3xx ou redirecionada é a página de login (sessão ausente); com erro HTTP (página
// de erro do WildFly, proxy), erro com o status e um trecho.
async function lerJson(resposta) {
  const texto = await resposta.text();
  try {
    return JSON.parse(texto);
  } catch {
    if (resposta.redirected || resposta.status < HTTP_PRIMEIRO_ERRO) {
      throw new ErroDoServidor(MENSAGEM_DE_LOGIN, HTTP_NAO_AUTENTICADO);
    }
    const trecho = texto
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, TAMANHO_DO_TRECHO_DE_ERRO);
    throw new ErroDoServidor(
      `Resposta inesperada do servidor (HTTP ${resposta.status})${trecho ? `: ${trecho}` : '.'}`,
      resposta.status,
    );
  }
}
