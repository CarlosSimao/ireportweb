// Query do dataset (card 17, DESENHO.md 3): o que não depende da tela. Ler e gravar a queryString, os $P!{} que pedem
// texto à metadados-query, a class do JR 4.0.0 para cada coluna do JDBC e a diferença entre os campos declarados e as
// colunas da query. A query nunca é executada no cliente: as colunas vêm do describe do servidor (index.jsp).

import {
  criarDefinicao,
  datasetDoContexto,
  excluirDefinicao,
  usosDaDefinicao,
  validarNome,
} from './dados.js';
import { criarElemento, definirTextoCdata, ehElemento, filho, filhos } from './dom.js';
import { inserirComRecuo } from './fabrica.js';

const LINGUAGEM_PADRAO = 'SQL';
const NO_TEXTO = 3;
const NO_CDATA = 4;
const SO_ESPACO = /^\s*$/;
// O JRJdbcQueryExecuterFactory do 4.0.0 atende "sql" e "SQL"; plsql e as demais não passam pelo describe.
const LINGUAGENS_SQL = ['sql'];
const PARAMETRO_DE_TEXTO = /\$P!\{([^}]*)\}/g;
const PARAMETRO = /\$P!?\{([^}]*)\}/g;
// $X{IN, coluna, PARAMETRO}: o terceiro argumento é o parâmetro (a coleção).
const CLAUSULA = /\$X\{[^,}]*,[^,}]*,\s*([^}\s]*)\s*\}/g;
const CLASSE_PADRAO_DO_CAMPO = 'java.lang.String';
const CLASSE_DE_TUDO = 'java.lang.Object';
const STRING = 'java.lang.String';
const BIG_DECIMAL = 'java.math.BigDecimal';
const TIMESTAMP = 'java.sql.Timestamp';
const FLUXO = 'java.io.InputStream';

// Classes que o JRResultSetDataSource do 4.0.0 lê como estão (getString, getBigDecimal, getTimestamp...).
const CLASSES_DO_JR = new Set([
  STRING,
  BIG_DECIMAL,
  'java.math.BigInteger',
  'java.lang.Boolean',
  'java.lang.Byte',
  'java.lang.Short',
  'java.lang.Integer',
  'java.lang.Long',
  'java.lang.Float',
  'java.lang.Double',
  'java.lang.Number',
  'java.util.Date',
  TIMESTAMP,
  'java.sql.Date',
  'java.sql.Time',
  FLUXO,
  CLASSE_DE_TUDO,
]);

// Classes do driver (getColumnClassName) que o relatório não deve declarar: primitivos, tipos do Oracle e do
// SQL Server (mssql-jdbc e jTDS) e LOBs. O ERP compila o relatório sem o jar do driver no classpath do war.
const CLASSE_EQUIVALENTE = {
  boolean: 'java.lang.Boolean',
  byte: 'java.lang.Byte',
  short: 'java.lang.Short',
  int: 'java.lang.Integer',
  long: 'java.lang.Long',
  float: 'java.lang.Float',
  double: 'java.lang.Double',
  // CLOB/NCLOB/TEXT/NTEXT: o getString do driver devolve o texto inteiro.
  'java.sql.Clob': STRING,
  'java.sql.NClob': STRING,
  'oracle.sql.CLOB': STRING,
  'oracle.sql.NCLOB': STRING,
  'oracle.jdbc.OracleClob': STRING,
  'oracle.jdbc.OracleNClob': STRING,
  'oracle.sql.ROWID': STRING,
  'java.sql.RowId': STRING,
  'oracle.sql.INTERVALDS': STRING,
  'oracle.sql.INTERVALYM': STRING,
  // BLOB, RAW, LONG RAW, varbinary e image: o JR lê os bytes num InputStream (serve a imagem).
  '[B': FLUXO,
  'java.sql.Blob': FLUXO,
  'oracle.sql.BLOB': FLUXO,
  'oracle.jdbc.OracleBlob': FLUXO,
  'oracle.sql.BFILE': FLUXO,
  'oracle.jdbc.OracleBfile': FLUXO,
  // TIMESTAMP do Oracle (o ojdbc devolve a classe própria) e datetimeoffset do SQL Server.
  'oracle.sql.TIMESTAMP': TIMESTAMP,
  'oracle.sql.TIMESTAMPTZ': TIMESTAMP,
  'oracle.sql.TIMESTAMPLTZ': TIMESTAMP,
  'microsoft.sql.DateTimeOffset': TIMESTAMP,
  'oracle.sql.NUMBER': BIG_DECIMAL,
};

