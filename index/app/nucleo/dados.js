// Cadastro dos dados do relatório (card 13, DESENHO.md 1.5): criar, renomear e excluir estilos, parâmetros, campos,
// variáveis e grupos, com as regras de nome do JR 4.0.0 (as mesmas das regras do card 3) e as referências que cada
// um tem no documento. Como o parser de expressões do JR 4.0.0, $P{}, $P!{}, $F{} e $V{} valem em qualquer ponto das
// expressões e da query do dataset, inclusive dentro de literais de string e de comentários (provado na sonda):
// renomear troca todas, e também os atributos que apontam para a definição (style, os de grupo, datasetParameter,
// sortField e o toVariable do returnValue). Texto que não é expressão (texto fixo, descrições, property) não muda.
// É também a fonte única dos parâmetros e variáveis embutidos e da regra "referência a definição inexistente".
// Nomes chegam do usuário e do arquivo: quem exibe usa só textContent.

import {
  criarElemento,
  definirTextoCdata,
  ehElemento,
  filho,
  filhos,
  namespaceDoDocumento,
} from './dom.js';
import { inserirComRecuo } from './fabrica.js';
import { definirAlturaDaBanda, removerElementos } from './geometria.js';

const NO_ELEMENTO = 1;
const NO_TEXTO = 3;
const NO_CDATA = 4;
// Definições do cadastro (o inspector usa a mesma lista) e as que têm class.
export const TIPOS_DE_DEFINICAO = ['style', 'parameter', 'field', 'variable', 'group'];
export const TIPOS_COM_CLASSE = ['parameter', 'field', 'variable'];
const ROTULOS = {
  style: 'estilo',
  parameter: 'parâmetro',
  field: 'campo',
  variable: 'variável',
  group: 'grupo',
};
const BASE_DO_NOME_SUGERIDO = {
  style: 'estilo',
  parameter: 'parametro',
  field: 'campo',
  variable: 'variavel',
  group: 'grupo',
};
const CLASSE_PADRAO = 'java.lang.String';
const ALTURA_DA_BANDA_DO_GRUPO = 50;
const CONDICAO_PADRAO = 'Boolean.TRUE';
// Identificador Java (letras e dígitos Unicode, _ e $): o nome vira parte do código gerado e de <grupo>_COUNT.
const IDENTIFICADOR_JAVA = /^[\p{L}_$][\p{L}\p{N}_$]*$/u;
// Nome completo de classe (pacotes separados por ponto), com [] para vetor.
const CLASSE_JAVA = /^[\p{L}_$][\p{L}\p{N}_$]*(\.[\p{L}_$][\p{L}\p{N}_$]*)*(\[\])*$/u;
// Parâmetros que todo dataset do JR 4.0.0 já declara (JRDesignDataset.BUILT_IN_PARAMETERS, lido no bytecode do jar do
// servidor), com a classe; o principal tem mais dois (BUILT_IN_PARAMETERS_MAIN). Declarar de novo dá "Duplicate
// declaration of parameter"; expressões podem citá-los sem declarar (a sonda prova cada um, expressao.test).
// REPORT_CONTEXT e FILTER não existem no 4.0.0.
export const PARAMETROS_EMBUTIDOS = [
  { nome: 'REPORT_PARAMETERS_MAP', classe: 'java.util.Map' },
  { nome: 'JASPER_REPORT', classe: 'net.sf.jasperreports.engine.JasperReport' },
  { nome: 'REPORT_CONNECTION', classe: 'java.sql.Connection' },
  { nome: 'REPORT_MAX_COUNT', classe: 'java.lang.Integer' },
  { nome: 'REPORT_DATA_SOURCE', classe: 'net.sf.jasperreports.engine.JRDataSource' },
  { nome: 'REPORT_SCRIPTLET', classe: 'net.sf.jasperreports.engine.JRAbstractScriptlet' },
  { nome: 'REPORT_LOCALE', classe: 'java.util.Locale' },
  { nome: 'REPORT_RESOURCE_BUNDLE', classe: 'java.util.ResourceBundle' },
  { nome: 'REPORT_TIME_ZONE', classe: 'java.util.TimeZone' },
  { nome: 'REPORT_FORMAT_FACTORY', classe: 'net.sf.jasperreports.engine.util.FormatFactory' },
  { nome: 'REPORT_CLASS_LOADER', classe: 'java.lang.ClassLoader' },
  { nome: 'REPORT_URL_HANDLER_FACTORY', classe: 'java.net.URLStreamHandlerFactory' },
  { nome: 'REPORT_FILE_RESOLVER', classe: 'net.sf.jasperreports.engine.util.FileResolver' },
  { nome: 'REPORT_TEMPLATES', classe: 'java.util.Collection' },
  { nome: 'SORT_FIELDS', classe: 'java.util.List' },
];
export const PARAMETROS_EMBUTIDOS_DO_RELATORIO = [
  { nome: 'REPORT_VIRTUALIZER', classe: 'net.sf.jasperreports.engine.JRVirtualizer' },
  { nome: 'IS_IGNORE_PAGINATION', classe: 'java.lang.Boolean' },
];
// Variáveis que o JR cria no relatório (JRDesignDataset); todo subDataset tem só REPORT_COUNT.
export const VARIAVEIS_EMBUTIDAS_DO_RELATORIO = [
  'PAGE_NUMBER',
  'REPORT_COUNT',
  'PAGE_COUNT',
  'COLUMN_NUMBER',
  'COLUMN_COUNT',
];
export const VARIAVEIS_EMBUTIDAS_DO_SUBDATASET = ['REPORT_COUNT'];
// Cada grupo também ganha <grupo>_COUNT no dataset em que é declarado.
export const SUFIXO_DA_VARIAVEL_DO_GRUPO = '_COUNT';
// Classe das variáveis embutidas e das de contagem dos grupos.
const CLASSE_DAS_VARIAVEIS_EMBUTIDAS = 'java.lang.Integer';
// Cada scriptlet declara o parâmetro <nome>_SCRIPTLET.
const SUFIXO_DO_PARAMETRO_DO_SCRIPTLET = '_SCRIPTLET';
const PREFIXO_DA_REFERENCIA = { parameter: '\\$P!?', field: '\\$F', variable: '\\$V' };
// Qualquer referência, como o JR a lê: o nome vai até a primeira chave. $R{} (recurso) fica de fora.
const REFERENCIA = /\$(P!?|F|V)\{([^}]*)\}/g;
const DEFINICAO_DA_REFERENCIA = { P: 'parameter', 'P!': 'parameter', F: 'field', V: 'variable' };
// Células do crosstab: nelas $V e $P são as medidas, os grupos e os parâmetros do próprio crosstab.
const CELULAS_DO_CROSSTAB = [
  'crosstabHeaderCell',
  'crosstabRowHeader',
  'crosstabTotalRowHeader',
  'crosstabColumnHeader',
  'crosstabTotalColumnHeader',
  'crosstabCell',
  'whenNoDataCell',
];
const ATRIBUTOS_DE_GRUPO = [
  'evaluationGroup',
  'printWhenGroupChanges',
  'resetGroup',
  'incrementGroup',
  'groupName',
];

