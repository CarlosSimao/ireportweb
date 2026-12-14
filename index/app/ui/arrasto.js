// Gestos do designer com Pointer Events (DESENHO.md 2.3): selecionar, mover, redimensionar pelas 8 alças, laço e
// divisor de banda. Durante o gesto só o HTML do canvas muda; o DOM do JRXML é gravado uma vez, ao soltar, por um
// único documentos.editar (um passo de desfazer). Sem movimento, o gesto é um clique e não grava nada.
//
// - Shift/Ctrl+clique alterna o elemento na seleção; Alt+clique num filho de frame pega o frame.
// - Shift trava o eixo ao mover e a proporção na alça de canto; Alt durante o gesto desliga o snap.
// - Esc cancela o gesto; Alt durante o gesto não chega ao navegador (menu da janela), nem tecla alguma aos atalhos.
// - Perder a captura, a janela perder o foco ou o botão aparecer solto num pointermove também cancelam.
// - Mover e redimensionar ficam dentro do contentor (banda ou frame); a banda entre o mínimo e o máximo do JR.
// - Soltar sobre outra banda ou frame (pelo ponteiro) troca o contentor, em qualquer direção (card 7): o destino aparece
//   marcado durante o gesto, e os elementos ficam dentro dele. Só troca se todos vêm do mesmo contentor, se o grupo
//   cabe no destino e se o JR 4.0.0 aceita cada um lá (geometria.recusaDoContentor).
// - O quadro transitório sai por requestAnimationFrame; ao soltar, o quadro pendente é feito antes de gravar.
//
// O canvas entrega o contexto: seleção, escala, conversão de ponto, ligação tela↔nó, opções de snap e a edição.

import {
  alturaMaximaDaBanda,
  alturaMinimaDaBanda,
  areaDoContentor,
  caixaAbsoluta,
  caixaContida,
  caixaNoJr,
  caixaQueEnvolve,
  contentorDoElemento,
  contentorNoPonto,
  definirAlturaDaBanda,
  definirGeometria,
  deslocar,
  encaixarMovimento,
  limitesDoDeslocamento,
  linhasDeEncaixe,
  moverParaContentor,
  origemDoContentor,
  recusaDoContentor,
  redimensionarPelaAlca,
  semDescendentesDeOutros,
  tamanhoDoContentor,
} from '../nucleo/geometria.js';
import { ehElemento } from '../nucleo/dom.js';
import { geometria } from '../nucleo/relatorio.js';
import { ehElementoGrafico } from './selecao.js';
import { elemento } from './layout.js';

// Pixels de tela que o ponteiro anda antes de o clique virar arrasto.
const LIMIAR_DO_ARRASTO = 3;
// Tolerância do snap em pixels de tela (DESENHO.md 2.3); em pt, depende do zoom.
const TOLERANCIA_DO_SNAP = 4;
const BOTAO_PRINCIPAL = 0;
// Bit do botão principal em PointerEvent.buttons.
const BOTAO_PRINCIPAL_PRESSIONADO = 1;

