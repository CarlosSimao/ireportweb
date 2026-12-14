// Avisos de compatibilidade (card 11; DESENHO.md 1.5, 2.2 e 2.5).
//
// - Regras do cliente (compatibilidade.js) sobre o documento atual: com espera de 300 ms depois de cada mudança e na
//   hora quando o documento atual troca (abrir, ativar, fechar), para não mostrar a contagem do anterior.
// - Contagem "✖ erros ⚠ avisos" no começo da barra de status; o clique abre a gaveta de avisos. Para o leitor de
//   tela, a contagem vai em palavras ("2 erros, 1 aviso") no rótulo do botão e numa região viva à parte, que só muda
//   quando a contagem muda (depois da espera das regras, e não a cada tecla).
// - Gaveta: severidade, regra, mensagem e elemento de cada ocorrência; o clique seleciona o elemento (ou, para erro
//   com linha, põe o cursor nela na aba XML). Lista também o resultado da validar-carga e as conversões da abertura
//   que ainda valem (documento.conversoes com o nó no documento, card 3).
// - Faixa acima do canvas com as conversões aplicadas na abertura: ver (abre a gaveta) e desfazer (só enquanto não
//   houve outra edição; o ajuste é o primeiro passo do histórico).
// - "Validar no servidor" (validar-carga) sob demanda, sem bloquear a edição: aplica antes a pendência da aba XML,
//   tem uma chamada por documento de cada vez (botão desabilitado e a mesma promessa para quem pedir junto) e descarta
//   a resposta se o documento mudou durante a chamada; o resultado fica desatualizado quando o documento muda depois.
// - registrarDoServidor(documento, {origem: 'compilar'|'preview', erros, desatualizado}) (card 15): o resultado de compilar ou do
//   preview ocupa o lugar do da validar-carga na gaveta, com a mesma regra de desatualizado; cada erro traz o nó (o
//   clique seleciona o elemento) ou a linha do XML. A gaveta abre com erro e sempre no compilar.
// - conferirAntesDeEnviar(documento) → Promise<boolean>, que sempre resolve: regras do cliente e validar-carga (ou o
//   resultado sem erro de validar-carga, compilar ou preview que ainda vale, sem nova chamada); erro em qualquer uma, servidor inacessível ou falha inesperada recusam o envio ao Sankhya (card 16). Baixar não passa por aqui: só pede confirmação (arquivo.js).
//
// Mensagens, nomes e expressões vêm do arquivo ou do servidor: entram só por textContent (DESENHO.md 1.2).

import { verificarCompatibilidade } from '../nucleo/compatibilidade.js';
import { ehElemento, estaNoDocumento } from '../nucleo/dom.js';
import { reportElementDe } from '../nucleo/relatorio.js';
import { codificarJrxml } from '../nucleo/xml.js';
import { aplicarPendencias } from './arquivo.js';
import { botao, elemento } from './layout.js';
import { ehElementoGrafico } from './selecao.js';
import { ErroDoServidor, validarCarga } from './servidor.js';

const ESPERA_DAS_REGRAS_MS = 300;
const MUDANCAS = ['editar', 'desfazer', 'refazer'];
const NO_ELEMENTO = 1;
const HTTP_NAO_AUTENTICADO = 401;
const HTTP_PROIBIDO = 403;
const HTTP_NAO_ENCONTRADO = 404;
const SIMBOLO = { erro: '✖', aviso: '⚠', ajuste: 'ℹ' };
const PALAVRAS = {
  erro: ['erro', 'erros'],
  aviso: ['aviso', 'avisos'],
  ajuste: ['ajuste', 'ajustes'],
};
const ORDEM_DA_SEVERIDADE = ['erro', 'aviso', 'ajuste'];
const REGRA_DO_SERVIDOR = 'validar-carga';
const MENSAGEM_SEM_SERVIDOR =
  'Servidor do iReportWeb indisponível (modo de desenvolvimento ou fora do Sankhya): a validação completa só ' +
  'roda no Sankhya. O resto do editor segue funcionando.';