// Parâmetros padrão do Sankhya (pesquisa de compatibilidade, documento interno): os dois diretórios entram com um clique; PK_ e
// P_ são prefixos, completados com o nome do campo (PK_NUNOTA) ou do filtro (P_CODPARC, com descrição e tabela).
export const PREDEFINICOES_DE_PARAMETRO = [
  {
    rotulo: 'PDIR_MODELO',
    nome: 'PDIR_MODELO',
    classe: CLASSE_PADRAO,
    pedir: false,
    completo: true,
  },
  {
    rotulo: 'SUBREPORT_DIR',
    nome: 'SUBREPORT_DIR',
    classe: CLASSE_PADRAO,
    pedir: false,
    completo: true,
  },
  { rotulo: 'PK_<CAMPO>', nome: 'PK_', classe: 'java.math.BigDecimal', pedir: false },
  { rotulo: 'P_<FILTRO>', nome: 'P_', classe: 'java.math.BigDecimal', pedir: true },
];

// Classes oferecidas nos campos de classe (o usuário pode digitar outra).
export const CLASSES_SUGERIDAS = [
  'java.lang.String',
  'java.math.BigDecimal',
  'java.lang.Integer',
  'java.lang.Long',
  'java.lang.Double',
  'java.lang.Boolean',
  'java.util.Date',
  'java.sql.Timestamp',
  'java.lang.Object',
  'java.io.InputStream',
  'java.awt.Image',
  'net.sf.jasperreports.engine.JRDataSource',
];