export function ligarArrasto(contexto) {
  const { rolagem, selecao } = contexto;
  let gesto = null;
  let quadroPendente = 0;

  function iniciar(evento) {
    if (gesto || evento.button !== BOTAO_PRINCIPAL || !contexto.temDocumento()) return;
    if (naBarraDeRolagem(evento, rolagem)) return;
    const tipo = tipoDoGesto(evento);
    if (!tipo) return;
    evento.preventDefault();
    rolagem.focus({ preventScroll: true });
    capturar(evento.pointerId);
    const inicio = { x: evento.clientX, y: evento.clientY };
    // O deslocamento é medido na página: rolar ou o ponteiro andar dão o mesmo resultado.
    gesto = {
      ...tipo,
      inicio,
      pontoInicial: contexto.pontoNaPagina(inicio),
      ultimo: evento,
      arrastando: false,
    };
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', soltar);
    window.addEventListener('pointercancel', cancelar);
    window.addEventListener('blur', cancelar);
    window.addEventListener('keydown', teclaDuranteGesto, true);
    window.addEventListener('keyup', teclaDuranteGesto, true);
    rolagem.addEventListener('lostpointercapture', cancelar);
    rolagem.addEventListener('scroll', agendarQuadro);
  }

  // Sem captura (evento sintético dos testes: o ponteiro não está ativo), o gesto segue pelos ouvintes da window.
  function capturar(idDoPonteiro) {
    try {
      rolagem.setPointerCapture(idDoPonteiro);
    } catch (erro) {
      if (erro.name !== 'NotFoundError') throw erro;
    }
  }

  function tipoDoGesto(evento) {
    const alca = evento.target.closest?.('[data-alca]');
    if (alca && ehElementoGrafico(selecao.principal())) {
      return { tipo: 'redimensionar', alca: alca.dataset.alca, no: selecao.principal() };
    }
    const no = contexto.ligadoA(evento.target);
    if (evento.target.closest?.('.divisor-alca')) return { tipo: 'banda', no };
    if (ehElementoGrafico(no)) return pegarElemento(no, evento);
    return { tipo: 'laco', no, somar: evento.shiftKey || evento.ctrlKey || evento.metaKey };
  }

  function pegarElemento(no, evento) {
    const frame = contentorDoElemento(no);
    const alvo = evento.altKey && ehElemento(frame, 'frame') ? frame : no;
    if (evento.shiftKey || evento.ctrlKey || evento.metaKey) {
      selecao.alternar(alvo);
      return selecao.contem(alvo) ? { tipo: 'mover', no: alvo } : null;
    }
    const jaSelecionado = selecao.contem(alvo);
    if (!jaSelecionado) selecao.definir([alvo]);
    // Clique sem arrasto num elemento de uma seleção múltipla deixa só ele selecionado.
    return { tipo: 'mover', no: alvo, soEleAoSoltar: jaSelecionado };
  }

  function mover(evento) {
    if (!gesto) return;
    // Botão solto sem pointerup (fora da janela, iframe perdeu o evento): o gesto não continua sozinho.
    if ((evento.buttons & BOTAO_PRINCIPAL_PRESSIONADO) === 0) {
      cancelar();
      return;
    }
    gesto.ultimo = evento;
    const andou = Math.hypot(evento.clientX - gesto.inicio.x, evento.clientY - gesto.inicio.y);
    if (!gesto.arrastando && andou < LIMIAR_DO_ARRASTO) return;
    if (!gesto.arrastando) comecarArrasto();
    agendarQuadro();
  }

  function comecarArrasto() {
    gesto.arrastando = true;
    gesto.camada = elemento('div', { classe: 'camada-do-gesto' });
    contexto.sobreposicao().append(gesto.camada);
    PREPARAR[gesto.tipo](gesto, contexto);
  }

  // Um quadro por frame de tela, com o último ponteiro: vários pointermove (ou scroll) no mesmo frame viram um só.
  function agendarQuadro() {
    if (!gesto?.arrastando || quadroPendente) return;
    quadroPendente = requestAnimationFrame(() => {
      quadroPendente = 0;
      if (gesto?.arrastando) atualizar();
    });
  }

  function descartarQuadro() {
    cancelAnimationFrame(quadroPendente);
    quadroPendente = 0;
  }

  // Refaz o quadro do gesto com a última posição e os modificadores atuais (também quando só Alt ou Shift mudam).
  // Lê as medidas (ponto na página) antes de escrever qualquer estilo.
  function atualizar() {
    const atual = contexto.pontoNaPagina({ x: gesto.ultimo.clientX, y: gesto.ultimo.clientY });
    const deslocamento = { dx: atual.x - gesto.pontoInicial.x, dy: atual.y - gesto.pontoInicial.y };
    gesto.camada.replaceChildren();
    ATUALIZAR[gesto.tipo](gesto, deslocamento, gesto.ultimo, contexto, atual);
  }

  function soltar() {
    if (!gesto) return;
    if (quadroPendente) {
      descartarQuadro();
      atualizar();
    }
    const terminado = gesto;
    encerrar();
    if (terminado.arrastando) {
      contexto.aoGesto(null);
      GRAVAR[terminado.tipo](terminado, contexto);
      return;
    }
    clicar(terminado);
  }

  function clicar({ tipo, no, soEleAoSoltar }) {
    if (tipo === 'mover' && soEleAoSoltar) selecao.definir([no]);
    if (tipo === 'laco' || tipo === 'banda') {
      if (no) selecao.definir([no]);
      else selecao.limpar();
    }
  }

  // Desfaz o quadro transitório redesenhando o documento como está gravado.
  function cancelar() {
    if (!gesto) return;
    const estavaArrastando = interromper();
    if (estavaArrastando) contexto.redesenhar();
  }

  // Encerra sem redesenhar (quem chama vai redesenhar). Devolve se havia arrasto.
  function interromper() {
    if (!gesto) return false;
    const estavaArrastando = gesto.arrastando;
    encerrar();
    contexto.aoGesto(null);
    return estavaArrastando;
  }

  function encerrar() {
    descartarQuadro();
    gesto.camada?.remove();
    window.removeEventListener('pointermove', mover);
    window.removeEventListener('pointerup', soltar);
    window.removeEventListener('pointercancel', cancelar);
    window.removeEventListener('blur', cancelar);
    window.removeEventListener('keydown', teclaDuranteGesto, true);
    window.removeEventListener('keyup', teclaDuranteGesto, true);
    rolagem.removeEventListener('lostpointercapture', cancelar);
    rolagem.removeEventListener('scroll', agendarQuadro);
    gesto = null;
  }

  // Durante o gesto, nenhuma tecla chega aos atalhos (zoom, grade, desfazer...): só Esc (cancela), Alt e Shift.
  function teclaDuranteGesto(evento) {
    evento.preventDefault();
    evento.stopPropagation();
    if (evento.key === 'Escape' && evento.type === 'keydown') {
      cancelar();
      return;
    }
    if (evento.key !== 'Alt' && evento.key !== 'Shift') return;
    if (!gesto.arrastando) return;
    gesto.ultimo = modificadoresDaTecla(gesto.ultimo, evento);
    agendarQuadro();
  }

  rolagem.addEventListener('pointerdown', iniciar);
  rolagem.addEventListener('dblclick', (evento) => {
    if (!evento.target.closest?.('.divisor-alca')) return;
    const banda = contexto.ligadoA(evento.target);
    const minima = alturaMinimaDaBanda(banda);
    if (Number(banda.getAttribute('height')) === minima) return;
    contexto.editar(() => definirAlturaDaBanda(banda, minima));
  });

  return { emAndamento: () => Boolean(gesto), interromper };
}

