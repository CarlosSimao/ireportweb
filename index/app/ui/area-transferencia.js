// Área de transferência do designer (card 7, DESENHO.md 2.3): Ctrl+C, Ctrl+X e Ctrl+V pelos eventos copy, cut e
// paste do navegador, com o fragmento XML em text/plain. Por isso cola entre os documentos abertos, entre abas do
// navegador e de um editor de texto. Ctrl+D duplica.
// - Do que é colado, só o text/plain é lido, e ele passa pelas conversões do JR 4.0.0 (sem uuid) e vira nós do
//   documento de destino, no namespace dele. Nada vai para innerHTML: o canvas desenha por textContent.
// - Valem com o foco no canvas (ou em nenhum lugar, sem texto selecionado na página) e com o designer à vista.
// - Colar vai para o contentor do elemento principal ou para a banda selecionada, na posição que os elementos tinham;
//   o grupo é empurrado para dentro se passar da borda e é recusado se não couber (decisão do card 4).
// - Recortar, colar e duplicar são um passo de desfazer cada; os elementos novos ficam selecionados.

import { ehElemento } from '../nucleo/dom.js';
import {
  adequarAoDestino,
  elementosDoFragmento,
  fragmentoDosElementos,
} from '../nucleo/fragmento.js';
import {
  colocarNoContentor,
  contentorDoElemento,
  deslocar,
  limitarDeslocamento,
  limitesDoDeslocamento,
  ordemDoDocumento,
  recusaDoContentor,
  removerElementos,
  semDescendentesDeOutros,
} from '../nucleo/geometria.js';
import { ErroDeAbertura, ErroDeXml } from '../nucleo/xml.js';
import { ehElementoGrafico } from './selecao.js';
import { registrarAtalho } from './teclado.js';

// documento(): o documento mostrado no canvas (ou null); passo(): passo da grade, o deslocamento da cópia duplicada;
// gravarPendente(): grava a seta segurada antes de ler as posições; editar devolve se gravou.
export function ligarAreaDeTransferencia({
  layout,
  rolagem,
  selecao,
  documento,
  editar,
  ocupado,
  passo,
  gravarPendente,
}) {
  // Com o foco fora de tudo (body), texto selecionado na página é do navegador.
  function vale(evento) {
    if (!documento() || ocupado() || rolagem.closest('[hidden]')) return false;
    if (rolagem.contains(evento.target)) return true;
    return evento.target === document.body && document.getSelection().isCollapsed;
  }

  function copiar(evento) {
    const nos = selecao.elementos();
    if (!vale(evento) || !nos.length) return null;
    gravarPendente();
    evento.clipboardData.setData('text/plain', fragmentoDosElementos(nos));
    evento.preventDefault();
    return nos;
  }

  function destinoDaColagem() {
    const principal = selecao.principal();
    if (ehElementoGrafico(principal)) return contentorDoElemento(principal);
    return principal && ehElemento(principal, 'band') ? principal : null;
  }

  function colar(texto) {
    const destino = destinoDaColagem();
    if (!destino) {
      layout.avisar('Nada colado: selecione a banda ou um elemento onde colar.');
      return;
    }
    const doc = documento().doc;
    const fragmento = lerFragmento(texto, doc, layout);
    if (!fragmento) return;
    const { elementos, conversoes } = fragmento;
    const { ajustes, avisos, recusa: semReferencia } = adequarAoDestino(elementos, doc);
    const recusa = semReferencia ?? recusaDoContentor(destino, elementos);
    if (recusa) {
      layout.avisar(`Nada colado. ${recusa}`);
      return;
    }
    gravarPendente();
    if (!editar(() => colocarNoContentor(destino, elementos))) return;
    selecao.definir(elementos);
    const mudancas = [...conversoes, ...ajustes];
    if (mudancas.length) layout.avisar(`Colado com ajustes para o JR 4.0.0: ${mudancas.join(' ')}`);
    avisos.forEach((aviso) => layout.avisar(aviso));
  }

  // Cada cópia entra no contentor do original, por cima, um passo da grade para baixo e para a direita (até a borda).
  function duplicar() {
    if (!documento() || ocupado()) return false;
    gravarPendente();
    const nos = ordemDoDocumento(semDescendentesDeOutros(selecao.elementos()));
    if (!nos.length) return true;
    const doc = documento().doc;
    const copias = nos.map(
      (no) => elementosDoFragmento(fragmentoDosElementos([no]), doc).elementos[0],
    );
    const gravou = editar(() => {
      nos.forEach((no, indice) => colocarNoContentor(contentorDoElemento(no), [copias[indice]]));
      const { dx, dy } = limitarDeslocamento(
        { dx: passo(), dy: passo() },
        limitesDoDeslocamento(copias),
      );
      copias.forEach((copia) => deslocar(copia, dx, dy));
    });
    if (gravou) selecao.definir(copias);
    return true;
  }

  document.addEventListener('copy', copiar);
  document.addEventListener('cut', (evento) => {
    const nos = copiar(evento);
    if (nos) editar(() => removerElementos(nos));
  });
  document.addEventListener('paste', (evento) => {
    if (!vale(evento)) return;
    evento.preventDefault();
    colar(evento.clipboardData.getData('text/plain'));
  });
  registrarAtalho('Ctrl+D', duplicar, { escopo: rolagem });
}

// Elementos do texto colado, ou null com o motivo avisado (texto que não é XML ou sem elemento de relatório).
function lerFragmento(texto, doc, layout) {
  let fragmento;
  try {
    fragmento = elementosDoFragmento(texto, doc);
  } catch (erro) {
    if (!(erro instanceof ErroDeXml || erro instanceof ErroDeAbertura)) throw erro;
    layout.avisar(`Nada colado: o texto não é JRXML de elementos do relatório. ${erro.message}`);
    return null;
  }
  if (fragmento.elementos.length) return fragmento;
  layout.avisar('Nada colado: a área de transferência não tem elementos de relatório (JRXML).');
  return null;
}