const MENSAGEM_SEM_SESSAO =
  'Sessão do Sankhya expirada ou ausente (HTTP 401): entre de novo no Sankhya para validar no servidor.';
const MENSAGEM_DESCARTADA =
  'O documento mudou durante a validação: a resposta do servidor foi descartada. Valide de novo.';
// Situação do resultado do servidor na gaveta, por origem: sem erro e com N erros.
const CONCLUSOES = {
  [REGRA_DO_SERVIDOR]: ['Servidor: o JR 4.0.0 carregou o arquivo sem erro.', 'erro(s) ao carregar'],
  compilar: ['Servidor: compilou sem erro.', 'erro(s) ao compilar'],
  preview: ['Servidor: preview gerado.', 'erro(s) no preview'],
};
const MENSAGEM_DE_FALHA_INESPERADA = 'Envio ao Sankhya recusado: falha inesperada na conferência';
const MENSAGEM_SEM_PERMISSAO =
  'O servidor recusou a validação (HTTP 403): a chamada não veio da tela do iReportWeb.';

function mensagemDaFalhaDoServidor(erro) {
  if (!(erro instanceof ErroDoServidor)) return MENSAGEM_SEM_SERVIDOR;
  if (erro.status === HTTP_NAO_AUTENTICADO) return MENSAGEM_SEM_SESSAO;
  if (erro.status === HTTP_PROIBIDO) return MENSAGEM_SEM_PERMISSAO;
  if (erro.status === HTTP_NAO_ENCONTRADO) return MENSAGEM_SEM_SERVIDOR;
  return `Falha na validação no servidor: ${erro.message}`;
}

// Nó que o designer sabe selecionar: elemento gráfico, banda, filho da raiz (campo, parâmetro, estilo...) ou a raiz.
// Comentário ou atributo apontam para o elemento em que estão.
function noSelecionavel(no) {
  let atual = no;
  while (atual && atual.nodeType !== NO_ELEMENTO) atual = atual.parentNode;
  const raiz = atual?.ownerDocument.documentElement;
  while (
    atual &&
    atual !== raiz &&
    atual.parentNode !== raiz &&
    !ehElementoGrafico(atual) &&
    !ehElemento(atual, 'band')
  ) {
    atual = atual.parentNode;
  }
  return atual ?? null;
}

// O elemento que o clique seleciona (o textField, e não o reportElement ou a font dele).
function descreverNo(no) {
  if (no?.nodeType !== NO_ELEMENTO) return '';
  if (ehElemento(no, 'band')) return `band (${no.parentNode.localName})`;
  const nome = no.getAttribute('name') ?? reportElementDe(no)?.getAttribute('key');
  return nome ? `${no.localName} ${nome}` : no.localName;
}

// "1 erro", "2 avisos".
function emPalavras(quantidade, severidade) {
  const [singular, plural] = PALAVRAS[severidade];
  return `${quantidade} ${quantidade === 1 ? singular : plural}`;
}

const comPosicao = ({ linha, coluna, mensagem }) =>
  linha ? `Linha ${linha}, coluna ${coluna ?? '?'}: ${mensagem}` : mensagem;

