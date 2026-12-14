// Geometria dos elementos (card 4, DESENHO.md 2.3): contentor e conversão entre coordenadas da página e do contentor,
// linhas de encaixe (snap), mover e redimensionar com snap, limites da banda e gravação de x/y/width/height.
// Funções puras sobre o DOM do JRXML (DOM Core), testadas no Node. Coordenadas "absolutas" são da página, em pt, com
// a origem no canto superior esquerdo da folha.
// Card 7: alinhar, mesmo tamanho, distribuir, ordem z e pôr elementos em outro contentor (arrasto, colar, duplicar).

import { caminhoDoNo, ehElemento, filho, filhos } from './dom.js';
import { definicao, nomeQualificado, posicaoDeInsercao } from './esquema.js';
import { elementos, geometria, pagina, reportElementDe, secoes } from './relatorio.js';

const NO_ELEMENTO = 1;
const NO_TEXTO = 3;
const INTEIRO = /^[+-]?\d+$/;
const ATRIBUTOS_DA_GEOMETRIA = ['x', 'y', 'width', 'height'];
// Lado de uma caixa redimensionada não fica menor que isto (só no eixo que a alça mexe: linha de altura 0 continua).
const TAMANHO_MINIMO = 1;
// Linhas a menos que isto de uma borda da caixa final aparecem como guia.
const COINCIDENCIA = 0.5;

export const ALCAS = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

// Banda ou frame que dá a origem das coordenadas do elemento (elementGroup é transparente). null fora deles.
export function contentorDoElemento(no) {
  for (let pai = no.parentNode; pai && pai.nodeType === NO_ELEMENTO; pai = pai.parentNode) {
    if (ehElemento(pai, 'band') || ehElemento(pai, 'frame')) return pai;
  }
  return null;
}

// Canto superior esquerdo do contentor (banda ou frame) em coordenadas da página.
export function origemDoContentor(contentor) {
  if (ehElemento(contentor, 'frame')) {
    const origem = origemDoContentor(contentorDoElemento(contentor));
    const { x, y } = geometria(contentor);
    return { x: origem.x + x, y: origem.y + y };
  }
  const doc = contentor.ownerDocument;
  const secao = secoes(doc).find(({ no }) => no === contentor);
  if (!secao) throw new Error('A banda não está entre as seções do relatório.');
  return { x: pagina(doc).leftMargin, y: secao.yNaPagina };
}

// Largura e altura úteis do contentor: a banda vai de margem a margem; o frame tem o próprio tamanho.
export function tamanhoDoContentor(contentor) {
  if (ehElemento(contentor, 'frame')) {
    const { width, height } = geometria(contentor);
    return { width, height };
  }
  const folha = pagina(contentor.ownerDocument);
  return {
    width: folha.pageWidth - folha.leftMargin - folha.rightMargin,
    height: alturaDaBanda(contentor),
  };
}

export function caixaAbsoluta(elemento) {
  const origem = origemDoContentor(contentorDoElemento(elemento));
  const { x, y, width, height } = geometria(elemento);
  return { x: origem.x + x, y: origem.y + y, width, height };
}

export function paraRelativa(contentor, { x, y }) {
  const origem = origemDoContentor(contentor);
  return { x: x - origem.x, y: y - origem.y };
}

// Contentor mais interno sob o ponto (coordenadas da página): frame dentro de frame, senão a banda. null fora das
// bandas. É o destino de "soltar" da paleta e do inspector (cards 8 e 9) e do arrasto entre contentores (card 7).
// ignorados: frames que não podem receber (os que estão se movendo, com tudo que há dentro deles).
export function contentorNoPonto(doc, ponto, ignorados = []) {
  const folha = pagina(doc);
  const dentroDaLargura =
    ponto.x >= folha.leftMargin && ponto.x < folha.pageWidth - folha.rightMargin;
  const secao = secoes(doc).find(
    ({ altura, yNaPagina }) => ponto.y >= yNaPagina && ponto.y < yNaPagina + altura,
  );
  if (!secao || !dentroDaLargura) return null;
  return frameMaisInterno(secao.no, ponto, ignorados) ?? secao.no;
}

function frameMaisInterno(contentor, ponto, ignorados) {
  const frames = elementos(contentor).filter(
    (no) => ehElemento(no, 'frame') && !ignorados.includes(no),
  );
  for (const frame of frames.reverse()) {
    if (contem(caixaAbsoluta(frame), ponto))
      return frameMaisInterno(frame, ponto, ignorados) ?? frame;
  }
  return null;
}

function contem(caixa, { x, y }) {
  return x >= caixa.x && x < caixa.x + caixa.width && y >= caixa.y && y < caixa.y + caixa.height;
}

