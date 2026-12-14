// Paleta (card 8, DESENHO.md 2.2 e 2.3): os elementos do iReport 4.0.1, criados pela fábrica de três jeitos:
// - arrastar o item até uma banda ou frame (Pointer Events: o drag and drop do HTML5 não é confiável no iframe);
// - clicar no item e desenhar a caixa no designer (clique sem arrastar usa o tamanho padrão);
// - Enter no item insere no contentor da seleção (banda, frame, ou o contentor do elemento selecionado).
// Cada criação é um passo de desfazer e deixa o elemento novo selecionado.

import { ehElemento, estaNoDocumento } from '../nucleo/dom.js';
import { ELEMENTOS_DA_PALETA, criar, recusaDeCriacao } from '../nucleo/fabrica.js';
import { contentorDoElemento, origemDoContentor } from '../nucleo/geometria.js';
import { elementos, geometria } from '../nucleo/relatorio.js';
import { elemento } from './layout.js';

// Pixels de tela que separam um clique de um arrasto.
const DISTANCIA_DE_ARRASTO = 4;
const BOTAO_PRINCIPAL = 0;
// Enter seguido no mesmo contentor: cada elemento novo desce e anda este tanto (pt) para não ficar sobre o anterior.
const DESLOCAMENTO_DO_ENTER = 10;
const CLASSE_DESENHANDO = 'paleta-desenhando';
const CLASSE_DO_DESTINO = 'destino-da-paleta';
const DICA =
  'Arraste para uma banda, clique e desenhe no designer, ou Enter para inserir na banda ou frame selecionado.';

