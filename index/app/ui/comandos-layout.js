// Comandos de layout do iReport (card 7, Format do iReport 4.0.1): alinhar, mesmo tamanho, distribuir e ordem z, nos
// menus Alinhar▾ Distribuir▾ Tamanho▾ Ordem▾ da barra (DESENHO.md 2.2) e em Ctrl+Shift+] e Ctrl+Shift+[ (2.3).
// A referência de alinhar e de mesmo tamanho é o elemento principal (o último clicado, com as alças). Cada comando é
// um único documentos.editar (um passo de desfazer); comando que não muda nada não grava.
//
// Os menus são popover (fecham com Esc e com clique fora) e ficam no body, fora da barra: a barra trata todo botão
// dela como parada de Tab móvel, e item de menu fechado não pode receber foco.

import {
  aplicarGeometrias,
  caixaAbsoluta,
  geometriasAlinhadas,
  geometriasComMesmoTamanho,
  geometriasDistribuidas,
  ordemMuda,
  reordenar,
  semDescendentesDeOutros,
} from '../nucleo/geometria.js';
import { geometria } from '../nucleo/relatorio.js';
import { botao, elemento } from './layout.js';
import { registrarAtalho } from './teclado.js';

const SEPARADOR = null;
const TECLAS_DO_MENU = { ArrowDown: 1, ArrowUp: -1 };

const alinharPeloPrincipal = (lado) => (nos, principal) =>
  geometriasAlinhadas(nos, lado, caixaAbsoluta(principal));
const alinharAoContentor = (lado) => (nos) => geometriasAlinhadas(nos, lado);
const igualarAoPrincipal = (dimensoes) => (nos, principal) =>
  geometriasComMesmoTamanho(nos, dimensoes, geometria(principal));

// minimo: quantos elementos a seleção precisa ter. geometrias(nos, principal) → Map nó → geometria nova.
const MENUS = [
  {
    rotulo: 'Alinhar',
    itens: [
      { rotulo: 'À esquerda', minimo: 2, geometrias: alinharPeloPrincipal('esquerda') },
      {
        rotulo: 'Ao centro (horizontal)',
        minimo: 2,
        geometrias: alinharPeloPrincipal('centroHorizontal'),
      },
      { rotulo: 'À direita', minimo: 2, geometrias: alinharPeloPrincipal('direita') },
      { rotulo: 'Ao topo', minimo: 2, geometrias: alinharPeloPrincipal('topo') },
      {
        rotulo: 'Ao meio (vertical)',
        minimo: 2,
        geometrias: alinharPeloPrincipal('centroVertical'),
      },
      { rotulo: 'À base', minimo: 2, geometrias: alinharPeloPrincipal('base') },
      SEPARADOR,
      { rotulo: 'À esquerda da banda', minimo: 1, geometrias: alinharAoContentor('esquerda') },
      {
        rotulo: 'Centralizar na banda (horizontal)',
        minimo: 1,
        geometrias: alinharAoContentor('centroHorizontal'),
      },
      { rotulo: 'À direita da banda', minimo: 1, geometrias: alinharAoContentor('direita') },
      { rotulo: 'Ao topo da banda', minimo: 1, geometrias: alinharAoContentor('topo') },
      {
        rotulo: 'Centralizar na banda (vertical)',
        minimo: 1,
        geometrias: alinharAoContentor('centroVertical'),
      },
      { rotulo: 'À base da banda', minimo: 1, geometrias: alinharAoContentor('base') },
    ],
    titulo:
      'Alinhar ao elemento principal (o último clicado) ou à banda; dentro de frame, ao frame',
  },
  {
    rotulo: 'Distribuir',
    itens: [
      { rotulo: 'Na horizontal', minimo: 3, geometrias: (nos) => geometriasDistribuidas(nos, 'x') },
      { rotulo: 'Na vertical', minimo: 3, geometrias: (nos) => geometriasDistribuidas(nos, 'y') },
    ],
    titulo: 'Espaços iguais entre 3 ou mais elementos; o primeiro e o último ficam parados',
  },
  {
    rotulo: 'Tamanho',
    itens: [
      { rotulo: 'Mesma largura', minimo: 2, geometrias: igualarAoPrincipal(['width']) },
      { rotulo: 'Mesma altura', minimo: 2, geometrias: igualarAoPrincipal(['height']) },
      { rotulo: 'Mesmo tamanho', minimo: 2, geometrias: igualarAoPrincipal(['width', 'height']) },
    ],
    titulo: 'Igualar ao elemento principal (o último clicado)',
  },
  {
    rotulo: 'Ordem',
    itens: [
      { rotulo: 'Trazer para frente', atalho: 'Ctrl+Shift+]', minimo: 1, sentido: 'frente' },
      { rotulo: 'Enviar para trás', atalho: 'Ctrl+Shift+[', minimo: 1, sentido: 'tras' },
    ],
    titulo: 'Ordem z: quem vem depois no arquivo fica por cima',
  },
];