// Motivo da recusa da classe, ou null.
export function validarClasse(classe) {
  return CLASSE_JAVA.test(classe)
    ? null
    : 'Use o nome completo da classe Java (ex.: java.math.BigDecimal).';
}

export function rotuloDoTipo(tipo) {
  return ROTULOS[tipo] ?? tipo;
}

// Dataset da definição: o subDataset em que ela está, ou o relatório. Estilos são sempre do relatório.
export function datasetDe(no) {
  const raiz = no.ownerDocument.documentElement;
  for (let atual = no.parentNode; atual && atual !== raiz; atual = atual.parentNode) {
    if (ehElemento(atual, 'subDataset')) return atual;
  }
  return raiz;
}

// ---------------------------------------------------------------------------------------------------------------
// Nomes
// ---------------------------------------------------------------------------------------------------------------

// Motivo da recusa do nome, ou null se ele serve. proprio: a definição que está sendo renomeada (o nome atual dela
// não conta como duplicado).
export function validarNome(dataset, tipo, nome, proprio = null) {
  if (!nome) return 'Informe o nome.';
  if (tipo === 'style') {
    if (nome !== nome.trim()) return 'O nome não pode começar nem terminar com espaço.';
  } else if (!IDENTIFICADOR_JAVA.test(nome)) {
    return 'Use só letras, dígitos, _ e $, sem começar por dígito (identificador Java).';
  }
  const dono = tipo === 'style' ? dataset.ownerDocument.documentElement : dataset;
  const outros = filhos(dono, tipo).filter((no) => no !== proprio);
  if (outros.some((no) => no.getAttribute('name') === nome)) {
    return `Já existe ${rotuloDoTipo(tipo)} com o nome ${nome}.`;
  }
  return COLISOES_COM_EMBUTIDOS[tipo]?.(dataset, nome, proprio) ?? null;
}

const COLISOES_COM_EMBUTIDOS = {
  parameter(dataset, nome) {
    return parametrosEmbutidos(dataset).some((embutido) => embutido.nome === nome)
      ? `${nome} já existe embutido no JasperReports.`
      : null;
  },
  variable(dataset, nome) {
    if (variaveisEmbutidas(dataset).includes(nome))
      return `${nome} já existe embutida no JasperReports.`;
    const doGrupo = filhos(dataset, 'group').find(
      (grupo) => grupo.getAttribute('name') + SUFIXO_DA_VARIAVEL_DO_GRUPO === nome,
    );
    return doGrupo
      ? `${nome} é a variável de contagem do grupo ${doGrupo.getAttribute('name')}.`
      : null;
  },
  // O grupo cria a variável <nome>_COUNT, que não pode repetir outra.
  group(dataset, nome) {
    const contagem = nome + SUFIXO_DA_VARIAVEL_DO_GRUPO;
    const declarada = filhos(dataset, 'variable').some(
      (variavel) => variavel.getAttribute('name') === contagem,
    );
    if (declarada || variaveisEmbutidas(dataset).includes(contagem)) {
      return `O grupo cria a variável ${contagem}, que já existe.`;
    }
    return null;
  },
};

function ehRelatorio(dataset) {
  return dataset === dataset.ownerDocument.documentElement;
}

// [{nome, classe}] dos parâmetros embutidos do dataset, com o de cada scriptlet.
function parametrosEmbutidos(dataset) {
  const dosScriptlets = filhos(dataset, 'scriptlet').map((scriptlet) => ({
    nome: scriptlet.getAttribute('name') + SUFIXO_DO_PARAMETRO_DO_SCRIPTLET,
    classe: scriptlet.getAttribute('class') || CLASSE_PADRAO,
  }));
  return [
    ...PARAMETROS_EMBUTIDOS,
    ...(ehRelatorio(dataset) ? PARAMETROS_EMBUTIDOS_DO_RELATORIO : []),
    ...dosScriptlets,
  ];
}

