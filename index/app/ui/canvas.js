// Canvas do designer (cards 2 e 4): página com margens, bandas empilhadas e elementos na posição real, 1 pt = 1 px a
// 100%, com zoom (CSS zoom na folha), réguas e grade. A seleção, os gestos (arrasto.js) e os atalhos
// (ferramentas-do-designer.js) gravam só por documentos.editar, com a seleção no estadoDaInterface do histórico.
// Clique seleciona elemento, banda ou relatório e avisa quem escuta (painel de atributos, barra de status).
// Teclado (DESENHO.md 2.3): o canvas é uma parada de Tab; com ele em foco, Tab e Shift+Tab selecionam o próximo e o
// anterior elemento e, passando da ponta, deixam o foco sair; Esc limpa a seleção.
//
// Tudo que vem do arquivo entra por textContent ou setAttribute. Cores só depois de validadas e fontes só com nome
// em lista segura, por style.setProperty (DESENHO.md 1.2). Markup html/styled/rtf aparece como texto cru.

import { ehElemento, estaNoDocumento, filho, filhos } from '../nucleo/dom.js';
import { ELEMENTOS_DA_PALETA, codigoDeBarrasDe, subDatasetDoGrafico } from '../nucleo/fabrica.js';
import {
  ErroDeLimite,
  bandasForaDoLimite,
  caixaAbsoluta,
  caixaQueEnvolve,
  conferirLimiteDasBandas,
  contentorDoElemento,
  contentorNoPonto,
  origemDoContentor,
  paraRelativa,
} from '../nucleo/geometria.js';
import { elementos, geometria, pagina, reportElementDe, secoes } from '../nucleo/relatorio.js';
import { ligarAreaDeTransferencia } from './area-transferencia.js';
import { ligarArrasto } from './arrasto.js';
import { registrarComandosDeLayout } from './comandos-layout.js';
import {
  ESCALAS,
  ESCALA_MAXIMA,
  ESCALA_MINIMA,
  escalaSalva,
  opcoesSalvas,
  registrarComandos,
} from './ferramentas-do-designer.js';
import { gravarPreferencia } from './preferencias.js';
import { botao, elemento } from './layout.js';
import { criarReguas } from './regua.js';
import { criarSelecao, desenharAlcas, ehElementoGrafico } from './selecao.js';

const NS_SVG = 'http://www.w3.org/2000/svg';
// Tipo do desenho (e sufixo da classe CSS) do componentElement com código de barras.
const TIPO_CODIGO_DE_BARRAS = 'codigo-de-barras';
// Calha à esquerda da folha com o nome e a altura de cada banda.
const LARGURA_DA_CALHA = 120;
const FOLGA_DO_ROTULO = 6;
// Altura do rótulo de banda, igual ao line-height de .divisor-rotulo: rótulos de bandas seguidas mais baixas que isso
// descem em cascata, sem se sobrepor.
const ALTURA_DO_ROTULO_DA_BANDA = 16;
const ESPESSURA_DA_LINHA = 1;
const MEIA_ESPESSURA = ESPESSURA_DA_LINHA / 2;
const RAIO_VALIDO = /^\d{1,4}$/;
const PREFIXO_DO_ID = 'irw-elemento-';
export const EVENTO_ANTES_DE_REDESENHAR = 'irw:antes-de-redesenhar';
const COR_VALIDA = /^#[0-9a-f]{6}$/i;
const NOME_DE_FONTE_SEGURO = /^[A-Za-z0-9 ._-]{1,64}$/;
const TAMANHO_DE_FONTE = /^\d{1,3}(\.\d+)?$/;
const FONTE_PADRAO = 'SansSerif';
const TAMANHO_DE_FONTE_PADRAO = 10;
const RESUMO_MAXIMO = 60;
// Alça do divisor de banda: faixa sobre a linha, em pixels de tela.
const ALTURA_DA_ALCA_DO_DIVISOR = 7;
// Duas escalas mais próximas que isto são a mesma (ajustar à largura dá valores fora da lista).
const MARGEM_DA_ESCALA = 0.001;
const CASAS_DA_ESCALA = 100;
// Fallback das fontes do servidor (DESENHO.md 2.9).
const FAMILIAS = {
  Arial: '"Arial", "Liberation Sans", sans-serif',
  Calibri: '"Calibri", "Carlito", sans-serif',
  'Courier New': '"Courier New", "Liberation Mono", monospace',
  'Times New Roman': '"Times New Roman", "Liberation Serif", serif',
  SansSerif: 'sans-serif',
  Serif: 'serif',
  Monospaced: 'monospace',
};
const ALINHAMENTO_HORIZONTAL = {
  Left: 'left',
  Center: 'center',
  Right: 'right',
  Justified: 'justify',
};
// "safe": texto maior que a caixa transborda para baixo, como no JasperReports, em vez de sumir para cima.
const ALINHAMENTO_VERTICAL = { Top: 'flex-start', Middle: 'safe center', Bottom: 'safe flex-end' };
const ELEMENTOS_DE_TEXTO = ['staticText', 'textField'];
const DESENHO_POR_TIPO = {
  staticText: (no, caixa) => desenharTexto(caixa, no, textoDe(filho(no, 'text'))),
  // A expressão aparece numa linha só (com reticências no CSS); o texto inteiro fica no title.
  textField: (no, caixa) =>
    desenharTexto(caixa, no, emUmaLinha(textoDe(filho(no, 'textFieldExpression')))),
  image: (no, caixa) => desenharRotulado(caixa, 'imagem', textoDe(filho(no, 'imageExpression'))),
  subreport: (no, caixa) =>
    desenharRotulado(caixa, 'subreport', textoDe(filho(no, 'subreportExpression'))),
  break: (no, caixa) => desenharRotulado(caixa, 'quebra', no.getAttribute('type') ?? 'Page'),
  line: (no, caixa, { width, height }) => desenharLinha(caixa, no, width, height),
  rectangle: (no, caixa) => desenharForma(caixa, no),
  ellipse: (no, caixa) => desenharForma(caixa, no),
  frame: () => {},
  // Card 19: gráfico e código de barras aparecem como ícone e legenda, sem desenhar os dados.
  pieChart: (no, caixa) => desenharGrafico(caixa, no),
  barChart: (no, caixa) => desenharGrafico(caixa, no),
  lineChart: (no, caixa) => desenharGrafico(caixa, no),
  [TIPO_CODIGO_DE_BARRAS]: (no, caixa) => desenharCodigoDeBarras(caixa, no),
};