export function caixaContida(interna, externa) {
  return (
    interna.x >= externa.x &&
    interna.y >= externa.y &&
    interna.x + interna.width <= externa.x + externa.width &&
    interna.y + interna.height <= externa.y + externa.height
  );
}

// Menor caixa que contém todas.
export function caixaQueEnvolve(caixas) {
  const esquerda = Math.min(...caixas.map((c) => c.x));
  const topo = Math.min(...caixas.map((c) => c.y));
  const direita = Math.max(...caixas.map((c) => c.x + c.width));
  const base = Math.max(...caixas.map((c) => c.y + c.height));
  return { x: esquerda, y: topo, width: direita - esquerda, height: base - topo };
}

// Grava só os atributos que mudaram, em inteiros (o JR 4.0.0 lê com Integer.parseInt). Atributo ausente com o valor
// padrão (0) continua ausente: o diff do XML mostra só o que o gesto mudou.
export function definirGeometria(elemento, nova) {
  const reportElement = reportElementDe(elemento);
  if (!reportElement) throw new Error(`${elemento.nodeName} não tem reportElement.`);
  const atual = geometria(elemento);
  for (const atributo of ATRIBUTOS_DA_GEOMETRIA) {
    if (nova[atributo] === undefined) continue;
    const valor = Math.round(nova[atributo]);
    if (!Number.isFinite(valor))
      throw new Error(`Valor inválido para ${atributo}: ${nova[atributo]}.`);
    if (valor !== atual[atributo]) reportElement.setAttribute(atributo, String(valor));
  }
}

export function deslocar(elemento, dx, dy) {
  const { x, y } = geometria(elemento);
  definirGeometria(elemento, { x: x + dx, y: y + dy });
}

// Largura e altura do contentor do elemento: o espaço em que ele pode ficar (card 4).
export function areaDoElemento(elemento) {
  return tamanhoDoContentor(contentorDoElemento(elemento));
}

// Quanto um grupo de elementos pode andar sem sair do contentor de cada um (x ≥ 0, y ≥ 0, x + width ≤ largura,
// y + height ≤ altura). Quem já está fora não é empurrado para dentro: o zero sempre cabe no intervalo.
// geometriaDe permite calcular sobre posições ainda não gravadas (seta segurada).
export function limitesDoDeslocamento(nos, geometriaDe = geometria) {
  const limites = { dxMin: -Infinity, dxMax: Infinity, dyMin: -Infinity, dyMax: Infinity };
  for (const no of nos) {
    const { x, y, width, height: altura } = geometriaDe(no);
    const height = alturaNoJr(no, altura);
    const area = areaDoElemento(no);
    limites.dxMin = Math.max(limites.dxMin, -x);
    limites.dxMax = Math.min(limites.dxMax, area.width - x - width);
    limites.dyMin = Math.max(limites.dyMin, -y);
    limites.dyMax = Math.min(limites.dyMax, area.height - y - height);
  }
  return {
    dxMin: Math.min(limites.dxMin, 0),
    dxMax: Math.max(limites.dxMax, 0),
    dyMin: Math.min(limites.dyMin, 0),
    dyMax: Math.max(limites.dyMax, 0),
  };
}

export function limitarDeslocamento({ dx, dy }, limites) {
  if (!limites) return { dx, dy };
  return {
    dx: Math.min(limites.dxMax, Math.max(limites.dxMin, dx)),
    dy: Math.min(limites.dyMax, Math.max(limites.dyMin, dy)),
  };
}

// Ctrl+setas sobre uma geometria (gravada ou não): crescer para na borda do contentor; reduzir para no mínimo e
// nunca aumenta (linha de altura 0 com Ctrl+↑ continua 0).
export function tamanhoPorTeclado(atual, area, dLargura, dAltura) {
  return {
    ...atual,
    width: novoTamanho(atual.width, dLargura, area.width - atual.x),
    height: novoTamanho(atual.height, dAltura, area.height - atual.y),
  };
}

function novoTamanho(tamanho, delta, maximo) {
  if (delta > 0) return Math.max(tamanho, Math.min(tamanho + delta, maximo));
  if (delta < 0) return Math.max(Math.min(TAMANHO_MINIMO, tamanho), tamanho + delta);
  return tamanho;
}

export function redimensionarPorTeclado(elemento, dLargura, dAltura) {
  definirGeometria(
    elemento,
    tamanhoPorTeclado(geometria(elemento), areaDoElemento(elemento), dLargura, dAltura),
  );
}

// A banda não fica menor que a parte de baixo do elemento mais baixo (DESENHO.md 2.3), com a altura do JR.
export function alturaMinimaDaBanda(banda) {
  return Math.max(
    0,
    ...elementos(banda).map((no) => {
      const { y, height } = geometria(no);
      return y + alturaNoJr(no, height);
    }),
  );
}

