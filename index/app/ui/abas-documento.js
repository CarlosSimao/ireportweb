// Abas de documento (card 12; DESENHO.md 2.2, 2.3 e 2.6): um arquivo por aba, com nome, origem e ● de alterado
// (inclui o XML editado e ainda não aplicado). Só lê o contrato de documentos (DESENHO.md 1.3).
//
// - Teclado: tablist com tabindex móvel; setas, Home e End andam entre as abas, Enter ou Espaço ativam e Delete fecha
//   (aria-keyshortcuts). O × é um span aria-hidden dentro da aba, com o clique tratado pela faixa: no tablist só há tabs.
//   O centro (painel-documento) é o tabpanel da aba atual.
//   Alt+PageDown / Alt+PageUp vão ao próximo / anterior documento de qualquer lugar fora de campo: Ctrl+Tab e
//   Ctrl+PageDown/PageUp são do Chrome e não chegam à página.
// - Fechar: quem tem XML pendente aplica antes (irw:aplicar-pendencias; com erro, nada fecha); documento alterado
//   pede confirmação num <dialog>.
// - Cada documento guarda a própria seleção, a aba central (Designer ou XML) e a rolagem do canvas (card 18). O estado
//   de quem sai é lido antes de o canvas redesenhar (ouvinte registrado antes do principal) e o de quem entra volta
//   depois (restaurarAoTrocar, registrado pelo principal depois do canvas).
// - Subrelatório: duplo clique no subreport (ou o botão "Subrelatório") abre o irmão pelo nome que a expressão literal
//   ou o key indicam (jrxmlDoSubrelatorio; a expressão nunca é executada). Se ele não estiver aberto, pede o arquivo
//   pelo seletor, porque o navegador não lê a pasta. "Relatório pai" volta ao documento de onde se navegou.
//   Pai vindo do Sankhya (card 16): o sub vem do mesmo relatório (sankhya.abrirIrmao); o seletor só aparece se o
//   relatório não tiver o arquivo.
//
// Nome de arquivo, origem e expressão são dados do arquivo: entram só por textContent e setAttribute (DESENHO.md 1.2).

import { jrxmlDoSubrelatorio } from '../nucleo/documentos.js';
import { ehElemento, estaNoDocumento, filho } from '../nucleo/dom.js';
import { aplicarPendencias } from './arquivo.js';
import { botao, elemento, indiceDeDestino } from './layout.js';
import { registrarAtalho } from './teclado.js';

const ABA_CENTRAL_PADRAO = 'designer';
const TROCAS_DE_DOCUMENTO = ['abrir', 'ativar', 'fechar'];
const VOLTA_AO_FECHAR = 'fechar';
const ID_DO_PAINEL = 'painel-documento';
const PREFIXO_DO_ID_DA_ABA = 'aba-doc-';
const PROXIMO = 1;
const ANTERIOR = -1;

function descricaoDaOrigem(origem) {
  return origem.tipo === 'sankhya' ? `Sankhya #${origem.nurfe}` : 'local';
}

function criarElementos() {
  const lista = elemento('div', {
    classe: 'abas-documento',
    atributos: { role: 'tablist', 'aria-label': 'Documentos abertos' },
  });
  const sub = botao({ icone: '⤵', rotulo: 'Subrelatório', classe: 'botao botao-navegacao' });
  const pai = botao({ icone: '⤴', rotulo: 'Relatório pai', classe: 'botao botao-navegacao' });
  const seletor = elemento('input', {
    atributos: { type: 'file', accept: '.jrxml', hidden: '', 'aria-hidden': 'true' },
  });
  return { lista, sub, pai, seletor, ...criarDialogo() };
}

function criarDialogo() {
  const mensagem = elemento('p', { classe: 'dialogo-mensagem', atributos: { id: 'fechar-msg' } });
  const descartar = elemento('button', {
    classe: 'botao',
    texto: 'Fechar sem salvar',
    atributos: { type: 'submit', value: VOLTA_AO_FECHAR },
  });
  const cancelar = elemento('button', {
    classe: 'botao botao-primario',
    texto: 'Cancelar',
    atributos: { type: 'submit', value: 'cancelar', autofocus: '' },
  });
  const dialogo = elemento(
    'dialog',
    {
      classe: 'dialogo',
      atributos: { 'aria-labelledby': 'fechar-titulo', 'aria-describedby': 'fechar-msg' },
    },
    [
      elemento('h2', {
        classe: 'dialogo-titulo',
        texto: 'Fechar documento',
        atributos: { id: 'fechar-titulo' },
      }),
      elemento('form', { atributos: { method: 'dialog' } }, [
        mensagem,
        elemento('div', { classe: 'dialogo-botoes' }, [descartar, cancelar]),
      ]),
    ],
  );
  return { dialogo, formulario: dialogo.querySelector('form'), mensagem };
}