export function criarPaleta(hospedeiro, { layout, documentos, canvas }) {
  const designer = layout.areas.canvas;
  const dica = elemento('p', {
    classe: 'paleta-dica vazio',
    texto: DICA,
    atributos: { id: 'paleta-dica' },
  });
  const botoes = ELEMENTOS_DA_PALETA.map(({ tipo, rotulo, icone }, indice) =>
    elemento(
      'button',
      {
        classe: 'botao paleta-item',
        atributos: {
          type: 'button',
          'data-tipo': tipo,
          title: `${rotulo} (${tipo})`,
          'aria-pressed': 'false',
          'aria-describedby': dica.id,
          tabindex: indice === 0 ? '0' : '-1',
        },
      },
      [
        elemento('span', { classe: 'icone', texto: icone, atributos: { 'aria-hidden': 'true' } }),
        elemento('span', { texto: rotulo }),
      ],
    ),
  );
  const lista = elemento(
    'div',
    {
      classe: 'paleta-lista',
      atributos: { role: 'toolbar', 'aria-label': 'Elementos', 'aria-orientation': 'vertical' },
    },
    botoes,
  );
  hospedeiro.replaceChildren(lista, dica);

  let tipoParaDesenhar = null;
  let gesto = null;
  let ignorarClique = false;

  const tipoDe = (botao) => botao.dataset.tipo;
  const rotuloDe = (tipo) => ELEMENTOS_DA_PALETA.find((item) => item.tipo === tipo).rotulo;
  const tamanhoDe = (tipo) => {
    const { width, height } = ELEMENTOS_DA_PALETA.find((item) => item.tipo === tipo);
    return width === null ? 'largura do contentor' : `${width}×${height} pt`;
  };
  const disponivel = () => Boolean(documentos.atual()) && !designer.hidden;

  function atualizarDisponibilidade() {
    const ativo = disponivel();
    botoes.forEach((botao) => (botao.disabled = !ativo));
    if (ativo) return;
    encerrar();
    definirTipoParaDesenhar(null);
  }

  // Uma edição (um passo de desfazer, com a seleção de antes pelo canvas); o elemento novo fica selecionado. O
  // contentor guardado no começo do gesto pode ter saído (desfazer, troca de documento): aí nada é criado.
  function inserir(contentor, tipo, posicao) {
    if (!noDocumentoAtual(contentor)) return;
    // Recusado de antemão (código de barras com DTD, card 19): nenhum passo é aberto e a seleção continua válida.
    const recusa = recusaDeCriacao(contentor.ownerDocument, tipo);
    if (recusa) {
      layout.avisar(`Não foi possível criar ${rotuloDe(tipo)}: ${recusa}`, 'erro');
      return;
    }
    let novo = null;
    try {
      // Recusada pelo limite de altura das bandas (card 7), o canvas já avisou e o documento ficou como estava.
      if (!canvas.editar(() => (novo = criar(contentor, tipo, posicao)))) return;
    } catch (erro) {
      layout.avisar(`Não foi possível criar ${rotuloDe(tipo)}: ${erro.message}`, 'erro');
      return;
    }
    canvas.selecionar([novo]);
  }

  function noDocumentoAtual(contentor) {
    return contentor.ownerDocument === documentos.atual()?.doc && estaNoDocumento(contentor);
  }

  // Banda ou frame selecionado; com um elemento selecionado, o contentor dele. null sem seleção que sirva.
  function contentorDaSelecao() {
    const principal = canvas.selecionados().at(-1);
    if (!principal) return null;
    if (ehElemento(principal, 'band') || ehElemento(principal, 'frame')) return principal;
    return contentorDoElemento(principal);
  }

  function inserirNaSelecao(tipo) {
    const contentor = contentorDaSelecao();
    if (!contentor) {
      layout.avisar(`Selecione uma banda ou frame no designer para inserir ${rotuloDe(tipo)}.`);
      return;
    }
    inserir(contentor, tipo, posicaoLivre(contentor));
  }

  // 0,0, ou a primeira diagonal (10,10; 20,20...) sem outro elemento com o canto ali: Enter seguido não empilha.
  // A fábrica ainda limita ao contentor.
  function posicaoLivre(contentor) {
    const cantos = new Set(
      elementos(contentor).map((no) => {
        const { x, y } = geometria(no);
        return `${x},${y}`;
      }),
    );
    let passo = 0;
    while (cantos.has(`${passo},${passo}`)) passo += DESLOCAMENTO_DO_ENTER;
    return { x: passo, y: passo };
  }

  function definirTipoParaDesenhar(tipo) {
    tipoParaDesenhar = tipo;
    botoes.forEach((botao) => botao.setAttribute('aria-pressed', String(tipoDe(botao) === tipo)));
    designer.classList.toggle(CLASSE_DESENHANDO, Boolean(tipo));
  }

  // ---------- Gestos: arrastar da paleta e desenhar no designer ----------

  function iniciarGesto(dados, evento, capturador) {
    gesto = { ...dados, inicio: { x: evento.clientX, y: evento.clientY }, figura: null };
    try {
      capturador.setPointerCapture(evento.pointerId);
    } catch (erro) {
      // Evento sintético (testes): o ponteiro não está ativo, e o gesto segue pelos ouvintes da window.
      if (erro.name !== 'NotFoundError') throw erro;
    }
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', soltar);
    window.addEventListener('pointercancel', encerrar);
    window.addEventListener('blur', encerrar);
    window.addEventListener('keydown', teclaDuranteGesto, true);
    window.addEventListener('keyup', teclaDuranteGesto, true);
    capturador.addEventListener('lostpointercapture', encerrar);
    gesto.capturador = capturador;
  }

  function mover(evento) {
    if (!gesto) return;
    if (!evento.buttons) {
      encerrar();
      return;
    }
    const ponto = { x: evento.clientX, y: evento.clientY };
    if (gesto.modo === 'arrastar') mostrarFantasma(ponto);
    else mostrarRetangulo(ponto);
  }

  // O gesto sempre termina, mesmo se calcular o destino ou criar falhar.
  function soltar(evento) {
    if (!gesto) return;
    try {
      criarNoFimDoGesto({ x: evento.clientX, y: evento.clientY });
    } finally {
      encerrar();
    }
  }

  function criarNoFimDoGesto(ponto) {
    const { modo, tipo } = gesto;
    if (modo === 'arrastar' && gesto.figura) {
      // O click que o navegador manda depois do arrasto (mesma tarefa) não liga o modo de desenho.
      ignorarClique = true;
      setTimeout(() => (ignorarClique = false));
      const alvo = canvas.alvoDeSoltura(ponto.x, ponto.y);
      if (alvo) inserir(alvo.contentor, tipo, { x: alvo.x, y: alvo.y });
      return;
    }
    if (modo !== 'desenhar') return;
    definirTipoParaDesenhar(null);
    // A caixa é medida pela origem do contentor, que só existe enquanto ele está no documento.
    if (!noDocumentoAtual(gesto.alvo.contentor)) return;
    inserir(gesto.alvo.contentor, tipo, caixaDesenhada(ponto));
  }

  // Durante o gesto nenhuma tecla chega aos atalhos (Delete, Ctrl+Z...) nem ao navegador; Esc cancela.
  function teclaDuranteGesto(evento) {
    evento.preventDefault();
    evento.stopPropagation();
    if (evento.key === 'Escape' && evento.type === 'keydown') {
      encerrar();
      definirTipoParaDesenhar(null);
    }
  }

  function encerrar() {
    if (!gesto) return;
    gesto.figura?.remove();
    gesto.destino?.classList.remove(CLASSE_DO_DESTINO);
    window.removeEventListener('pointermove', mover);
    window.removeEventListener('pointerup', soltar);
    window.removeEventListener('pointercancel', encerrar);
    window.removeEventListener('blur', encerrar);
    window.removeEventListener('keydown', teclaDuranteGesto, true);
    window.removeEventListener('keyup', teclaDuranteGesto, true);
    gesto.capturador.removeEventListener('lostpointercapture', encerrar);
    gesto = null;
  }

  function distante(ponto) {
    return Math.hypot(ponto.x - gesto.inicio.x, ponto.y - gesto.inicio.y) >= DISTANCIA_DE_ARRASTO;
  }

  // Rótulo que segue o ponteiro, com o tamanho e o contentor de destino (realçado no canvas, card 18); marcado
  // quando o ponto não está numa banda (soltar ali não cria nada).
  function mostrarFantasma(ponto) {
    if (!gesto.figura) {
      if (!distante(ponto)) return;
      gesto.figura = elemento('div', { classe: 'paleta-fantasma' });
      document.body.append(gesto.figura);
    }
    posicionarNaTela(gesto.figura, { left: ponto.x, top: ponto.y });
    const alvo = canvas.alvoDeSoltura(ponto.x, ponto.y);
    gesto.figura.toggleAttribute('data-fora', !alvo);
    gesto.figura.textContent = alvo
      ? `${rotuloDe(gesto.tipo)} · ${tamanhoDe(gesto.tipo)} em ${canvas.rotuloDoNo(alvo.contentor)}`
      : `${rotuloDe(gesto.tipo)} · solte numa banda ou frame`;
    realcarDestino(alvo && canvas.caixaDoNo(alvo.contentor));
  }

  function realcarDestino(caixa) {
    if (gesto.destino === caixa) return;
    gesto.destino?.classList.remove(CLASSE_DO_DESTINO);
    caixa?.classList.add(CLASSE_DO_DESTINO);
    gesto.destino = caixa;
  }

  function mostrarRetangulo(ponto) {
    if (!gesto.figura) {
      gesto.figura = elemento('div', { classe: 'paleta-retangulo' });
      document.body.append(gesto.figura);
    }
    posicionarNaTela(gesto.figura, {
      left: Math.min(ponto.x, gesto.inicio.x),
      top: Math.min(ponto.y, gesto.inicio.y),
      width: Math.abs(ponto.x - gesto.inicio.x),
      height: Math.abs(ponto.y - gesto.inicio.y),
    });
    const alvo = canvas.alvoDeSoltura(ponto.x, ponto.y);
    if (alvo) gesto.ultimoAlvo = alvo;
  }

  // Caixa em pt, relativa ao contentor onde o desenho começou. O canto final vem do contentor sob o ponteiro (ou do
  // último ponto que estava numa banda) passado para a página e de volta ao contentor inicial; a fábrica limita.
  function caixaDesenhada(ponto) {
    const { alvo } = gesto;
    if (!distante(ponto)) return { x: alvo.x, y: alvo.y };
    const fim = canvas.alvoDeSoltura(ponto.x, ponto.y) ?? gesto.ultimoAlvo ?? alvo;
    const origemDoInicio = origemDoContentor(alvo.contentor);
    const origemDoFim = origemDoContentor(fim.contentor);
    const xFinal = origemDoFim.x + fim.x - origemDoInicio.x;
    const yFinal = origemDoFim.y + fim.y - origemDoInicio.y;
    // Da esquerda-baixo para a direita-cima (ou o contrário) a linha sobe: direction="BottomUp".
    const subindo =
      xFinal - alvo.x > 0 !== yFinal - alvo.y > 0 && xFinal !== alvo.x && yFinal !== alvo.y;
    return {
      x: Math.min(alvo.x, xFinal),
      y: Math.min(alvo.y, yFinal),
      width: Math.max(1, Math.abs(xFinal - alvo.x)),
      height: Math.max(1, Math.abs(yFinal - alvo.y)),
      ...(subindo && { direcao: 'BottomUp' }),
    };
  }

  // ---------- Eventos ----------

  lista.addEventListener('pointerdown', (evento) => {
    const botao = evento.target.closest('.paleta-item');
    if (!botao || botao.disabled || evento.button !== BOTAO_PRINCIPAL || gesto) return;
    iniciarGesto({ modo: 'arrastar', tipo: tipoDe(botao) }, evento, botao);
  });

  lista.addEventListener('click', (evento) => {
    const botao = evento.target.closest('.paleta-item');
    if (!botao || ignorarClique) return;
    const tipo = tipoDe(botao);
    definirTipoParaDesenhar(tipoParaDesenhar === tipo ? null : tipo);
  });

  lista.addEventListener('keydown', (evento) => {
    const botao = evento.target.closest('.paleta-item');
    if (!botao) return;
    if (evento.key === 'Enter') {
      evento.preventDefault();
      inserirNaSelecao(tipoDe(botao));
      return;
    }
    moverFoco(evento, botao);
  });

  // Setas, Home e End andam entre os itens (tabindex móvel: a paleta é uma parada de Tab só).
  function moverFoco(evento, botao) {
    const ativos = botoes.filter((outro) => !outro.disabled);
    const atual = ativos.indexOf(botao);
    const destino = {
      ArrowDown: atual + 1,
      ArrowUp: atual - 1,
      Home: 0,
      End: ativos.length - 1,
    }[evento.key];
    if (destino === undefined) return;
    evento.preventDefault();
    const proximo = ativos[(destino + ativos.length) % ativos.length];
    botoes.forEach((outro) => (outro.tabIndex = outro === proximo ? 0 : -1));
    proximo.focus();
  }

  // Desenho: a captura antes do canvas impede que o pointerdown vire seleção ou laço.
  designer.addEventListener(
    'pointerdown',
    (evento) => {
      if (!tipoParaDesenhar || evento.button !== BOTAO_PRINCIPAL || gesto) return;
      evento.stopPropagation();
      evento.preventDefault();
      const alvo = canvas.alvoDeSoltura(evento.clientX, evento.clientY);
      if (!alvo) {
        definirTipoParaDesenhar(null);
        return;
      }
      iniciarGesto({ modo: 'desenhar', tipo: tipoParaDesenhar, alvo }, evento, designer);
    },
    true,
  );

  // Fora do gesto, Esc desliga o modo de desenho, de onde estiver o foco (no gesto, teclaDuranteGesto cuida).
  window.addEventListener(
    'keydown',
    (evento) => {
      if (evento.key !== 'Escape' || gesto || !tipoParaDesenhar) return;
      evento.preventDefault();
      evento.stopPropagation();
      definirTipoParaDesenhar(null);
    },
    true,
  );

  documentos.aoMudar(atualizarDisponibilidade);
  designer.addEventListener('irw:entrar', atualizarDisponibilidade);
  layout.areas.xml.addEventListener('irw:entrar', atualizarDisponibilidade);
  layout.areas.preview.addEventListener('irw:entrar', atualizarDisponibilidade);
  atualizarDisponibilidade();
}

function posicionarNaTela(no, medidas) {
  for (const [propriedade, valor] of Object.entries(medidas)) {
    no.style.setProperty(propriedade, `${valor}px`);
  }
}