// Altura que o JRVerifier 4.0.0 mede: a linha de altura 0 conta como 1 ("Element bottom reaches outside band area"
// na compilação, visto na sonda com uma amostra em DTD). Vale para o limite do contentor e para a altura mínima da banda.
function alturaNoJr(no, altura) {
  return ehElemento(no, 'line') ? Math.max(altura, 1) : altura;
}

// Maior altura que o JRVerifier 4.0.0 aceita para a banda, com as outras como estão (verifyBandHeights e
// verifyGroupHeaderAndFooter, lidos no bytecode do jar do servidor). Infinity se nenhuma regra limita.
export function alturaMaximaDaBanda(banda) {
  const doc = banda.ownerDocument;
  const { pageHeight, topMargin, bottomMargin } = pagina(doc);
  const livre = pageHeight - topMargin - bottomMargin;
  let maxima = Infinity;
  for (const regra of regrasDeAltura(doc)) {
    const termo = regra.find((item) => item.banda === banda);
    if (!termo) continue;
    const outros = regra
      .filter((item) => item !== termo)
      .reduce((soma, item) => soma + alturaNaRegra(item), 0);
    const disponivel = livre - outros;
    // Com splitType="Immediate", a regra usa a "altura de quebra" (fundo do elemento mais alto da banda).
    if (termo.quebra && alturaDeQuebra(banda, Infinity) <= disponivel) continue;
    maxima = Math.min(maxima, disponivel);
  }
  return maxima;
}

// Edição que deixaria uma banda acima da altura que o JR 4.0.0 compila. A mensagem é texto puro.
export class ErroDeLimite extends Error {
  constructor(mensagem) {
    super(mensagem);
    this.name = 'ErroDeLimite';
  }
}

// Bandas que passam da altura máxima do JR 4.0.0. Com splitType="Immediate", a altura de quebra depende do elemento
// mais baixo: tirar ou mover elemento muda o limite sem mexer na altura da banda.
export function bandasForaDoLimite(doc) {
  return secoes(doc)
    .map(({ no }) => no)
    .filter((banda) => alturaDaBanda(banda) > alturaMaximaDaBanda(banda));
}

// Lança ErroDeLimite se alguma banda que estava dentro do limite (foraAntes = bandasForaDoLimite de antes da edição)
// passou dele. Quem já estava fora não impede a edição: o card 3 aponta.
export function conferirLimiteDasBandas(doc, foraAntes) {
  const nova = secoes(doc).find(
    ({ no }) => !foraAntes.includes(no) && alturaDaBanda(no) > alturaMaximaDaBanda(no),
  );
  if (!nova) return;
  const nome = [nova.secao, nova.grupo].filter(Boolean).join(' ');
  throw new ErroDeLimite(
    `Nada mudou: a banda ${nome} (altura ${nova.altura}) passaria da altura que o JR 4.0.0 compila ` +
      `(máximo ${alturaMaximaDaBanda(nova.no)}, splitType="${nova.no.getAttribute('splitType')}").`,
  );
}

// Grava a altura pedida, dentro dos limites: não corta elemento (mínimo) e não passa do que o JR 4.0.0 compila
// (máximo). Se o conteúdo já não cabe no máximo, vale o mínimo: o card 3 aponta. Devolve a altura gravada.
export function definirAlturaDaBanda(banda, altura) {
  const minima = alturaMinimaDaBanda(banda);
  const final = Math.max(minima, Math.min(Math.round(altura), alturaMaximaDaBanda(banda)));
  if (alturaDaBanda(banda) !== final || !banda.hasAttribute('height'))
    banda.setAttribute('height', String(final));
  return final;
}