function desenharGrafico(caixa, no) {
  const { icone, rotulo } = ELEMENTOS_DA_PALETA.find(({ tipo }) => ehElemento(no, tipo));
  const subDataset = subDatasetDoGrafico(no);
  desenharComIcone(
    caixa,
    icone,
    rotulo,
    subDataset ? `subDataset ${subDataset}` : 'dataset principal',
  );
}

// barbecue: o tipo está no atributo; barcode4j: no nome do componente (jr:Code128, jr:EAN13...).
function desenharCodigoDeBarras(caixa, no) {
  const componente = codigoDeBarrasDe(no);
  const tipo = componente.getAttribute('type') || componente.localName;
  const codigo = filhos(componente).find((filhoDoNo) => filhoDoNo.localName === 'codeExpression');
  desenharComIcone(caixa, '', tipo, emUmaLinha(textoDe(codigo)));
}

function desenharComIcone(caixa, icone, rotulo, detalhe) {
  caixa.append(
    elemento('span', {
      classe: 'icone-do-componente',
      texto: icone,
      atributos: { 'aria-hidden': 'true' },
    }),
    elemento('span', { classe: 'rotulo', texto: rotulo }),
    elemento('span', { classe: 'detalhe', texto: detalhe }),
  );
}

function textoDe(no) {
  return no ? no.textContent : '';
}

function emUmaLinha(texto) {
  return texto.replace(/\s*[\r\n]+\s*/g, ' ');
}

function cor(valor) {
  return valor && COR_VALIDA.test(valor) ? valor : null;
}

function familiaDaFonte(nome) {
  if (FAMILIAS[nome]) return FAMILIAS[nome];
  return NOME_DE_FONTE_SEGURO.test(nome) ? `"${nome}", sans-serif` : FAMILIAS[FONTE_PADRAO];
}

// Nome mostrado para elemento que o editor não desenha: a tag, ou o componente dentro de componentElement.
export function nomeDoDesconhecido(no) {
  if (!ehElemento(no, 'componentElement')) return no.nodeName;
  const componente = filhos(no).find((filhoDoNo) => !ehElemento(filhoDoNo, 'reportElement'));
  return componente ? componente.nodeName : no.nodeName;
}

function tipoConhecido(no) {
  if (codigoDeBarrasDe(no)) return TIPO_CODIGO_DE_BARRAS;
  return Object.keys(DESENHO_POR_TIPO).find((tipo) => ehElemento(no, tipo)) ?? null;
}

export function resumir(texto) {
  const umaLinha = texto.replace(/\s+/g, ' ').trim();
  return umaLinha.length > RESUMO_MAXIMO ? `${umaLinha.slice(0, RESUMO_MAXIMO)}…` : umaLinha;
}

