// Report Inspector (card 9, DESENHO.md 2.2, 2.5 e 2.6): árvore do relatório como no iReport 4.0.1. Relatório;
// Estilos, Parâmetros, Campos e Variáveis; Scriptlets, Grupos e subDatasets se houver; e as bandas na ordem do
// designer, com os elementos e os frames aninhados. Seção ausente aparece com "Adicionar".
// - A seleção é a do canvas: clicar aqui seleciona lá (canvas.selecionar), e o canvas avisa de volta por marcar().
// - A árvore é refeita a cada mudança do documento. Expansão e foco seguem o nó do JRXML; a chave posicional do item
//   (seção, grupo, índice) é só a reserva para o desfazer e o refazer, que trocam a raiz e os nós com ela. A rolagem
//   fica. Filho de item recolhido não vai para o HTML.
// - Teclado de tree (WAI-ARIA): setas, Home, End, Enter/Espaço, tipo-para-buscar, Delete e menu de contexto por
//   Shift+F10 ou pela tecla de menu. Seta seleciona; Ctrl+seta só move o foco e Ctrl+Espaço ou Ctrl+Enter somam à
//   seleção. Enter num item de seção ausente executa o Adicionar. F2 renomeia, como o Renomear do menu (card 18).
// - Arrastar parâmetro, campo ou variável para uma banda dispara "irw:soltar-do-inspector" no document, com
//   {no, contentor, x, y} (alvoDeSoltura do card 4). Quem cria o text field é o cadastro de dados (card 13).
// - Novo, Renomear e Excluir de estilos, parâmetros, campos, variáveis, grupos e estilos condicionais vão para o
//   cadastro de dados (ui/dados.js, card 13), que valida o nome, atualiza os usos e avisa antes de excluir.
// - Texto do arquivo só por textContent/setAttribute (DESENHO.md 1.2).

import { TIPOS_DE_DEFINICAO } from '../nucleo/dados.js';
import { ehElemento, estaNoDocumento, filho, filhos } from '../nucleo/dom.js';
import { definirAlturaDaBanda, removerElementos } from '../nucleo/geometria.js';
import { adicionarSecao, elementos, irmaoDeTroca, trocarComIrmao } from '../nucleo/relatorio.js';
import { nomeDoDesconhecido, resumir } from './canvas.js';
import { elemento } from './layout.js';
import { ehElementoGrafico } from './selecao.js';

const ALTURA_DA_BANDA_NOVA = 50;
const PAUSA_DA_BUSCA_MS = 700;
const TIPO_DO_ARRASTO = 'application/x-ireportweb-inspector';
const EVENTO_DE_SOLTURA = 'irw:soltar-do-inspector';
const ARRASTAVEIS = ['parameter', 'field', 'variable'];
// Definições do cadastro de dados (TIPOS_DE_DEFINICAO, card 13); o conditionalStyle só tem Novo e Excluir.
const ESTILO_CONDICIONAL = 'conditionalStyle';
const MENSAGEM_SO_DEFINICOES =
  'Novo e Renomear valem para estilos, parâmetros, campos, variáveis e grupos';
const MENSAGEM_PELA_ABA_XML = 'Edite pela aba XML';
const MENSAGEM_CONDICIONAL_SEM_NOME = 'O estilo condicional não tem nome';
const ICONE_DO_CONDICIONAL = '?';
const SECOES_ANTES_DOS_GRUPOS = ['title', 'pageHeader', 'columnHeader'];
const SECOES_DEPOIS_DOS_GRUPOS = [
  'columnFooter',
  'pageFooter',
  'lastPageFooter',
  'summary',
  'background',
  'noData',
];
// Na ordem do iReport. sempre: aparece mesmo vazia; soNaRaiz: não existe no subDataset.
const CATEGORIAS = [
  { tag: 'style', rotulo: 'Estilos', icone: 'A', sempre: true, soNaRaiz: true },
  { tag: 'parameter', rotulo: 'Parâmetros', icone: 'P', sempre: true },
  { tag: 'field', rotulo: 'Campos', icone: 'F', sempre: true },
  { tag: 'variable', rotulo: 'Variáveis', icone: 'V', sempre: true },
  { tag: 'scriptlet', rotulo: 'Scriptlets', icone: 'S' },
  // Sempre, para o Novo do primeiro grupo (card 13).
  { tag: 'group', rotulo: 'Grupos', icone: 'G', sempre: true },
];
const ICONES = {
  staticText: 'T',
  textField: 'ƒ',
  image: '▣',
  line: '╱',
  rectangle: '▢',
  ellipse: '◯',
  frame: '▤',
  subreport: '⧉',
  break: '⤓',
};
const ICONE_DESCONHECIDO = '▨';
const ICONE_DA_BANDA = '═';
const ICONE_DO_RELATORIO = '▦';
const ICONE_DO_DATASET = '⛁';
// Filho com o texto ou a expressão que vai no rótulo.
const TEXTO_DO_ROTULO = {
  staticText: 'text',
  textField: 'textFieldExpression',
  image: 'imageExpression',
  subreport: 'subreportExpression',
};