function variaveisEmbutidas(dataset) {
  return ehRelatorio(dataset)
    ? VARIAVEIS_EMBUTIDAS_DO_RELATORIO
    : VARIAVEIS_EMBUTIDAS_DO_SUBDATASET;
}

// Primeiro nome livre do tipo (parametro1, parametro2...), para o "Novo".
export function nomeSugerido(dataset, tipo) {
  const base = BASE_DO_NOME_SUGERIDO[tipo];
  let numero = 1;
  while (validarNome(dataset, tipo, `${base}${numero}`)) numero++;
  return `${base}${numero}`;
}

// ---------------------------------------------------------------------------------------------------------------
// Criar e excluir
// ---------------------------------------------------------------------------------------------------------------

// Cria a definição no dataset (estilo: no relatório), na posição do esquema e com o recuo do arquivo, e a devolve.
// O nome precisa passar em validarNome. opcoes: {classe} para parâmetro, campo e variável; no parâmetro também
// {pedir: false} (isForPrompting), {descricao} (parameterDescription) e {tabela} (propriedade nomeTabela do Sankhya).
export function criarDefinicao(dataset, tipo, nome, opcoes = {}) {
  const erro = validarNome(dataset, tipo, nome);
  if (erro) throw new Error(erro);
  const doc = dataset.ownerDocument;
  const no = criarElemento(doc, tipo);
  no.setAttribute('name', nome);
  if (TIPOS_COM_CLASSE.includes(tipo)) {
    no.setAttribute('class', opcoes.classe || CLASSE_PADRAO);
  }
  if (tipo === 'parameter') completarParametro(no, opcoes);
  const comBandas = tipo === 'group' && ehRelatorio(dataset);
  if (comBandas) ['groupHeader', 'groupFooter'].forEach((secao) => criarSecaoDoGrupo(no, secao));
  inserirComRecuo(tipo === 'style' ? doc.documentElement : dataset, no);
  if (comBandas) {
    filhos(no).forEach((secao) =>
      definirAlturaDaBanda(filho(secao, 'band'), ALTURA_DA_BANDA_DO_GRUPO),
    );
  }
  return no;
}

function completarParametro(no, { pedir = true, descricao, tabela }) {
  if (!pedir) no.setAttribute('isForPrompting', 'false');
  if (tabela) {
    const propriedade = adicionar(no, 'property');
    propriedade.setAttribute('name', 'nomeTabela');
    propriedade.setAttribute('value', tabela);
  }
  if (descricao) definirTextoCdata(adicionar(no, 'parameterDescription'), descricao);
}

// Novo grupo cria o cabeçalho e o rodapé, cada um com uma banda (splitType só existe no vocabulário do XSD).
function criarSecaoDoGrupo(grupo, nomeDaSecao) {
  const banda = adicionar(adicionar(grupo, nomeDaSecao), 'band');
  banda.setAttribute('height', '0');
  if (namespaceDoDocumento(grupo.ownerDocument) !== null)
    banda.setAttribute('splitType', 'Stretch');
}

// conditionalStyle no fim do estilo: condição e o estilo aplicado quando ela vale (sem atributos até editar).
export function criarEstiloCondicional(estilo) {
  const condicional = criarElemento(estilo.ownerDocument, 'conditionalStyle');
  definirTextoCdata(adicionar(condicional, 'conditionExpression'), CONDICAO_PADRAO);
  adicionar(condicional, 'style');
  inserirComRecuo(estilo, condicional);
  return condicional;
}

function adicionar(pai, nome) {
  return pai.appendChild(criarElemento(pai.ownerDocument, nome));
}

// Tira a definição (grupo vai com as bandas). Os usos ficam: quem chama avisa antes (usosDaDefinicao).
export function excluirDefinicao(no) {
  removerElementos([no]);
}

