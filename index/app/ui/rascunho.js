// Rascunho automático (card 11; DESENHO.md 2.5): o conteúdo de cada documento editado vai para o IndexedDB (base
// "ireportweb", store "rascunhos") 2 s depois da mudança e quando a aba fica escondida. Não usa localStorage, que é
// dividido com o ERP na mesma origem. O temporizador só existe enquanto há mudança por gravar.
// A gravação precisa acontecer antes da saída: no Chrome, a transação aberta no pagehide de um recarregamento não
// chega ao disco (nem criada de forma síncrona). O pagehide fica só como tentativa a mais.
//
// - Chave: usuário do Sankhya (sessao do index.jsp; "sem-sessao" fora dele) + origem ("sankhya:NURFE:SEQUENCIA" ou
//   "local:<nome>"). Limite: o IndexedDB é da origem do ERP no navegador; quem usa o mesmo perfil do navegador
//   consegue ler os rascunhos pelas ferramentas do navegador. O prefixo só evita oferecer o rascunho de outro usuário.
// - Na abertura do editor, os rascunhos do usuário aparecem numa faixa com Recuperar e Descartar. Enquanto um deles
//   espera resposta, a chave dele não é gravada nem apagada por esta sessão. Rascunho com mais de 7 dias é apagado.
// - Só grava documento editado nesta sessão: abrir (mesmo com as conversões ao JR 4.0.0) não grava.
// - Dono da chave: o documento que gravou nela primeiro (ou o que recuperou o rascunho). Outro documento com a mesma
//   chave não grava nem apaga; salvar, fechar ou voltar ao estado salvo apagam só o rascunho do dono.
// - Cota cheia ou IndexedDB bloqueado: aviso na tela, uma vez, até uma gravação dar certo.
// - beforeunload pede confirmação com documento alterado ou XML pendente.
//
// Nome e origem do rascunho vêm do arquivo: entram na tela só por textContent.

import { serializarJrxml } from '../nucleo/xml.js';
import { botao, elemento } from './layout.js';
import { sessao } from './servidor.js';

const NOME_DA_BASE = 'ireportweb';
const VERSAO_DA_BASE = 1;
const LOJA = 'rascunhos';
const ESPERA_PARA_GRAVAR_MS = 2000;
const VALIDADE_DO_RASCUNHO_MS = 7 * 24 * 60 * 60 * 1000;
const PREFIXO_SEM_SESSAO = 'sem-sessao';
const COTA_CHEIA = 'QuotaExceededError';
const MENSAGEM_DE_COTA =
  'Sem espaço para o rascunho automático (cota do navegador cheia): salve ou baixe o documento para não perder as ' +
  'alterações.';
const MENSAGEM_SEM_INDEXEDDB =
  'Rascunho automático indisponível (o navegador bloqueou o IndexedDB): salve com frequência.';
const EDICOES = ['editar', 'desfazer', 'refazer'];
const LIBERACOES = ['salvar', 'fechar'];
const FORMATO_DA_DATA = { dateStyle: 'short', timeStyle: 'short' };

function criarBase() {
  let aberta = null;
  const abrir = () =>
    (aberta ??= new Promise((resolver, rejeitar) => {
      const pedido = indexedDB.open(NOME_DA_BASE, VERSAO_DA_BASE);
      pedido.onupgradeneeded = () => pedido.result.createObjectStore(LOJA, { keyPath: 'chave' });
      pedido.onsuccess = () => resolver(pedido.result);
      pedido.onerror = () => rejeitar(pedido.error);
    }));
  // Resolve com o resultado do pedido quando a transação termina (a cota cheia só aparece no fim dela).
  async function transacao(modo, acao) {
    const base = await abrir();
    return new Promise((resolver, rejeitar) => {
      const operacao = base.transaction(LOJA, modo);
      const pedido = acao(operacao.objectStore(LOJA));
      operacao.oncomplete = () => resolver(pedido.result);
      operacao.onabort = () => rejeitar(operacao.error ?? pedido.error);
    });
  }
  return {
    todos: () => transacao('readonly', (loja) => loja.getAll()),
    gravar: (registro) => transacao('readwrite', (loja) => loja.put(registro)),
    apagar: (chave) => transacao('readwrite', (loja) => loja.delete(chave)),
  };
}