// Somas que o JRVerifier 4.0.0 compara com pageHeight − topMargin − bottomMargin, uma por regra. quebra: a regra usa
// getBreakHeight da banda (que difere da altura só com splitType="Immediate"). Não há exceção para
// isIgnorePagination nessa versão (provado na sonda).
function regrasDeAltura(doc) {
  const raiz = doc.documentElement;
  const unica = (secao) => {
    const no = filho(raiz, secao);
    return no ? filho(no, 'band') : null;
  };
  const termo = (banda, quebra = false) => (banda ? [{ banda, quebra }] : []);
  const [titulo, cabecalho, cabecalhoDaColuna, rodapeDaColuna, rodape] = [
    'title',
    'pageHeader',
    'columnHeader',
    'columnFooter',
    'pageFooter',
  ].map(unica);
  const molduraDaPagina = [
    ...termo(cabecalho),
    ...termo(cabecalhoDaColuna),
    ...termo(rodapeDaColuna),
    ...termo(rodape),
  ];
  const tituloEmPaginaPropria = raiz.getAttribute('isTitleNewPage') === 'true';
  const bandasDe = (no) => (no ? filhos(no, 'band') : []);
  const bandasDosGrupos = filhos(raiz, 'group').flatMap((grupo) => [
    ...bandasDe(filho(grupo, 'groupHeader')),
    ...bandasDe(filho(grupo, 'groupFooter')),
  ]);
  return [
    termo(unica('background')),
    tituloEmPaginaPropria ? termo(titulo, true) : [...termo(titulo, true), ...molduraDaPagina],
    molduraDaPagina,
    [
      ...termo(cabecalho),
      ...termo(cabecalhoDaColuna),
      ...termo(rodapeDaColuna),
      ...termo(unica('lastPageFooter')),
    ],
    termo(unica('summary'), true),
    ...bandasDe(filho(raiz, 'detail')).map((banda) => [...molduraDaPagina, ...termo(banda, true)]),
    termo(unica('noData'), true),
    ...bandasDosGrupos.map((banda) => [
      ...(tituloEmPaginaPropria ? [] : termo(titulo)),
      ...molduraDaPagina,
      ...termo(banda, true),
    ]),
  ];
}

function alturaNaRegra({ banda, quebra }) {
  const altura = alturaDaBanda(banda);
  return quebra ? alturaDeQuebra(banda, altura) : altura;
}

// getBreakHeight do JR 4.0.0: com splitType="Immediate", o menor fundo entre os elementos (y + height), limitado
// pela altura; senão, a própria altura.
function alturaDeQuebra(banda, altura) {
  if (banda.getAttribute('splitType') !== 'Immediate') return altura;
  return Math.min(
    altura,
    ...elementos(banda).map((no) => {
      const { y, height } = geometria(no);
      return y + height;
    }),
  );
}

function alturaDaBanda(banda) {
  const valor = banda.getAttribute('height');
  return valor && INTEIRO.test(valor) ? Number(valor) : 0;
}

// Tira do contentor os elementos e o recuo (texto só de espaço) que vinha antes de cada um. Quem está dentro de um
// frame também removido sai junto com ele.
export function removerElementos(lista) {
  const removidos = lista.filter((no) => !temAncestralEm(no, lista));
  removidos.forEach(retirar);
  return removidos;
}

function retirar(no) {
  const anterior = no.previousSibling;
  if (ehEspaco(anterior)) no.parentNode.removeChild(anterior);
  no.parentNode.removeChild(no);
}

// Elementos que se movem sozinhos: filho de frame que também se move já vai junto com ele.
export function semDescendentesDeOutros(lista) {
  return lista.filter((no) => !temAncestralEm(no, lista));
}

function temAncestralEm(no, lista) {
  for (let pai = no.parentNode; pai; pai = pai.parentNode) {
    if (lista.includes(pai)) return true;
  }
  return false;
}

// Linhas de encaixe, em coordenadas da página: bordas e centros dos outros elementos do contentor, bordas do
// contentor e bordas da página (DESENHO.md 2.3). ignorados = os que estão se movendo.
export function linhasDeEncaixe(contentor, ignorados = []) {
  const folha = pagina(contentor.ownerDocument);
  const origem = origemDoContentor(contentor);
  const tamanho = tamanhoDoContentor(contentor);
  const verticais = [0, folha.pageWidth, origem.x, origem.x + tamanho.width];
  const horizontais = [origem.y, origem.y + tamanho.height];
  for (const irmao of elementos(contentor)) {
    if (ignorados.includes(irmao)) continue;
    const { x, y, width, height } = caixaAbsoluta(irmao);
    verticais.push(x, x + width / 2, x + width);
    horizontais.push(y, y + height / 2, y + height);
  }
  return { verticais: unicos(verticais), horizontais: unicos(horizontais) };
}

function unicos(valores) {
  return [...new Set(valores)].sort((a, b) => a - b);
}