// Clique na barra de rolagem chega com o próprio contêiner como alvo, fora da área do cliente.
function naBarraDeRolagem(evento, rolagem) {
  return (
    evento.target === rolagem &&
    (evento.offsetX >= rolagem.clientWidth || evento.offsetY >= rolagem.clientHeight)
  );
}

function modificadoresDaTecla(ultimo, evento) {
  return {
    clientX: ultimo.clientX,
    clientY: ultimo.clientY,
    buttons: ultimo.buttons,
    altKey: evento.altKey,
    shiftKey: evento.shiftKey,
  };
}

function encaixeDoGesto(gesto, evento, contexto) {
  const { snap, grade, passo } = contexto.opcoes();
  if (!snap || evento.altKey) return null;
  return {
    linhas: gesto.linhas,
    tolerancia: TOLERANCIA_DO_SNAP / contexto.escala(),
    grade: grade ? { origem: gesto.origem, passo } : null,
  };
}

// Caixa em pixels de tela, relativa à folha, para a camada do gesto (fora do zoom).
function naTela({ x, y, width, height }, escala) {
  return { left: x * escala, top: y * escala, width: width * escala, height: height * escala };
}

function posicionarNaTela(no, caixa) {
  for (const [propriedade, valor] of Object.entries(caixa)) {
    no.style.setProperty(propriedade, `${valor}px`);
  }
}

function desenharGuias(camada, guias, escala) {
  for (const x of guias.verticais) {
    const guia = elemento('div', { classe: 'guia guia-vertical' });
    guia.style.setProperty('left', `${x * escala}px`);
    camada.append(guia);
  }
  for (const y of guias.horizontais) {
    const guia = elemento('div', { classe: 'guia guia-horizontal' });
    guia.style.setProperty('top', `${y * escala}px`);
    camada.append(guia);
  }
}

function dica(camada, texto, { left, top }) {
  const no = elemento('div', { classe: 'dica-do-gesto', texto });
  posicionarNaTela(no, { left, top });
  camada.append(no);
}

