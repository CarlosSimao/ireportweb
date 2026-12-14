// Dublê do Sankhya para o servidor-dev (card 16): o que o app/ui/sankhya-servico.js chama, com o formato visto na sonda
// do Sankhya local (DESENHO.md, registro do card 16).
// - POST /mge/service.sbr?serviceName=CRUDServiceProvider.loadRecords | VisualizadorRelatorios.getReportFiles
//   (outputType=json): status "1" com responseBody, "3" sem login, "0" com statusMessage;
// - /mge/uploadArquivoServlet.mge?acao=carregar&nurfe=N e POST multipart ?acao=salvar (campo "conteudo"): página do
//   popup com window.close() no sucesso ou <span class="uploadArquivo-error"> no erro; sem login, nenhum dos dois.
// - Controle para os testes: POST /dubles/sankhya?acao=reiniciar | sessao&valor=0|1 | permissao&valor=0|1 |
//   alterar&nurfe=N&nome=X (alteração feita "por outra pessoa") | ocultar&nurfe=N (some da lista, como sem acesso) |
//   desviar&valor=0|1 (o próximo salvar confirma sem gravar) |
//   segurar&valor=1|0 (o getReportFiles espera até soltar; 0 solta os que esperam) | segurados (GET: {n} esperando) |
//   arquivo&nurfe=N&nome=X (bytes guardados, GET).
// Diferença conhecida: o ERP reescreve o JRXML na leitura (JRXmlWriter); o dublê devolve os bytes como guardou. Como no
// servlet real, o nome do arquivo no multipart é lido como ISO-8859-1 (nome acentuado em UTF-8 chega trocado).

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PASTA_DAS_AMOSTRAS = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  'testes',
  'amostras',
);
const POR_PAGINA = 50;
const LARGURA_DO_BASE64 = 76;
const RELATORIOS_DE_ENCHIMENTO = 60;
const EXTENSOES_ACEITAS = /\.(jrxml|zpl)$/;
const LATIN1 = Buffer.from(
  '<?xml version="1.0" encoding="ISO-8859-1"?>\n<!-- coment\xe1rio -->\n' +
    '<jasperReport xmlns="http://jasperreports.sourceforge.net/jasperreports" name="latin1" pageWidth="595" ' +
    'pageHeight="842" columnWidth="555" leftMargin="20" rightMargin="20" topMargin="20" bottomMargin="20">\n' +
    '\t<title>\n\t\t<band height="20">\n\t\t\t<staticText>\n\t\t\t\t<reportElement x="0" y="0" width="200" height="20"/>\n' +
    '\t\t\t\t<text><![CDATA[Cora\xe7\xe3o, p\xe3o e a\xe7\xe3o]]></text>\n\t\t\t</staticText>\n\t\t</band>\n\t</title>\n' +
    '</jasperReport>\n',
  'latin1',
);

function amostra(nome) {
  return readFileSync(join(PASTA_DAS_AMOSTRAS, nome));
}

function estadoInicial() {
  const relatorios = new Map();
  const relatorio = (nurfe, descricao, arquivos) =>
    relatorios.set(nurfe, {
      nurfe,
      descricao,
      dhalter: new Date(Date.UTC(2026, 11, 1, 12, 0, 0)),
      usuario: 'SUP',
      arquivos: arquivos.map(([nome, bytes], indice) => ({ sequencia: indice + 1, nome, bytes })),
    });
  relatorio(900, 'IRW Pedido de Venda (dev)', [
    ['Itens.jrxml', amostra('Itens.jrxml')],
    ['pedido_venda.jrxml', amostra('pedido_venda.jrxml')],
  ]);
  relatorio(901, 'IRW Latin-1 (dev)', [['latin1.jrxml', LATIN1]]);
  relatorio(902, 'IRW <img src=x onerror=alert(16)> (dev)', [['xss.jrxml', amostra('xss.jrxml')]]);
  for (let indice = 1; indice <= RELATORIOS_DE_ENCHIMENTO; indice++) {
    relatorio(1000 + indice, `Exemplo ${String(indice).padStart(2, '0')}`, []);
  }
  return {
    relatorios,
    logado: true,
    permitido: true,
    nurfeCarregado: null,
    ocultos: new Set(),
    desviar: false,
    segurando: false,
    esperando: [],
  };
}

let estado = estadoInicial();

const dois = (numero) => String(numero).padStart(2, '0');
const formatoDaLista = (data) =>
  `${dois(data.getUTCDate())}/${dois(data.getUTCMonth() + 1)}/${data.getUTCFullYear()} ` +
  `${dois(data.getUTCHours())}:${dois(data.getUTCMinutes())}:${dois(data.getUTCSeconds())}`;
const formatoDoGetReportFiles = (data) => `${data.toISOString().slice(0, 19).replace('T', ' ')}.0`;