// ---------------------------------------------------------------------------------------------------------------
// Referências: usos, renomear
// ---------------------------------------------------------------------------------------------------------------

// Quantos usos a definição tem no documento: cada referência numa expressão e cada atributo que aponta para ela.
export function usosDaDefinicao(no) {
  return referencias(no).reduce((total, { quantidade }) => total + quantidade, 0);
}

// Troca o nome e, com atualizarUsos, todas as referências. Devolve quantas referências mudaram.
export function renomearDefinicao(no, novoNome, { atualizarUsos = true } = {}) {
  const erro = validarNome(datasetDe(no), no.localName, novoNome, no);
  if (erro) throw new Error(erro);
  const lista = atualizarUsos ? referencias(no) : [];
  lista.forEach(({ trocar }) => trocar(novoNome));
  no.setAttribute('name', novoNome);
  return lista.reduce((total, { quantidade }) => total + quantidade, 0);
}

// [{quantidade, trocar(novoNome)}]: as expressões e os atributos que citam a definição.
function referencias(no) {
  const nome = no.getAttribute('name');
  const tipo = no.localName;
  if (tipo === 'style') return atributosIguais(todosOsElementos(no.ownerDocument), ['style'], nome);
  const dataset = datasetDe(no);
  const noDataset = todosOsElementos(no.ownerDocument).filter(
    (elemento) => datasetDoContexto(elemento) === dataset,
  );
  return [
    ...referenciasNasExpressoes(noDataset, tipo, nome),
    ...(REFERENCIAS_POR_ATRIBUTO[tipo]?.(no, noDataset, nome) ?? []),
  ];
}

const REFERENCIAS_POR_ATRIBUTO = {
  group: (_, noDataset, nome) => atributosIguais(noDataset, ATRIBUTOS_DE_GRUPO, nome),
  // datasetRun que alimenta este subDataset passa o valor pelo nome do parâmetro.
  parameter(no, _, nome) {
    const dataset = datasetDe(no);
    if (ehRelatorio(dataset)) return [];
    const execucoes = todosOsElementos(no.ownerDocument).filter(
      (elemento) =>
        ehElemento(elemento, 'datasetRun') &&
        elemento.getAttribute('subDataset') === dataset.getAttribute('name'),
    );
    return atributosIguais(
      execucoes.flatMap((execucao) => filhos(execucao, 'datasetParameter')),
      ['name'],
      nome,
    );
  },
  field: (no, _, nome) => ordenacoes(datasetDe(no), 'Field', nome),
  // returnValue do subreport devolve o valor para a variável do relatório.
  variable: (no, noDataset, nome) => [
    ...ordenacoes(datasetDe(no), 'Variable', nome),
    ...atributosIguais(noDataset, ['toVariable'], nome),
  ],
};

function ordenacoes(dataset, tipo, nome) {
  const doTipo = filhos(dataset, 'sortField').filter(
    (ordenacao) => (ordenacao.getAttribute('type') || 'Field') === tipo,
  );
  return atributosIguais(doTipo, ['name'], nome);
}

function atributosIguais(elementos, atributos, nome) {
  return elementos.flatMap((elemento) =>
    atributos
      .filter((atributo) => elemento.getAttribute(atributo) === nome)
      .map((atributo) => ({
        quantidade: 1,
        trocar: (novoNome) => elemento.setAttribute(atributo, novoNome),
      })),
  );
}

// $P{X} e $P!{X} no parâmetro, $F{X} no campo, $V{X} na variável e $V{X_COUNT} no grupo, em qualquer ponto do texto.
function referenciasNasExpressoes(elementos, tipo, nome) {
  const padrao = padraoDaReferencia(tipo, nome);
  if (!padrao) return [];
  return elementos.filter(ehExpressao).flatMap((elemento) => {
    const quantidade = elemento.textContent.match(padrao)?.length ?? 0;
    if (!quantidade) return [];
    const trocar = (novoNome) => {
      const novaReferencia = tipo === 'group' ? novoNome + SUFIXO_DA_VARIAVEL_DO_GRUPO : novoNome;
      const texto = elemento.textContent.replace(
        padrao,
        (_, inicio) => `${inicio}${novaReferencia}}`,
      );
      gravarTexto(elemento, texto);
    };
    return [{ quantidade, trocar }];
  });
}