const alteradoNaTela = (abas, documento) =>
  documento.alterado || documento.id === abas.idComPendencia;

function criarAba(abas, documento) {
  const atual = documento === abas.documentos.atual();
  const alterado = alteradoNaTela(abas, documento);
  const rotulo = `${documento.nome} · ${descricaoDaOrigem(documento.origem)}`;
  return elemento(
    'button',
    {
      classe: 'aba-documento',
      atributos: {
        type: 'button',
        role: 'tab',
        id: `${PREFIXO_DO_ID_DA_ABA}${documento.id}`,
        'aria-controls': ID_DO_PAINEL,
        'aria-selected': String(atual),
        'aria-label': alterado ? `${rotulo}, alterado` : rotulo,
        'aria-keyshortcuts': 'Delete',
        title: alterado ? `${rotulo} (alterações não salvas)` : rotulo,
        'data-id': documento.id,
        tabindex: atual ? '0' : '-1',
      },
    },
    [
      elemento('span', { classe: 'aba-documento-nome', texto: rotulo }),
      elemento('span', {
        classe: 'aba-documento-alterado',
        texto: alterado ? '●' : '',
        atributos: { 'aria-hidden': 'true' },
      }),
      elemento('span', {
        classe: 'aba-documento-fechar',
        texto: '×',
        atributos: { 'aria-hidden': 'true', title: `Fechar ${documento.nome} (Delete)` },
      }),
    ],
  );
}

const abasNaTela = (abas) => [...abas.lista.querySelectorAll('[role="tab"]')];
const abaAtual = (abas) => abas.lista.querySelector('[aria-selected="true"]');

// Refaz a faixa. Se o foco estava numa aba, ele fica na mesma (ou na atual, se a dele fechou).
function desenhar(abas) {
  const idFocado = abas.lista.contains(document.activeElement)
    ? document.activeElement.dataset.id
    : null;
  abas.lista.replaceChildren(
    ...abas.documentos.lista().map((documento) => criarAba(abas, documento)),
  );
  const atual = abaAtual(abas);
  atual?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  if (idFocado) (abasNaTela(abas).find((aba) => aba.dataset.id === idFocado) ?? atual)?.focus();
  abas.barra.dataset.vazio = String(!atual);
  ligarAoPainel(abas.layout.areas.centro, atual);
  atualizarNavegacao(abas);
}

// O centro é o tabpanel da aba atual; sem documento, deixa de ser tabpanel (não há aba que o rotule).
function ligarAoPainel(centro, atual) {
  if (atual) {
    centro.setAttribute('role', 'tabpanel');
    centro.setAttribute('aria-labelledby', atual.id);
  } else {
    centro.removeAttribute('role');
    centro.removeAttribute('aria-labelledby');
  }
}

function documentoPai(abas) {
  const atual = abas.documentos.atual();
  const idDoPai = atual && abas.pais.get(atual.id);
  return abas.documentos.lista().find((documento) => documento.id === idDoPai) ?? null;
}

function atualizarNavegacao(abas) {
  const arquivo = abas.subSelecionado && jrxmlDoSubrelatorio(abas.subSelecionado);
  abas.sub.disabled = !abas.subSelecionado;
  abas.sub.title = abas.subSelecionado
    ? `Abrir ${arquivo?.nome ?? 'o subrelatório'} (duplo clique no elemento também abre)`
    : 'Selecione um subreport para abrir o subrelatório';
  const pai = documentoPai(abas);
  abas.pai.hidden = !pai;
  abas.pai.title = pai ? `Voltar a ${pai.nome}` : '';
}

function ativar(abas, id) {
  if (abas.documentos.atual()?.id !== id) abas.documentos.ativar(id);
}

// Próximo ou anterior, em círculo. false sem documento: a tecla segue para o navegador.
function irPara(abas, sentido) {
  const lista = abas.documentos.lista();
  if (!lista.length) return false;
  const indice = lista.indexOf(abas.documentos.atual());
  ativar(abas, lista[(indice + sentido + lista.length) % lista.length].id);
  return true;
}