function criarElementos() {
  const textoDaContagem = elemento('span', { atributos: { 'aria-hidden': 'true' } });
  const contagem = elemento(
    'button',
    {
      classe: 'status-avisos',
      atributos: { type: 'button', 'aria-expanded': 'false', 'aria-controls': 'gaveta-avisos' },
    },
    [textoDaContagem],
  );
  const anuncio = elemento('span', { classe: 'so-leitor', atributos: { role: 'status' } });
  const situacao = elemento('span', { classe: 'gaveta-situacao', atributos: { role: 'status' } });
  const validar = botao({
    rotulo: 'Validar no servidor',
    titulo: 'Carregar o arquivo com o JasperReports 4.0.0 do servidor (validar-carga)',
  });
  const fechar = botao({ icone: '×', titulo: 'Fechar a lista de avisos' });
  const lista = elemento('ul', { classe: 'gaveta-lista' });
  const vazia = elemento('p', { classe: 'vazio', texto: 'Nenhum aviso.' });
  const gaveta = elemento(
    'section',
    { classe: 'gaveta-avisos', atributos: { id: 'gaveta-avisos', 'aria-label': 'Avisos' } },
    [
      elemento('div', { classe: 'gaveta-barra' }, [
        elemento('h2', { classe: 'gaveta-titulo', texto: 'Avisos' }),
        validar,
        situacao,
        elemento('span', { classe: 'espaco' }),
        fechar,
      ]),
      lista,
      vazia,
    ],
  );
  gaveta.hidden = true;
  const textoDaFaixa = elemento('span', { classe: 'faixa-texto' });
  const ver = botao({ rotulo: 'ver', titulo: 'Ver os ajustes na lista de avisos' });
  const desfazer = botao({ rotulo: 'desfazer', titulo: 'Desfazer os ajustes da abertura' });
  const dispensar = botao({ icone: '×', titulo: 'Dispensar' });
  const faixa = elemento(
    'div',
    {
      classe: 'faixa-conversoes',
      atributos: { role: 'region', 'aria-label': 'Ajustes da abertura' },
    },
    [textoDaFaixa, ver, desfazer, dispensar],
  );
  faixa.hidden = true;
  return {
    contagem,
    textoDaContagem,
    anuncio,
    gaveta,
    situacao,
    validar,
    fechar,
    lista,
    vazia,
    faixa,
    textoDaFaixa,
    ver,
    desfazer,
    dispensar,
  };
}

// Ocorrências do documento: regras do cliente, resultado da validar-carga e conversões da abertura.
function ocorrenciasDe(estado, documento) {
  if (!documento) return [];
  if (documento.malformado) {
    const { erro } = documento.malformado;
    const { linha, coluna } = erro;
    return [{ severidade: 'erro', regra: 'xml', mensagem: erro.message, linha, coluna }];
  }
  const doServidor = estado.servidor.get(documento.id);
  const servidor =
    doServidor?.erros && !doServidor.desatualizado
      ? doServidor.erros.map((erro) => ({
          ...erro,
          severidade: 'erro',
          regra: doServidor.origem ?? REGRA_DO_SERVIDOR,
        }))
      : [];
  const conversoes = conversoesQueValem(documento).map(({ no, mensagem }) => ({
    no,
    mensagem,
    severidade: 'ajuste',
    regra: 'conversão',
  }));
  return [...estado.doCliente, ...servidor, ...conversoes].sort(
    (a, b) => ORDEM_DA_SEVERIDADE.indexOf(a.severidade) - ORDEM_DA_SEVERIDADE.indexOf(b.severidade),
  );
}

const conversoesQueValem = (documento) =>
  documento.conversoes.filter(({ no }) => estaNoDocumento(no));

function contar(ocorrencias, severidade) {
  return ocorrencias.filter((ocorrencia) => ocorrencia.severidade === severidade).length;
}

function desenharContagem(avisos, ocorrencias) {
  const { contagem, textoDaContagem, anuncio } = avisos;
  const documento = avisos.documentos.atual();
  contagem.hidden = !documento;
  const erros = contar(ocorrencias, 'erro');
  const alertas = contar(ocorrencias, 'aviso');
  textoDaContagem.textContent = `${SIMBOLO.erro} ${erros}  ${SIMBOLO.aviso} ${alertas}`;
  const palavras = documento ? `${emPalavras(erros, 'erro')}, ${emPalavras(alertas, 'aviso')}` : '';
  contagem.setAttribute('aria-label', `${palavras}: abrir a lista de avisos`);
  contagem.title = contagem.getAttribute('aria-label');
  // Só se mudou: a região é viva e repetir o texto seria anunciado de novo.
  if (anuncio.textContent !== palavras) anuncio.textContent = palavras;
  contagem.dataset.estado = erros ? 'erro' : alertas ? 'aviso' : 'ok';
}