function ehExpressao(elemento) {
  return elemento.localName.endsWith('Expression') || ehElemento(elemento, 'queryString');
}

// Grupo: a variável de contagem dele. O prefixo vai no primeiro parêntese, para manter o ! do $P!{}. O nome termina
// na chave: $F{VLR} não pega $F{VLRNOTA}.
function padraoDaReferencia(tipo, nome) {
  const prefixo = tipo === 'group' ? PREFIXO_DA_REFERENCIA.variable : PREFIXO_DA_REFERENCIA[tipo];
  if (!prefixo) return null;
  const alvo = tipo === 'group' ? nome + SUFIXO_DA_VARIAVEL_DO_GRUPO : nome;
  return new RegExp(`(${prefixo}\\{)${escaparRegex(alvo)}\\}`, 'g');
}

function escaparRegex(texto) {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Mantém o tipo do nó de texto (CDATA ou texto) quando há um só; com vários (]]> dividido), regrava em CDATA.
function gravarTexto(elemento, texto) {
  const unico = elemento.childNodes.length === 1 ? elemento.firstChild : null;
  if (unico?.nodeType === NO_CDATA || unico?.nodeType === NO_TEXTO) {
    const doc = elemento.ownerDocument;
    const novo =
      unico.nodeType === NO_CDATA ? doc.createCDATASection(texto) : doc.createTextNode(texto);
    // remove + append: o replaceChild do xmldom recusa CDATA.
    elemento.removeChild(unico);
    elemento.appendChild(novo);
    return;
  }
  definirTextoCdata(elemento, texto);
}

// Dataset em que as referências do nó valem: o subDataset do datasetRun que alimenta o contexto (tabela, lista,
// gráfico e o <dataset> do crosstab, com os grupos de linha e coluna e as medidas), ou o relatório. As expressões do
// próprio datasetRun e o resto do crosstab (reportElement, parâmetros) valem no contexto de fora. Nas células do
// crosstab, $V e $P são do próprio crosstab: null (nada é contado nem trocado ali). Provado na sonda, inclusive o
// resetGroup do <dataset>, que o JR confere nos grupos do subDataset do datasetRun.
export function datasetDoContexto(no) {
  const pai = no.parentNode;
  return pai && pai !== no.ownerDocument ? datasetDosFilhos(pai) : no.ownerDocument.documentElement;
}

// Como datasetDoContexto, para um filho do nó que talvez ainda não exista: o editor de expressão abre a expressão
// do gráfico antes de ela ser gravada (card 19), e o pieDataset com datasetRun já dá o subDataset.
export function datasetDosFilhos(no) {
  const raiz = no.ownerDocument.documentElement;
  for (let atual = no; atual && atual !== raiz; atual = atual.parentNode) {
    if (ehElemento(atual, 'subDataset')) return atual;
    if (ehElemento(atual, 'datasetRun')) return datasetDoContexto(donoDaExecucao(atual));
    if (CELULAS_DO_CROSSTAB.some((celula) => ehElemento(atual, celula))) return null;
    if (ehElemento(atual, 'bucket') || ehElemento(atual, 'measure')) {
      return datasetDoCrosstab(crosstabDe(atual));
    }
    const execucao = execucaoDe(atual);
    if (execucao) return subDatasetPeloNome(no.ownerDocument, execucao.getAttribute('subDataset'));
  }
  return raiz;
}

// O datasetRun fica direto no componente (jr:table, jr:list) ou dentro de <dataset> (gráficos, crosstab).
function execucaoDe(no) {
  const dataset = filho(no, 'dataset');
  return filho(no, 'datasetRun') ?? (dataset && filho(dataset, 'datasetRun'));
}

function donoDaExecucao(execucao) {
  const pai = execucao.parentNode;
  return ehElemento(pai, 'dataset') ? pai.parentNode : pai;
}

function subDatasetPeloNome(doc, nome) {
  return (
    filhos(doc.documentElement, 'subDataset').find(
      (subDataset) => subDataset.getAttribute('name') === nome,
    ) ?? null
  );
}

