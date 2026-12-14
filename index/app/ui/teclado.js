// Registro de atalhos do editor (DESENHO.md 2.3). Um ouvinte só, no document; cada módulo registra as próprias
// combinações ("Ctrl+Shift+ArrowUp", "Delete", "Ctrl++"). Ctrl e Cmd valem igual.
//
// - Com o foco em input, select, textarea ou [contenteditable], o atalho é ignorado. emCampo: true (Ctrl+S, Ctrl+Z,
//   Ctrl+Y) libera input e select, mas não o editor de texto (textarea e contenteditable). emTexto: true libera os
//   dois (Ctrl+S, card 11: no textarea, o padrão do navegador seria salvar a página).
// - escopo: elemento; o atalho só vale com o foco dentro dele (ou sem foco em lugar nenhum, no body).
//   Escopo oculto (aba do designer fora de vista, como na aba XML) não recebe o atalho.
// - Atalho que o navegador não deixa interceptar ou que é destrutivo se a página perder o foco é recusado no registro.
// - Quem já tratou a tecla (preventDefault, como a barra de ferramentas com as setas) tem prioridade.
// - A ação que devolve false não consumiu a tecla: o padrão do navegador segue.
// - Com um <dialog> modal aberto (confirmação de fechar, card 12), nenhum atalho age por trás dele.

const RESERVADOS = new Set([
  'Ctrl+W',
  'Ctrl+T',
  'Ctrl+N',
  ...Array.from({ length: 9 }, (_, indice) => `Ctrl+${indice + 1}`),
  'Alt+ArrowLeft',
  'Alt+ArrowRight',
  'Alt+ArrowUp',
  'Alt+ArrowDown',
  'F5',
]);
const CAMPOS = new Set(['INPUT', 'SELECT']);
const EDITORES_DE_TEXTO = new Set(['TEXTAREA']);
const LETRA_OU_DIGITO = /^[a-z0-9]$/i;

const registrados = new Map();
let ouvindo = false;

// Símbolos (+, -, ?, =) já dependem do Shift no layout do teclado: o Shift não entra na combinação deles.
function combinacaoDoEvento(evento) {
  const tecla = evento.key.length === 1 ? evento.key.toUpperCase() : evento.key;
  const simbolo = evento.key.length === 1 && !LETRA_OU_DIGITO.test(evento.key);
  return [
    evento.ctrlKey || evento.metaKey ? 'Ctrl' : null,
    evento.altKey ? 'Alt' : null,
    evento.shiftKey && !simbolo ? 'Shift' : null,
    tecla === ' ' ? 'Space' : tecla,
  ]
    .filter(Boolean)
    .join('+');
}

export function registrarAtalho(
  combinacoes,
  acao,
  { emCampo = false, emTexto = false, escopo = null } = {},
) {
  for (const combinacao of [combinacoes].flat()) {
    if (RESERVADOS.has(combinacao))
      throw new Error(`Atalho reservado ao navegador: ${combinacao}.`);
    if (registrados.has(combinacao)) throw new Error(`Atalho já registrado: ${combinacao}.`);
    registrados.set(combinacao, { acao, emCampo, emTexto, escopo });
  }
  if (!ouvindo) {
    document.addEventListener('keydown', tratarTecla);
    ouvindo = true;
  }
}

function tratarTecla(evento) {
  if (evento.defaultPrevented || evento.isComposing) return;
  const atalho = registrados.get(combinacaoDoEvento(evento));
  if (!atalho || !vale(atalho, evento.target)) return;
  if (atalho.acao(evento) === false) return;
  evento.preventDefault();
}

function vale({ emCampo, emTexto, escopo }, alvo) {
  if (document.querySelector('dialog:modal')) return false;
  if ((EDITORES_DE_TEXTO.has(alvo.tagName) || alvo.isContentEditable) && !emTexto) return false;
  if (CAMPOS.has(alvo.tagName) && !emCampo && !emTexto) return false;
  if (escopo?.closest('[hidden]')) return false;
  return !escopo || alvo === document.body || escopo.contains(alvo);
}