async function prefixoDoUsuario() {
  try {
    const { codUsu } = await sessao();
    return `u${codUsu}`;
  } catch {
    return PREFIXO_SEM_SESSAO;
  }
}

// Só dentro da fila: o prefixo é a primeira operação dela.
function chaveDe(rascunho, { nome, origem }) {
  const daOrigem =
    origem.tipo === 'sankhya' ? `sankhya:${origem.nurfe}:${origem.sequencia}` : `local:${nome}`;
  return `${rascunho.prefixo}:${daOrigem}`;
}

function descreverRascunho({ nome, origem, gravadoEm }) {
  const deOnde = origem.tipo === 'sankhya' ? `Sankhya #${origem.nurfe}` : 'local';
  const quando = new Date(gravadoEm).toLocaleString('pt-BR', FORMATO_DA_DATA);
  return `Rascunho não salvo de ${nome} (${deOnde}), de ${quando}.`;
}

// Uma operação por vez: gravações seguidas não se cruzam. Falha vira aviso (uma vez até dar certo).
function enfileirar(rascunho, operacao) {
  rascunho.fila = rascunho.fila.then(operacao).then(
    () => (rascunho.avisado = false),
    (erro) => avisarFalha(rascunho, erro),
  );
  return rascunho.fila;
}

function avisarFalha(rascunho, erro) {
  if (rascunho.avisado) return;
  rascunho.avisado = true;
  rascunho.layout.avisar(
    erro?.name === COTA_CHEIA ? MENSAGEM_DE_COTA : MENSAGEM_SEM_INDEXEDDB,
    'erro',
  );
}

// O texto é lido agora (estado desta mudança); a chave e o dono são decididos na fila. Texto null: voltou ao salvo.
function gravarMudados(rascunho) {
  clearTimeout(rascunho.espera);
  rascunho.espera = 0;
  const mudados = rascunho.documentos
    .lista()
    .filter((documento) => rascunho.sujos.has(documento.id) && documento.doc)
    .map((documento) => ({
      documento,
      texto: documento.alterado ? serializarJrxml(documento.doc, documento.finalDeLinha) : null,
    }));
  rascunho.sujos.clear();
  for (const mudado of mudados) void enfileirar(rascunho, () => gravarOuApagar(rascunho, mudado));
}

async function gravarOuApagar(rascunho, { documento, texto }) {
  const chave = chaveDe(rascunho, documento);
  if (rascunho.pendentes.has(chave)) return;
  const dono = rascunho.donos.get(chave);
  if (dono !== undefined && dono !== documento.id) return;
  if (texto === null) {
    await liberarChave(rascunho, chave, documento.id);
    return;
  }
  rascunho.donos.set(chave, documento.id);
  const { nome, origem } = documento;
  await rascunho.base.gravar({ chave, nome, origem, texto, gravadoEm: Date.now() });
}

// Apaga o rascunho da chave só se o documento for o dono dela nesta sessão.
async function liberarChave(rascunho, chave, id) {
  if (rascunho.donos.get(chave) !== id) return;
  rascunho.donos.delete(chave);
  await rascunho.base.apagar(chave);
}

function marcarSujo(rascunho, id) {
  rascunho.sujos.add(id);
  rascunho.espera ||= setTimeout(() => gravarMudados(rascunho), ESPERA_PARA_GRAVAR_MS);
}

function aoMudarDocumento(rascunho, { tipo, documento }) {
  if (EDICOES.includes(tipo)) marcarSujo(rascunho, documento.id);
  if (!LIBERACOES.includes(tipo)) return;
  rascunho.sujos.delete(documento.id);
  void enfileirar(rascunho, () =>
    liberarChave(rascunho, chaveDe(rascunho, documento), documento.id),
  );
}

