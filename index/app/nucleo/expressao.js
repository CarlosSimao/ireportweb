// Editor de expressões (card 14, DESENHO.md 3): o que não depende da tela. Parâmetros, campos e variáveis do dataset
// do contexto, trechos prontos e a verificação leve, que só lê o texto: a expressão nunca é executada no cliente.

import {
  MENSAGEM_DE_CIFRA_SOLTA,
  sintaxePosteriorAoJava15,
  temCifraSoltaEmGString,
} from './compatibilidade.js';
import { datasetDoContexto, definicoesDoDataset } from './dados.js';

const CLASSE_DE_TUDO = 'java.lang.Object';
// Subtipos das classes do textFieldExpression: a class pode ser o supertipo do tipo da referência (o cast compila).
const SUBTIPOS = {
  'java.util.Date': ['java.sql.Timestamp', 'java.sql.Time', 'java.sql.Date'],
  'java.lang.Number': [
    'java.lang.Byte',
    'java.lang.Short',
    'java.lang.Integer',
    'java.lang.Long',
    'java.lang.Float',
    'java.lang.Double',
    'java.math.BigDecimal',
    'java.math.BigInteger',
  ],
};
const COMENTARIO_NO_FIM =
  'Comentário // no fim da expressão: o JR 4.0.0 fecha a expressão na mesma linha e ela não compila.';
const ASPAS_TRIPLAS = ['"""', "'''"];
// Como o JR lê (e a regra referencia-inexistente de dados.js): $P!{} também é parâmetro.
const REFERENCIA = /\$(P!?|F|V)\{([^}]*)\}/g;
const REFERENCIA_UNICA = /^\$([PFV])\{([^}]*)\}$/;
const TIPOS_DE_REFERENCIA = { P: 'parametros', 'P!': 'parametros', F: 'campos', V: 'variaveis' };
const ABERTURA = { ')': '(', ']': '[', '}': '{' };
const FECHAMENTO = { '(': ')', '[': ']', '{': '}' };

// O trecho envolve o texto selecionado: partes.join(selecionado). Com uma parte só, é inserido no cursor.
// Tudo compila em Java 1.5 e em Groovy (provado na sonda, expressao.test.mjs).
export const TRECHOS = [
  {
    rotulo: 'Data dd/MM/aaaa',
    partes: ['new java.text.SimpleDateFormat("dd/MM/yyyy").format(', ')'],
  },
  {
    rotulo: 'Data e hora',
    partes: ['new java.text.SimpleDateFormat("dd/MM/yyyy HH:mm").format(', ')'],
  },
  {
    rotulo: 'Número 1.234,56',
    partes: [
      'new java.text.DecimalFormat("#,##0.00", new java.text.DecimalFormatSymbols(new java.util.Locale("pt", "BR"))).format(',
      ')',
    ],
  },
  { rotulo: 'Texto sem nulo', partes: ['(', ' == null ? "" : ', '.toString())'] },
  {
    rotulo: 'Número sem nulo (zero)',
    partes: ['(', ' == null ? java.math.BigDecimal.ZERO : ', ')'],
  },
  { rotulo: 'Data de hoje', partes: ['new java.util.Date()'] },
  { rotulo: 'Página atual', partes: ['"Página " + $V{PAGE_NUMBER}'] },
  { rotulo: 'Subrelatório', partes: ['$P{SUBREPORT_DIR} + "Nome.jasper"'] },
];

// Presets de "Imprimir quando" (printWhenExpression), que é sempre java.lang.Boolean.
export const PRESETS_DE_IMPRESSAO = [
  {
    rotulo: 'Zebra: linhas pares',
    partes: ['Boolean.valueOf($V{REPORT_COUNT}.intValue() % 2 == 0)'],
  },
  {
    rotulo: 'Zebra: linhas ímpares',
    partes: ['Boolean.valueOf($V{REPORT_COUNT}.intValue() % 2 == 1)'],
  },
  { rotulo: 'Só na primeira página', partes: ['Boolean.valueOf($V{PAGE_NUMBER}.intValue() == 1)'] },
  { rotulo: 'Quando não for nulo', partes: ['Boolean.valueOf(', ' != null)'] },
];

// {texto, cursor}: o texto que substitui a seleção e a posição do cursor nele. Sem seleção, o cursor fica onde entra
// o argumento; com ela, no fim, para seguir digitando depois do trecho.
export function aplicarTrecho({ partes }, selecionado) {
  const texto = partes.join(selecionado);
  return { texto, cursor: selecionado ? texto.length : partes[0].length };
}

export function referencia(tipo, nome) {
  return `$${tipo}{${nome}}`;
}