// Mover com snap. caixa: caixa absoluta do que se move; deslocamento em pt. encaixe: null (snap desligado, só
// arredonda) ou {linhas, tolerancia, grade}, com grade = {origem: {x, y}, passo} ou null.
// Prioridade: linha de elemento, banda ou página dentro da tolerância; senão, a grade.
// Devolve {dx, dy} inteiros e as guias (linhas que coincidem com a caixa final).
// limites (limitesDoDeslocamento) seguram o resultado dentro do contentor, depois do snap.
export function encaixarMovimento(caixa, { dx, dy }, encaixe, limites = null) {
  if (!encaixe) {
    const solto = limitarDeslocamento({ dx: Math.round(dx), dy: Math.round(dy) }, limites);
    return { ...solto, guias: semGuias() };
  }
  const { linhas, tolerancia, grade } = encaixe;
  const x = caixa.x + dx;
  const y = caixa.y + dy;
  const ajusteX =
    ajusteNoEixo([x, x + caixa.width / 2, x + caixa.width], linhas.verticais, tolerancia) ??
    ajusteNaGrade(x, grade?.origem.x, grade?.passo);
  const ajusteY =
    ajusteNoEixo([y, y + caixa.height / 2, y + caixa.height], linhas.horizontais, tolerancia) ??
    ajusteNaGrade(y, grade?.origem.y, grade?.passo);
  const final = limitarDeslocamento(
    { dx: Math.round(dx + ajusteX), dy: Math.round(dy + ajusteY) },
    limites,
  );
  const movida = { ...caixa, x: caixa.x + final.dx, y: caixa.y + final.dy };
  return { ...final, guias: guiasDaCaixa(movida, linhas) };
}

// Redimensionar pela alça (nw, n, ne, e, se, s, sw, w) com snap só nas bordas que a alça mexe. proporcional (Shift)
// vale nas alças de canto: a altura segue a largura. A borda oposta fica parada. area (absoluta, a do contentor)
// segura as bordas mexidas dentro dele.
// Devolve {caixa, guias}, com a caixa absoluta em inteiros.
export function redimensionarPelaAlca(
  caixa,
  alca,
  { dx, dy },
  { encaixe, proporcional = false, area = null },
) {
  if (!ALCAS.includes(alca)) throw new Error(`Alça desconhecida: ${alca}.`);
  const bordas = {
    esquerda: caixa.x,
    topo: caixa.y,
    direita: caixa.x + caixa.width,
    base: caixa.y + caixa.height,
  };
  const ladoX = alca.includes('w') ? 'esquerda' : alca.includes('e') ? 'direita' : null;
  const ladoY = alca.includes('n') ? 'topo' : alca.includes('s') ? 'base' : null;
  if (ladoX) bordas[ladoX] = encaixarBorda(bordas[ladoX] + dx, encaixe, 'verticais', 'x');
  if (ladoY) bordas[ladoY] = encaixarBorda(bordas[ladoY] + dy, encaixe, 'horizontais', 'y');
  if (proporcional && ladoX && ladoY && caixa.width > 0 && caixa.height > 0) {
    const altura = ((bordas.direita - bordas.esquerda) * caixa.height) / caixa.width;
    if (ladoY === 'base') bordas.base = bordas.topo + altura;
    else bordas.topo = bordas.base - altura;
  }
  if (area) {
    if (ladoX) bordas[ladoX] = entre(bordas[ladoX], area.x, area.x + area.width);
    if (ladoY) bordas[ladoY] = entre(bordas[ladoY], area.y, area.y + area.height);
  }
  manterMinimo(bordas, ladoX, 'esquerda', 'direita');
  manterMinimo(bordas, ladoY, 'topo', 'base');
  const final = {
    x: Math.round(bordas.esquerda),
    y: Math.round(bordas.topo),
    width: Math.round(bordas.direita) - Math.round(bordas.esquerda),
    height: Math.round(bordas.base) - Math.round(bordas.topo),
  };
  return { caixa: final, guias: encaixe ? guiasDaCaixa(final, encaixe.linhas) : semGuias() };
}

function entre(valor, minimo, maximo) {
  return Math.min(maximo, Math.max(minimo, valor));
}

function encaixarBorda(valor, encaixe, eixo, coordenada) {
  if (!encaixe) return valor;
  const ajuste =
    ajusteNoEixo([valor], encaixe.linhas[eixo], encaixe.tolerancia) ??
    ajusteNaGrade(valor, encaixe.grade?.origem[coordenada], encaixe.grade?.passo);
  return valor + ajuste;
}

function manterMinimo(bordas, lado, inicio, fim) {
  if (!lado || bordas[fim] - bordas[inicio] >= TAMANHO_MINIMO) return;
  if (lado === inicio) bordas[inicio] = bordas[fim] - TAMANHO_MINIMO;
  else bordas[fim] = bordas[inicio] + TAMANHO_MINIMO;
}

// Menor ajuste que leva um dos pontos a uma linha, dentro da tolerância; null se nenhum chega perto.
function ajusteNoEixo(pontos, linhas, tolerancia) {
  let melhor = null;
  for (const ponto of pontos) {
    for (const linha of linhas) {
      const ajuste = linha - ponto;
      if (
        Math.abs(ajuste) <= tolerancia &&
        (melhor === null || Math.abs(ajuste) < Math.abs(melhor))
      )
        melhor = ajuste;
    }
  }
  return melhor;
}

// Leva o valor ao múltiplo do passo mais próximo, contado da origem do contentor. Sem grade, não ajusta.
function ajusteNaGrade(valor, origem, passo) {
  if (!passo) return 0;
  return origem + Math.round((valor - origem) / passo) * passo - valor;
}

