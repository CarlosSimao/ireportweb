// Visões calculadas sobre o DOM do JRXML. Nada aqui guarda estado: cada chamada lê o documento atual.

import { criarElemento, ehElemento, filho, filhos } from './dom.js';
import { posicaoDeInsercao } from './esquema.js';

const NO_ELEMENTO = 1;
const NO_TEXTO = 3;

// Padrões dos atributos da página no XSD 4.0.0.
const PADROES_DA_PAGINA = {
  pageWidth: 595,
  pageHeight: 842,
  leftMargin: 20,
  rightMargin: 20,
  topMargin: 30,
  bottomMargin: 30,
};
const INTEIRO = /^[+-]?\d+$/;
// Faixa do Integer.parseInt do Java.
const MAIOR_INTEIRO_DO_JAVA = 2 ** 31 - 1;
const MENOR_INTEIRO_DO_JAVA = -(2 ** 31);
const SECOES_ANTES_DOS_GRUPOS = ['background', 'title', 'pageHeader', 'columnHeader'];
const SECOES_DEPOIS_DOS_GRUPOS = [
  'columnFooter',
  'pageFooter',
  'lastPageFooter',
  'summary',
  'noData',
];

// Bandas na ordem do designer, empilhadas a partir da margem superior.
export function secoes(doc) {
  const raiz = doc.documentElement;
  const grupos = filhos(raiz, 'group');
  const contentores = [
    ...SECOES_ANTES_DOS_GRUPOS.map((secao) => ({ secao, grupo: null, no: filho(raiz, secao) })),
    ...grupos.map((grupo) => secaoDoGrupo(grupo, 'groupHeader')),
    { secao: 'detail', grupo: null, no: filho(raiz, 'detail') },
    ...[...grupos].reverse().map((grupo) => secaoDoGrupo(grupo, 'groupFooter')),
    ...SECOES_DEPOIS_DOS_GRUPOS.map((secao) => ({ secao, grupo: null, no: filho(raiz, secao) })),
  ];
  let yNaPagina = pagina(doc).topMargin;
  const lista = [];
  for (const { secao, grupo, no } of contentores) {
    if (!no) continue;
    filhos(no, 'band').forEach((banda, indice) => {
      const altura = numero(banda, 'height', 0);
      lista.push({ secao, grupo, indice, no: banda, altura, yNaPagina });
      yNaPagina += altura;
    });
  }
  return lista;
}

// Tamanho e margens da página, com os padrões do XSD para atributo ausente ou inválido.
export function pagina(doc) {
  const raiz = doc.documentElement;
  return Object.fromEntries(
    Object.entries(PADROES_DA_PAGINA).map(([nome, padrao]) => [nome, numero(raiz, nome, padrao)]),
  );
}

// Elementos gráficos (todo filho com reportElement, inclusive os que o editor não conhece).
// elementGroup é transparente; frame aparece como elemento, e os filhos dele vêm de elementos(frame).
export function elementos(contentor) {
  const lista = [];
  for (const no of filhos(contentor)) {
    if (ehElemento(no, 'elementGroup')) lista.push(...elementos(no));
    else if (reportElementDe(no)) lista.push(no);
  }
  return lista;
}

// O reportElement do elemento gráfico, ou null se o nó não é um. Nos gráficos (pieChart, barChart...) ele fica dentro
// do <chart>, e o elemento é o gráfico inteiro: o próprio <chart> não conta como elemento.
export function reportElementDe(no) {
  if (ehElemento(no, 'chart')) return null;
  return filho(filho(no, 'chart') ?? no, 'reportElement');
}

// Coordenadas do reportElement, relativas à banda ou ao frame que contém o elemento.
export function geometria(elemento) {
  const reportElement = reportElementDe(elemento);
  return {
    x: numero(reportElement, 'x', 0),
    y: numero(reportElement, 'y', 0),
    width: numero(reportElement, 'width', 0),
    height: numero(reportElement, 'height', 0),
  };
}

function secaoDoGrupo(grupo, secao) {
  return { secao, grupo: grupo.getAttribute('name'), no: filho(grupo, secao) };
}

// Coordenadas e alturas são inteiros no JR 4.0.0 (Integer.parseInt). Valor ausente ou não inteiro vale o padrão,
// para nunca espalhar NaN pelas posições; quem aponta o valor inválido é a validação de compatibilidade (card 3).
function numero(no, atributo, padrao) {
  const valor = no.getAttribute(atributo);
  return ehInteiroDoJava(valor) ? Number(valor) : padrao;
}

// O JR 4.0.0 lê coordenadas, alturas e tamanhos com Integer.parseInt: "10.5" e "2147483648" falham ao carregar.
export function ehInteiroDoJava(valor) {
  const numero = Number(valor);
  return INTEIRO.test(valor) && numero >= MENOR_INTEIRO_DO_JAVA && numero <= MAIOR_INTEIRO_DO_JAVA;
}

