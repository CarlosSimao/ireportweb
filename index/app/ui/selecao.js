// Seleção do designer (DESENHO.md 2.3): nós do JRXML, o último é o principal (recebe as alças e vai para o painel).
// Vários elementos podem estar selecionados juntos; banda ou relatório ficam sozinhos. Vai para o estadoDaInterface
// do histórico pelos caminhos de índices (dom.caminhoDoNo), e é restaurada por eles depois de desfazer ou refazer.

import { caminhoDoNo, noPeloCaminho } from '../nucleo/dom.js';
import { ALCAS } from '../nucleo/geometria.js';
import { reportElementDe } from '../nucleo/relatorio.js';
import { elemento } from './layout.js';

const NO_ELEMENTO = 1;

export function ehElementoGrafico(no) {
  return Boolean(no && reportElementDe(no));
}

export function criarSelecao(aoMudar) {
  let nos = [];
  const mudar = (lista) => {
    nos = [...new Set(lista.filter(Boolean))];
    aoMudar();
  };
  return {
    nos: () => [...nos],
    principal: () => nos.at(-1) ?? null,
    contem: (no) => nos.includes(no),
    elementos: () => nos.filter(ehElementoGrafico),
    definir: mudar,
    // Shift/Ctrl+clique: alterna entre elementos; banda ou relatório substituem a seleção.
    alternar(no) {
      if (!ehElementoGrafico(no) || !nos.every(ehElementoGrafico)) return mudar([no]);
      return mudar(nos.includes(no) ? nos.filter((outro) => outro !== no) : [...nos, no]);
    },
    // Laço com Shift/Ctrl: soma aos elementos já selecionados.
    acrescentar(lista) {
      mudar([...nos.filter(ehElementoGrafico), ...lista]);
    },
    limpar: () => mudar([]),
    // Depois de redesenhar: tira, sem avisar, o que não está mais na tela (ex.: excluído).
    manter(predicado) {
      nos = nos.filter(predicado);
    },
    estado: () => ({ selecao: nos.map(caminhoDoNo) }),
    restaurar(doc, estado) {
      const caminhos = estado?.selecao ?? [];
      mudar(
        caminhos
          .map((caminho) => noPeloCaminho(doc, caminho))
          .filter((no) => no?.nodeType === NO_ELEMENTO),
      );
    },
  };
}

// As 8 alças da caixa principal, em pixels de tela relativos à folha (fora do zoom, para manter o tamanho).
export function desenharAlcas(camada, { left, top, width, height }) {
  const posicoes = {
    nw: [0, 0],
    n: [0.5, 0],
    ne: [1, 0],
    e: [1, 0.5],
    se: [1, 1],
    s: [0.5, 1],
    sw: [0, 1],
    w: [0, 0.5],
  };
  camada.append(
    ...ALCAS.map((alca) => {
      const [fracaoX, fracaoY] = posicoes[alca];
      const no = elemento('div', { classe: `alca alca-${alca}`, atributos: { 'data-alca': alca } });
      no.style.setProperty('left', `${left + width * fracaoX}px`);
      no.style.setProperty('top', `${top + height * fracaoY}px`);
      return no;
    }),
  );
}