function linhaDaOcorrencia(avisos, ocorrencia) {
  const item = elemento(
    'button',
    {
      classe: 'gaveta-item',
      atributos: { type: 'button', 'data-severidade': ocorrencia.severidade },
    },
    [
      elemento('span', {
        classe: 'gaveta-severidade',
        texto: SIMBOLO[ocorrencia.severidade],
        atributos: { 'aria-hidden': 'true' },
      }),
      elemento('span', { classe: 'so-leitor', texto: `${PALAVRAS[ocorrencia.severidade][0]}:` }),
      elemento('span', { classe: 'gaveta-regra', texto: ocorrencia.regra }),
      elemento('span', { classe: 'gaveta-mensagem', texto: comPosicao(ocorrencia) }),
      elemento('span', { classe: 'gaveta-no', texto: descreverNo(noSelecionavel(ocorrencia.no)) }),
    ],
  );
  item.addEventListener('click', () => irParaOcorrencia(avisos, ocorrencia));
  return elemento('li', {}, [item]);
}

function desenharLista(avisos, ocorrencias) {
  avisos.lista.replaceChildren(...ocorrencias.map((o) => linhaDaOcorrencia(avisos, o)));
  avisos.vazia.hidden = ocorrencias.length > 0;
}

function textoDoServidor(resultado) {
  if (!resultado) return '';
  if (resultado.estado === 'validando') return 'Validando no servidor…';
  if (resultado.estado === 'falha') return resultado.mensagem;
  if (resultado.estado === 'descartado') return MENSAGEM_DESCARTADA;
  const [semErro, comErros] = CONCLUSOES[resultado.origem ?? REGRA_DO_SERVIDOR];
  const conclusao =
    resultado.estado === 'ok' ? semErro : `Servidor: ${resultado.erros.length} ${comErros}.`;
  return resultado.desatualizado
    ? `${conclusao} O documento mudou depois; valide de novo.`
    : conclusao;
}

function desenharServidor(avisos, documento) {
  const resultado = documento ? avisos.servidor.get(documento.id) : null;
  avisos.situacao.textContent = textoDoServidor(resultado);
  avisos.situacao.dataset.estado = resultado?.estado ?? '';
  avisos.validar.disabled =
    !documento || Boolean(documento.malformado) || avisos.emVoo.has(documento.id);
}

function desenharFaixa(avisos, documento) {
  const quantidade = documento && !documento.malformado ? conversoesQueValem(documento).length : 0;
  avisos.faixa.hidden = !quantidade || avisos.dispensadas.has(documento.id);
  if (avisos.faixa.hidden) return;
  avisos.textoDaFaixa.textContent =
    quantidade === 1 ? '1 ajuste para o JR 4.0.0' : `${quantidade} ajustes para o JR 4.0.0`;
  avisos.desfazer.hidden = avisos.editados.has(documento.id);
}

function desenhar(avisos) {
  const documento = avisos.documentos.atual();
  const ocorrencias = ocorrenciasDe(avisos, documento);
  desenharContagem(avisos, ocorrencias);
  desenharFaixa(avisos, documento);
  if (avisos.gaveta.hidden) return;
  desenharServidor(avisos, documento);
  desenharLista(avisos, ocorrencias);
}

function verificar(avisos) {
  clearTimeout(avisos.espera);
  avisos.espera = 0;
  const documento = avisos.documentos.atual();
  avisos.doCliente = documento?.doc
    ? verificarCompatibilidade(documento.doc).map((ocorrencia) => ({ ...ocorrencia }))
    : [];
  desenhar(avisos);
}