function guiasDaCaixa({ x, y, width, height }, linhas) {
  const coincidentes = (pontos, lista) =>
    lista.filter((linha) => pontos.some((ponto) => Math.abs(linha - ponto) < COINCIDENCIA));
  return {
    verticais: coincidentes([x, x + width / 2, x + width], linhas.verticais),
    horizontais: coincidentes([y, y + height / 2, y + height], linhas.horizontais),
  };
}

function semGuias() {
  return { verticais: [], horizontais: [] };
}

// ---------------------------------------------------------------------------------------------------------------
// Card 7: alinhar, mesmo tamanho, distribuir, ordem z e pôr elementos em outro contentor
// ---------------------------------------------------------------------------------------------------------------

// Eixo e fração da caixa que fica alinhada (0 = início, 0.5 = centro, 1 = fim). Horizontal e vertical dizem o eixo em
// que o centro é medido: centroHorizontal alinha os centros em x.
const ALINHAMENTOS = {
  esquerda: ['x', 0],
  centroHorizontal: ['x', 0.5],
  direita: ['x', 1],
  topo: ['y', 0],
  centroVertical: ['y', 0.5],
  base: ['y', 1],
};
const TAMANHO_DO_EIXO = { x: 'width', y: 'height' };
const SENTIDOS_DA_ORDEM = ['frente', 'tras'];
const MINIMO_PARA_DISTRIBUIR = 3;
const RECUO = '\t';

// Caixa absoluta do contentor (banda ou frame).
export function areaDoContentor(contentor) {
  return { ...origemDoContentor(contentor), ...tamanhoDoContentor(contentor) };
}

// Geometrias novas (Map nó → geometria relativa, só as que mudam) dos elementos alinhados pela caixa de referência
// (absoluta; a do elemento principal) ou, sem ela, pelo contentor de cada um ("à banda"). Ninguém sai do contentor.
export function geometriasAlinhadas(nos, lado, referencia = null) {
  if (!ALINHAMENTOS[lado]) throw new Error(`Alinhamento desconhecido: ${lado}.`);
  const [eixo, fracao] = ALINHAMENTOS[lado];
  const tamanho = TAMANHO_DO_EIXO[eixo];
  return geometriasDeslocadas(nos, (no) => {
    const caixa = caixaAbsoluta(no);
    const base = referencia ?? areaDoContentor(contentorDoElemento(no));
    const alvo = Math.round(base[eixo] + fracao * (base[tamanho] - caixa[tamanho]));
    return deslocamentoNoEixo(eixo, alvo - caixa[eixo]);
  });
}

// Mesma largura e/ou altura (dimensoes: 'width', 'height') da referência, a do principal. Crescer para na borda do
// contentor, como Ctrl+setas.
export function geometriasComMesmoTamanho(nos, dimensoes, referencia) {
  const novas = new Map();
  for (const no of semDescendentesDeOutros(nos)) {
    const atual = geometria(no);
    const delta = (dimensao) =>
      dimensoes.includes(dimensao) ? referencia[dimensao] - atual[dimensao] : 0;
    const nova = tamanhoPorTeclado(atual, areaDoElemento(no), delta('width'), delta('height'));
    if (nova.width !== atual.width || nova.height !== atual.height) novas.set(no, nova);
  }
  return novas;
}

// Espaços iguais entre os elementos no eixo ('x' ou 'y'). O primeiro e o último, pelo início, ficam parados.
export function geometriasDistribuidas(nos, eixo) {
  const tamanho = TAMANHO_DO_EIXO[eixo];
  if (!tamanho) throw new Error(`Eixo desconhecido: ${eixo}.`);
  const lista = semDescendentesDeOutros(nos)
    .map((no) => ({ no, caixa: caixaAbsoluta(no) }))
    .sort((a, b) => a.caixa[eixo] - b.caixa[eixo]);
  if (lista.length < MINIMO_PARA_DISTRIBUIR) return new Map();
  const primeiro = lista[0].caixa;
  const ultimo = lista.at(-1).caixa;
  const ocupado = lista.reduce((soma, { caixa }) => soma + caixa[tamanho], 0);
  const espaco = (ultimo[eixo] + ultimo[tamanho] - primeiro[eixo] - ocupado) / (lista.length - 1);
  const deslocamentos = new Map();
  let inicio = primeiro[eixo];
  for (const { no, caixa } of lista) {
    deslocamentos.set(no, deslocamentoNoEixo(eixo, Math.round(inicio) - caixa[eixo]));
    inicio += caixa[tamanho] + espaco;
  }
  return geometriasDeslocadas(
    lista.map(({ no }) => no),
    (no) => deslocamentos.get(no),
  );
}

