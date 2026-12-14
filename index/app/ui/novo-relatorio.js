// "Novo" na barra (card 8, DESENHO.md 2.5): menu com A4 retrato, A4 paisagem e subrelatório, gerados pela fábrica e
// abertos como documento local. O menu fica fora da barra para as setas dele não andarem pelo tabindex da barra.

import { novoRelatorio } from '../nucleo/fabrica.js';
import { botao, elemento } from './layout.js';

const OPCOES = [
  { modelo: 'a4-retrato', rotulo: 'A4 retrato', arquivo: 'relatorio.jrxml' },
  { modelo: 'a4-paisagem', rotulo: 'A4 paisagem', arquivo: 'relatorio.jrxml' },
  { modelo: 'subrelatorio', rotulo: 'Subrelatório', arquivo: 'subrelatorio.jrxml' },
];
const DISTANCIA_DO_BOTAO = 2;

// Devolve as opções ({rotulo, aoClicar}) para o estado vazio do canvas (card 18).
export function criarNovoRelatorio({ layout, documentos }) {
  const criar = (modelo, arquivo) =>
    documentos.abrir({ nome: arquivo, texto: novoRelatorio(modelo), origem: { tipo: 'local' } });
  const itens = OPCOES.map(({ modelo, rotulo, arquivo }) => {
    const item = elemento('button', {
      classe: 'menu-item',
      texto: rotulo,
      atributos: { type: 'button', role: 'menuitem', tabindex: '-1' },
    });
    item.addEventListener('click', () => {
      fechar();
      criar(modelo, arquivo);
    });
    return item;
  });
  const menu = elemento(
    'div',
    {
      classe: 'menu',
      atributos: { role: 'menu', id: 'menu-novo', 'aria-label': 'Novo relatório' },
    },
    itens,
  );
  menu.hidden = true;
  document.body.append(menu);

  const abrirMenu = botao({ rotulo: 'Novo ▾', titulo: 'Novo relatório', aoClicar: alternar });
  abrirMenu.setAttribute('aria-haspopup', 'menu');
  abrirMenu.setAttribute('aria-controls', menu.id);
  abrirMenu.setAttribute('aria-expanded', 'false');
  layout.registrarGrupo('Novo', [abrirMenu]);

  function alternar() {
    if (!menu.hidden) {
      fechar();
      return;
    }
    const caixa = abrirMenu.getBoundingClientRect();
    menu.style.setProperty('left', `${caixa.left}px`);
    menu.style.setProperty('top', `${caixa.bottom + DISTANCIA_DO_BOTAO}px`);
    menu.hidden = false;
    abrirMenu.setAttribute('aria-expanded', 'true');
    itens[0].focus();
  }

  function fechar({ devolverFoco = true } = {}) {
    if (menu.hidden) return;
    menu.hidden = true;
    abrirMenu.setAttribute('aria-expanded', 'false');
    if (devolverFoco && menu.contains(document.activeElement)) abrirMenu.focus();
  }

  menu.addEventListener('keydown', (evento) => {
    const atual = itens.indexOf(document.activeElement);
    const destino = { ArrowDown: atual + 1, ArrowUp: atual - 1, Home: 0, End: itens.length - 1 }[
      evento.key
    ];
    if (destino !== undefined) {
      evento.preventDefault();
      itens[(destino + itens.length) % itens.length].focus();
    } else if (evento.key === 'Escape' || evento.key === 'Tab') {
      // O menu fica no fim do body: o Tab sairia da página. Fecha e devolve o foco ao botão.
      evento.preventDefault();
      evento.stopPropagation();
      fechar();
    }
  });
  // Clique fora fecha sem roubar o foco de quem foi clicado.
  document.addEventListener('pointerdown', (evento) => {
    if (!menu.contains(evento.target) && !abrirMenu.contains(evento.target))
      fechar({ devolverFoco: false });
  });

  return OPCOES.map(({ modelo, rotulo, arquivo }) => ({
    rotulo,
    aoClicar: () => criar(modelo, arquivo),
  }));
}