const PREPARAR = {
  mover(gesto, contexto) {
    gesto.moventes = semDescendentesDeOutros(contexto.selecao.elementos());
    gesto.originais = new Map(gesto.moventes.map((no) => [no, geometria(no)]));
    gesto.caixa = caixaQueEnvolve(gesto.moventes.map(caixaAbsoluta));
    // Para o limite no destino, a linha de altura 0 conta como 1 (o JR 4.0.0 recusa a linha na borda de baixo).
    gesto.caixaNoJr = caixaQueEnvolve(gesto.moventes.map((no) => caixaNoJr(no, caixaAbsoluta(no))));
    const contentor = contentorDoElemento(gesto.no);
    gesto.contentor = contentor;
    gesto.podeTrocar = gesto.moventes.every((no) => contentorDoElemento(no) === contentor);
    definirDestino(gesto, contentor);
  },
  redimensionar(gesto) {
    const contentor = contentorDoElemento(gesto.no);
    gesto.caixa = caixaAbsoluta(gesto.no);
    gesto.linhas = linhasDeEncaixe(contentor, [gesto.no]);
    gesto.origem = origemDoContentor(contentor);
    gesto.area = { ...gesto.origem, ...tamanhoDoContentor(contentor) };
  },
  laco() {},
  banda(gesto) {
    gesto.altura = Number(gesto.no.getAttribute('height')) || 0;
    gesto.minima = alturaMinimaDaBanda(gesto.no);
    gesto.maxima = Math.max(gesto.minima, alturaMaximaDaBanda(gesto.no));
  },
};

// Linhas, origem da grade e limites do contentor em que os elementos vão ficar.
function definirDestino(gesto, destino) {
  if (gesto.destino === destino) return;
  gesto.destino = destino;
  gesto.linhas = linhasDeEncaixe(destino, gesto.moventes);
  gesto.origem = origemDoContentor(destino);
  gesto.limites =
    destino === gesto.contentor
      ? limitesDoDeslocamento(gesto.moventes)
      : limitesNaArea(gesto.caixaNoJr, areaDoContentor(destino));
}

// Contentor sob o ponteiro que pode receber os elementos; senão, o de origem.
function destinoDoMovimento(gesto, ponto) {
  if (!gesto.podeTrocar) return gesto.contentor;
  const candidato = contentorNoPonto(gesto.no.ownerDocument, ponto, gesto.moventes);
  if (!candidato || candidato === gesto.contentor) return gesto.contentor;
  return recusaDoContentor(candidato, gesto.moventes) ? gesto.contentor : candidato;
}

// Deslocamento que mantém a caixa (absoluta) dentro da área (absoluta). O destino só é aceito se a caixa cabe nele.
function limitesNaArea(caixa, area) {
  return {
    dxMin: area.x - caixa.x,
    dxMax: area.x + area.width - caixa.x - caixa.width,
    dyMin: area.y - caixa.y,
    dyMax: area.y + area.height - caixa.y - caixa.height,
  };
}

function marcarDestino(camada, area, escala) {
  const marca = elemento('div', { classe: 'destino-do-arrasto' });
  posicionarNaTela(marca, naTela(area, escala));
  camada.append(marca);
}