// ---------- Modelo: um item por nó da árvore, refeito a cada mudança (sem DOM, barato) ----------

function criarItem(dados, pai) {
  const item = { filhos: [], pai, ...dados };
  pai?.filhos.push(item);
  return item;
}

function montarModelo(doc, nomeDoDocumento) {
  const raiz = doc.documentElement;
  const topo = criarItem(
    {
      chave: 'raiz',
      tipo: 'raiz',
      no: raiz,
      icone: ICONE_DO_RELATORIO,
      rotulo: raiz.getAttribute('name') || nomeDoDocumento,
    },
    null,
  );
  montarDefinicoes(raiz, topo);
  montarSubDatasets(raiz, topo);
  for (const posicao of posicoesDasSecoes(raiz)) montarSecao(posicao, topo);
  return topo;
}

function montarDefinicoes(dono, pai) {
  const naRaiz = dono === dono.ownerDocument.documentElement;
  for (const { tag, rotulo, icone, sempre, soNaRaiz } of CATEGORIAS) {
    const nos = filhos(dono, tag);
    if ((soNaRaiz && !naRaiz) || (!nos.length && !sempre)) continue;
    const categoria = criarItem(
      { chave: `${pai.chave}/${tag}`, tipo: 'categoria', icone, rotulo, dono, tag },
      pai,
    );
    nos.forEach((no, indice) => {
      const item = criarItem(
        {
          chave: `${categoria.chave}/${indice}`,
          tipo: 'definicao',
          no,
          icone,
          rotulo: no.getAttribute('name') ?? tag,
          titulo: tituloDaDefinicao(no),
        },
        categoria,
      );
      if (tag === 'style') montarEstilosCondicionais(no, item);
    });
  }
}

// Cada conditionalStyle do estilo, com a condição abreviada no rótulo (inteira no title).
function montarEstilosCondicionais(estilo, pai) {
  filhos(estilo, ESTILO_CONDICIONAL).forEach((no, indice) => {
    const condicao = filho(no, 'conditionExpression')?.textContent ?? '';
    criarItem(
      {
        chave: `${pai.chave}/${indice}`,
        tipo: 'definicao',
        no,
        icone: ICONE_DO_CONDICIONAL,
        rotulo: `se ${resumir(condicao) || '…'}`,
        titulo: `conditionalStyle: ${condicao}`,
      },
      pai,
    );
  });
}

function tituloDaDefinicao(no) {
  const classe = no.getAttribute('class');
  return [no.localName, no.getAttribute('name'), classe && `(${classe})`].filter(Boolean).join(' ');
}

function montarSubDatasets(raiz, topo) {
  const subDatasets = filhos(raiz, 'subDataset');
  if (!subDatasets.length) return;
  const categoria = criarItem(
    { chave: 'raiz/subDataset', tipo: 'categoria', icone: ICONE_DO_DATASET, rotulo: 'subDatasets' },
    topo,
  );
  subDatasets.forEach((no, indice) => {
    const item = criarItem(
      {
        chave: `${categoria.chave}/${indice}`,
        tipo: 'definicao',
        no,
        icone: ICONE_DO_DATASET,
        rotulo: no.getAttribute('name') ?? 'subDataset',
        titulo: tituloDaDefinicao(no),
      },
      categoria,
    );
    montarDefinicoes(no, item);
  });
}