// Sem a classe do driver, pelo nome do tipo (getColumnTypeName), nos dois dialetos.
const CLASSE_PELO_TIPO = [
  // Antes do texto: "LONG RAW" começa com LONG.
  [/^(BLOB|RAW|LONG RAW|N?VARBINARY|BINARY|IMAGE)\b/, FLUXO],
  [/^(NUMBER|NUMERIC|DECIMAL|MONEY|SMALLMONEY)\b/, BIG_DECIMAL],
  [/^(DATE|DATETIME|DATETIME2|SMALLDATETIME|TIMESTAMP)\b/, TIMESTAMP],
  [/^(N?VARCHAR2?|N?CHAR|N?CLOB|N?TEXT|LONG|UNIQUEIDENTIFIER|XML|ROWID)\b/, STRING],
  [/^(INT|INTEGER)$/, 'java.lang.Integer'],
  [/^BIGINT$/, 'java.lang.Long'],
  [/^(SMALLINT|TINYINT)$/, 'java.lang.Short'],
  [/^BIT$/, 'java.lang.Boolean'],
  [/^(FLOAT|BINARY_DOUBLE)$/, 'java.lang.Double'],
  [/^(REAL|BINARY_FLOAT)$/, 'java.lang.Float'],
  [/^TIME$/, 'java.sql.Time'],
];
// O SQL Server informa a coluna de identidade como "int identity", "numeric() identity".
const SUFIXO_IDENTITY = /\s+IDENTITY$/;

// Como o JRResultSetDataSource do 4.0.0 lê o valor pela class declarada (bytecode de getFieldValue): numéricos por
// getXxx (convertem qualquer número), java.util.Date e java.sql.Date por getDate, Timestamp e Time por getTimestamp e
// getTime (as datas se convertem entre si), String por getString (ou getClob no CLOB), InputStream e Image pelos
// bytes, e as demais por getObject (só o supertipo da classe do driver serve). Grupo de classes que leem entre si:
const NUMEROS = [
  BIG_DECIMAL,
  'java.math.BigInteger',
  'java.lang.Double',
  'java.lang.Float',
  'java.lang.Integer',
  'java.lang.Long',
  'java.lang.Short',
  'java.lang.Byte',
];
const LEITURA_DA_CLASSE = {
  [BIG_DECIMAL]: NUMEROS,
  'java.lang.Double': NUMEROS,
  'java.lang.Float': NUMEROS,
  'java.lang.Integer': NUMEROS,
  'java.lang.Long': NUMEROS,
  'java.lang.Short': NUMEROS,
  'java.lang.Byte': NUMEROS,
  'java.lang.Number': NUMEROS,
  'java.lang.Boolean': ['java.lang.Boolean', ...NUMEROS],
  'java.util.Date': [TIMESTAMP, 'java.sql.Date', 'java.sql.Time'],
  'java.sql.Date': [TIMESTAMP, 'java.sql.Date', 'java.sql.Time'],
  [TIMESTAMP]: [TIMESTAMP, 'java.sql.Date', 'java.sql.Time'],
  'java.sql.Time': [TIMESTAMP, 'java.sql.Date', 'java.sql.Time'],
  [FLUXO]: [FLUXO],
  'java.awt.Image': [FLUXO],
  'java.sql.Blob': [FLUXO],
  'java.sql.Clob': [STRING],
  'java.io.Reader': [STRING],
};

// O JR 4.0.0 lê a coluna (já com a class do mapeamento) na class declarada do campo? String e Object leem tudo.
export function leNaClasse(declarada, daColuna) {
  if (declarada === daColuna || declarada === STRING || declarada === CLASSE_DE_TUDO) return true;
  return (LEITURA_DA_CLASSE[declarada] ?? []).includes(daColuna);
}