function aplicarCores(caixa, no, tipo) {
  const reportElement = reportElementDe(no);
  const frente = cor(reportElement.getAttribute('forecolor'));
  const fundo = cor(reportElement.getAttribute('backcolor'));
  if (frente) caixa.style.setProperty('--cor-frente', frente);
  const opaco =
    reportElement.getAttribute('mode') === 'Opaque' ||
    ((tipo === 'rectangle' || tipo === 'ellipse') && fundo);
  if (fundo && opaco) caixa.style.setProperty('background-color', fundo);
}

function desenharTexto(caixa, no, texto) {
  const textElement = filho(no, 'textElement');
  const fonte = textElement && filho(textElement, 'font');
  const atributoDaFonte = (nome) => fonte?.getAttribute(nome) ?? null;
  const tamanho = atributoDaFonte('size');
  caixa.style.setProperty(
    'font-family',
    familiaDaFonte(atributoDaFonte('fontName') ?? FONTE_PADRAO),
  );
  caixa.style.setProperty(
    'font-size',
    `${tamanho && TAMANHO_DE_FONTE.test(tamanho) ? Number(tamanho) : TAMANHO_DE_FONTE_PADRAO}px`,
  );
  if (atributoDaFonte('isBold') === 'true') caixa.style.setProperty('font-weight', '700');
  if (atributoDaFonte('isItalic') === 'true') caixa.style.setProperty('font-style', 'italic');
  if (atributoDaFonte('isUnderline') === 'true')
    caixa.style.setProperty('text-decoration', 'underline');
  const horizontal = ALINHAMENTO_HORIZONTAL[textElement?.getAttribute('textAlignment')];
  const vertical = ALINHAMENTO_VERTICAL[textElement?.getAttribute('verticalAlignment')];
  if (horizontal) caixa.style.setProperty('text-align', horizontal);
  if (vertical) caixa.style.setProperty('justify-content', vertical);
  caixa.append(elemento('span', { classe: 'texto', texto }));
}

function desenharRotulado(caixa, rotulo, detalhe) {
  caixa.append(
    elemento('span', { classe: 'rotulo', texto: rotulo }),
    elemento('span', { classe: 'detalhe', texto: detalhe }),
  );
}

function desenharForma(caixa, no) {
  const raio = no.getAttribute('radius');
  if (raio && RAIO_VALIDO.test(raio)) caixa.style.setProperty('border-radius', `${raio}px`);
}

// Linha de largura ou altura zero vira traço reto; a diagonal segue direction (TopDown ou BottomUp).
function desenharLinha(caixa, no, largura, altura) {
  const svg = document.createElementNS(NS_SVG, 'svg');
  svg.setAttribute('class', 'linha');
  svg.setAttribute('width', String(Math.max(largura, ESPESSURA_DA_LINHA)));
  svg.setAttribute('height', String(Math.max(altura, ESPESSURA_DA_LINHA)));
  svg.setAttribute('overflow', 'visible');
  const segmento = document.createElementNS(NS_SVG, 'line');
  ['x1', 'y1', 'x2', 'y2'].forEach((nome, indice) =>
    segmento.setAttribute(nome, String(pontosDaLinha(no, largura, altura)[indice])),
  );
  svg.append(segmento);
  caixa.append(svg);
}

function pontosDaLinha(no, largura, altura) {
  if (altura <= ESPESSURA_DA_LINHA) return [0, MEIA_ESPESSURA, largura, MEIA_ESPESSURA];
  if (largura <= ESPESSURA_DA_LINHA) return [MEIA_ESPESSURA, 0, MEIA_ESPESSURA, altura];
  return no.getAttribute('direction') === 'BottomUp'
    ? [0, altura, largura, 0]
    : [0, 0, largura, altura];
}

function rotuloDaBanda({ secao, grupo, indice, no }) {
  const varias = filhos(no.parentNode, 'band').length > 1;
  return [secao, grupo, varias ? String(indice + 1) : null].filter(Boolean).join(' ');
}

function posicionar(caixa, { left, top, width, height }) {
  const valores = { left, top, width, height };
  for (const [propriedade, valor] of Object.entries(valores)) {
    if (valor !== undefined) caixa.style.setProperty(propriedade, `${valor}px`);
  }
}