// Seções na ordem do inspector do iReport: cabeçalhos dos grupos antes do detail, rodapés em ordem inversa, e
// background e noData no fim.
function posicoesDasSecoes(raiz) {
  const grupos = filhos(raiz, 'group');
  const naRaiz = (nome) => ({ dono: raiz, nome, grupo: null });
  const doGrupo = (nome) => (grupo) => ({ dono: grupo, nome, grupo: grupo.getAttribute('name') });
  return [
    ...SECOES_ANTES_DOS_GRUPOS.map(naRaiz),
    ...grupos.map(doGrupo('groupHeader')),
    naRaiz('detail'),
    ...grupos.toReversed().map(doGrupo('groupFooter')),
    ...SECOES_DEPOIS_DOS_GRUPOS.map(naRaiz),
  ];
}

// Uma linha por banda, com o rótulo do canvas ("detail 2", "groupHeader Grupo1"). Sem banda: item "ausente", com a
// mesma chave da primeira banda, para o foco ficar nela depois do Adicionar.
function montarSecao(posicao, pai) {
  const { dono, nome, grupo } = posicao;
  const secao = filho(dono, nome);
  const bandas = secao ? filhos(secao, 'band') : [];
  const base = [nome, grupo].filter(Boolean).join(' ');
  const chave = (indice) => `banda/${nome}/${grupo ?? ''}/${indice}`;
  if (!bandas.length) {
    criarItem(
      { chave: chave(0), tipo: 'ausente', icone: ICONE_DA_BANDA, rotulo: base, posicao },
      pai,
    );
    return;
  }
  bandas.forEach((banda, indice) => {
    const rotulo = bandas.length > 1 ? `${base} ${indice + 1}` : base;
    const item = criarItem(
      {
        chave: chave(indice),
        tipo: 'banda',
        no: banda,
        icone: ICONE_DA_BANDA,
        rotulo,
        titulo: `${rotulo}: altura ${banda.getAttribute('height') ?? 0}`,
      },
      pai,
    );
    montarElementos(banda, item);
  });
}

function montarElementos(contentor, pai) {
  elementos(contentor).forEach((no, indice) => {
    const tipo = Object.keys(ICONES).find((candidato) => ehElemento(no, candidato));
    const nomeDoTipo = tipo ?? nomeDoDesconhecido(no);
    const texto = TEXTO_DO_ROTULO[tipo]
      ? (filho(no, TEXTO_DO_ROTULO[tipo])?.textContent ?? '')
      : '';
    const item = criarItem(
      {
        chave: `${pai.chave}/${indice}`,
        tipo: 'elemento',
        no,
        icone: ICONES[tipo] ?? ICONE_DESCONHECIDO,
        rotulo: resumir(texto) || nomeDoTipo,
        titulo: texto.trim() ? `${nomeDoTipo}: ${texto}` : nomeDoTipo,
      },
      pai,
    );
    if (tipo === 'frame') montarElementos(no, item);
  });
}

function indexarPorNo(item, indice = new Map()) {
  if (item.no) indice.set(item.no, item);
  item.filhos.forEach((filhoDoItem) => indexarPorNo(filhoDoItem, indice));
  return indice;
}

function ehDoCadastro(no) {
  return [...TIPOS_DE_DEFINICAO, ESTILO_CONDICIONAL].some((tag) => ehElemento(no, tag));
}

function renomeavel(no) {
  return TIPOS_DE_DEFINICAO.some((tag) => ehElemento(no, tag));
}

// Onde o Novo cria: na categoria, o tipo dela; num item, outro do mesmo tipo e no mesmo dono (relatório, subDataset
// ou, no estilo condicional, o estilo). null onde não há Novo.
function alvoDoNovo(item) {
  if (item.tipo === 'categoria') {
    return TIPOS_DE_DEFINICAO.includes(item.tag) ? { dono: item.dono, tipo: item.tag } : null;
  }
  if (item.tipo !== 'definicao' || !ehDoCadastro(item.no)) return null;
  return { dono: item.no.parentNode, tipo: item.no.localName };
}

// Excluir pelo inspector: elementos (um ou vários) e uma banda; uma definição vai para o cadastro de dados.
function podeExcluir(nos) {
  if (!nos.length) return false;
  return nos.every(ehElementoGrafico) || (nos.length === 1 && ehElemento(nos[0], 'band'));
}