function crosstabDe(no) {
  let atual = no;
  while (!ehElemento(atual, 'crosstab')) atual = atual.parentNode;
  return atual;
}

// Grupos de linha e coluna e medidas leem o dataset do crosstab: o do datasetRun dele, ou o de fora.
function datasetDoCrosstab(crosstab) {
  const fonte = filho(crosstab, 'crosstabDataset');
  const execucao = fonte && execucaoDe(fonte);
  return execucao
    ? subDatasetPeloNome(crosstab.ownerDocument, execucao.getAttribute('subDataset'))
    : datasetDoContexto(crosstab);
}

function todosOsElementos(doc) {
  const lista = [];
  const visitar = (no) => {
    for (let atual = no.firstChild; atual; atual = atual.nextSibling) {
      if (atual.nodeType !== NO_ELEMENTO) continue;
      lista.push(atual);
      visitar(atual);
    }
  };
  visitar(doc.documentElement);
  return lista;
}

// ---------------------------------------------------------------------------------------------------------------
// Regra "referência a definição inexistente" (compatibilidade.js)
// ---------------------------------------------------------------------------------------------------------------

// Grupo citado só vale quando o tipo pede grupo: resetGroup com resetType="Group" etc. (fora disso o JR ignora).
const ATRIBUTOS_DE_GRUPO_COM_CONDICAO = [
  ['resetGroup', 'resetType'],
  ['incrementGroup', 'incrementType'],
  ['evaluationGroup', 'evaluationTime'],
];
const ATRIBUTOS_DE_GRUPO_SEMPRE = ['printWhenGroupChanges', 'groupName'];
const VALOR_DO_TIPO_GRUPO = 'Group';

// [{no, mensagem}] de cada $P/$P!/$F/$V{N} e de cada atributo (style, grupos, toVariable, sortField,
// datasetParameter) que aponta para definição que não existe no contexto. O JR 4.0.0 recusa todos no load, no
// compile ou, o style, no fill. Estilo não é conferido se o relatório usa <template> (estilos externos).
export function referenciasInexistentes(doc) {
  const nomes = criarConsultaDeNomes();
  const estilos = new Set(filhos(doc.documentElement, 'style').map(nomeDe));
  const conferirEstilos = !filho(doc.documentElement, 'template');
  return todosOsElementos(doc).flatMap((elemento) => {
    const contexto = datasetDoContexto(elemento);
    return [
      ...(ehExpressao(elemento) && contexto
        ? expressaoSemDefinicao(elemento, contexto, nomes)
        : []),
      ...(conferirEstilos ? estiloSemDefinicao(elemento, estilos) : []),
      ...(contexto ? atributosSemDefinicao(elemento, nomes(contexto)) : []),
      ...definicoesDoDatasetSemDefinicao(elemento, nomes),
    ];
  });
}

function nomeDe(no) {
  return no.getAttribute('name');
}

// O que está definido no dataset: {parametros, campos, variaveis} como [{nome, classe, embutida}] (declarados antes
// dos embutidos) e grupos, os nomes. Fonte única de "definido no contexto": a regra acima, o editor de expressão
// (nucleo/expressao.js) e o colar de fragmento (fragmento.js) leem daqui.
export function definicoesDoDataset(dataset) {
  const declaradas = (tipo) =>
    filhos(dataset, tipo).map((no) => ({
      nome: nomeDe(no) ?? '',
      classe: no.getAttribute('class') || CLASSE_PADRAO,
      embutida: false,
    }));
  const embutidas = (lista) => lista.map((definicao) => ({ ...definicao, embutida: true }));
  const grupos = filhos(dataset, 'group').map(nomeDe);
  const variaveisEmbutidasComClasse = [
    ...variaveisEmbutidas(dataset),
    ...grupos.map((grupo) => grupo + SUFIXO_DA_VARIAVEL_DO_GRUPO),
  ].map((nome) => ({ nome, classe: CLASSE_DAS_VARIAVEIS_EMBUTIDAS }));
  return {
    parametros: [...declaradas('parameter'), ...embutidas(parametrosEmbutidos(dataset))],
    campos: declaradas('field'),
    variaveis: [...declaradas('variable'), ...embutidas(variaveisEmbutidasComClasse)],
    grupos,
  };
}