// A resposta vem no submit, síncrono e com o botão clicado; Esc dispara cancel, também síncrono. O close, que o Chrome
// entrega numa tarefa à parte (e que atrasa com a página sob carga), cobre outro fechamento: vale como Cancelar.
function confirmarFechamento({ dialogo, formulario, mensagem }, documento) {
  if (dialogo.open) return Promise.resolve(false);
  mensagem.textContent = `"${documento.nome}" tem alterações não salvas. Fechar descarta essas alterações.`;
  dialogo.showModal();
  return new Promise((resolver) => {
    const responder = (fecharDocumento) => {
      formulario.removeEventListener('submit', aoEnviar);
      dialogo.removeEventListener('cancel', aoCancelar);
      dialogo.removeEventListener('close', aoFechar);
      resolver(fecharDocumento);
    };
    const aoEnviar = (evento) => responder(evento.submitter?.value === VOLTA_AO_FECHAR);
    const aoCancelar = () => responder(false);
    // O close de um fechamento anterior pode chegar depois de reabrir: só vale com o diálogo fechado.
    const aoFechar = () => dialogo.open || responder(false);
    formulario.addEventListener('submit', aoEnviar);
    dialogo.addEventListener('cancel', aoCancelar);
    dialogo.addEventListener('close', aoFechar);
  });
}

async function fechar(abas, id) {
  const documento = abas.documentos.lista().find((aberto) => aberto.id === id);
  if (!documento) return;
  // XML pendente só existe no documento atual, com a aba XML à vista; com erro, ele fica na tela e nada fecha.
  if (id === abas.idComPendencia && !aplicarPendencias()) return;
  if (documento.alterado && !(await confirmarFechamento(abas, documento))) return;
  if (abas.documentos.lista().includes(documento)) abas.documentos.fechar(id);
}

// Pela faixa (× ou Delete): no fim, fechando ou não, o foco fica na aba atual. O foco vai a ela já antes, porque o
// <dialog> devolve o foco ao elemento de antes depois de responder (no Esc, depois até do cancel); no fim, de novo,
// porque a aba do documento fechado sai da faixa.
async function fecharPelaFaixa(abas, id) {
  abaAtual(abas)?.focus();
  await fechar(abas, id);
  abaAtual(abas)?.focus();
}

function navegar(abas, pai, sub) {
  if (sub === pai) return;
  abas.pais.set(sub.id, pai.id);
  ativar(abas, sub.id);
  atualizarNavegacao(abas);
}

function avisarSemArquivo(layout, subreport) {
  const expressao = filho(subreport, 'subreportExpression')?.textContent.trim() || '(vazia)';
  layout.avisar(
    `Não dá para saber o arquivo deste subrelatório: a expressão ${expressao} não é um nome literal nem ` +
      '$P{SUBREPORT_DIR} + "Nome.jasper", e o elemento não tem key (ou tem o automático do iReport).',
  );
}

const avisarApontaParaSi = (layout, nome) =>
  layout.avisar(`O subreport aponta para o próprio documento (${nome}).`);

// O nome veio do key, não da expressão: pode não ser o arquivo que o relatório usa.
const avisoDoKey = ({ nome, fonte }) =>
  fonte === 'key'
    ? ` O nome ${nome} veio do key do elemento, porque a expressão não é literal, e pode estar errado.`
    : '';

function abrirSubrelatorio(abas, subreport) {
  const pai = abas.documentos.atual();
  const arquivo = jrxmlDoSubrelatorio(subreport);
  if (!pai) return;
  if (!arquivo) {
    avisarSemArquivo(abas.layout, subreport);
    return;
  }
  const { nome } = arquivo;
  const aberto = abas.documentos.buscarSubrelatorio(pai, nome);
  if (aberto === pai) {
    avisarApontaParaSi(abas.layout, nome);
  } else if (aberto) {
    navegar(abas, pai, aberto);
    if (arquivo.fonte === 'key')
      abas.layout.avisar(`Ativado ${aberto.nome}.${avisoDoKey(arquivo)}`);
  } else if (abas.sankhya && pai.origem.tipo === 'sankhya') {
    void abrirDoMesmoRelatorio(abas, pai, arquivo);
  } else {
    pedirArquivo(abas, pai, arquivo, `${arquivo.nome} não está aberto.`);
  }
}

function pedirArquivo(abas, pai, arquivo, motivo) {
  const { nome } = arquivo;
  abas.layout.avisar(
    `${motivo} Escolha o arquivo ${nome}: o navegador não lê a pasta do relatório.` +
      avisoDoKey(arquivo),
  );
  abas.esperado = { idDoPai: pai.id, nome };
  abas.seletor.click();
}