// A última banda de uma seção leva a seção junto (title sem banda volta a ser "ausente").
function excluirNos(nos) {
  if (nos.every(ehElementoGrafico)) {
    removerElementos(nos);
    return;
  }
  const [banda] = nos;
  const secao = banda.parentNode;
  removerElementos([filhos(secao, 'band').length === 1 ? secao : banda]);
}

function arrastavel(item) {
  return item.tipo === 'definicao' && ARRASTAVEIS.some((tag) => ehElemento(item.no, tag));
}

function posicionarMenu(menu, { x, y }) {
  const { width, height } = menu.getBoundingClientRect();
  menu.style.setProperty('left', `${Math.max(0, Math.min(x, innerWidth - width))}px`);
  menu.style.setProperty('top', `${Math.max(0, Math.min(y, innerHeight - height))}px`);
}

// Menu de contexto (role="menu"): setas, Home e End entre os itens; Esc ou Tab fecham e devolvem o foco; clique fora
// fecha. acoes: [{rotulo, executar?, titulo?}]. Sem executar, o item fica com aria-disabled: focável e com o title
// (o motivo) à vista, mas não age. Devolve fechar(devolverFoco).
function abrirMenuDeContexto(acoes, { rotulo, ponto, aoFechar }) {
  const botoes = acoes.map(({ rotulo: texto, titulo, executar }) => {
    const botao = elemento('button', {
      classe: 'menu-item',
      texto,
      atributos: { type: 'button', role: 'menuitem' },
    });
    if (!executar) {
      botao.setAttribute('aria-disabled', 'true');
      if (titulo) botao.title = titulo;
      return botao;
    }
    botao.addEventListener('click', () => {
      fechar(true);
      executar();
    });
    return botao;
  });
  const menu = elemento(
    'div',
    { classe: 'menu-contexto', atributos: { role: 'menu', tabindex: '-1', 'aria-label': rotulo } },
    botoes,
  );
  const fecharAoClicarFora = (evento) => {
    if (!menu.contains(evento.target)) fechar(false);
  };
  function fechar(devolverFoco) {
    if (!menu.isConnected) return;
    menu.remove();
    document.removeEventListener('pointerdown', fecharAoClicarFora, true);
    aoFechar(devolverFoco);
  }
  menu.addEventListener('keydown', (evento) => {
    const atual = botoes.indexOf(document.activeElement);
    const destino = { ArrowDown: atual + 1, ArrowUp: atual - 1, Home: 0, End: botoes.length - 1 }[
      evento.key
    ];
    if (destino !== undefined) {
      evento.preventDefault();
      botoes[(destino + botoes.length) % botoes.length].focus();
    } else if (evento.key === 'Escape' || evento.key === 'Tab') {
      evento.preventDefault();
      fechar(true);
    }
  });
  document.body.append(menu);
  posicionarMenu(menu, ponto);
  document.addEventListener('pointerdown', fecharAoClicarFora, true);
  (botoes.find((botao) => !botao.hasAttribute('aria-disabled')) ?? botoes[0]).focus();
  return fechar;
}

// ---------- Interface ----------