// {parameter, field, variable, group}: Sets com os nomes de definicoesDoDataset.
export function nomesDoDataset(dataset) {
  const { parametros, campos, variaveis, grupos } = definicoesDoDataset(dataset);
  const nomes = (lista) => new Set(lista.map(({ nome }) => nome));
  return {
    parameter: nomes(parametros),
    field: nomes(campos),
    variable: nomes(variaveis),
    group: new Set(grupos),
  };
}

// nomes(dataset) → nomesDoDataset(dataset), calculado uma vez por dataset.
function criarConsultaDeNomes() {
  const porDataset = new Map();
  return (dataset) => {
    if (!porDataset.has(dataset)) porDataset.set(dataset, nomesDoDataset(dataset));
    return porDataset.get(dataset);
  };
}

function ondeFica(dataset) {
  return ehRelatorio(dataset) ? 'no relatório' : `no subDataset ${dataset.getAttribute('name')}`;
}

function expressaoSemDefinicao(elemento, contexto, nomes) {
  const declarados = nomes(contexto);
  return [...elemento.textContent.matchAll(REFERENCIA)]
    .filter(([, prefixo, nome]) => !declarados[DEFINICAO_DA_REFERENCIA[prefixo]].has(nome))
    .map(([referencia, prefixo]) => ({
      no: elemento,
      mensagem: `${referencia}: ${rotuloDoTipo(DEFINICAO_DA_REFERENCIA[prefixo])} não declarado ${ondeFica(contexto)}.`,
    }));
}

function estiloSemDefinicao(elemento, estilos) {
  const nome = elemento.getAttribute('style');
  if (!nome || estilos.has(nome)) return [];
  return [{ no: elemento, mensagem: `O estilo ${nome} não existe no relatório.` }];
}

function atributosSemDefinicao(elemento, nomes) {
  const grupos = [
    ...ATRIBUTOS_DE_GRUPO_COM_CONDICAO.filter(
      ([, tipo]) => elemento.getAttribute(tipo) === VALOR_DO_TIPO_GRUPO,
    ).map(([atributo]) => atributo),
    ...ATRIBUTOS_DE_GRUPO_SEMPRE,
  ]
    .filter((atributo) => elemento.hasAttribute(atributo))
    .filter((atributo) => !nomes.group.has(elemento.getAttribute(atributo)))
    .map((atributo) => ({
      no: elemento,
      mensagem: `${atributo}="${elemento.getAttribute(atributo)}": grupo que não existe.`,
    }));
  const variavel = elemento.getAttribute('toVariable');
  const semVariavel =
    ehElemento(elemento, 'returnValue') && variavel !== null && !nomes.variable.has(variavel)
      ? [{ no: elemento, mensagem: `toVariable="${variavel}": variável que não existe.` }]
      : [];
  return [...grupos, ...semVariavel];
}

// sortField aponta para o próprio dataset; datasetParameter, para o subDataset do datasetRun.
function definicoesDoDatasetSemDefinicao(elemento, nomes) {
  if (ehElemento(elemento, 'sortField')) {
    const tipo = elemento.getAttribute('type') === 'Variable' ? 'variable' : 'field';
    if (nomes(elemento.parentNode)[tipo].has(nomeDe(elemento))) return [];
    return [
      {
        no: elemento,
        mensagem: `sortField ${nomeDe(elemento)}: ${rotuloDoTipo(tipo)} que não existe.`,
      },
    ];
  }
  if (!ehElemento(elemento, 'datasetParameter')) return [];
  const subDataset = subDatasetPeloNome(
    elemento.ownerDocument,
    elemento.parentNode.getAttribute('subDataset'),
  );
  if (!subDataset || nomes(subDataset).parameter.has(nomeDe(elemento))) return [];
  return [
    {
      no: elemento,
      mensagem: `datasetParameter ${nomeDe(elemento)}: parâmetro que não existe ${ondeFica(subDataset)}.`,
    },
  ];
}