// abrirIrmao: o documento, null (o relatório não tem o arquivo) ou undefined (leitura falhou, com aviso na tela).
async function abrirDoMesmoRelatorio(abas, pai, arquivo) {
  const sub = await abas.sankhya.abrirIrmao(pai, arquivo.nome);
  if (sub === undefined || !abas.documentos.lista().includes(pai)) return;
  if (sub === null) {
    pedirArquivo(
      abas,
      pai,
      arquivo,
      `O relatório #${pai.origem.nurfe} do Sankhya não tem ${arquivo.nome}.`,
    );
    return;
  }
  navegar(abas, pai, sub);
  if (arquivo.fonte === 'key')
    abas.layout.avisar(`Aberto ${sub.nome} do Sankhya.${avisoDoKey(arquivo)}`);
}

// Arquivo escolhido para o subrelatório: abre, ou ativa o já aberto com esse nome, e lembra o pai. O próprio pai não
// vira sub dele mesmo.
async function abrirEscolhido(abas, escolhido, { idDoPai, nome }) {
  const pai = abas.documentos.lista().find((documento) => documento.id === idDoPai);
  if (!pai) return;
  const jaAberto = abas.documentos.buscarPeloNome(escolhido.name);
  if (jaAberto === pai) {
    avisarApontaParaSi(abas.layout, pai.nome);
    return;
  }
  const [sub] = jaAberto ? [jaAberto] : await abas.arquivo.abrirArquivos([escolhido]);
  if (!sub) return;
  navegar(abas, pai, sub);
  if (sub.nome.toLowerCase() !== nome.toLowerCase()) {
    const acao = jaAberto ? 'Ativado' : 'Aberto';
    abas.layout.avisar(`${acao} ${sub.nome}, mas o subreport aponta para ${nome}.`);
  }
}

// Ouvinte registrado antes do principal: o canvas ainda mostra quem sai.
function guardarAoSair(abas, { tipo, documento }) {
  if (tipo === 'fechar') {
    abas.lembrados.delete(documento.id);
    abas.pais.delete(documento.id);
    abas.rolagem.esquecer(documento.id);
  }
  const atual = abas.documentos.atual();
  if (abas.idMostrado === null || atual?.id === abas.idMostrado) return;
  if (abas.documentos.lista().some((aberto) => aberto.id === abas.idMostrado)) {
    abas.lembrados.set(abas.idMostrado, {
      selecao: abas.canvas.selecionados(),
      aba: abas.layout.abaCentral(),
    });
    abas.rolagem.guardar(abas.idMostrado);
  }
  abas.idMostrado = null;
}

// Só nas trocas: um "editar" de outro documento no meio da troca (a aba XML aplicando) não restaura nada.
function restaurarAoTrocar(abas, { tipo }) {
  if (!TROCAS_DE_DOCUMENTO.includes(tipo)) return;
  const atual = abas.documentos.atual();
  if ((atual?.id ?? null) === abas.idMostrado) return;
  abas.idMostrado = atual?.id ?? null;
  if (!atual) return;
  const { selecao, aba } = abas.lembrados.get(atual.id) ?? {
    selecao: [],
    aba: ABA_CENTRAL_PADRAO,
  };
  // Antes de trocar a aba central: se ela sair do designer, o irw:sair lê a rolagem deste documento, e não o 0 do
  // redesenho.
  abas.rolagem.aplicar();
  abas.layout.mostrarAbaCentral(aba);
  abas.canvas.selecionar(
    selecao.filter((no) => no.ownerDocument === atual.doc && estaNoDocumento(no)),
  );
  abas.rolagem.aplicar();
}

// Rolagem do canvas por documento (card 18): lida na hora em que o designer deixa de mostrar o documento, ainda à
// vista (saída do designer para XML ou Preview, e troca de documento com o designer à mostra). Escondido, o canvas
// não tem rolagem para ler nem para receber; quando ele reaparece, volta a do documento atual. Sem o evento scroll,
// que chega depois: rolar e trocar logo em seguida perderia a posição.
function ligarRolagemPorDocumento(abas) {
  const { area } = abas.canvas;
  const rolagens = new Map();
  const guardar = (id) => {
    if (id !== null && !area.closest('[hidden]'))
      rolagens.set(id, [area.scrollLeft, area.scrollTop]);
  };
  const aplicar = () => {
    const [esquerda, topo] = rolagens.get(abas.documentos.atual()?.id) ?? [0, 0];
    area.scrollLeft = esquerda;
    area.scrollTop = topo;
  };
  abas.layout.areas.canvas.addEventListener('irw:sair', () =>
    guardar(abas.documentos.atual()?.id ?? null),
  );
  abas.layout.areas.canvas.addEventListener('irw:entrar', aplicar);
  return { guardar, aplicar, esquecer: (id) => rolagens.delete(id) };
}

