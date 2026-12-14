// Leitura e gravação do JRXML sem perda: o Document do DOMParser é o modelo, e a gravação serializa esse mesmo
// Document em UTF-8. DOMParser e XMLSerializer vêm do ambiente (navegador, ou @xmldom/xmldom nos testes).
//
// As mensagens de ErroDeXml e ErroDeAbertura são texto puro e podem conter trechos do arquivo (nome da raiz,
// namespace, codificação, texto do parser): a interface as exibe só por textContent.

import { NS_JASPER } from './dom.js';

const BOM_UTF8 = [0xef, 0xbb, 0xbf];
const BYTES_LIDOS_DA_DECLARACAO = 200;
const CODIFICACAO_PADRAO = 'utf-8';
// Rótulos que o Java lê como ISO-8859-1. No TextDecoder (WHATWG) eles são windows-1252.
const ROTULOS_LATIN1 = new Set([
  'iso-8859-1',
  'iso8859-1',
  'iso88591',
  'iso_8859-1',
  'iso_8859-1:1987',
  'latin1',
  'l1',
  'cp819',
  'ibm819',
  'csisolatin1',
  'iso-ir-100',
]);
const BYTES_POR_BLOCO_LATIN1 = 8192;
const DECLARACAO_DE_SAIDA = '<?xml version="1.0" encoding="UTF-8"?>';
const NO_TEXTO = 3;
const NO_INSTRUCAO = 7;
const ENCODING_DA_DECLARACAO = /^<\?xml[^>]*?\bencoding\s*=\s*["']([A-Za-z0-9._:-]+)["']/;
const LINHA_E_COLUNA = /line\D*?(\d+)\D+?(\d+)/i;
const INICIO_DO_DOCTYPE = '<!DOCTYPE';
// Forma completa aceita, ancorada no início do DOCTYPE: nome, PUBLIC, dois literais e ">" (sem subconjunto interno).
const DOCTYPE_PUBLICO =
  /<!DOCTYPE\s+([^\s>[]+)\s+PUBLIC\s+(?:"([^"]*)"|'([^']*)')\s+(?:"([^"]*)"|'([^']*)')\s*>/y;
const NOME_DA_RAIZ = 'jasperReport';
// Identificadores públicos encontrados no corpus (os DANFE nativos usam a forma sem hífen) e o clássico do iReport.
const PUBLIC_IDS_ACEITOS = [
  '-//JasperReports//DTD Report Design//EN',
  '//JasperReports//DTD Report Design//EN',
  '-//JasperReports//DTD JasperReport//EN',
];
const SYSTEM_ID_ACEITO = 'http://jasperreports.sourceforge.net/dtds/jasperreport.dtd';
// O DOMParser avisa erro com um <parsererror> nesses namespaces (Chrome e Safari: XHTML; Firefox: o próprio). Um
// elemento chamado parsererror sem eles, num JRXML válido, é conteúdo do arquivo.
const NAMESPACES_DO_PARSERERROR = [
  'http://www.w3.org/1999/xhtml',
  'http://www.mozilla.org/newlayout/xml/parsererror.xml',
];
const SECAO_SEM_REFERENCIAS = /(<!\[CDATA\[[\s\S]*?\]\]>|<!--[\s\S]*?-->)/;

export class ErroDeXml extends Error {
  constructor(mensagem, linha, coluna) {
    super(mensagem);
    this.name = 'ErroDeXml';
    this.linha = linha;
    this.coluna = coluna;
  }
}

// Arquivo bem formado, mas que o editor recusa abrir (nada é aberto).
export class ErroDeAbertura extends Error {
  constructor(mensagem) {
    super(mensagem);
    this.name = 'ErroDeAbertura';
  }
}

export function decodificarJrxml(bytes) {
  const conteudo = semBom(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
  const codificacao = codificacaoDaDeclaracao(conteudo);
  if (ROTULOS_LATIN1.has(codificacao)) return decodificarLatin1(conteudo);
  let decodificador;
  try {
    // fatal: byte inválido para a codificação vira erro, e não "�" gravado em silêncio no arquivo.
    decodificador = new TextDecoder(codificacao, { fatal: true });
  } catch {
    throw new ErroDeAbertura(`Codificação "${codificacao}" não suportada.`);
  }
  try {
    return decodificador.decode(conteudo);
  } catch {
    throw new ErroDeAbertura(
      `O conteúdo não está em ${codificacao}, como diz a declaração do arquivo. Corrija o encoding da declaração.`,
    );
  }
}

export function analisarJrxml(texto) {
  const semMarca = texto.replace(/^\uFEFF/, '');
  recusarDoctypeForaDaListaBranca(semMarca);
  const doc = interpretar(semMarca);
  recusarRaizIncompativel(doc);
  return doc;
}

// Índice, no texto, da linha e coluna (a partir de 1) de um ErroDeXml. Coluna além do fim da linha fica no fim dela;
// linha além do fim do texto, no fim do texto.
export function posicaoDaLinhaEColuna(texto, linha, coluna = 1) {
  let inicioDaLinha = 0;
  for (let atual = 1; atual < linha; atual++) {
    const quebra = texto.indexOf('\n', inicioDaLinha);
    if (quebra === -1) return texto.length;
    inicioDaLinha = quebra + 1;
  }
  const quebra = texto.indexOf('\n', inicioDaLinha);
  const fimDaLinha = quebra === -1 ? texto.length : quebra;
  return Math.min(inicioDaLinha + Math.max(coluna, 1) - 1, fimDaLinha);
}

export function finalDeLinhaDe(texto) {
  return texto.includes('\r\n') ? '\r\n' : '\n';
}

// DOCTYPE e comentários anteriores à raiz são mantidos; a declaração original dá lugar à de UTF-8.
export function serializarJrxml(doc, finalDeLinha = '\n') {
  const serializador = new XMLSerializer();
  const nos = [];
  for (const no of Array.from(doc.childNodes)) {
    if (no.nodeType === NO_TEXTO || (no.nodeType === NO_INSTRUCAO && no.target === 'xml')) continue;
    nos.push(serializador.serializeToString(no));
  }
  const texto = escaparRetornosDeCarro([DECLARACAO_DE_SAIDA, ...nos].join('\n') + '\n');
  return finalDeLinha === '\r\n' ? texto.replace(/\n/g, '\r\n') : texto;
}

export function codificarJrxml(doc, finalDeLinha) {
  return new TextEncoder().encode(serializarJrxml(doc, finalDeLinha));
}

function semBom(bytes) {
  const temBom = BOM_UTF8.every((byte, indice) => bytes[indice] === byte);
  return temBom ? bytes.subarray(BOM_UTF8.length) : bytes;
}

function codificacaoDaDeclaracao(bytes) {
  const inicio = String.fromCharCode(...bytes.subarray(0, BYTES_LIDOS_DA_DECLARACAO));
  return ENCODING_DA_DECLARACAO.exec(inicio)?.[1].toLowerCase() ?? CODIFICACAO_PADRAO;
}

// Cada byte é o código do caractere (0x80-0x9F incluídos), como o Java faz com ISO-8859-1.
function decodificarLatin1(bytes) {
  let texto = '';
  for (let inicio = 0; inicio < bytes.length; inicio += BYTES_POR_BLOCO_LATIN1) {
    texto += String.fromCharCode(...bytes.subarray(inicio, inicio + BYTES_POR_BLOCO_LATIN1));
  }
  return texto;
}

// O parser troca CR literal por \n, então \r no DOM só vem de referência (&#13;). O XMLSerializer escreve esse \r cru
// em texto, e o próximo parse o perderia: volta a ser &#13;. CDATA e comentário não aceitam referência e nunca têm \r
// vindo do parser (o editor normaliza o que cria, ver dom.definirTextoCdata).
function escaparRetornosDeCarro(texto) {
  return texto
    .split(SECAO_SEM_REFERENCIAS)
    .map((parte, indice) => (indice % 2 === 1 ? parte : parte.replaceAll('\r', '&#13;')))
    .join('');
}

// Lista branca: só o DOCTYPE da DTD do JasperReports, sem subconjunto interno. Assim nenhuma entidade é declarada.
// No navegador isso não é XXE (o DOMParser não carrega DTD externa); a regra existe para o arquivo que vai ao servidor,
// que repete a checagem (DESENHO.md, card 6).
function recusarDoctypeForaDaListaBranca(texto) {
  const inicio = posicaoDoDoctypeNoProlog(texto);
  if (inicio === null) return;
  DOCTYPE_PUBLICO.lastIndex = inicio;
  const partes = DOCTYPE_PUBLICO.exec(texto);
  const nome = partes?.[1];
  const publicId = partes?.[2] ?? partes?.[3];
  const systemId = partes?.[4] ?? partes?.[5];
  const aceito =
    nome === NOME_DA_RAIZ && PUBLIC_IDS_ACEITOS.includes(publicId) && systemId === SYSTEM_ID_ACEITO;
  if (!aceito) {
    throw new ErroDeAbertura(
      `DOCTYPE não aceito. Só vale o da DTD do JasperReports (PUBLIC "${PUBLIC_IDS_ACEITOS[0]}" "${SYSTEM_ID_ACEITO}"), sem subconjunto interno.`,
    );
  }
}

// Percorre o prólogo (declaração, instruções, comentários) até o DOCTYPE; null se chegar à raiz sem encontrá-lo.
function posicaoDoDoctypeNoProlog(texto) {
  let posicao = 0;
  for (;;) {
    while (/\s/.test(texto[posicao] ?? '')) posicao++;
    if (texto.startsWith('<?', posicao)) posicao = depoisDe(texto, '?>', posicao + 2);
    else if (texto.startsWith('<!--', posicao)) posicao = depoisDe(texto, '-->', posicao + 4);
    else return texto.startsWith(INICIO_DO_DOCTYPE, posicao) ? posicao : null;
  }
}

function depoisDe(texto, terminador, posicao) {
  const fim = texto.indexOf(terminador, posicao);
  return fim === -1 ? texto.length : fim + terminador.length;
}

function interpretar(texto) {
  let doc;
  try {
    doc = new DOMParser().parseFromString(texto, 'application/xml');
  } catch (falha) {
    throw erroDeXml(falha.message);
  }
  const erro = erroDoParser(doc);
  // No Chrome, o detalhe fica no <div>, entre títulos fixos ("This page contains the following errors" etc.).
  if (erro) throw erroDeXml((erro.getElementsByTagName('div')[0] ?? erro).textContent);
  if (!doc.documentElement) throw erroDeXml('Documento sem elemento raiz.');
  return doc;
}

function erroDoParser(doc) {
  for (const namespace of NAMESPACES_DO_PARSERERROR) {
    const erro = doc.getElementsByTagNameNS(namespace, 'parsererror')[0];
    if (erro) return erro;
  }
  return null;
}

function erroDeXml(mensagem) {
  const [, linha, coluna] = LINHA_E_COLUNA.exec(mensagem) ?? [];
  return new ErroDeXml(
    `XML inválido: ${mensagem.trim()}`,
    linha ? Number(linha) : null,
    coluna ? Number(coluna) : null,
  );
}

function recusarRaizIncompativel(doc) {
  const raiz = doc.documentElement;
  const namespace = raiz.namespaceURI || null;
  if (raiz.localName !== NOME_DA_RAIZ) {
    throw new ErroDeAbertura(
      `O arquivo não é um JRXML: a raiz é <${raiz.nodeName}>, e não <jasperReport>.`,
    );
  }
  if (namespace === NS_JASPER || (namespace === null && doc.doctype)) return;
  if (namespace === null) {
    throw new ErroDeAbertura(
      'Formato JRXML 7 (JasperReports 7 ou superior) não é aceito. No Jaspersoft Studio, exporte como JRXML 6 ou inferior.',
    );
  }
  throw new ErroDeAbertura(`Namespace desconhecido na raiz: ${namespace}.`);
}