// semDocumento: ações do estado vazio (DESENHO.md 2.5, card 18): abrir [{rotulo, aoClicar}], a primeira em destaque, e
// novo [{rotulo, aoClicar}], os modelos da fábrica.
export function criarCanvas(hospedeiro, { layout, documentos, aoSelecionar, semDocumento }) {
  const designer = elemento('div', { classe: 'designer' });
  const reguas = criarReguas(designer);
  const rolagem = elemento('div', {
    classe: 'canvas-rolagem',
    atributos: { tabindex: '0', role: 'group', 'aria-label': 'Designer' },
  });
  designer.append(rolagem);
  hospedeiro.append(designer);
  // Ligação do HTML do canvas com o nó do JRXML: refeita a cada desenho.
  let noDaTela = new WeakMap();
  let telaDoNo = new Map();
  // Elementos na ordem de Tab (ordem do documento, filhos de frame logo depois do frame).
  let ordemDeTab = [];
  // Partes do divisor de cada banda, para o arrasto da altura mexer só nelas.
  let divisores = new Map();
  let documentoMostrado = null;
  let folhaNaTela = null;
  let alturaDaFolha = 0;
  let sobreposicao = null;
  let camadaDasAlcas = null;
  let reguaPendente = 0;
  let gestoNaRegua = null;
  const opcoes = opcoesSalvas();
  let escala = escalaSalva();
  const selecao = criarSelecao(atualizarSelecao);

  function ligar(caixa, no, rotulo) {
    noDaTela.set(caixa, { no, rotulo });
    telaDoNo.set(no, caixa);
  }

  function ligadoA(alvo) {
    for (let atual = alvo; atual && atual !== rolagem; atual = atual.parentElement) {
      const ligado = noDaTela.get(atual);
      if (ligado) return ligado.no;
    }
    return null;
  }

  function rotuloDoNo(no) {
    return noDaTela.get(telaDoNo.get(no))?.rotulo ?? no.nodeName;
  }

  function textoDaSelecao() {
    const nos = selecao.nos();
    if (nos.length > 1) return `${nos.length} selecionados`;
    return nos.length ? `1 selecionado · ${rotuloDoNo(nos[0])}` : '';
  }

  function atualizarSelecao() {
    rolagem
      .querySelectorAll('.selecionado')
      .forEach((caixa) => caixa.classList.remove('selecionado'));
    for (const no of selecao.nos()) telaDoNo.get(no)?.classList.add('selecionado');
    const principal = selecao.principal();
    const caixa = telaDoNo.get(principal);
    if (caixa?.id) rolagem.setAttribute('aria-activedescendant', caixa.id);
    else rolagem.removeAttribute('aria-activedescendant');
    desenharAlcasDaSelecao(ehElementoGrafico(principal) ? caixaAbsoluta(principal) : null);
    const unico = selecao.nos().length === 1 ? principal : null;
    aoSelecionar({
      nos: selecao.nos(),
      no: unico,
      rotulo: textoDaSelecao(),
      geometria: ehElementoGrafico(unico) ? geometria(unico) : null,
    });
    desenharReguas();
  }

  // As alças ficam fora do zoom (tamanho fixo na tela); a caixa vem do modelo, em pt.
  function desenharAlcasDaSelecao(caixa) {
    if (!camadaDasAlcas) return;
    camadaDasAlcas.replaceChildren();
    if (!caixa) return;
    desenharAlcas(camadaDasAlcas, {
      left: caixa.x * escala,
      top: caixa.y * escala,
      width: caixa.width * escala,
      height: caixa.height * escala,
    });
  }

  function caixaDaSelecao() {
    const nos = selecao.elementos();
    return nos.length ? caixaQueEnvolve(nos.map(caixaAbsoluta)) : null;
  }

  // gesto: {caixa, guias} durante um arrasto; sem ele, a régua destaca a seleção. O desenho sai no próximo frame,
  // uma vez só, com a última informação: seleção, rolagem e gesto no mesmo frame não medem a página várias vezes.
  function desenharReguas(gesto = null) {
    gestoNaRegua = gesto;
    if (reguaPendente) return;
    reguaPendente = requestAnimationFrame(() => {
      reguaPendente = 0;
      desenharReguasAgora();
    });
  }

  function desenharReguasAgora() {
    if (!documentoMostrado) return;
    const gesto = gestoNaRegua;
    const folha = folhaNaTela.getBoundingClientRect();
    reguas.desenhar({
      origem: { x: folha.left, y: folha.top },
      escala,
      pagina: pagina(documentoMostrado.doc),
      alturaDaFolha,
      destaque: gesto?.caixa ?? caixaDaSelecao(),
      guias: gesto?.guias,
    });
  }

  function pontoNaPagina({ x, y }) {
    const folha = folhaNaTela.getBoundingClientRect();
    return { x: (x - folha.left) / escala, y: (y - folha.top) / escala };
  }

  // Durante o gesto: posição transitória da caixa (coordenadas do contentor), sem tocar no JRXML.
  function mostrarGeometria(no, { x, y, width, height }) {
    posicionar(telaDoNo.get(no), { left: x, top: y, width, height });
    if (no !== selecao.principal()) return;
    const origem = origemDoContentor(contentorDoElemento(no));
    desenharAlcasDaSelecao({ x: origem.x + x, y: origem.y + y, width, height });
  }

  function mostrarAlturaDaBanda(banda, altura) {
    const divisor = divisores.get(banda);
    for (const parte of divisor.partes) {
      parte.style.setProperty('transform', `translateY(${altura - divisor.altura}px)`);
    }
    divisor.textoDaAltura.textContent = String(altura);
  }

  // Toda edição grava antes a seta segurada (que ainda está só no HTML) e é recusada, com aviso, se deixar uma banda
  // acima da altura que o JR 4.0.0 compila (splitType="Immediate"). Recusada, o documento fica como estava e a seleção
  // volta. Devolve se gravou.
  function editar(alterar) {
    comandos.gravarPendente();
    const estado = selecao.estado();
    try {
      documentos.editar(
        documentoMostrado.id,
        (doc) => {
          const foraAntes = bandasForaDoLimite(doc);
          alterar(doc);
          conferirLimiteDasBandas(doc, foraAntes);
        },
        estado,
      );
      return true;
    } catch (erro) {
      if (!(erro instanceof ErroDeLimite)) throw erro;
      layout.avisar(erro.message);
      redesenhar();
      selecao.restaurar(documentoMostrado.doc, estado);
      return false;
    }
  }

  function mudarHistorico(operacao) {
    if (!documentoMostrado || arrasto.emAndamento()) return;
    const documento = documentoMostrado;
    const resultado = documentos[operacao](documento.id, selecao.estado());
    if (resultado) selecao.restaurar(documento.doc, resultado.estado);
  }

  function desenharElemento(no, banda) {
    const tipo = tipoConhecido(no);
    const g = geometria(no);
    const nomeDoTipo = tipo && tipo !== TIPO_CODIGO_DE_BARRAS ? tipo : nomeDoDesconhecido(no);
    const caixa = elemento('div', {
      classe: `elemento elemento-${tipo ?? 'desconhecido'}`,
      atributos: { id: `${PREFIXO_DO_ID}${ordemDeTab.length}`, role: 'img' },
    });
    posicionar(caixa, { left: g.x, top: g.y, width: g.width, height: g.height });
    aplicarCores(caixa, no, tipo);
    if (tipo) DESENHO_POR_TIPO[tipo](no, caixa, g);
    else desenharRotulado(caixa, nomeDoTipo, '');
    const conteudo = ELEMENTOS_DE_TEXTO.includes(tipo) ? caixa.textContent : '';
    caixa.setAttribute(
      'aria-label',
      `${nomeDoTipo} ${resumir(conteudo)}, x ${g.x}, y ${g.y}`.replace(/ {2,}/g, ' '),
    );
    caixa.title = conteudo ? `${nomeDoTipo}: ${conteudo}` : nomeDoTipo;
    const rotulo = `${nomeDoTipo} · ${banda}`;
    ligar(caixa, no, rotulo);
    ordemDeTab.push({ no, rotulo });
    if (tipo === 'frame') {
      caixa.append(...elementos(no).map((filhoDoFrame) => desenharElemento(filhoDoFrame, banda)));
    }
    return caixa;
  }

  function desenharBanda(secao, larguraUtil, folhaPagina) {
    const banda = elemento('div', { classe: 'banda' });
    posicionar(banda, {
      left: folhaPagina.leftMargin,
      top: secao.yNaPagina,
      width: larguraUtil,
      height: secao.altura,
    });
    const rotulo = rotuloDaBanda(secao);
    banda.append(...elementos(secao.no).map((no) => desenharElemento(no, rotulo)));
    ligar(banda, secao.no, `band · ${rotulo}`);
    return banda;
  }

  // Divisores acima dos elementos: linha da calha até a borda direita da folha, no pé de cada banda, com nome e altura
  // na calha. Banda de altura 0 fica só com a linha e o rótulo. Clicar no rótulo seleciona a banda; arrastar a alça
  // do divisor muda a altura e o duplo clique nela ajusta a banda ao conteúdo (arrasto.js).
  function desenharDivisores(lista, folhaPagina) {
    const camada = elemento('div', { classe: 'divisores' });
    let fimDoRotuloAnterior = -Infinity;
    for (const secao of lista) {
      const yDaLinha = secao.yNaPagina + secao.altura;
      const linha = elemento('div', { classe: 'divisor-linha' });
      posicionar(linha, {
        left: -LARGURA_DA_CALHA,
        top: yDaLinha,
        width: LARGURA_DA_CALHA + folhaPagina.pageWidth,
      });
      const topoDoRotulo = Math.max(yDaLinha - ALTURA_DO_ROTULO_DA_BANDA, fimDoRotuloAnterior);
      fimDoRotuloAnterior = topoDoRotulo + ALTURA_DO_ROTULO_DA_BANDA;
      const nome = rotuloDaBanda(secao);
      const textoDaAltura = elemento('span', {
        classe: 'divisor-altura',
        texto: String(secao.altura),
      });
      const rotulo = elemento(
        'div',
        { classe: 'divisor-rotulo', atributos: { title: `${nome}: ${secao.altura}` } },
        [elemento('span', { classe: 'divisor-nome', texto: nome }), textoDaAltura],
      );
      posicionar(rotulo, {
        left: -LARGURA_DA_CALHA,
        top: topoDoRotulo,
        width: LARGURA_DA_CALHA - FOLGA_DO_ROTULO,
        height: ALTURA_DO_ROTULO_DA_BANDA,
      });
      const alca = alcaDoDivisor(yDaLinha, folhaPagina.pageWidth, nome);
      noDaTela.set(rotulo, { no: secao.no, rotulo: `band · ${nome}` });
      noDaTela.set(alca, { no: secao.no, rotulo: `band · ${nome}` });
      divisores.set(secao.no, {
        partes: [linha, rotulo, alca],
        altura: secao.altura,
        textoDaAltura,
      });
      camada.append(linha, rotulo, alca);
    }
    return camada;
  }

  // Faixa de ALTURA_DA_ALCA_DO_DIVISOR px de tela sobre a linha, em qualquer zoom.
  function alcaDoDivisor(yDaLinha, larguraDaFolha, nome) {
    const altura = ALTURA_DA_ALCA_DO_DIVISOR / escala;
    const alca = elemento('div', {
      classe: 'divisor-alca',
      atributos: { title: `${nome}: arraste para mudar a altura; duplo clique ajusta ao conteúdo` },
    });
    posicionar(alca, {
      left: 0,
      top: yDaLinha - altura / 2,
      width: larguraDaFolha,
      height: altura,
    });
    return alca;
  }

  function desenharPagina(doc) {
    const folhaPagina = pagina(doc);
    const lista = secoes(doc);
    const ultima = lista.at(-1);
    const fimDasBandas = ultima ? ultima.yNaPagina + ultima.altura : folhaPagina.topMargin;
    const larguraUtil = folhaPagina.pageWidth - folhaPagina.leftMargin - folhaPagina.rightMargin;
    alturaDaFolha = fimDasBandas + folhaPagina.bottomMargin;
    const folha = elemento('div', { classe: 'folha' });
    posicionar(folha, { width: folhaPagina.pageWidth, height: alturaDaFolha });
    folha.style.setProperty('zoom', String(escala));
    folha.style.setProperty('--escala', String(escala));
    folha.style.setProperty('--passo-da-grade', `${opcoes.passo}px`);
    folha.classList.toggle('com-grade', opcoes.grade);
    const areaUtil = elemento('div', { classe: 'area-util' });
    posicionar(areaUtil, {
      left: folhaPagina.leftMargin,
      top: folhaPagina.topMargin,
      width: larguraUtil,
      height: fimDasBandas - folhaPagina.topMargin,
    });
    folha.append(
      areaUtil,
      ...lista.map((secao) => desenharBanda(secao, larguraUtil, folhaPagina)),
      desenharDivisores(lista, folhaPagina),
    );
    ligar(folha, doc.documentElement, 'relatório');
    folhaNaTela = folha;
    camadaDasAlcas = elemento('div', { classe: 'camada-das-alcas' });
    sobreposicao = elemento(
      'div',
      { classe: 'sobreposicao', atributos: { 'aria-hidden': 'true' } },
      [camadaDasAlcas],
    );
    return elemento('div', { classe: 'mesa' }, [
      elemento('div', { classe: 'palco' }, [folha, sobreposicao]),
    ]);
  }

  function desenharVazio() {
    const abrir = semDocumento.abrir.map(({ rotulo, aoClicar }, indice) =>
      botao({ rotulo, aoClicar, classe: indice === 0 ? 'botao botao-primario' : 'botao' }),
    );
    const novo = semDocumento.novo.map(({ rotulo, aoClicar }) => botao({ rotulo, aoClicar }));
    return elemento('div', { classe: 'canvas-vazio' }, [
      elemento('p', { classe: 'canvas-vazio-titulo', texto: 'Nenhum relatório aberto' }),
      elemento(
        'div',
        { classe: 'canvas-vazio-acoes', atributos: { role: 'group', 'aria-label': 'Abrir' } },
        abrir,
      ),
      elemento(
        'div',
        {
          classe: 'canvas-vazio-acoes',
          atributos: { role: 'group', 'aria-labelledby': 'canvas-vazio-novo' },
        },
        [
          elemento('span', {
            classe: 'canvas-vazio-rotulo',
            texto: 'Novo:',
            atributos: { id: 'canvas-vazio-novo' },
          }),
          ...novo,
        ],
      ),
      elemento('p', { classe: 'vazio', texto: 'ou arraste um ou mais arquivos .jrxml para cá' }),
    ]);
  }

  // Redesenha o documento (ou o estado vazio). Mantém a rolagem e a seleção quando o nó continua no mesmo documento.
  function mostrar(documento) {
    // Quem tem algo aberto sobre as caixas (edição no lugar, card 10) fecha antes de elas serem trocadas.
    rolagem.dispatchEvent(new Event(EVENTO_ANTES_DE_REDESENHAR));
    // O documento mudou por fora (ou foi trocado) no meio de um gesto: o gesto acaba sem gravar.
    if (arrasto.emAndamento()) arrasto.interromper();
    const mesmoDocumento = Boolean(documento) && documento === documentoMostrado;
    const rolagemAnterior = mesmoDocumento ? [rolagem.scrollLeft, rolagem.scrollTop] : [0, 0];
    noDaTela = new WeakMap();
    telaDoNo = new Map();
    ordemDeTab = [];
    divisores = new Map();
    documentoMostrado = documento;
    designer.classList.toggle('com-documento', Boolean(documento));
    if (!documento) folhaNaTela = sobreposicao = camadaDasAlcas = null;
    rolagem.replaceChildren(documento ? desenharPagina(documento.doc) : desenharVazio());
    [rolagem.scrollLeft, rolagem.scrollTop] = rolagemAnterior;
    selecao.manter((no) => mesmoDocumento && estaNoDocumento(no));
    atualizarSelecao();
    comandos.atualizar(documento);
  }

  const redesenhar = () => mostrar(documentoMostrado);

  // Tab/Shift+Tab: próximo/anterior elemento. Na ponta da lista não impede o padrão, e o foco sai do canvas.
  function selecionarPeloTeclado(passo) {
    const atual = ordemDeTab.findIndex(({ no }) => no === selecao.principal());
    const destino = atual < 0 ? (passo > 0 ? 0 : ordemDeTab.length - 1) : atual + passo;
    const alvo = ordemDeTab[destino];
    if (!alvo) return false;
    selecao.definir([alvo.no]);
    telaDoNo.get(alvo.no).scrollIntoView({ block: 'nearest', inline: 'nearest' });
    return true;
  }

  rolagem.addEventListener('keydown', (evento) => {
    if (evento.target !== rolagem || !documentoMostrado) return;
    if (evento.key === 'Tab' && selecionarPeloTeclado(evento.shiftKey ? -1 : 1)) {
      evento.preventDefault();
    } else if (evento.key === 'Escape' && selecao.nos().length) {
      evento.preventDefault();
      selecao.limpar();
    }
  });
  rolagem.addEventListener('scroll', () => desenharReguas(gestoNaRegua));
  new ResizeObserver(() => desenharReguas(gestoNaRegua)).observe(rolagem);
  // As réguas pintam com as cores do tema lidas no desenho: trocar o tema pede outro (card 18).
  new MutationObserver(() => desenharReguas(gestoNaRegua)).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });

  const arrasto = ligarArrasto({
    rolagem,
    selecao,
    temDocumento: () => Boolean(documentoMostrado),
    ligadoA,
    sobreposicao: () => sobreposicao,
    escala: () => escala,
    pontoNaPagina,
    opcoes: () => ({ ...opcoes }),
    mostrarGeometria,
    mostrarAlturaDaBanda,
    elementosNaTela: () => ordemDeTab.map(({ no }) => no),
    editar,
    redesenhar,
    aoGesto: desenharReguas,
  });

  const zoom = {
    // Bloqueado durante um gesto: o quadro transitório depende da escala do início.
    definir(nova, ancora = centroDe(rolagem)) {
      if (arrasto.emAndamento()) return;
      const limitada = Math.min(ESCALA_MAXIMA, Math.max(ESCALA_MINIMA, nova));
      if (limitada === escala) return;
      const ponto = documentoMostrado ? pontoNaPagina(ancora) : null;
      escala = limitada;
      gravarPreferencia('zoom', String(escala));
      comandos.atualizar(documentoMostrado);
      if (!documentoMostrado) return;
      redesenhar();
      // O ponto da página que estava sob a âncora (ponteiro ou centro) continua sob ela.
      const folha = folhaNaTela.getBoundingClientRect();
      rolagem.scrollLeft += folha.left + ponto.x * escala - ancora.x;
      rolagem.scrollTop += folha.top + ponto.y * escala - ancora.y;
      desenharReguas();
    },
    passo(sentido, ancora) {
      const proxima =
        sentido > 0
          ? ESCALAS.find((valor) => valor > escala + MARGEM_DA_ESCALA)
          : ESCALAS.findLast((valor) => valor < escala - MARGEM_DA_ESCALA);
      zoom.definir(proxima ?? escala, ancora);
    },
    ajustarALargura() {
      if (!documentoMostrado) return;
      const estilo = getComputedStyle(rolagem.firstElementChild);
      const folga = parseFloat(estilo.paddingLeft) + parseFloat(estilo.paddingRight);
      const largura = (rolagem.clientWidth - folga) / pagina(documentoMostrado.doc).pageWidth;
      zoom.definir(Math.round(largura * CASAS_DA_ESCALA) / CASAS_DA_ESCALA);
    },
    atual: () => escala,
  };

  rolagem.addEventListener(
    'wheel',
    (evento) => {
      if (!evento.ctrlKey || !documentoMostrado) return;
      evento.preventDefault();
      zoom.passo(evento.deltaY < 0 ? 1 : -1, { x: evento.clientX, y: evento.clientY });
    },
    { passive: false },
  );

  const ocupado = () => !documentoMostrado || arrasto.emAndamento();
  const comandos = registrarComandos({
    layout,
    rolagem,
    selecao,
    opcoes,
    zoom,
    editar,
    redesenhar,
    mostrarGeometria,
    desfazer: () => mudarHistorico('desfazer'),
    refazer: () => mudarHistorico('refazer'),
    ocupado,
    emGesto: () => arrasto.emAndamento(),
  });
  registrarComandosDeLayout({
    layout,
    rolagem,
    selecao,
    editar,
    ocupado,
    gravarPendente: () => comandos.gravarPendente(),
  });
  ligarAreaDeTransferencia({
    layout,
    rolagem,
    selecao,
    editar,
    ocupado,
    documento: () => documentoMostrado,
    passo: () => opcoes.passo,
    gravarPendente: () => comandos.gravarPendente(),
  });

  return {
    mostrar,
    // Ganchos para o inspector (card 9) e para quem precisar da seleção. Nó fora do canvas (parâmetro, estilo...)
    // também pode ser selecionado: vai para o painel e para o histórico, sem caixa na tela.
    selecionar(nos) {
      selecao.definir(nos);
      telaDoNo.get(selecao.principal())?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    },
    selecionados: () => selecao.nos(),
    // Edição com a seleção atual como estadoDaInterface (um passo de desfazer): paleta, inspector, painel de
    // propriedades e edição no lugar gravam por aqui. Para o painel e a edição no lugar (card 10): a caixa desenhada
    // de um nó, o nó sob um alvo da tela e a área do canvas (escopo dos atalhos).
    editar,
    caixaDoNo: (no) => telaDoNo.get(no) ?? null,
    // Rótulo do nó como na barra de status ("band · detail 1"): destino do arrasto da paleta (card 18).
    rotuloDoNo,
    noNaTela: ligadoA,
    area: rolagem,
    // API de soltar (paleta e inspector, cards 8 e 9): contentor sob o ponto da tela e a posição relativa a ele,
    // em pt inteiros. null fora das bandas e onde o designer não está à vista (régua, painel por cima, fora da
    // rolagem): a conta da folha vale também para a parte escondida dela.
    alvoDeSoltura(clientX, clientY) {
      if (!documentoMostrado) return null;
      if (!rolagem.contains(document.elementFromPoint(clientX, clientY))) return null;
      const ponto = pontoNaPagina({ x: clientX, y: clientY });
      const contentor = contentorNoPonto(documentoMostrado.doc, ponto);
      if (!contentor) return null;
      const relativo = paraRelativa(contentor, ponto);
      return { contentor, x: Math.round(relativo.x), y: Math.round(relativo.y) };
    },
  };
}

function centroDe(no) {
  const caixa = no.getBoundingClientRect();
  return { x: caixa.left + caixa.width / 2, y: caixa.top + caixa.height / 2 };
}
