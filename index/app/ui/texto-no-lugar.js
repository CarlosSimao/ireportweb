// Edição rápida no canvas (card 10, DESENHO.md 2.3): Enter, F2 ou duplo clique num texto fixo abrem o texto dele
// no lugar; num campo de texto, abrem o editor de expressão (aoEditarExpressao, card 14).
// No editor: Enter confirma (um passo de desfazer), Shift+Enter quebra a linha, Esc cancela; sair do campo confirma.
// O editor também confirma antes de o canvas redesenhar (zoom, outra edição) e antes de um clique fora dele no canvas
// virar seleção ou arrasto: o texto digitado nunca se perde nem é gravado pela metade.

import { ehElemento, estaNoDocumento } from '../nucleo/dom.js';
import {
  gravarPropriedade,
  lerPropriedade,
  propriedadePorId,
  validarValor,
} from '../nucleo/propriedades-def.js';
import { EVENTO_ANTES_DE_REDESENHAR } from './canvas.js';
import { elemento } from './layout.js';
import { registrarAtalho } from './teclado.js';

const TEXTO = 'text';
const CLASSE_DO_EDITOR = 'edicao-no-lugar';

export function ligarEdicaoNoLugar({ canvas, aoEditarExpressao }) {
  const { area } = canvas;
  // Fecha o editor aberto (confirmar: grava o texto); null sem editor.
  let fecharEditor = null;

  function editar(no) {
    if (ehElemento(no, 'textField')) {
      aoEditarExpressao(no);
      return true;
    }
    const propriedade = ehElemento(no, 'staticText') && propriedadePorId(no, TEXTO);
    const caixa = propriedade && canvas.caixaDoNo(no);
    if (!caixa) return false;
    abrirEditor(no, propriedade, caixa);
    return true;
  }

  function abrirEditor(no, propriedade, caixa) {
    const original = lerPropriedade(no, propriedade).valor ?? '';
    const campo = elemento('textarea', {
      classe: CLASSE_DO_EDITOR,
      atributos: { 'aria-label': 'Texto do elemento', spellcheck: 'false' },
    });
    campo.value = original;
    fecharEditor = (confirmar) => {
      fecharEditor = null;
      const texto = campo.value;
      campo.remove();
      if (!confirmar || texto === original || !estaNoDocumento(no)) return;
      canvas.editar(() =>
        gravarPropriedade(no, propriedade, validarValor(propriedade, texto, no).valor),
      );
    };
    campo.addEventListener('keydown', (evento) => {
      const confirmar = evento.key === 'Enter' && !evento.shiftKey;
      if (!confirmar && evento.key !== 'Escape') return;
      evento.preventDefault();
      fecharEditor?.(confirmar);
      area.focus({ preventScroll: true });
    });
    campo.addEventListener('blur', () => fecharEditor?.(true));
    // O clique dentro do editor posiciona o cursor: não pode virar seleção nem arrasto no canvas.
    campo.addEventListener('pointerdown', (evento) => evento.stopPropagation());
    caixa.append(campo);
    campo.focus();
    campo.select();
  }

  // Clique fora do editor: confirma antes do gesto. A gravação redesenha o canvas e tira da página o alvo do clique;
  // então o clique é refeito sobre o que está agora sob o ponteiro.
  function confirmarAntesDoClique(evento) {
    if (!fecharEditor || evento.target.closest(`.${CLASSE_DO_EDITOR}`)) return;
    fecharEditor(true);
    if (evento.target.isConnected) return;
    evento.stopPropagation();
    evento.preventDefault();
    document
      .elementFromPoint(evento.clientX, evento.clientY)
      ?.dispatchEvent(new PointerEvent(evento.type, evento));
  }

  area.addEventListener('pointerdown', confirmarAntesDoClique, true);
  area.addEventListener(EVENTO_ANTES_DE_REDESENHAR, () => fecharEditor?.(true));
  registrarAtalho(
    ['Enter', 'F2'],
    () => {
      const nos = canvas.selecionados();
      return nos.length === 1 && editar(nos[0]);
    },
    { escopo: area },
  );
  // Com a captura do ponteiro do arrasto, o dblclick chega com alvo no próprio canvas: vale o que está sob o ponto.
  area.addEventListener('dblclick', (evento) => {
    const alvo = document.elementFromPoint(evento.clientX, evento.clientY);
    if (!alvo || alvo.closest(`.${CLASSE_DO_EDITOR}, .divisor-alca`)) return;
    const no = canvas.noNaTela(alvo);
    if (no) editar(no);
  });
}