function teclaNaFaixa(abas, evento) {
  const lista = abasNaTela(abas);
  const atual = lista.indexOf(document.activeElement);
  if (atual < 0) return;
  const acao = { Delete: fecharPelaFaixa, Enter: ativar, ' ': ativar }[evento.key];
  if (acao) {
    // Sem o padrão: o clique nativo do botão repetiria a ativação.
    evento.preventDefault();
    void acao(abas, lista[atual].dataset.id);
    return;
  }
  const destino = indiceDeDestino(evento.key, atual, lista.length);
  if (destino === null) return;
  evento.preventDefault();
  lista.forEach((aba, indice) => (aba.tabIndex = indice === destino ? 0 : -1));
  lista[destino].focus();
}

function ligarEventos(abas) {
  const { lista, documentos, layout, canvas } = abas;
  lista.addEventListener('click', (evento) => {
    const aba = evento.target.closest('[role="tab"]');
    if (!aba) return;
    if (evento.target.closest('.aba-documento-fechar')) void fecharPelaFaixa(abas, aba.dataset.id);
    else ativar(abas, aba.dataset.id);
  });
  lista.addEventListener('keydown', (evento) => teclaNaFaixa(abas, evento));
  abas.sub.addEventListener(
    'click',
    () => abas.subSelecionado && abrirSubrelatorio(abas, abas.subSelecionado),
  );
  abas.pai.addEventListener('click', () => {
    const pai = documentoPai(abas);
    if (pai) ativar(abas, pai.id);
  });
  // Com a captura do ponteiro do arrasto, o dblclick chega com alvo no próprio canvas: vale o que está sob o ponto.
  layout.areas.canvas.addEventListener('dblclick', (evento) => {
    const selecionados = canvas.selecionados();
    const alvo = document.elementFromPoint(evento.clientX, evento.clientY);
    if (!alvo?.closest('.elemento-subreport') || selecionados.length !== 1) return;
    if (ehElemento(selecionados[0], 'subreport')) abrirSubrelatorio(abas, selecionados[0]);
  });
  abas.seletor.addEventListener('change', () => {
    const [escolhido] = abas.seletor.files;
    const esperado = abas.esperado;
    abas.seletor.value = '';
    abas.esperado = null;
    if (escolhido && esperado) void abrirEscolhido(abas, escolhido, esperado);
  });
  document.addEventListener('irw:pendencias', (evento) => {
    abas.idComPendencia = evento.detail.id;
    desenhar(abas);
  });
  abas.layout.idDoDocumentoAtual = () => documentos.atual()?.id;
  documentos.aoMudar((evento) => {
    if (evento.tipo === 'fechar') abas.layout.descartarAvisosDe(evento.documento.id);
    if (!documentos.lista().length) abas.layout.limparAvisos();
    guardarAoSair(abas, evento);
    desenhar(abas);
  });
  registrarAtalho('Alt+PageDown', () => irPara(abas, PROXIMO));
  registrarAtalho('Alt+PageUp', () => irPara(abas, ANTERIOR));
}

// Criar antes de registrar o ouvinte do principal que redesenha o canvas, e registrar restaurarAoTrocar depois dele.
// selecionou(no) recebe a seleção do canvas (no único ou null) para o botão "Subrelatório".
// sankhya (opcional): {abrirIrmao(pai, nome)} do sankhya.js (card 16).
export function criarAbasDeDocumento({ layout, documentos, canvas, arquivo, sankhya = null }) {
  const abas = {
    ...criarElementos(),
    layout,
    documentos,
    canvas,
    arquivo,
    sankhya,
    barra: layout.areas.documentos,
    idComPendencia: null,
    idMostrado: null,
    subSelecionado: null,
    esperado: null,
    // id do subrelatório → id do documento de onde se navegou até ele.
    pais: new Map(),
    // id → {selecao, aba} de quem não está à vista.
    lembrados: new Map(),
  };
  abas.rolagem = ligarRolagemPorDocumento(abas);
  abas.barra.append(abas.lista, abas.sub, abas.pai);
  layout.areas.centro.id = ID_DO_PAINEL;
  document.body.append(abas.seletor, abas.dialogo);
  ligarEventos(abas);
  desenhar(abas);
  return {
    selecionou(no) {
      abas.subSelecionado = no && ehElemento(no, 'subreport') ? no : null;
      atualizarNavegacao(abas);
    },
    restaurarAoTrocar: (evento) => restaurarAoTrocar(abas, evento),
  };
}