function base64ComQuebras(bytes) {
  return (
    Buffer.from(bytes)
      .toString('base64')
      .match(new RegExp(`.{1,${LARGURA_DO_BASE64}}`, 'g'))
      ?.join('\n') ?? ''
  );
}

function tocar(relatorio) {
  relatorio.dhalter = new Date(relatorio.dhalter.getTime() + 1000);
}

// Critério do pedidoDaLista ([texto, número?]) ou do pedidoDoRelatorio ("... this.NURFE = ?", [número]).
function filtroDaLista(dataSet) {
  const expressao = dataSet.criteria?.expression?.$ ?? '';
  const parametros = [].concat(dataSet.criteria?.parameter ?? []).map((parametro) => parametro.$);
  if (/AND this\.NURFE = \?$/.test(expressao)) {
    const numero = Number(parametros[0]);
    return (relatorio) => relatorio.nurfe === numero;
  }
  const [texto, numero] = parametros;
  // %texto% com ESCAPE '\': tira as pontas e o escape de \, % e _.
  const procurado = (texto ?? '%%')
    .slice(1, -1)
    .replace(/\\([\\%_])/g, (_, caractere) => caractere)
    .toUpperCase();
  return (relatorio) =>
    relatorio.descricao.toUpperCase().includes(procurado) ||
    (numero !== undefined && relatorio.nurfe === Number(numero));
}

function lista(corpo) {
  const dataSet = corpo.requestBody?.dataSet ?? {};
  const encontrados = [...estado.relatorios.values()]
    .filter((relatorio) => !estado.ocultos.has(relatorio.nurfe))
    .filter(filtroDaLista(dataSet))
    .sort((a, b) => a.descricao.localeCompare(b.descricao));
  const pagina = Number(dataSet.offsetPage ?? 0);
  const fatia = encontrados.slice(pagina * POR_PAGINA, (pagina + 1) * POR_PAGINA);
  const entidades = fatia.map((relatorio) => ({
    f0: { $: String(relatorio.nurfe) },
    f1: { $: relatorio.descricao },
    f2: { $: formatoDaLista(relatorio.dhalter) },
    f3: { $: relatorio.usuario },
  }));
  return {
    entities: {
      total: String(fatia.length),
      hasMoreResult: String(encontrados.length > (pagina + 1) * POR_PAGINA),
      offsetPage: String(pagina),
      entity: entidades.length === 1 ? entidades[0] : entidades,
    },
  };
}

async function arquivosDoRelatorio(corpo) {
  if (estado.segurando) await new Promise((soltar) => estado.esperando.push(soltar));
  const nurfe = Number(corpo.requestBody?.relatorio?.nuRfe);
  const relatorio = estado.relatorios.get(nurfe);
  if (!relatorio) return { erro: `Relatório não existe: PK[${nurfe}]` };
  const arquivos = relatorio.arquivos.map(({ nome, sequencia, bytes }) => ({
    nome,
    sequencia: String(sequencia),
    $: base64ComQuebras(bytes),
  }));
  return {
    files: {
      dhalter: formatoDoGetReportFiles(relatorio.dhalter),
      ...(arquivos.length ? { file: arquivos.length === 1 ? arquivos[0] : arquivos } : {}),
    },
  };
}

const SERVICOS = {
  'CRUDServiceProvider.loadRecords': lista,
  'VisualizadorRelatorios.getReportFiles': arquivosDoRelatorio,
};

async function lerCorpo(pedido) {
  const partes = [];
  for await (const parte of pedido) partes.push(parte);
  return Buffer.concat(partes);
}

function enviarJson(resposta, corpo) {
  resposta
    .writeHead(200, {
      'Content-Type': 'application/json;charset=UTF-8',
      'Cache-Control': 'no-store',
    })
    .end(JSON.stringify(corpo));
}

async function responderServico(pedido, resposta, url) {
  const servico = url.searchParams.get('serviceName');
  const corpo = JSON.parse((await lerCorpo(pedido)).toString('utf8') || '{}');
  if (!estado.logado) {
    enviarJson(resposta, { serviceName: servico, status: '3', statusMessage: 'Não autorizado.' });
    return;
  }
  const resultado = (await SERVICOS[servico]?.(corpo)) ?? {
    erro: `Serviço ${servico} não existe no dublê.`,
  };
  enviarJson(
    resposta,
    resultado.erro
      ? { serviceName: servico, status: '0', statusMessage: resultado.erro }
      : { serviceName: servico, status: '1', responseBody: resultado },
  );
}