export function aplicarGeometrias(novas) {
  novas.forEach((nova, no) => definirGeometria(no, nova));
}

function deslocamentoNoEixo(eixo, delta) {
  return eixo === 'x' ? { dx: delta, dy: 0 } : { dx: 0, dy: delta };
}

// O deslocamento pedido para cada elemento, limitado ao contentor dele; só os que mudam entram no Map.
function geometriasDeslocadas(nos, deslocamentoDe) {
  const novas = new Map();
  for (const no of semDescendentesDeOutros(nos)) {
    const { dx, dy } = limitarDeslocamento(deslocamentoDe(no), limitesDoDeslocamento([no]));
    const atual = geometria(no);
    if (dx || dy) novas.set(no, { ...atual, x: atual.x + dx, y: atual.y + dy });
  }
  return novas;
}

// Ordem z: no JRXML, quem vem depois fica por cima. Cada elemento anda só entre os irmãos do mesmo pai (inclusive
// dentro de elementGroup), e os selecionados mantêm a ordem entre si. sentido: 'frente' ou 'tras'.
export function ordemMuda(nos, sentido) {
  return planoDaOrdem(nos, sentido).some(({ irmaos, nova }) =>
    nova.some((no, indice) => no !== irmaos[indice]),
  );
}

export function reordenar(nos, sentido) {
  for (const { pai, selecionados, resto } of planoDaOrdem(nos, sentido)) {
    if (!resto.length) continue;
    for (const no of selecionados) {
      retirar(no);
      inserirComRecuo(pai, no, sentido === 'frente' ? null : resto[0]);
    }
  }
}

function planoDaOrdem(nos, sentido) {
  if (!SENTIDOS_DA_ORDEM.includes(sentido)) throw new Error(`Sentido desconhecido: ${sentido}.`);
  const lista = semDescendentesDeOutros(nos);
  const pais = [...new Set(lista.map((no) => no.parentNode))];
  return pais.map((pai) => {
    const irmaos = filhos(pai).filter(ehGraficoOuGrupo);
    const selecionados = irmaos.filter((no) => lista.includes(no));
    const resto = irmaos.filter((no) => !lista.includes(no));
    const nova = sentido === 'frente' ? [...resto, ...selecionados] : [...selecionados, ...resto];
    return { pai, irmaos, selecionados, resto, nova };
  });
}

function ehGraficoOuGrupo(no) {
  return Boolean(reportElementDe(no)) || ehElemento(no, 'elementGroup');
}

export function ordemDoDocumento(nos) {
  const caminhos = new Map(nos.map((no) => [no, caminhoDoNo(no)]));
  return [...nos].sort((a, b) => compararCaminhos(caminhos.get(a), caminhos.get(b)));
}

function compararCaminhos(a, b) {
  for (let indice = 0; indice < Math.min(a.length, b.length); indice++) {
    if (a[indice] !== b[indice]) return a[indice] - b[indice];
  }
  return a.length - b.length;
}

// Por que o contentor não pode receber os elementos (soltos ou de um mesmo contentor: x/y no mesmo sistema), ou null.
// O grupo inteiro precisa caber (card 4: ninguém fica fora da banda ou do frame) e o JR 4.0.0 precisa aceitar cada
// elemento ali. A mensagem pode ter nome de elemento do arquivo: exibir só por textContent.
export function recusaDoContentor(contentor, nos) {
  if (nos.some((no) => no === contentor) || temAncestralEm(contentor, nos))
    return 'Um frame não pode ir para dentro dele mesmo.';
  const recusado = nos.find((no) => !aceitaNoContentor(contentor, no));
  if (recusado)
    return `O JR 4.0.0 não aceita ${recusado.localName} dentro de ${contentor.localName}.`;
  const grupo = caixaQueEnvolve(nos.map((no) => caixaNoJr(no, geometria(no))));
  const area = tamanhoDoContentor(contentor);
  if (grupo.width <= area.width && grupo.height <= area.height) return null;
  const nomeDoContentor = ehElemento(contentor, 'frame') ? 'o frame' : 'a banda';
  return (
    `Não cabe: os elementos ocupam ${grupo.width} × ${grupo.height} pt, e ${nomeDoContentor} tem ` +
    `${area.width} × ${area.height} pt.`
  );
}

function aceitaNoContentor(contentor, no) {
  const nome = nomeQualificado(no);
  return (definicao(contentor)?.filhos ?? []).some((grupo) => grupo.includes(nome));
}