function itemDoRascunho(rascunho, registro) {
  const recuperar = botao({ rotulo: 'Recuperar rascunho', classe: 'botao botao-primario' });
  const descartar = botao({ rotulo: 'Descartar' });
  const item = elemento('div', { classe: 'rascunho-item' }, [
    elemento('span', { classe: 'rascunho-texto', texto: descreverRascunho(registro) }),
    recuperar,
    descartar,
  ]);
  const responder = () => {
    item.remove();
    rascunho.faixa.hidden = !rascunho.faixa.childElementCount;
    rascunho.pendentes.delete(registro.chave);
  };
  recuperar.addEventListener('click', () => {
    responder();
    recuperarRascunho(rascunho, registro);
  });
  descartar.addEventListener('click', () => {
    responder();
    void enfileirar(rascunho, () => rascunho.base.apagar(registro.chave));
  });
  return item;
}

// O documento recuperado é o dono do rascunho que já está guardado.
function recuperarRascunho(rascunho, { chave, nome, texto, origem }) {
  try {
    const documento = rascunho.documentos.abrir({ nome, texto, origem, rascunho: true });
    rascunho.donos.set(chave, documento.id);
  } catch (erro) {
    rascunho.layout.avisar(`Rascunho de ${nome}: ${erro.message}`, 'erro');
  }
}

// Os vencidos saem da base; os do usuário (pelo prefixo) ficam pendentes até Recuperar ou Descartar.
async function lerOfertas(rascunho) {
  const agora = Date.now();
  const ofertas = [];
  for (const registro of await rascunho.base.todos()) {
    if (agora - registro.gravadoEm > VALIDADE_DO_RASCUNHO_MS)
      await rascunho.base.apagar(registro.chave);
    else if (registro.chave.startsWith(`${rascunho.prefixo}:`)) ofertas.push(registro);
  }
  ofertas.forEach(({ chave }) => rascunho.pendentes.add(chave));
  return ofertas;
}

async function oferecerRascunhos(rascunho) {
  let ofertas = [];
  await enfileirar(rascunho, async () => {
    rascunho.prefixo = await prefixoDoUsuario();
    ofertas = await lerOfertas(rascunho);
  });
  rascunho.faixa.replaceChildren(...ofertas.map((registro) => itemDoRascunho(rascunho, registro)));
  rascunho.faixa.hidden = !ofertas.length;
}

function haAlteracaoNaoSalva(rascunho) {
  return (
    rascunho.idComPendencia !== null ||
    rascunho.documentos.lista().some((documento) => documento.alterado)
  );
}

function ligarEventos(rascunho) {
  rascunho.documentos.aoMudar((evento) => aoMudarDocumento(rascunho, evento));
  addEventListener('pagehide', () => gravarMudados(rascunho));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') gravarMudados(rascunho);
  });
  document.addEventListener('irw:pendencias', (evento) => {
    rascunho.idComPendencia = evento.detail.id;
  });
  addEventListener('beforeunload', (evento) => {
    if (haAlteracaoNaoSalva(rascunho)) evento.preventDefault();
  });
}

export function criarRascunho({ layout, documentos }) {
  const rascunho = {
    layout,
    documentos,
    base: criarBase(),
    faixa: elemento('div', {
      classe: 'faixa-rascunhos',
      atributos: { role: 'region', 'aria-label': 'Rascunhos não salvos' },
    }),
    fila: Promise.resolve(),
    prefixo: PREFIXO_SEM_SESSAO,
    sujos: new Set(),
    // Chaves oferecidas na faixa ainda sem resposta; chave → id do documento que gravou nela nesta sessão.
    pendentes: new Set(),
    donos: new Map(),
    espera: 0,
    avisado: false,
    idComPendencia: null,
  };
  rascunho.faixa.hidden = true;
  layout.areas.canvas.before(rascunho.faixa);
  ligarEventos(rascunho);
  void oferecerRascunhos(rascunho);
}
