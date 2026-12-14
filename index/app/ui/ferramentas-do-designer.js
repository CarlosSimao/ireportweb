// Ferramentas do designer (card 4): barra (desfazer/refazer, grade, snap, passo da grade e zoom), preferências delas
// (DESENHO.md 2.7) e atalhos de geometria (DESENHO.md 2.3), pelo registro de teclado.js. O canvas entrega as ações.

import { ehElemento } from '../nucleo/dom.js';
import {
  areaDoElemento,
  contentorDoElemento,
  definirGeometria,
  limitarDeslocamento,
  limitesDoDeslocamento,
  removerElementos,
  semDescendentesDeOutros,
  tamanhoPorTeclado,
} from '../nucleo/geometria.js';
import { elementos, geometria } from '../nucleo/relatorio.js';
import { botao, elemento } from './layout.js';
import { gravarPreferencia, lerPreferencia } from './preferencias.js';
import { ehElementoGrafico } from './selecao.js';
import { registrarAtalho } from './teclado.js';

export const ESCALAS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];
export const ESCALA_MINIMA = ESCALAS[0];
export const ESCALA_MAXIMA = ESCALAS.at(-1);
const PORCENTO = 100;
const PASSO_DA_GRADE_PADRAO = 10;
const PASSO_DA_GRADE_MAXIMO = 100;

export function escalaSalva() {
  const salva = Number(lerPreferencia('zoom'));
  return Number.isFinite(salva) && salva >= ESCALA_MINIMA && salva <= ESCALA_MAXIMA ? salva : 1;
}

export function opcoesSalvas() {
  const passo = Number(lerPreferencia('passo-da-grade'));
  return {
    grade: lerPreferencia('grade') === 'sim',
    snap: lerPreferencia('snap') !== 'nao',
    passo: passoValido(passo) ? passo : PASSO_DA_GRADE_PADRAO,
  };
}

function passoValido(passo) {
  return Number.isInteger(passo) && passo >= 1 && passo <= PASSO_DA_GRADE_MAXIMO;
}

const SETAS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