// Vizinho com que o nó troca de lugar em Subir (sentido -1) e Descer (+1) no inspector (card 9): o elemento irmão
// mais próximo, se for do mesmo tipo (gráfico com gráfico, banda com banda, parameter com parameter). Outro tipo no
// caminho (queryString entre parameter e field, elementGroup entre elementos) ou a ponta dão null: a troca nunca
// tira o nó da posição que o esquema exige.
export function irmaoDeTroca(no, sentido) {
  const proximo = (atual) => (sentido < 0 ? atual.previousSibling : atual.nextSibling);
  for (let atual = proximo(no); atual; atual = proximo(atual)) {
    if (atual.nodeType !== NO_ELEMENTO) continue;
    return mesmoTipo(no, atual) ? atual : null;
  }
  return null;
}

function mesmoTipo(no, outro) {
  const grafico = (candidato) => Boolean(reportElementDe(candidato));
  if (grafico(no) || grafico(outro)) return grafico(no) && grafico(outro);
  return no.localName === outro.localName && no.namespaceURI === outro.namespaceURI;
}

// Subir/Descer: troca o nó com o irmão de irmaoDeTroca. Os textos em volta (recuo) ficam onde estão, então a
// formatação do arquivo não muda. Devolve false se não há com quem trocar.
export function trocarComIrmao(no, sentido) {
  const outro = irmaoDeTroca(no, sentido);
  if (!outro) return false;
  const [primeiro, segundo] = sentido < 0 ? [outro, no] : [no, outro];
  const pai = no.parentNode;
  const depoisDoPrimeiro = primeiro.nextSibling;
  if (depoisDoPrimeiro === segundo) {
    pai.insertBefore(segundo, primeiro);
  } else {
    pai.replaceChild(primeiro, segundo);
    pai.insertBefore(segundo, depoisDoPrimeiro);
  }
  return true;
}

// "Adicionar" do inspector: cria a seção (title, groupHeader...) na posição do esquema, se faltar, e uma <band> nela.
// dono: a raiz ou o <group>. A banda nasce sem altura: quem chama define (geometria.definirAlturaDaBanda).
export function adicionarSecao(dono, nomeDaSecao) {
  const doc = dono.ownerDocument;
  let secao = filho(dono, nomeDaSecao);
  if (secao && filho(secao, 'band')) throw new Error(`${nomeDaSecao} já tem banda.`);
  if (!secao) {
    secao = criarElemento(doc, nomeDaSecao);
    inserirComRecuo(dono, secao, posicaoDeInsercao(dono, nomeDaSecao));
  }
  const banda = criarElemento(doc, 'band');
  inserirComRecuo(secao, banda, posicaoDeInsercao(secao, 'band'));
  return banda;
}

// Insere antes da referência (null: no fim) no recuo dos irmãos, para a aba XML continuar legível. Arquivo sem
// quebra de linha entre os filhos recebe o nó sem texto em volta.
function inserirComRecuo(pai, novo, referencia) {
  const recuo = recuoDosFilhos(pai);
  if (recuo === null) {
    pai.insertBefore(novo, referencia);
    return;
  }
  const quebra = (texto) => pai.ownerDocument.createTextNode(`\n${texto}`);
  if (referencia) {
    pai.insertBefore(novo, referencia);
    pai.insertBefore(quebra(recuo), referencia);
    return;
  }
  const ultimo = pai.lastChild;
  const fechamento = ultimo && ehEspaco(ultimo) ? ultimo : null;
  pai.insertBefore(quebra(recuo), fechamento);
  pai.insertBefore(novo, fechamento);
  if (!fechamento) pai.appendChild(quebra(recuoAntes(pai) ?? ''));
}

// Recuo dos filhos: o do primeiro filho; sem filhos, o do pai mais um nível (o recuo dos filhos da raiz).
function recuoDosFilhos(pai) {
  const primeiro = filhos(pai)[0];
  if (primeiro) return recuoAntes(primeiro);
  const primeiroDaRaiz = filhos(pai.ownerDocument.documentElement)[0];
  const nivel = primeiroDaRaiz ? recuoAntes(primeiroDaRaiz) : null;
  const doPai = recuoAntes(pai);
  return nivel === null || doPai === null ? null : doPai + nivel;
}

// Espaço depois da última quebra de linha do texto em branco antes do nó; null sem quebra.
function recuoAntes(no) {
  const anterior = no.previousSibling;
  if (!anterior || !ehEspaco(anterior) || !anterior.data.includes('\n')) return null;
  return anterior.data.slice(anterior.data.lastIndexOf('\n') + 1);
}

function ehEspaco(no) {
  return no.nodeType === NO_TEXTO && !no.data.trim();
}