function paginaDoPopup(resposta, { fechar = false, erro = null } = {}) {
  const corpo =
    '<html><head><script type="text/javascript">function onLoadHandler() {' +
    (fechar ? ' var toEval = ""; window.close();' : '') +
    ' }</script></head><body><form action="uploadArquivoServlet.mge?acao=salvar">' +
    (erro === null ? '' : `<span class="uploadArquivo-error">${erro}</span>`) +
    '</form></body></html>';
  resposta
    .writeHead(200, { 'Content-Type': 'text/html;charset=ISO-8859-1', 'Cache-Control': 'no-store' })
    .end(Buffer.from(corpo, 'latin1'));
}

async function salvarArquivo(pedido) {
  const corpo = await lerCorpo(pedido);
  const formulario = await new Response(corpo, {
    headers: { 'Content-Type': pedido.headers['content-type'] ?? '' },
  }).formData();
  const arquivo = formulario.get('conteudo');
  if (!arquivo?.size) return 'Arquivo vazio ou não informado.';
  const nome = Buffer.from(arquivo.name, 'utf8').toString('latin1');
  if (!EXTENSOES_ACEITAS.test(nome)) return 'Somente arquivos no formato ".jrxml" são aceitos.';
  const relatorio = estado.relatorios.get(Number(estado.nurfeCarregado));
  if (!relatorio) return `Relatório não existe: PK[${estado.nurfeCarregado}]`;
  if (estado.desviar) {
    estado.desviar = false;
    return null;
  }
  const sequencia = Math.max(0, ...relatorio.arquivos.map((item) => item.sequencia)) + 1;
  relatorio.arquivos = relatorio.arquivos.filter((item) => item.nome !== nome);
  relatorio.arquivos.push({
    sequencia,
    nome,
    bytes: Buffer.from(await arquivo.arrayBuffer()),
  });
  tocar(relatorio);
  return null;
}

async function responderEnvio(pedido, resposta, url) {
  const acao = url.searchParams.get('acao');
  if (!estado.logado) {
    await lerCorpo(pedido);
    paginaDoPopup(resposta);
    return;
  }
  if (!estado.permitido) {
    await lerCorpo(pedido);
    paginaDoPopup(resposta, { erro: 'Usuário sem acesso à tela Relatórios Formatados.' });
    return;
  }
  if (acao === 'carregar') {
    estado.nurfeCarregado = url.searchParams.get('nurfe');
    paginaDoPopup(resposta);
    return;
  }
  const erro = await salvarArquivo(pedido);
  paginaDoPopup(resposta, erro ? { erro } : { fechar: true });
}

async function responderControle(pedido, resposta, url) {
  await lerCorpo(pedido);
  const parametro = (nome) => url.searchParams.get(nome);
  const relatorio = estado.relatorios.get(Number(parametro('nurfe')));
  const arquivo = relatorio?.arquivos.find((item) => item.nome === parametro('nome'));
  switch (parametro('acao')) {
    case 'reiniciar':
      estado.esperando.splice(0).forEach((soltar) => soltar());
      estado = estadoInicial();
      break;
    case 'sessao':
      estado.logado = parametro('valor') === '1';
      break;
    case 'permissao':
      estado.permitido = parametro('valor') === '1';
      break;
    case 'ocultar':
      estado.ocultos.add(Number(parametro('nurfe')));
      break;
    case 'segurar':
      estado.segurando = parametro('valor') === '1';
      if (!estado.segurando) estado.esperando.splice(0).forEach((soltar) => soltar());
      break;
    case 'segurados':
      resposta
        .writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
        .end(JSON.stringify({ n: estado.esperando.length }));
      return;
    case 'desviar':
      estado.desviar = parametro('valor') === '1';
      break;
    case 'alterar':
      if (!arquivo) break;
      arquivo.bytes = Buffer.concat([
        arquivo.bytes,
        Buffer.from('<!-- alterado por outra pessoa -->\n'),
      ]);
      tocar(relatorio);
      break;
    case 'arquivo':
      resposta
        .writeHead(arquivo ? 200 : 404, {
          'Content-Type': 'application/octet-stream',
          'Cache-Control': 'no-store',
        })
        .end(arquivo?.bytes ?? '');
      return;
    default:
      resposta.writeHead(400).end();
      return;
  }
  resposta.writeHead(204).end();
}

const ROTAS = {
  '/mge/service.sbr': responderServico,
  '/mge/uploadArquivoServlet.mge': responderEnvio,
  '/dubles/sankhya': responderControle,
};

// true quando o pedido é do dublê (e já foi respondido).
export function responderDubleDoSankhya(pedido, resposta, url) {
  const rota = ROTAS[url.pathname];
  if (!rota) return false;
  rota(pedido, resposta, url).catch((erro) => {
    if (!resposta.headersSent) resposta.writeHead(500, { 'Content-Type': 'text/plain' });
    resposta.end(String(erro?.message ?? erro));
  });
  return true;
}
