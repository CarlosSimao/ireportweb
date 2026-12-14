// Réguas do designer em pt (DESENHO.md 2.2), em <canvas>, fora da área que rola: o zero é o canto da folha, as
// margens ficam sombreadas, o trecho da seleção (ou do gesto) aparece destacado e as guias do snap em magenta.
// Só números entram no desenho; nada do arquivo.

import { elemento } from './layout.js';

// Menor distância em pixels de tela entre dois tracinhos e entre dois números.
const ESPACO_MINIMO_DO_TRACO = 5;
const ESPACO_MINIMO_DO_NUMERO = 40;
const PASSOS_DO_TRACO = [1, 2, 5, 10, 20, 50, 100];
const PASSOS_DO_NUMERO = [10, 20, 50, 100, 200, 500];
const FRACAO_DO_TRACO_CURTO = 0.3;
const FRACAO_DO_TRACO_LONGO = 0.65;
const FONTE = '9px "Segoe UI", system-ui, sans-serif';
const RECUO_DO_NUMERO = 2;

export function criarReguas(hospedeiro) {
  const horizontal = elemento('canvas', {
    classe: 'regua regua-horizontal',
    atributos: { 'aria-hidden': 'true' },
  });
  const vertical = elemento('canvas', {
    classe: 'regua regua-vertical',
    atributos: { 'aria-hidden': 'true' },
  });
  hospedeiro.append(elemento('div', { classe: 'regua-canto' }), horizontal, vertical);

  // origem: canto da folha na tela (clientX/Y); destaque: caixa em pt; guias: {verticais, horizontais} em pt.
  // Lê todas as medidas e cores antes de desenhar: nenhuma leitura depois de uma escrita (sem layout forçado).
  return {
    desenhar({ origem, escala, pagina, alturaDaFolha, destaque, guias }) {
      const [medidaHorizontal, medidaVertical] = [horizontal, vertical].map(medir);
      const cores = coresDoTema(horizontal);
      desenharRegua(horizontal, medidaHorizontal, cores, {
        horizontal: true,
        inicio: origem.x - medidaHorizontal.left,
        escala,
        comprimento: pagina.pageWidth,
        margens: [pagina.leftMargin, pagina.pageWidth - pagina.rightMargin],
        destaque: destaque && [destaque.x, destaque.x + destaque.width],
        guias: guias?.verticais ?? [],
      });
      desenharRegua(vertical, medidaVertical, cores, {
        horizontal: false,
        inicio: origem.y - medidaVertical.top,
        escala,
        comprimento: alturaDaFolha,
        margens: [pagina.topMargin, alturaDaFolha - pagina.bottomMargin],
        destaque: destaque && [destaque.y, destaque.y + destaque.height],
        guias: guias?.horizontais ?? [],
      });
    },
  };
}

function medir(tela) {
  const { left, top } = tela.getBoundingClientRect();
  return { left, top, largura: tela.clientWidth, altura: tela.clientHeight };
}

function coresDoTema(no) {
  const estilo = getComputedStyle(no);
  const cor = (nome) => estilo.getPropertyValue(nome).trim();
  return {
    fundo: cor('--painel-2'),
    pagina: cor('--painel'),
    texto: cor('--texto-2'),
    destaque: cor('--realce'),
    guia: cor('--guia'),
    borda: cor('--borda'),
  };
}

function primeiroQueCabe(passos, escala, espaco) {
  return passos.find((passo) => passo * escala >= espaco) ?? passos.at(-1);
}

// O <canvas> só é redimensionado (e realocado) quando o tamanho muda; o fundo cobre o desenho anterior.
function desenharRegua(tela, { largura, altura }, cores, regua) {
  const proporcao = window.devicePixelRatio || 1;
  const larguraEmPixels = Math.round(largura * proporcao);
  const alturaEmPixels = Math.round(altura * proporcao);
  if (tela.width !== larguraEmPixels) tela.width = larguraEmPixels;
  if (tela.height !== alturaEmPixels) tela.height = alturaEmPixels;
  const contexto = tela.getContext('2d');
  contexto.setTransform(proporcao, 0, 0, proporcao, 0, 0);
  // Nos dois sentidos, "ao longo" é o eixo da régua e "através" a espessura.
  const comprimentoDaTela = regua.horizontal ? largura : altura;
  const espessura = regua.horizontal ? altura : largura;
  const faixa = (de, ate, cor) => {
    contexto.fillStyle = cor;
    const inicio = regua.inicio + de * regua.escala;
    const tamanho = (ate - de) * regua.escala;
    if (regua.horizontal) contexto.fillRect(inicio, 0, tamanho, espessura);
    else contexto.fillRect(0, inicio, espessura, tamanho);
  };
  contexto.fillStyle = cores.fundo;
  contexto.fillRect(0, 0, largura, altura);
  faixa(regua.margens[0], regua.margens[1], cores.pagina);
  if (regua.destaque) faixa(regua.destaque[0], regua.destaque[1], cores.destaque);
  desenharTracos(contexto, cores, regua, comprimentoDaTela, espessura);
  for (const guia of regua.guias) faixa(guia, guia + 1 / regua.escala, cores.guia);
  contexto.fillStyle = cores.borda;
  if (regua.horizontal) contexto.fillRect(0, altura - 1, largura, 1);
  else contexto.fillRect(largura - 1, 0, 1, altura);
}

// Na régua vertical o número fica de lado (lido de baixo para cima), logo abaixo do traço, como no iReport.
function desenharNumeroDeLado(contexto, texto, posicao) {
  contexto.save();
  contexto.translate(0, posicao + RECUO_DO_NUMERO + contexto.measureText(texto).width);
  contexto.rotate(-Math.PI / 2);
  contexto.fillText(texto, 0, 0);
  contexto.restore();
}

function desenharTracos(contexto, cores, regua, comprimentoDaTela, espessura) {
  const passo = primeiroQueCabe(PASSOS_DO_TRACO, regua.escala, ESPACO_MINIMO_DO_TRACO);
  const passoDoNumero = primeiroQueCabe(PASSOS_DO_NUMERO, regua.escala, ESPACO_MINIMO_DO_NUMERO);
  contexto.fillStyle = cores.texto;
  contexto.font = FONTE;
  contexto.textBaseline = 'top';
  for (let valor = 0; valor <= regua.comprimento; valor += passo) {
    const posicao = Math.round(regua.inicio + valor * regua.escala) + 0.5;
    if (posicao < 0 || posicao > comprimentoDaTela) continue;
    const comNumero = valor % passoDoNumero === 0;
    const tamanho = espessura * (comNumero ? FRACAO_DO_TRACO_LONGO : FRACAO_DO_TRACO_CURTO);
    if (regua.horizontal) {
      contexto.fillRect(posicao, espessura - tamanho, 1, tamanho);
      if (comNumero) contexto.fillText(String(valor), posicao + RECUO_DO_NUMERO, 0);
    } else {
      contexto.fillRect(espessura - tamanho, posicao, tamanho, 1);
      if (comNumero) desenharNumeroDeLado(contexto, String(valor), posicao);
    }
  }
}