// {nome, parametros, campos, variaveis} do dataset em que a expressão do nó é avaliada (datasetDoContexto de dados.js:
// o subDataset de jr:table, jr:list, gráficos e crosstab, o principal fora deles), com as embutidas; null quando não se
// sabe (células do crosstab, subDataset inexistente). As definições vêm de definicoesDoDataset, as mesmas da regra
// referencia-inexistente.
// dataset: o já conhecido (datasetDaPropriedade, card 19), para a expressão que ainda não existe no nó.
export function definicoesDoContexto(no, dataset = datasetDoContexto(no)) {
  if (!dataset) return null;
  const principal = dataset === no.ownerDocument.documentElement;
  const { parametros, campos, variaveis } = definicoesDoDataset(dataset);
  return {
    nome: principal ? 'dataset principal' : `subDataset ${dataset.getAttribute('name')}`,
    parametros,
    campos,
    variaveis,
  };
}

// Mensagens da verificação leve; nenhuma bloqueia a gravação. java: relatório Java (heurística do nível 1.5).
// classe: a class que a expressão vai ter (só textFieldExpression; null nas outras).
export function verificarExpressao(texto, { java, definicoes, classe = null }) {
  return [
    ...verificarDelimitadores(texto),
    ...verificarReferencias(texto, definicoes),
    ...(java ? sintaxePosteriorAoJava15(texto) : []).map(
      (nome) => `Usa ${nome}, que o compilador do servidor (Java 1.5) recusa.`,
    ),
    ...(!java && temCifraSoltaEmGString(texto) ? [MENSAGEM_DE_CIFRA_SOLTA] : []),
    ...verificarClasse(texto, definicoes, classe),
  ];
}

// Uma passada fora de strings e comentários: aspas e comentário sem fim, parênteses, colchetes e chaves trocados, e
// o // sem código depois: o JR 4.0.0 apara o texto e gera `value = (Classe)(<expressão>);` na mesma linha, e o
// comentário engole o fechamento (provado na sonda, em Java e em Groovy, também com quebra de linha no fim).
function verificarDelimitadores(texto) {
  const pilha = [];
  for (let i = 0; i < texto.length; i++) {
    const caractere = texto[i];
    const triplas = ASPAS_TRIPLAS.find((aspas) => texto.startsWith(aspas, i));
    if (triplas) {
      const fim = texto.indexOf(triplas, i + triplas.length);
      if (fim < 0) return [`Aspas ${triplas} sem fechamento.`];
      i = fim + triplas.length - 1;
    } else if (caractere === '"' || caractere === "'") {
      i = fimDaString(texto, i);
      if (i < 0) return [`Aspas ${caractere} sem fechamento.`];
    } else if (texto.startsWith('//', i)) {
      i = texto.indexOf('\n', i);
      if (i < 0 || !texto.slice(i).trim()) return [COMENTARIO_NO_FIM];
    } else if (texto.startsWith('/*', i)) {
      const fim = texto.indexOf('*/', i + 2);
      if (fim < 0) return ['Comentário /* sem fechamento.'];
      i = fim + 1;
    } else if (FECHAMENTO[caractere]) {
      pilha.push(caractere);
    } else if (ABERTURA[caractere] && pilha.pop() !== ABERTURA[caractere]) {
      return [`"${caractere}" sem "${ABERTURA[caractere]}" correspondente.`];
    }
  }
  return pilha.length ? [`"${pilha.at(-1)}" sem "${FECHAMENTO[pilha.at(-1)]}".`] : [];
}

// Posição da aspa que fecha a string aberta em inicio, ou -1. Strings não atravessam linhas.
function fimDaString(texto, inicio) {
  for (let i = inicio + 1; i < texto.length; i++) {
    if (texto[i] === '\\') i++;
    else if (texto[i] === texto[inicio]) return i;
    else if (texto[i] === '\n') return -1;
  }
  return -1;
}

// O JR troca $P{}, $F{} e $V{} em qualquer lugar do texto, até dentro de aspas: todos contam.
function verificarReferencias(texto, definicoes) {
  if (!definicoes) return [];
  const vistas = new Set();
  const mensagens = [];
  for (const [inteira, tipo, nome] of texto.matchAll(REFERENCIA)) {
    if (vistas.has(inteira) || definicaoDa(definicoes, tipo, nome)) continue;
    vistas.add(inteira);
    mensagens.push(`${inteira} não existe no ${definicoes.nome}.`);
  }
  return mensagens;
}

function definicaoDa(definicoes, tipo, nome) {
  return definicoes[TIPOS_DE_REFERENCIA[tipo]].find((definicao) => definicao.nome === nome);
}

// Só a referência sozinha tem tipo conhecido: com uma class que não é o tipo dela nem um supertipo, em Java não
// compila e o pattern não se aplica.
function verificarClasse(texto, definicoes, classe) {
  const [inteira, tipo, nome] = texto.trim().match(REFERENCIA_UNICA) ?? [];
  const definicao = inteira && classe && definicoes && definicaoDa(definicoes, tipo, nome);
  if (!definicao || aceitaOTipo(classe, definicao.classe)) return [];
  return [`${inteira} é ${definicao.classe}, mas a class escolhida é ${classe}.`];
}

function aceitaOTipo(classe, tipo) {
  return classe === tipo || classe === CLASSE_DE_TUDO || (SUBTIPOS[classe] ?? []).includes(tipo);
}