const ATUALIZAR = {
  mover(gesto, deslocamento, evento, contexto, ponto) {
    definirDestino(gesto, destinoDoMovimento(gesto, ponto));
    const travado = travarEixo(deslocamento, evento.shiftKey);
    const resultado = encaixarMovimento(
      gesto.caixa,
      travado,
      encaixeDoGesto(gesto, evento, contexto),
      gesto.limites,
    );
    if (evento.shiftKey && travado.dy === 0) resultado.dy = 0;
    if (evento.shiftKey && travado.dx === 0) resultado.dx = 0;
    gesto.resultado = resultado;
    for (const [no, original] of gesto.originais) {
      contexto.mostrarGeometria(no, {
        ...original,
        x: original.x + resultado.dx,
        y: original.y + resultado.dy,
      });
    }
    const caixa = {
      ...gesto.caixa,
      x: gesto.caixa.x + resultado.dx,
      y: gesto.caixa.y + resultado.dy,
    };
    if (gesto.destino !== gesto.contentor)
      marcarDestino(gesto.camada, areaDoContentor(gesto.destino), contexto.escala());
    desenharGuias(gesto.camada, resultado.guias, contexto.escala());
    contexto.aoGesto({ caixa, guias: resultado.guias });
  },
  redimensionar(gesto, deslocamento, evento, contexto) {
    const { caixa, guias } = redimensionarPelaAlca(gesto.caixa, gesto.alca, deslocamento, {
      encaixe: encaixeDoGesto(gesto, evento, contexto),
      proporcional: evento.shiftKey,
      area: gesto.area,
    });
    gesto.resultado = caixa;
    contexto.mostrarGeometria(gesto.no, {
      x: caixa.x - gesto.origem.x,
      y: caixa.y - gesto.origem.y,
      width: caixa.width,
      height: caixa.height,
    });
    desenharGuias(gesto.camada, guias, contexto.escala());
    contexto.aoGesto({ caixa, guias });
  },
  laco(gesto, _deslocamento, _evento, contexto, atual) {
    gesto.retangulo = caixaQueEnvolve([
      { ...gesto.pontoInicial, width: 0, height: 0 },
      { ...atual, width: 0, height: 0 },
    ]);
    const laco = elemento('div', { classe: 'laco' });
    posicionarNaTela(laco, naTela(gesto.retangulo, contexto.escala()));
    gesto.camada.append(laco);
  },
  banda(gesto, deslocamento, _evento, contexto, ponto) {
    const pedida = Math.round(gesto.altura + deslocamento.dy);
    gesto.resultado = Math.min(gesto.maxima, Math.max(gesto.minima, pedida));
    contexto.mostrarAlturaDaBanda(gesto.no, gesto.resultado);
    const escala = contexto.escala();
    dica(gesto.camada, textoDaDica(gesto), {
      left: ponto.x * escala + TOLERANCIA_DO_SNAP * 3,
      top: ponto.y * escala,
    });
  },
};

const GRAVAR = {
  mover({ resultado, moventes, destino, contentor }, contexto) {
    if (destino !== contentor) {
      contexto.editar(() => moverParaContentor(moventes, destino, resultado));
      return;
    }
    if (!resultado || (!resultado.dx && !resultado.dy)) return contexto.redesenhar();
    contexto.editar(() => moventes.forEach((no) => deslocar(no, resultado.dx, resultado.dy)));
  },
  redimensionar({ resultado, no, origem }, contexto) {
    const atual = geometria(no);
    const relativa = { x: resultado.x - origem.x, y: resultado.y - origem.y };
    const mudou =
      relativa.x !== atual.x ||
      relativa.y !== atual.y ||
      resultado.width !== atual.width ||
      resultado.height !== atual.height;
    if (!mudou) return contexto.redesenhar();
    contexto.editar(() =>
      definirGeometria(no, { ...relativa, width: resultado.width, height: resultado.height }),
    );
  },
  laco({ retangulo, somar }, contexto) {
    if (!retangulo) return;
    const dentro = semDescendentesDeOutros(
      contexto.elementosNaTela().filter((no) => caixaContida(caixaAbsoluta(no), retangulo)),
    );
    if (somar) contexto.selecao.acrescentar(dentro);
    else contexto.selecao.definir(dentro);
  },
  banda({ resultado, altura, no }, contexto) {
    if (resultado === altura) return contexto.redesenhar();
    contexto.editar(() => definirAlturaDaBanda(no, resultado));
  },
};

// Altura e os dois limites; o que segura a banda aparece entre parênteses.
function textoDaDica({ resultado, minima, maxima }) {
  const textoDoMaximo = Number.isFinite(maxima) ? ` · máximo ${maxima}` : '';
  const motivo =
    resultado === minima
      ? ' (limite: elemento mais baixo)'
      : resultado === maxima
        ? ' (limite: altura da página no JR 4.0.0)'
        : '';
  return `altura ${resultado} · mínimo ${minima}${textoDoMaximo}${motivo}`;
}

function travarEixo({ dx, dy }, travar) {
  if (!travar) return { dx, dy };
  return Math.abs(dx) >= Math.abs(dy) ? { dx, dy: 0 } : { dx: 0, dy };
}