// Dataset da query no contexto do nó: o próprio subDataset; o que o próprio elemento alimenta (jr:table, jr:list,
// gráfico, crosstab); o dataset em que o nó é avaliado (definição de um subDataset); ou o relatório. Banda, frame e
// raiz não procuram nos elementos de dentro: dão o principal, como as células do crosstab.
export function datasetDaQuery(no) {
  if (!no) return null;
  if (ehElemento(no, 'subDataset')) return no;
  const raiz = no.ownerDocument.documentElement;
  const nome = execucaoDoElemento(no)?.getAttribute('subDataset');
  const alimentado =
    nome && filhos(raiz, 'subDataset').find((sub) => sub.getAttribute('name') === nome);
  return alimentado ?? datasetDoContexto(no) ?? raiz;
}

// datasetRun do próprio elemento: no componente (componentElement > jr:table/jr:list > datasetRun) ou no dataset do
// gráfico e do crosstab (<pieDataset>/<crosstabDataset> > dataset > datasetRun).
function execucaoDoElemento(no) {
  const fontes = ehElemento(no, 'componentElement')
    ? filhos(no)
    : filhos(no).filter((interno) => interno.localName.endsWith('Dataset'));
  for (const fonte of fontes) {
    const dataset = filho(fonte, 'dataset');
    const execucao = filho(fonte, 'datasetRun') ?? (dataset && filho(dataset, 'datasetRun'));
    if (execucao) return execucao;
  }
  return null;
}

// {texto, linguagem} da queryString do dataset ('' e SQL sem ela). O iReport grava o CDATA entre quebras de linha
// recuadas: elas são formatação do arquivo, não da query.
export function lerQuery(dataset) {
  const query = filho(dataset, 'queryString');
  const { antes, depois } = query ? bordas(query) : {};
  let texto = '';
  for (let no = query?.firstChild; no; no = no.nextSibling) {
    const conteudo = no.nodeType === NO_TEXTO || no.nodeType === NO_CDATA;
    if (conteudo && no !== antes && no !== depois) texto += no.data;
  }
  return { texto, linguagem: query?.getAttribute('language') || LINGUAGEM_PADRAO };
}

export function ehLinguagemSql(linguagem) {
  return LINGUAGENS_SQL.includes(linguagem.toLowerCase());
}

// Grava o texto em CDATA (]]> dividido em seções, dom.js), com o language e as quebras recuadas em volta. Sem
// queryString, cria só se houver texto, na posição do esquema.
export function gravarQuery(dataset, texto) {
  let query = filho(dataset, 'queryString');
  if (!query) {
    if (!texto) return;
    query = criarElemento(dataset.ownerDocument, 'queryString');
    inserirComRecuo(dataset, query);
  }
  const { antes, depois } = bordas(query);
  definirTextoCdata(query, texto);
  if (antes) query.insertBefore(antes, query.firstChild);
  if (depois) query.appendChild(depois);
}

// Textos só de espaço nas pontas, com conteúdo no meio: a formatação do arquivo em volta do CDATA.
function bordas(query) {
  const { firstChild: primeiro, lastChild: ultimo } = query;
  if (!primeiro || primeiro === ultimo) return {};
  const soEspaco = (no) => no.nodeType === NO_TEXTO && SO_ESPACO.test(no.data);
  return { antes: soEspaco(primeiro) ? primeiro : null, depois: soEspaco(ultimo) ? ultimo : null };
}

// Nomes dos $P!{} da query, sem repetição: a metadados-query precisa do texto deles para descrever.
export function parametrosDeTexto(sql) {
  return unicos([...sql.matchAll(PARAMETRO_DE_TEXTO)].map(([, nome]) => nome.trim()));
}

// {PARAMETRO: defaultValueExpression} dos $P!{} declarados no dataset com valor padrão: o servidor usa o literal String
// simples e pede o resto (precisaDeValor). Só os da query, para a URL não carregar o que não serve.
export function padroesDaQuery(dataset, sql) {
  const padroes = {};
  for (const nome of parametrosDeTexto(sql)) {
    const parametro = filhos(dataset, 'parameter').find((no) => no.getAttribute('name') === nome);
    const padrao = parametro && filho(parametro, 'defaultValueExpression');
    if (padrao?.textContent.trim()) padroes[nome] = padrao.textContent;
  }
  return padroes;
}