function agendar(avisos) {
  clearTimeout(avisos.espera);
  avisos.espera = setTimeout(() => verificar(avisos), ESPERA_DAS_REGRAS_MS);
}

function abrirGaveta(avisos, aberta = true) {
  avisos.gaveta.hidden = !aberta;
  avisos.contagem.setAttribute('aria-expanded', String(aberta));
  if (aberta) desenhar(avisos);
}

// Erro com linha (XML malformado, validar-carga): cursor na linha da aba XML. Senão, seleciona o nó no designer.
function irParaOcorrencia(avisos, { linha, coluna, no }) {
  const { layout } = avisos;
  if (linha) {
    layout.mostrarAbaCentral('xml');
    document.dispatchEvent(new CustomEvent('irw:ir-para-linha', { detail: { linha, coluna } }));
    return;
  }
  const alvo = noSelecionavel(no);
  if (!alvo || !estaNoDocumento(alvo)) return;
  layout.mostrarAbaCentral('designer');
  avisos.selecionar([alvo]);
}

// Uma chamada por documento de cada vez: quem pede durante ela recebe a mesma promessa.
function validarNoServidor(avisos, documento) {
  const emVoo = avisos.emVoo.get(documento.id);
  if (emVoo) return emVoo;
  const promessa = consultarServidor(avisos, documento).finally(() => {
    avisos.emVoo.delete(documento.id);
    desenhar(avisos);
  });
  avisos.emVoo.set(documento.id, promessa);
  desenhar(avisos);
  return promessa;
}

// A resposta só vale se o documento não mudou durante a chamada (senão é descartada); a edição segue livre.
async function consultarServidor(avisos, documento) {
  const versao = avisos.versoes.get(documento.id) ?? 0;
  avisos.servidor.set(documento.id, { estado: 'validando' });
  desenhar(avisos);
  let resultado;
  try {
    const bytes = codificarJrxml(documento.doc, documento.finalDeLinha);
    const { valido, erros = [] } = await validarCarga(documento.nome, bytes);
    resultado = { estado: valido ? 'ok' : 'erros', erros: valido ? [] : erros };
  } catch (erro) {
    resultado = { estado: 'falha', mensagem: mensagemDaFalhaDoServidor(erro) };
  }
  if ((avisos.versoes.get(documento.id) ?? 0) !== versao) resultado = { estado: 'descartado' };
  if (avisos.documentos.lista().includes(documento)) avisos.servidor.set(documento.id, resultado);
  desenhar(avisos);
  return resultado;
}

async function conferirAntesDeEnviar(avisos, documento) {
  try {
    return await conferir(avisos, documento);
  } catch (erro) {
    avisos.layout.avisar(`${MENSAGEM_DE_FALHA_INESPERADA}: ${erro?.message ?? erro}`, 'erro');
    return false;
  }
}

async function conferir(avisos, documento) {
  const errosDoCliente = verificarCompatibilidade(documento.doc).filter(
    ({ severidade }) => severidade === 'erro',
  ).length;
  const resultado =
    resultadoQueAindaVale(avisos, documento) ?? (await validarNoServidor(avisos, documento));
  const liberado = !errosDoCliente && resultado.estado === 'ok' && !resultado.desatualizado;
  if (liberado) return true;
  abrirGaveta(avisos);
  const motivo =
    resultado.mensagem ??
    (resultado.estado === 'descartado'
      ? MENSAGEM_DESCARTADA
      : 'corrija os erros da lista de avisos.');
  avisos.layout.avisar(`Envio ao Sankhya recusado: ${motivo}`, 'erro');
  return false;
}

// Compilar e preview carregam o arquivo no mesmo JR 4.0.0 da validar-carga: um resultado sem erro de qualquer das três,
// sem mudança no documento depois, já confere o envio e evita outra chamada ao servidor.
function resultadoQueAindaVale(avisos, documento) {
  const resultado = avisos.servidor.get(documento.id);
  return resultado?.estado === 'ok' && !resultado.desatualizado ? resultado : null;
}