// Barra (desfazer/refazer, grade, snap, passo e zoom) e atalhos do designer (DESENHO.md 2.3). Setas, Delete e Ctrl+A
// valem só com o foco no canvas; desfazer, refazer, zoom, grade e snap valem em qualquer lugar fora do editor de texto.
// Enter e F2 ficam reservados para a edição no lugar (card 10).
export function registrarComandos({
  layout,
  rolagem,
  selecao,
  opcoes,
  zoom,
  editar,
  redesenhar,
  mostrarGeometria,
  ...acoes
}) {
  const noCanvas = { escopo: rolagem };
  const teclado = criarEdicaoPorTeclado({ selecao, editar, mostrarGeometria, ...acoes });
  const desfazer = () => {
    teclado.gravarPendente();
    acoes.desfazer();
  };
  const refazer = () => {
    teclado.gravarPendente();
    acoes.refazer();
  };
  const botaoDesfazer = botao({
    icone: '↶',
    titulo: 'Desfazer (Ctrl+Z)',
    aoClicar: desfazer,
  });
  const botaoRefazer = botao({ icone: '↷', titulo: 'Refazer (Ctrl+Y)', aoClicar: refazer });
  layout.registrarGrupo('Histórico', [botaoDesfazer, botaoRefazer]);

  const alternar = (chave, valorSalvo) => () => {
    if (acoes.emGesto()) return;
    opcoes[chave] = !opcoes[chave];
    gravarPreferencia(chave, opcoes[chave] ? 'sim' : valorSalvo);
    atualizarBotoes();
    if (chave === 'grade') redesenhar();
  };
  const alternarGrade = alternar('grade', 'nao');
  const alternarSnap = alternar('snap', 'nao');
  const botaoGrade = botao({
    rotulo: 'Grade',
    titulo: 'Mostrar a grade (Ctrl+G)',
    aoClicar: alternarGrade,
  });
  const botaoSnap = botao({
    rotulo: 'Snap',
    titulo: 'Encaixar na grade e nos elementos (Ctrl+Shift+G); Alt durante o gesto desliga',
    aoClicar: alternarSnap,
  });
  const campoPasso = campoDoPasso(opcoes, redesenhar, acoes.emGesto);
  layout.registrarGrupo('Grade e snap', [botaoGrade, botaoSnap, campoPasso]);

  const seletorDeZoom = seletorDoZoom(zoom);
  layout.registrarGrupo('Zoom', [seletorDeZoom.seletor]);

  function atualizarBotoes() {
    botaoGrade.setAttribute('aria-pressed', String(opcoes.grade));
    botaoSnap.setAttribute('aria-pressed', String(opcoes.snap));
  }
  atualizarBotoes();

  for (const [tecla, [x, y]] of Object.entries(SETAS)) {
    const passo = () => opcoes.passo;
    registrarAtalho(tecla, (evento) => teclado.mover(evento, x, y), noCanvas);
    registrarAtalho(
      `Shift+${tecla}`,
      (evento) => teclado.mover(evento, x * passo(), y * passo()),
      noCanvas,
    );
    registrarAtalho(`Ctrl+${tecla}`, (evento) => teclado.redimensionar(evento, x, y), noCanvas);
    registrarAtalho(
      `Ctrl+Shift+${tecla}`,
      (evento) => teclado.redimensionar(evento, x * passo(), y * passo()),
      noCanvas,
    );
  }
  registrarAtalho(
    'Delete',
    () => {
      const nos = selecao.elementos();
      if (!nos.length || acoes.ocupado()) return false;
      teclado.gravarPendente();
      editar(() => removerElementos(nos));
      return true;
    },
    noCanvas,
  );
  registrarAtalho('Ctrl+A', () => selecionarTudoNoContentor(selecao), noCanvas);
  registrarAtalho('Ctrl+Z', desfazer, { emCampo: true });
  registrarAtalho(['Ctrl+Y', 'Ctrl+Shift+Z'], refazer, { emCampo: true });
  registrarAtalho(['Ctrl++', 'Ctrl+='], () => zoom.passo(1));
  registrarAtalho('Ctrl+-', () => zoom.passo(-1));
  registrarAtalho('Ctrl+0', () => zoom.definir(1));
  registrarAtalho('Ctrl+G', alternarGrade);
  registrarAtalho('Ctrl+Shift+G', alternarSnap);

  return {
    // Grava a seta segurada que ainda está só no HTML (o canvas chama antes de toda edição).
    gravarPendente: teclado.gravarPendente,
    atualizar(documento) {
      botaoDesfazer.disabled = !documento?.historico.podeDesfazer();
      botaoRefazer.disabled = !documento?.historico.podeRefazer();
      seletorDeZoom.mostrar(zoom.atual());
    },
  };
}

// Ctrl+A: todos os elementos da banda ou do frame do foco (o contentor do elemento principal, ou a banda
// selecionada). Sem contentor, só impede o "selecionar tudo" da página.
function selecionarTudoNoContentor(selecao) {
  const principal = selecao.principal();
  if (!principal) return;
  const contentor = ehElementoGrafico(principal)
    ? contentorDoElemento(principal)
    : ehElemento(principal, 'band')
      ? principal
      : null;
  if (contentor) selecao.definir(elementos(contentor));
}

function campoDoPasso(opcoes, redesenhar, emGesto) {
  const campo = elemento('input', {
    classe: 'campo-passo',
    atributos: {
      type: 'number',
      min: '1',
      max: String(PASSO_DA_GRADE_MAXIMO),
      step: '1',
      'aria-label': 'Passo da grade (pt)',
      title: 'Passo da grade e de Shift+setas (pt)',
    },
  });
  campo.value = String(opcoes.passo);
  campo.addEventListener('change', () => {
    const passo = Number(campo.value);
    if (!passoValido(passo) || emGesto()) {
      campo.value = String(opcoes.passo);
      return;
    }
    opcoes.passo = passo;
    gravarPreferencia('passo-da-grade', String(passo));
    redesenhar();
  });
  return campo;
}