// Parâmetros citados na query ($P{}, $P!{} e o de $X{}) que o dataset não declara: o JR recusa ao compilar.
export function parametrosNaoDeclarados(dataset, sql) {
  const declarados = new Set(filhos(dataset, 'parameter').map((no) => no.getAttribute('name')));
  const citados = [
    ...[...sql.matchAll(PARAMETRO)].map(([, nome]) => nome.trim()),
    ...[...sql.matchAll(CLAUSULA)].map(([, nome]) => nome),
  ];
  return unicos(citados).filter((nome) => nome && !declarados.has(nome));
}

// Class do campo para a coluna {classe, tipo} da metadados-query (getColumnClassName e getColumnTypeName).
export function classeDoCampo({ classe, tipo }) {
  if (classe && CLASSES_DO_JR.has(classe)) return classe;
  if (classe && CLASSE_EQUIVALENTE[classe]) return CLASSE_EQUIVALENTE[classe];
  const nomeDoTipo = (tipo ?? '').trim().toUpperCase().replace(SUFIXO_IDENTITY, '');
  const pelo = CLASSE_PELO_TIPO.find(([padrao]) => padrao.test(nomeDoTipo));
  return pelo ? pelo[1] : CLASSE_DE_TUDO;
}

// Diferença entre os campos do dataset e as colunas da query ([{nome, classe, tipo}]). O JR liga campo e coluna pelo
// nome sem diferenciar maiúsculas (JRResultSetDataSource), e a comparação aqui também. Devolve:
//   novos:     [{nome, classe}]             colunas sem campo (nome válido)
//   tipoMudou: [{no, nome, de, para, usos}] campo com class em que o JR não lê a coluna (leNaClasse)
//   ausentes:  [{no, nome, usos}]           campos que não aparecem nas colunas (ex.: renomeado no card 13)
//   invalidas: [{nome, motivo}]             colunas sem nome de campo possível (expressão sem alias) ou repetidas
export function diferencaDosCampos(dataset, colunas) {
  const campos = filhos(dataset, 'field');
  const campoDaColuna = (nome) =>
    campos.find((no) => no.getAttribute('name') === nome) ??
    campos.find((no) => (no.getAttribute('name') ?? '').toUpperCase() === nome.toUpperCase());
  const resultado = { novos: [], tipoMudou: [], ausentes: [], invalidas: [] };
  const vistas = new Set();
  const ligados = new Set();
  for (const coluna of colunas) {
    const nome = coluna.nome ?? '';
    const chave = nome.toUpperCase();
    if (vistas.has(chave)) {
      resultado.invalidas.push({ nome, motivo: 'Coluna repetida: o JR usa só a primeira.' });
      continue;
    }
    vistas.add(chave);
    const para = classeDoCampo(coluna);
    const campo = campoDaColuna(nome);
    if (campo) {
      ligados.add(campo);
      const de = campo.getAttribute('class') || CLASSE_PADRAO_DO_CAMPO;
      // Tipo desconhecido do driver (Object) não troca a class que o usuário escolheu.
      if (para !== CLASSE_DE_TUDO && !leNaClasse(de, para)) {
        const usos = usosDaDefinicao(campo);
        resultado.tipoMudou.push({ no: campo, nome: campo.getAttribute('name'), de, para, usos });
      }
      continue;
    }
    const motivo = validarNome(dataset, 'field', nome);
    if (motivo) resultado.invalidas.push({ nome, motivo: `${motivo} Use um alias na query.` });
    else resultado.novos.push({ nome, classe: para });
  }
  resultado.ausentes = campos
    .filter((no) => !ligados.has(no))
    .map((no) => ({ no, nome: no.getAttribute('name'), usos: usosDaDefinicao(no) }));
  return resultado;
}

// Aplica a parte escolhida da diferença: {novos, tipoMudou, ausentes} (listas de diferencaDosCampos, filtradas).
export function aplicarDiferenca(dataset, { novos = [], tipoMudou = [], ausentes = [] }) {
  for (const { no, para } of tipoMudou) no.setAttribute('class', para);
  for (const { no } of ausentes) excluirDefinicao(no);
  for (const { nome, classe } of novos) criarDefinicao(dataset, 'field', nome, { classe });
}

function unicos(lista) {
  return [...new Set(lista)];
}