// canvas: selecionar, selecionados, editar e alvoDeSoltura (card 4). areaDeSoltura: onde o canvas fica na tela.
// dados: novo(dono, tipo), renomear(no) e excluir(no) do cadastro de dados (card 13), que devolvem uma Promise.
export function criarInspector(hospedeiro, { canvas, areaDeSoltura, dados }) {
  const arvore = elemento('ul', {
    classe: 'arvore',
    atributos: { role: 'tree', 'aria-label': 'Report Inspector', 'aria-multiselectable': 'true' },
  });
  const vazio = elemento('p', { classe: 'vazio', texto: 'Abra um relatório para ver a árvore.' });
  // Expansão: pelo nó (nó → aberto) e, de reserva, pela chave por documento (documento → chave → aberto), para o
  // desfazer e o refazer, que trazem nós novos. Sem nenhuma das duas, abrem o relatório e as bandas.
  const expansaoPorNo = new WeakMap();
  const expansaoPorChave = new WeakMap();
  const itemDaLinha = new WeakMap();
  let documento = null;
  let modelo = null;
  let itemDoNo = new Map();
  let linhaDoItem = new Map();
  let selecionados = [];
  let chaveDoFoco = 'raiz';
  let noDoFoco = null;
  // O nó do foco saiu do documento (desfazer ou refazer trocaram a raiz): o foco vai para a seleção restaurada, que o
  // canvas avisa na mesma tarefa. Vale só até o fim dela, para nunca puxar o foco de outro lugar depois.
  let focoNaSelecao = false;
  let fecharMenuAberto = null;
  let arrastado = null;
  const busca = { texto: '', ultima: 0 };

  function expansaoDoDocumento() {
    if (!expansaoPorChave.has(documento)) expansaoPorChave.set(documento, new Map());
    return expansaoPorChave.get(documento);
  }

  function expandido(item) {
    if (item.no && expansaoPorNo.has(item.no)) return expansaoPorNo.get(item.no);
    return expansaoDoDocumento().get(item.chave) ?? (item.tipo === 'raiz' || item.tipo === 'banda');
  }

  function definirExpansao(item, aberto) {
    if (item.no) expansaoPorNo.set(item.no, aberto);
    expansaoDoDocumento().set(item.chave, aberto);
  }

  function desenharItem(item) {
    const temFilhos = item.filhos.length > 0;
    const aberto = temFilhos && expandido(item);
    const linha = elemento('div', { classe: 'arvore-linha' }, [
      elemento('span', {
        classe: 'arvore-alternador',
        texto: temFilhos ? (aberto ? '▾' : '▸') : '',
        atributos: { 'aria-hidden': 'true' },
      }),
      elemento('span', {
        classe: 'arvore-icone',
        texto: item.icone,
        atributos: { 'aria-hidden': 'true' },
      }),
      elemento('span', { classe: 'arvore-rotulo', texto: item.rotulo }),
    ]);
    const li = elemento(
      'li',
      {
        classe: `arvore-item arvore-${item.tipo}`,
        atributos: { role: 'treeitem', tabindex: '-1', 'aria-selected': 'false' },
      },
      [linha],
    );
    if (item.titulo) li.title = item.titulo;
    if (temFilhos) li.setAttribute('aria-expanded', String(aberto));
    if (item.tipo === 'ausente') {
      li.setAttribute('aria-label', `${item.rotulo}, ausente`);
      li.title = `${item.rotulo}: seção ausente`;
      linha.append(
        elemento('button', {
          classe: 'arvore-adicionar',
          texto: 'Adicionar',
          atributos: { type: 'button', tabindex: '-1', title: `Adicionar ${item.rotulo}` },
        }),
      );
    }
    if (arrastavel(item)) li.draggable = true;
    if (aberto) {
      li.append(elemento('ul', { atributos: { role: 'group' } }, item.filhos.map(desenharItem)));
    }
    itemDaLinha.set(li, item);
    linhaDoItem.set(item, li);
    return li;
  }

  // Refaz o HTML da árvore mantendo rolagem, foco e a parada de Tab.
  function desenhar() {
    const tinhaFoco = arvore.contains(document.activeElement);
    if (tinhaFoco && noDoFoco && !estaNoDocumento(noDoFoco)) {
      focoNaSelecao = true;
      queueMicrotask(() => (focoNaSelecao = false));
    }
    const rolagem = hospedeiro.scrollTop;
    linhaDoItem = new Map();
    arvore.replaceChildren(desenharItem(modelo));
    const parada = linhaDaParada();
    parada.tabIndex = 0;
    if (tinhaFoco) parada.focus({ preventScroll: true });
    hospedeiro.scrollTop = rolagem;
    aplicarSelecao();
  }

  // Item do foco pelo nó (seguiu Subir/Descer) ou pela chave (desfazer trocou os nós); senão, o relatório.
  function linhaDaParada() {
    const peloNo = noDoFoco && linhaDoItem.get(itemDoNo.get(noDoFoco));
    if (peloNo) return peloNo;
    for (const [item, li] of linhaDoItem) if (item.chave === chaveDoFoco) return li;
    return linhaDoItem.get(modelo);
  }

  function moverParada(li) {
    for (const outra of arvore.querySelectorAll('[role="treeitem"][tabindex="0"]')) {
      if (outra !== li) outra.tabIndex = -1;
    }
    li.tabIndex = 0;
    const item = itemDaLinha.get(li);
    chaveDoFoco = item.chave;
    noDoFoco = item.no ?? null;
  }

  function aplicarSelecao() {
    for (const li of arvore.querySelectorAll('[aria-selected="true"]')) {
      li.setAttribute('aria-selected', 'false');
    }
    for (const no of selecionados) {
      linhaDoItem.get(itemDoNo.get(no))?.setAttribute('aria-selected', 'true');
    }
  }

  // Abre os ancestrais recolhidos do item; true se algum abriu.
  function revelar(item) {
    let abriu = false;
    for (let pai = item.pai; pai; pai = pai.pai) {
      if (expandido(pai)) continue;
      definirExpansao(pai, true);
      abriu = true;
    }
    return abriu;
  }

  function alternar(item) {
    const abrir = !expandido(item);
    if (!abrir && linhaDoItem.get(item)?.contains(document.activeElement)) {
      chaveDoFoco = item.chave;
      noDoFoco = item.no ?? null;
    }
    definirExpansao(item, abrir);
    desenhar();
  }

  function focar(li, selecionarJunto) {
    li.focus({ preventScroll: true });
    li.firstChild.scrollIntoView({ block: 'nearest' });
    const item = itemDaLinha.get(li);
    if (selecionarJunto && item.no) canvas.selecionar([item.no]);
  }

  // Ctrl (ou Shift, no clique) soma ou tira da seleção só entre elementos gráficos, como no canvas (DESENHO.md 2.3).
  function selecionar(item, somar) {
    const atuais = canvas.selecionados();
    const soElementos = ehElementoGrafico(item.no) && atuais.every(ehElementoGrafico);
    if (!somar || !soElementos) {
      canvas.selecionar([item.no]);
      return;
    }
    canvas.selecionar(
      atuais.includes(item.no) ? atuais.filter((no) => no !== item.no) : [...atuais, item.no],
    );
  }

  function excluir() {
    const nos = canvas.selecionados();
    if (nos.length === 1 && ehDoCadastro(nos[0])) usarCadastro(dados.excluir(nos[0]));
    else if (podeExcluir(nos)) canvas.editar(() => excluirNos(nos));
  }

  // Depois do diálogo, o foco volta à árvore, no item da seleção (o do diálogo pode ter saído com o redesenho).
  function usarCadastro(acao) {
    acao.then(() => {
      if (modelo && !arvore.contains(document.activeElement)) {
        linhaDaParada().focus({ preventScroll: true });
      }
    });
  }

  function mover(no, sentido) {
    canvas.editar(() => trocarComIrmao(no, sentido));
  }

  function adicionar(item) {
    let banda = null;
    const gravou = canvas.editar(() => {
      banda = adicionarSecao(item.posicao.dono, item.posicao.nome);
      definirAlturaDaBanda(banda, ALTURA_DA_BANDA_NOVA);
    });
    // Recusada pelo limite de altura das bandas (card 7), o canvas já avisou e o documento ficou como estava.
    if (gravou) canvas.selecionar([banda]);
  }

  // ---------- Menu de contexto ----------

  function acoesDoMenu(item) {
    const nos = canvas.selecionados();
    const unico = nos.length === 1 && nos[0] === item.no ? item.no : null;
    const podeMover = (sentido) =>
      unico && irmaoDeTroca(unico, sentido) && (() => mover(unico, sentido));
    const excluivel =
      item.no &&
      nos.includes(item.no) &&
      (podeExcluir(nos) || (nos.length === 1 && ehDoCadastro(item.no)));
    const novo = alvoDoNovo(item);
    const naDefinicao = item.tipo === 'definicao' ? MENSAGEM_PELA_ABA_XML : null;
    const ehCondicional = Boolean(item.no) && ehElemento(item.no, ESTILO_CONDICIONAL);
    const acoes = [
      {
        rotulo: 'Novo',
        executar: novo && (() => usarCadastro(dados.novo(novo.dono, novo.tipo))),
        titulo: naDefinicao ?? MENSAGEM_SO_DEFINICOES,
      },
      {
        rotulo: 'Renomear',
        executar: unico && renomeavel(unico) && (() => usarCadastro(dados.renomear(unico))),
        titulo: ehCondicional
          ? MENSAGEM_CONDICIONAL_SEM_NOME
          : (naDefinicao ?? MENSAGEM_SO_DEFINICOES),
      },
      { rotulo: 'Excluir', executar: excluivel && excluir, titulo: naDefinicao },
      { rotulo: 'Subir', executar: podeMover(-1) },
      { rotulo: 'Descer', executar: podeMover(1) },
    ];
    if (item.tipo === 'ausente')
      acoes.unshift({ rotulo: 'Adicionar', executar: () => adicionar(item) });
    if (unico && ehElemento(unico, 'style')) {
      acoes.splice(1, 0, {
        rotulo: 'Novo estilo condicional',
        executar: () => usarCadastro(dados.novo(unico, ESTILO_CONDICIONAL)),
      });
    }
    return acoes;
  }

  function abrirMenu(item, ponto) {
    fecharMenu();
    if (item.no && !canvas.selecionados().includes(item.no)) selecionar(item, false);
    fecharMenuAberto = abrirMenuDeContexto(acoesDoMenu(item), {
      rotulo: `Ações: ${item.rotulo}`,
      ponto,
      aoFechar(devolverFoco) {
        fecharMenuAberto = null;
        if (devolverFoco && modelo) linhaDaParada().focus({ preventScroll: true });
      },
    });
  }

  function abrirMenuNaLinha(li) {
    const caixa = li.firstChild.getBoundingClientRect();
    abrirMenu(itemDaLinha.get(li), { x: caixa.left + caixa.height, y: caixa.bottom });
  }

  function fecharMenu() {
    fecharMenuAberto?.(false);
  }

  // ---------- Teclado e ponteiro na árvore ----------

  // Tipo-para-buscar: letras seguidas (sem pausa) formam o prefixo. Uma letra, ou a mesma letra repetida, vai ao
  // próximo item que começa com ela.
  function buscarPorTexto(letra, visiveis, indice) {
    const agora = performance.now();
    busca.texto = agora - busca.ultima > PAUSA_DA_BUSCA_MS ? letra : busca.texto + letra;
    busca.ultima = agora;
    const repetida = [...busca.texto].every((caractere) => caractere === letra);
    const prefixo = (repetida ? letra : busca.texto).toLocaleLowerCase();
    const inicio = repetida ? indice + 1 : indice;
    const ordem = [...visiveis.slice(inicio), ...visiveis.slice(0, inicio)];
    const achado = ordem.find((li) =>
      itemDaLinha.get(li).rotulo.toLocaleLowerCase().startsWith(prefixo),
    );
    if (achado) focar(achado, true);
  }

  // true se a tecla foi tratada.
  function tratarTecla(evento, li) {
    const item = itemDaLinha.get(li);
    const ctrl = evento.ctrlKey || evento.metaKey;
    const visiveis = [...arvore.querySelectorAll('[role="treeitem"]')];
    const indice = visiveis.indexOf(li);
    const irPara = (destino) => destino && focar(destino, !ctrl);
    const temFilhos = item.filhos.length > 0;
    switch (evento.key) {
      case 'ArrowDown':
        irPara(visiveis[indice + 1]);
        return true;
      case 'ArrowUp':
        irPara(visiveis[indice - 1]);
        return true;
      case 'Home':
        irPara(visiveis[0]);
        return true;
      case 'End':
        irPara(visiveis.at(-1));
        return true;
      case 'ArrowRight':
        if (temFilhos && !expandido(item)) alternar(item);
        else if (temFilhos) irPara(visiveis[indice + 1]);
        return true;
      case 'ArrowLeft':
        if (temFilhos && expandido(item)) alternar(item);
        else if (item.pai) irPara(linhaDoItem.get(item.pai));
        return true;
      case 'Enter':
        if (item.tipo === 'ausente') adicionar(item);
        else if (item.no) selecionar(item, ctrl);
        return true;
      case ' ':
        if (item.no) selecionar(item, ctrl);
        return true;
      case 'Delete':
        // Só o que está selecionado: com Ctrl+seta o foco pode estar num item fora da seleção.
        if (canvas.selecionados().includes(item.no)) excluir();
        return true;
      case 'F2': {
        // Renomear do menu de contexto (card 18): vale para o item focado e selecionado sozinho, como no menu.
        const renomear = acoesDoMenu(item).find(({ rotulo }) => rotulo === 'Renomear').executar;
        if (renomear) renomear();
        return true;
      }
      case 'ContextMenu':
        abrirMenuNaLinha(li);
        return true;
      case 'F10':
        if (!evento.shiftKey) return false;
        abrirMenuNaLinha(li);
        return true;
    }
    if (evento.key.length !== 1 || ctrl || evento.altKey) return false;
    buscarPorTexto(evento.key, visiveis, indice);
    return true;
  }

  arvore.addEventListener('keydown', (evento) => {
    if (evento.target.getAttribute('role') !== 'treeitem') return;
    if (tratarTecla(evento, evento.target)) evento.preventDefault();
  });

  arvore.addEventListener('focusin', (evento) => {
    const li = evento.target.closest('[role="treeitem"]');
    if (li) moverParada(li);
  });

  arvore.addEventListener('click', (evento) => {
    const li = evento.target.closest('[role="treeitem"]');
    if (!li) return;
    const item = itemDaLinha.get(li);
    if (evento.target.closest('.arvore-adicionar')) {
      adicionar(item);
    } else if (evento.target.closest('.arvore-alternador')) {
      alternar(item);
    } else if (item.no) {
      li.focus({ preventScroll: true });
      selecionar(item, evento.ctrlKey || evento.metaKey || evento.shiftKey);
    } else {
      li.focus({ preventScroll: true });
      if (item.filhos.length) alternar(item);
    }
  });

  arvore.addEventListener('contextmenu', (evento) => {
    const li = evento.target.closest('[role="treeitem"]');
    if (!li) return;
    evento.preventDefault();
    li.focus({ preventScroll: true });
    abrirMenu(itemDaLinha.get(li), { x: evento.clientX, y: evento.clientY });
  });

  // ---------- Arrastar para o canvas ----------

  arvore.addEventListener('dragstart', (evento) => {
    const item = itemDaLinha.get(evento.target);
    if (!item || !arrastavel(item)) return;
    arrastado = item.no;
    evento.dataTransfer.setData(TIPO_DO_ARRASTO, item.rotulo);
    evento.dataTransfer.effectAllowed = 'copy';
  });
  arvore.addEventListener('dragend', () => (arrastado = null));
  areaDeSoltura.addEventListener('dragover', (evento) => {
    if (!arrastado || !canvas.alvoDeSoltura(evento.clientX, evento.clientY)) return;
    evento.preventDefault();
    evento.dataTransfer.dropEffect = 'copy';
  });
  areaDeSoltura.addEventListener('drop', (evento) => {
    if (!arrastado) return;
    const no = arrastado;
    arrastado = null;
    const alvo = canvas.alvoDeSoltura(evento.clientX, evento.clientY);
    if (!alvo) return;
    evento.preventDefault();
    document.dispatchEvent(new CustomEvent(EVENTO_DE_SOLTURA, { detail: { no, ...alvo } }));
  });

  hospedeiro.replaceChildren(vazio);

  return {
    // Refaz a árvore do documento (ou o estado vazio). Chamar antes de canvas.mostrar, que avisa a seleção.
    mostrar(novo) {
      fecharMenu();
      if (novo !== documento) {
        chaveDoFoco = 'raiz';
        noDoFoco = null;
        hospedeiro.scrollTop = 0;
      }
      documento = novo;
      if (!novo) {
        modelo = null;
        itemDoNo = new Map();
        hospedeiro.replaceChildren(vazio);
        return;
      }
      modelo = montarModelo(novo.doc, novo.nome);
      itemDoNo = indexarPorNo(modelo);
      if (arvore.parentNode !== hospedeiro) hospedeiro.replaceChildren(arvore);
      desenhar();
    },
    // Seleção do canvas: marca os itens, abre os ancestrais recolhidos e rola até o principal.
    // A rolagem só acontece quando a seleção mudou: redesenho, edição e zoom avisam a mesma seleção de novo.
    marcar(nos) {
      const mudou =
        nos.length !== selecionados.length || nos.some((no, i) => no !== selecionados[i]);
      selecionados = nos;
      if (!modelo) return;
      const itens = nos.map((no) => itemDoNo.get(no)).filter(Boolean);
      const abriu = itens.map(revelar).some(Boolean);
      if (abriu) desenhar();
      else aplicarSelecao();
      const principal = linhaDoItem.get(itens.at(-1));
      if (!principal) return;
      const comFoco = arvore.contains(document.activeElement);
      if (focoNaSelecao && comFoco) principal.focus({ preventScroll: true });
      else if (!comFoco) moverParada(principal);
      focoNaSelecao = false;
      if (mudou || abriu) principal.firstChild.scrollIntoView({ block: 'nearest' });
    },
  };
}