function seletorDoZoom(zoom) {
  const personalizada = elemento('option', { atributos: { value: 'personalizada', hidden: '' } });
  const seletor = elemento(
    'select',
    {
      classe: 'seletor-de-zoom',
      atributos: { 'aria-label': 'Zoom', title: 'Zoom (Ctrl+roda, Ctrl++, Ctrl+-, Ctrl+0)' },
    },
    [
      personalizada,
      ...ESCALAS.map((valor) =>
        elemento('option', { texto: `${valor * PORCENTO}%`, atributos: { value: String(valor) } }),
      ),
      elemento('option', { texto: 'Ajustar à largura', atributos: { value: 'largura' } }),
    ],
  );
  // Escala fora da lista (ajustar à largura) aparece na opção escondida, com a porcentagem.
  const mostrar = (escala) => {
    personalizada.textContent = `${Math.round(escala * PORCENTO)}%`;
    seletor.value = ESCALAS.includes(escala) ? String(escala) : 'personalizada';
  };
  seletor.addEventListener('change', () => {
    if (seletor.value === 'largura') zoom.ajustarALargura();
    else zoom.definir(Number(seletor.value));
    mostrar(zoom.atual());
  });
  return { seletor, mostrar };
}

// Setas e Ctrl+setas dentro do contentor de cada elemento (limitesDoDeslocamento, tamanhoPorTeclado). O primeiro
// toque grava um passo na hora; a repetição da tecla segurada mexe só no HTML e grava um passo ao soltar a tecla (ou
// ao perder o foco): sem um snapshot da raiz (cloneNode) por repetição.
function criarEdicaoPorTeclado({ selecao, editar, mostrarGeometria, ocupado }) {
  let pendente = null;

  function gravar(novas) {
    editar(() => novas.forEach((nova, no) => definirGeometria(no, nova)));
  }

  function gravarPendente() {
    if (!pendente) return;
    const novas = pendente;
    pendente = null;
    gravar(novas);
  }

  // calcular(nos, geometriaDe) devolve Map nó → geometria nova, ou null se nada muda.
  function aplicar(evento, calcular) {
    const nos = semDescendentesDeOutros(selecao.elementos());
    if (!nos.length || ocupado()) return false;
    if (!evento.repeat || (pendente && !nos.every((no) => pendente.has(no)))) gravarPendente();
    const geometriaDe = (no) => pendente?.get(no) ?? geometria(no);
    const novas = calcular(nos, geometriaDe);
    if (!novas) return true;
    if (!evento.repeat) {
      gravar(novas);
      return true;
    }
    pendente = novas;
    novas.forEach((nova, no) => mostrarGeometria(no, nova));
    return true;
  }

  document.addEventListener('keyup', gravarPendente);
  window.addEventListener('blur', gravarPendente);

  return {
    gravarPendente,
    mover: (evento, dx, dy) =>
      aplicar(evento, (nos, geometriaDe) => {
        const d = limitarDeslocamento({ dx, dy }, limitesDoDeslocamento(nos, geometriaDe));
        if (!d.dx && !d.dy) return null;
        return new Map(
          nos.map((no) => {
            const atual = geometriaDe(no);
            return [no, { ...atual, x: atual.x + d.dx, y: atual.y + d.dy }];
          }),
        );
      }),
    redimensionar: (evento, dLargura, dAltura) =>
      aplicar(evento, (nos, geometriaDe) => {
        const novas = new Map(
          nos.map((no) => [
            no,
            tamanhoPorTeclado(geometriaDe(no), areaDoElemento(no), dLargura, dAltura),
          ]),
        );
        const mudou = nos.some((no) => {
          const atual = geometriaDe(no);
          const nova = novas.get(no);
          return nova.width !== atual.width || nova.height !== atual.height;
        });
        return mudou ? novas : null;
      }),
  };
}