// ocupado(): sem documento ou com gesto em andamento. Com o designer oculto (aba XML à vista), nada vale.
// gravarPendente(): grava a seta segurada antes de calcular, para o comando partir das posições que estão na tela.
export function registrarComandosDeLayout({
  layout,
  rolagem,
  selecao,
  editar,
  ocupado,
  gravarPendente,
}) {
  const indisponivel = () => ocupado() || Boolean(rolagem.closest('[hidden]'));
  const elementosSelecionados = () => semDescendentesDeOutros(selecao.elementos());

  function executar(item) {
    const nos = elementosSelecionados();
    if (indisponivel() || nos.length < item.minimo) return false;
    gravarPendente();
    if (item.sentido) {
      if (ordemMuda(nos, item.sentido)) editar(() => reordenar(nos, item.sentido));
      return true;
    }
    const novas = item.geometrias(nos, selecao.principal());
    if (novas.size) editar(() => aplicarGeometrias(novas));
    return true;
  }

  const contexto = { executar, indisponivel, elementosSelecionados, rolagem };
  layout.registrarGrupo(
    'Layout',
    MENUS.map((menu) => criarMenu(menu, contexto)),
  );
  const [frente, tras] = MENUS.at(-1).itens;
  // Ctrl+Shift+] chega como "}" (e "[" como "{") no layout americano e no ABNT2; com Shift, o símbolo já é a tecla.
  registrarAtalho('Ctrl+}', () => executar(frente), { escopo: rolagem });
  registrarAtalho('Ctrl+{', () => executar(tras), { escopo: rolagem });
}

function criarMenu({ rotulo, itens, titulo }, contexto) {
  const lista = elemento('div', {
    classe: 'menu-de-layout',
    atributos: { popover: 'auto', role: 'menu', 'aria-label': rotulo },
  });
  const disparador = botao({ rotulo: `${rotulo} ▾`, titulo });
  disparador.setAttribute('aria-haspopup', 'menu');
  disparador.setAttribute('aria-expanded', 'false');
  disparador.popoverTargetElement = lista;
  const botoes = itens.map((item) =>
    item === SEPARADOR
      ? elemento('div', { classe: 'menu-separador', atributos: { role: 'separator' } })
      : itemDoMenu(item, lista, contexto),
  );
  lista.append(...botoes);
  document.body.append(lista);
  lista.addEventListener('beforetoggle', (evento) => {
    if (evento.newState !== 'open') return;
    const caixa = disparador.getBoundingClientRect();
    lista.style.setProperty('left', `${caixa.left}px`);
    lista.style.setProperty('top', `${caixa.bottom}px`);
    const quantidade = contexto.indisponivel() ? 0 : contexto.elementosSelecionados().length;
    for (const [indice, item] of itens.entries()) {
      if (item !== SEPARADOR) botoes[indice].disabled = quantidade < item.minimo;
    }
  });
  lista.addEventListener('toggle', (evento) => {
    const aberto = evento.newState === 'open';
    disparador.setAttribute('aria-expanded', String(aberto));
    if (aberto) itensAtivos(lista)[0]?.focus();
  });
  lista.addEventListener('keydown', (evento) => andarNoMenu(evento, lista));
  return disparador;
}

function itemDoMenu(item, lista, { executar, rolagem }) {
  const titulo = item.atalho ? `${item.rotulo} (${item.atalho})` : undefined;
  const no = botao({ rotulo: item.rotulo, titulo, classe: 'menu-item' });
  no.setAttribute('role', 'menuitem');
  no.addEventListener('click', () => {
    lista.hidePopover();
    rolagem.focus({ preventScroll: true });
    executar(item);
  });
  return no;
}

function itensAtivos(lista) {
  return [...lista.querySelectorAll('.menu-item:not(:disabled)')];
}

// Setas andam entre os itens ativos, voltando ao início na ponta; Home e End vão às pontas.
function andarNoMenu(evento, lista) {
  const ativos = itensAtivos(lista);
  if (!ativos.length) return;
  const atual = ativos.indexOf(document.activeElement);
  let destino;
  if (evento.key in TECLAS_DO_MENU) {
    const passo = TECLAS_DO_MENU[evento.key];
    const partida = atual < 0 && passo < 0 ? 0 : atual;
    destino = (partida + passo + ativos.length) % ativos.length;
  } else if (evento.key === 'Home') destino = 0;
  else if (evento.key === 'End') destino = ativos.length - 1;
  else return;
  evento.preventDefault();
  ativos[destino].focus();
}