// Move elementos de um mesmo contentor para o destino, deslocados de {dx, dy} na página (DESENHO.md 2.3, entre
// bandas): o x/y passa a ser relativo ao destino. Entram no fim do destino (por cima dos outros).
export function moverParaContentor(nos, destino, { dx, dy }) {
  const lista = ordemDoDocumento(semDescendentesDeOutros(nos));
  const origem = origemDoContentor(destino);
  const caixas = lista.map((no) => {
    const caixa = caixaAbsoluta(no);
    return { ...caixa, x: caixa.x + dx - origem.x, y: caixa.y + dy - origem.y };
  });
  lista.forEach(retirar);
  colocarNoContentor(destino, lista, caixas);
}

// Põe elementos soltos no fim do destino, na posição do esquema e com as caixas dadas (relativas ao destino; padrão:
// a geometria que já têm). O grupo é empurrado para dentro do destino se passar da borda. Quem chama confere antes
// com recusaDoContentor.
export function colocarNoContentor(destino, nos, caixas = nos.map(geometria)) {
  const ajuste = ajusteParaCaber(
    caixaQueEnvolve(caixas.map((caixa, indice) => caixaNoJr(nos[indice], caixa))),
    tamanhoDoContentor(destino),
  );
  nos.forEach((no, indice) => {
    const caixa = caixas[indice];
    inserirComRecuo(destino, no, posicaoDeInsercao(destino, no.localName));
    definirGeometria(no, { ...caixa, x: caixa.x + ajuste.dx, y: caixa.y + ajuste.dy });
  });
}

// Caixa com a altura que o JRVerifier mede (linha de altura 0 conta como 1).
export function caixaNoJr(no, caixa) {
  return { ...caixa, height: alturaNoJr(no, caixa.height) };
}

function ajusteParaCaber(grupo, area) {
  const ajustar = (inicio, tamanho, limite) =>
    inicio < 0 ? -inicio : Math.min(0, limite - inicio - tamanho);
  return {
    dx: ajustar(grupo.x, grupo.width, area.width),
    dy: ajustar(grupo.y, grupo.height, area.height),
  };
}

// Insere com o mesmo recuo dos irmãos (texto só de espaço antes do nó), para o XML continuar legível na aba XML.
// Pai sem recuo (arquivo numa linha só) recebe o nó sem espaço.
function inserirComRecuo(pai, no, referencia) {
  const recuo = recuoDosFilhos(pai);
  if (recuo === null) {
    pai.insertBefore(no, referencia);
    return;
  }
  reindentar(no, recuo);
  const doc = pai.ownerDocument;
  if (referencia) {
    pai.insertBefore(no, referencia);
    pai.insertBefore(doc.createTextNode(recuo), referencia);
    return;
  }
  // Pai vazio (<band height="50"/>): a tag de fechamento vai para a linha de baixo, no recuo do pai.
  if (!pai.firstChild) pai.appendChild(doc.createTextNode(recuoDoNo(pai)));
  const espacoFinal = ehEspaco(pai.lastChild) ? pai.lastChild : null;
  pai.insertBefore(doc.createTextNode(recuo), espacoFinal);
  pai.insertBefore(no, espacoFinal);
}

function recuoDosFilhos(pai) {
  const [primeiro] = filhos(pai);
  if (primeiro) return recuoDoNo(primeiro);
  const recuoDoPai = recuoDoNo(pai);
  return recuoDoPai === null ? null : recuoDoPai + RECUO;
}

// O conteúdo do nó acompanha o novo nível: o recuo antigo é o do espaço antes da tag de fechamento (que vale também
// para o fragmento colado, que chega sem o espaço de antes). Só texto só de espaço muda; CDATA e texto ficam.
function reindentar(no, recuo) {
  const ultimo = no.lastChild;
  if (!ehEspaco(ultimo) || !ultimo.data.includes('\n')) return;
  const antigo = ultimo.data.slice(ultimo.data.lastIndexOf('\n'));
  if (antigo !== recuo) trocarRecuo(no, antigo, recuo);
}

function trocarRecuo(no, antigo, novo) {
  for (let atual = no.firstChild; atual; atual = atual.nextSibling) {
    if (ehEspaco(atual)) {
      const trocado = no.ownerDocument.createTextNode(atual.data.replaceAll(antigo, novo));
      no.replaceChild(trocado, atual);
      atual = trocado;
    } else if (atual.nodeType === NO_ELEMENTO) {
      trocarRecuo(atual, antigo, novo);
    }
  }
}

// Quebra de linha e recuo antes do nó, ou null se ele não começa uma linha.
function recuoDoNo(no) {
  const anterior = no.previousSibling;
  if (!ehEspaco(anterior) || !anterior.data.includes('\n')) return null;
  return anterior.data.slice(anterior.data.lastIndexOf('\n'));
}

function ehEspaco(no) {
  return no?.nodeType === NO_TEXTO && !no.data.trim();
}