// desatualizado: o documento mudou durante a chamada (quem chama sabe; a situação pede para repetir).
function registrarDoServidor(avisos, documento, { origem, erros, desatualizado = false }) {
  if (!avisos.documentos.lista().includes(documento)) return;
  const estado = erros.length ? 'erros' : 'ok';
  avisos.servidor.set(documento.id, { origem, estado, erros, desatualizado });
  // Compilar é pedido explícito: a gaveta abre também sem erro, com a situação. O preview só abre com erro.
  if (erros.length || origem === 'compilar') abrirGaveta(avisos);
  desenhar(avisos);
}

function aoMudarDocumento(avisos, { tipo, documento }) {
  if (tipo === 'fechar') {
    for (const mapa of [avisos.servidor, avisos.versoes]) mapa.delete(documento.id);
    avisos.editados.delete(documento.id);
    avisos.dispensadas.delete(documento.id);
  }
  if (!MUDANCAS.includes(tipo)) {
    verificar(avisos);
    return;
  }
  marcarMudanca(avisos, documento);
  agendar(avisos);
}

function marcarMudanca(avisos, documento) {
  avisos.versoes.set(documento.id, (avisos.versoes.get(documento.id) ?? 0) + 1);
  avisos.editados.add(documento.id);
  const resultado = avisos.servidor.get(documento.id);
  if (resultado && resultado.estado !== 'validando') resultado.desatualizado = true;
}

function ligarEventos(avisos) {
  const { contagem, fechar, validar, ver, desfazer, dispensar, documentos } = avisos;
  contagem.addEventListener('click', () => abrirGaveta(avisos, avisos.gaveta.hidden));
  fechar.addEventListener('click', () => abrirGaveta(avisos, false));
  // O texto pendente da aba XML é o que o usuário vê: aplica antes (com erro, nada é validado).
  validar.addEventListener('click', () => {
    if (!aplicarPendencias()) return;
    const documento = documentos.atual();
    if (documento?.doc) void validarNoServidor(avisos, documento);
  });
  ver.addEventListener('click', () => abrirGaveta(avisos));
  desfazer.addEventListener('click', () => {
    const documento = documentos.atual();
    if (documento) documentos.desfazer(documento.id);
  });
  dispensar.addEventListener('click', () => {
    avisos.dispensadas.add(documentos.atual().id);
    desenhar(avisos);
  });
  documentos.aoMudar((evento) => aoMudarDocumento(avisos, evento));
}

// selecionar(nos): seleção do designer (canvas.selecionar).
export function criarAvisos({ layout, documentos, selecionar }) {
  const avisos = {
    ...criarElementos(),
    layout,
    documentos,
    selecionar,
    doCliente: [],
    espera: 0,
    // id → {estado: 'validando'|'ok'|'erros'|'falha'|'descartado', erros, mensagem, desatualizado}
    servidor: new Map(),
    // id → promessa da validação em andamento.
    emVoo: new Map(),
    // id → contador de mudanças, para saber se a validação acompanhou o conteúdo.
    versoes: new Map(),
    // Documentos editados depois da abertura (a faixa perde o "desfazer") e com a faixa dispensada.
    editados: new Set(),
    dispensadas: new Set(),
  };
  layout.areas.status.prepend(avisos.contagem, avisos.anuncio);
  layout.areas.status.before(avisos.gaveta);
  layout.areas.canvas.before(avisos.faixa);
  ligarEventos(avisos);
  verificar(avisos);
  return {
    conferirAntesDeEnviar: (documento) => conferirAntesDeEnviar(avisos, documento),
    registrarDoServidor: (documento, resultado) =>
      registrarDoServidor(avisos, documento, resultado),
  };
}
