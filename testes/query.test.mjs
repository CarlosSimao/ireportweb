// Editor da query (card 17): class do JR 4.0.0 para cada coluna do JDBC (Oracle e SQL Server), diferença entre campos
// e colunas, $P!{} que pedem texto, gravação da queryString (CDATA com ]]>, language, posição) e a sonda: o relatório
// com a query e os campos criados pelo "Ler campos" carrega e compila no JR 4.0.0.

import './ambiente-dom.mjs';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  MOTIVO_SEM_SONDA,
  sondaDisponivel,
  validarNoJr400,
} from '../ferramentas/validar-jr400.mjs';
import { verificarCompatibilidade } from '../index/app/nucleo/compatibilidade.js';
import { criarDefinicao } from '../index/app/nucleo/dados.js';
import { filho, filhos } from '../index/app/nucleo/dom.js';
import {
  aplicarDiferenca,
  classeDoCampo,
  datasetDaQuery,
  diferencaDosCampos,
  ehLinguagemSql,
  gravarQuery,
  leNaClasse,
  lerQuery,
  padroesDaQuery,
  parametrosDeTexto,
  parametrosNaoDeclarados,
} from '../index/app/nucleo/query.js';
import {
  analisarJrxml,
  codificarJrxml,
  decodificarJrxml,
  serializarJrxml,
} from '../index/app/nucleo/xml.js';

const PASTA_DAS_AMOSTRAS = join(dirname(fileURLToPath(import.meta.url)), 'amostras');
const NS = 'http://jasperreports.sourceforge.net/jasperreports';
const NS_COMPONENTES = 'http://jasperreports.sourceforge.net/jasperreports/components';
const DOCTYPE =
  '<!DOCTYPE jasperReport PUBLIC "//JasperReports//DTD Report Design//EN" "http://jasperreports.sourceforge.net/dtds/jasperreport.dtd">';

function relatorio(corpo, { dtd = false } = {}) {
  const abertura = dtd
    ? `${DOCTYPE}\n<jasperReport name="r">`
    : `<jasperReport xmlns="${NS}" xmlns:jr="${NS_COMPONENTES}" name="r">`;
  return analisarJrxml(
    `<?xml version="1.0" encoding="UTF-8"?>\n${abertura}\n${corpo}\n</jasperReport>`,
  );
}

function abrirAmostra(nome) {
  return analisarJrxml(decodificarJrxml(readFileSync(join(PASTA_DAS_AMOSTRAS, nome))));
}

const nomes = (lista) => lista.map(({ nome }) => nome);
const erros = (doc) =>
  verificarCompatibilidade(doc).filter(({ severidade }) => severidade === 'erro');

// [getColumnClassName, getColumnTypeName, class esperada], como o ojdbc, o mssql-jdbc e o jTDS informam.
const COLUNAS_DO_ORACLE = [
  ['java.math.BigDecimal', 'NUMBER', 'java.math.BigDecimal'],
  ['java.sql.Timestamp', 'DATE', 'java.sql.Timestamp'],
  ['java.lang.String', 'VARCHAR2', 'java.lang.String'],
  ['java.lang.String', 'CHAR', 'java.lang.String'],
  ['java.lang.Double', 'FLOAT', 'java.lang.Double'],
  ['oracle.sql.TIMESTAMP', 'TIMESTAMP', 'java.sql.Timestamp'],
  ['oracle.sql.TIMESTAMPTZ', 'TIMESTAMP WITH TIME ZONE', 'java.sql.Timestamp'],
  ['oracle.jdbc.OracleClob', 'CLOB', 'java.lang.String'],
  ['oracle.sql.CLOB', 'CLOB', 'java.lang.String'],
  ['oracle.jdbc.OracleBlob', 'BLOB', 'java.io.InputStream'],
  ['[B', 'RAW', 'java.io.InputStream'],
  ['oracle.sql.ROWID', 'ROWID', 'java.lang.String'],
  ['oracle.sql.STRUCT', 'MDSYS.SDO_GEOMETRY', 'java.lang.Object'],
];
const COLUNAS_DO_SQLSERVER = [
  ['java.lang.Integer', 'int', 'java.lang.Integer'],
  ['java.lang.Long', 'bigint', 'java.lang.Long'],
  ['java.lang.Short', 'smallint', 'java.lang.Short'],
  ['java.lang.Short', 'tinyint', 'java.lang.Short'],
  ['java.lang.Boolean', 'bit', 'java.lang.Boolean'],
  ['java.math.BigDecimal', 'decimal', 'java.math.BigDecimal'],
  ['java.math.BigDecimal', 'money', 'java.math.BigDecimal'],
  ['java.lang.Double', 'float', 'java.lang.Double'],
  ['java.lang.Float', 'real', 'java.lang.Float'],
  ['java.sql.Timestamp', 'datetime', 'java.sql.Timestamp'],
  ['java.sql.Date', 'date', 'java.sql.Date'],
  ['java.sql.Time', 'time', 'java.sql.Time'],
  ['microsoft.sql.DateTimeOffset', 'datetimeoffset', 'java.sql.Timestamp'],
  ['java.lang.String', 'uniqueidentifier', 'java.lang.String'],
  ['java.lang.String', 'nvarchar', 'java.lang.String'],
  ['[B', 'varbinary', 'java.io.InputStream'],
  ['java.lang.Object', 'sql_variant', 'java.lang.Object'],
  // jTDS: text/ntext como Clob, image como Blob, e tipos primitivos em alguns drivers.
  ['java.sql.Clob', 'ntext', 'java.lang.String'],
  ['java.sql.Blob', 'image', 'java.io.InputStream'],
  ['int', 'int', 'java.lang.Integer'],
];
// Sem a classe do driver: pelo nome do tipo.
const SO_PELO_TIPO = [
  ['NUMBER', 'java.math.BigDecimal'],
  ['DATE', 'java.sql.Timestamp'],
  ['VARCHAR2', 'java.lang.String'],
  ['numeric', 'java.math.BigDecimal'],
  ['datetime2', 'java.sql.Timestamp'],
  ['bit', 'java.lang.Boolean'],
  ['LONG RAW', 'java.io.InputStream'],
  ['LONG', 'java.lang.String'],
  ['int identity', 'java.lang.Integer'],
  ['numeric() identity', 'java.math.BigDecimal'],
  ['bigint identity', 'java.lang.Long'],
  ['xyz', 'java.lang.Object'],
];

test('class do campo: tipos do Oracle e do SQL Server viram classes que o JR 4.0.0 lê', () => {
  for (const [classe, tipo, esperada] of [...COLUNAS_DO_ORACLE, ...COLUNAS_DO_SQLSERVER]) {
    assert.equal(classeDoCampo({ classe, tipo }), esperada, `${classe} (${tipo})`);
  }
  for (const [tipo, esperada] of SO_PELO_TIPO) {
    assert.equal(classeDoCampo({ classe: null, tipo }), esperada, tipo);
  }
  assert.equal(classeDoCampo({}), 'java.lang.Object');
  // Classe do driver ganha do nome do tipo: [B do LONG RAW também é InputStream.
  assert.equal(classeDoCampo({ classe: '[B', tipo: 'LONG RAW' }), 'java.io.InputStream');
});

// [class declarada, class da coluna, o JR 4.0.0 lê?] pelo bytecode de JRResultSetDataSource.getFieldValue.
const LEITURAS = [
  ['java.lang.String', 'java.math.BigDecimal', true],
  ['java.lang.String', 'java.sql.Timestamp', true],
  ['java.lang.String', 'java.io.InputStream', true],
  ['java.lang.Object', 'java.lang.Double', true],
  ['java.lang.Integer', 'java.math.BigDecimal', true],
  ['java.math.BigDecimal', 'java.lang.Double', true],
  ['java.lang.Number', 'java.lang.Long', true],
  ['java.lang.Boolean', 'java.math.BigDecimal', true],
  ['java.util.Date', 'java.sql.Timestamp', true],
  ['java.sql.Timestamp', 'java.sql.Date', true],
  ['java.sql.Date', 'java.sql.Timestamp', true],
  ['java.awt.Image', 'java.io.InputStream', true],
  ['java.math.BigDecimal', 'java.lang.String', false],
  ['java.math.BigDecimal', 'java.sql.Timestamp', false],
  ['java.sql.Timestamp', 'java.math.BigDecimal', false],
  ['java.io.InputStream', 'java.lang.String', false],
  ['java.math.BigInteger', 'java.math.BigDecimal', false],
  ['java.lang.Number', 'java.lang.String', false],
];

test('leitura na class declarada: número→número, qualquer→String, datas entre si; o resto pede troca', () => {
  for (const [declarada, daColuna, le] of LEITURAS) {
    assert.equal(leNaClasse(declarada, daColuna), le, `${declarada} ← ${daColuna}`);
  }
});

const COM_CAMPOS = `<parameter name="P_INI" class="java.sql.Timestamp"/>
<queryString><![CDATA[SELECT NUNOTA FROM TGFCAB]]></queryString>
<field name="nunota" class="java.lang.String"/>
<field name="DTNEG" class="java.util.Date"/>
<field name="CODPARC" class="java.math.BigDecimal"/>
<field name="VLRNOTA" class="java.lang.Integer"/>
<field name="TIPMOV" class="java.math.BigDecimal"/>
<field name="CODEMP" class="java.sql.Timestamp"/>
<field name="NUMERO_NOTA" class="java.math.BigDecimal"/>
<field name="VLR" class="java.math.BigDecimal"/>
<detail><band height="20">
<textField><reportElement x="200" y="0" width="100" height="20"/><textFieldExpression class="java.lang.String"><![CDATA["" + $F{TIPMOV}]]></textFieldExpression></textField>
<textField><reportElement x="0" y="0" width="100" height="20"/><textFieldExpression class="java.math.BigDecimal"><![CDATA[$F{NUMERO_NOTA}]]></textFieldExpression></textField>
<textField><reportElement x="100" y="0" width="100" height="20"/><textFieldExpression class="java.lang.String"><![CDATA["N " + $F{NUMERO_NOTA}]]></textFieldExpression></textField>
</band></detail>`;

const COLUNAS = [
  { nome: 'NUNOTA', classe: 'java.math.BigDecimal', tipo: 'NUMBER' },
  { nome: 'DTNEG', classe: 'java.sql.Timestamp', tipo: 'DATE' },
  { nome: 'CODPARC', classe: 'oracle.sql.STRUCT', tipo: 'X' },
  { nome: 'VLRNOTA', classe: 'java.lang.Double', tipo: 'FLOAT' },
  { nome: 'TIPMOV', classe: 'java.lang.String', tipo: 'CHAR' },
  { nome: 'CODEMP', classe: 'java.math.BigDecimal', tipo: 'NUMBER' },
  { nome: 'CODVEND', classe: 'java.math.BigDecimal', tipo: 'NUMBER' },
  { nome: 'COUNT(*)', classe: 'java.math.BigDecimal', tipo: 'NUMBER' },
  { nome: 'codvend', classe: 'java.math.BigDecimal', tipo: 'NUMBER' },
];

test('diferença: nomes sem diferenciar maiúsculas, só a class que o JR não lê, fora da query com usos', () => {
  const doc = relatorio(COM_CAMPOS);
  const raiz = doc.documentElement;
  const diferenca = diferencaDosCampos(raiz, COLUNAS);
  assert.deepEqual(diferenca.novos, [{ nome: 'CODVEND', classe: 'java.math.BigDecimal' }]);
  // Ficam: nunota (String lê tudo), DTNEG (java.util.Date lê Timestamp), CODPARC (coluna desconhecida, Object) e
  // VLRNOTA (Integer lê Double). Trocam: TIPMOV (BigDecimal não lê texto, 1 uso) e CODEMP (Timestamp, sem uso).
  assert.deepEqual(
    diferenca.tipoMudou.map(({ nome, de, para, usos }) => [nome, de, para, usos]),
    [
      ['TIPMOV', 'java.math.BigDecimal', 'java.lang.String', 1],
      ['CODEMP', 'java.sql.Timestamp', 'java.math.BigDecimal', 0],
    ],
  );
  assert.deepEqual(
    diferenca.ausentes.map(({ nome, usos }) => [nome, usos]),
    [
      ['NUMERO_NOTA', 2],
      ['VLR', 0],
    ],
  );
  assert.deepEqual(nomes(diferenca.invalidas), ['COUNT(*)', 'codvend']);
  assert.match(diferenca.invalidas[0].motivo, /alias/);
  assert.match(diferenca.invalidas[1].motivo, /repetida/);
});

test('aplicar a diferença: cria na ordem do esquema, troca a class e exclui só o escolhido; sem erro novo', () => {
  for (const dtd of [false, true]) {
    const doc = relatorio(COM_CAMPOS, { dtd });
    const raiz = doc.documentElement;
    const diferenca = diferencaDosCampos(raiz, COLUNAS);
    aplicarDiferenca(raiz, {
      novos: diferenca.novos,
      tipoMudou: diferenca.tipoMudou,
      ausentes: diferenca.ausentes.filter(({ nome }) => nome === 'VLR'),
    });
    const campos = filhos(raiz, 'field');
    assert.deepEqual(
      campos.map((no) => [no.getAttribute('name'), no.getAttribute('class')]),
      [
        ['nunota', 'java.lang.String'],
        ['DTNEG', 'java.util.Date'],
        ['CODPARC', 'java.math.BigDecimal'],
        ['VLRNOTA', 'java.lang.Integer'],
        ['TIPMOV', 'java.lang.String'],
        ['CODEMP', 'java.math.BigDecimal'],
        ['NUMERO_NOTA', 'java.math.BigDecimal'],
        ['CODVEND', 'java.math.BigDecimal'],
      ],
    );
    assert.equal(campos.at(-1).nextSibling.nodeType, 3, 'quebra de linha depois do campo novo');
    assert.deepEqual(erros(doc), [], `dtd=${dtd}`);
    // Depois de aplicar, a releitura não propõe mais nada além do que ficou de fora.
    const deNovo = diferencaDosCampos(raiz, COLUNAS);
    assert.deepEqual([deNovo.novos, deNovo.tipoMudou], [[], []]);
  }
});

test('$P!{}: nomes, padrões só dos usados na query e parâmetros não declarados ($P, $P! e $X)', () => {
  const doc = relatorio(`<parameter name="ORDEM" class="java.lang.String">
<defaultValueExpression><![CDATA["NUNOTA"]]></defaultValueExpression>
</parameter>
<parameter name="FILTRO" class="java.lang.String"/>
<parameter name="OUTRO" class="java.lang.String"><defaultValueExpression><![CDATA["x"]]></defaultValueExpression></parameter>
<parameter name="CODS" class="java.util.List"/>`);
  const raiz = doc.documentElement;
  const sql =
    'SELECT * FROM TGFCAB WHERE $P!{FILTRO} AND NUNOTA = $P{NUNOTA} AND $X{IN, CODPARC, CODS} ' +
    'AND $X{IN, CODTIPOPER, TOPS} ORDER BY $P!{ORDEM}, $P!{ ORDEM }';
  assert.deepEqual(parametrosDeTexto(sql), ['FILTRO', 'ORDEM']);
  assert.deepEqual(padroesDaQuery(raiz, sql), { ORDEM: '"NUNOTA"' });
  assert.deepEqual(parametrosNaoDeclarados(raiz, sql), ['NUNOTA', 'TOPS']);
  assert.deepEqual(parametrosDeTexto('SELECT 1 FROM DUAL'), []);
});

test('queryString: CDATA com ]]>, language e formatação preservados, criada na posição do esquema', () => {
  const comQuery = relatorio(`<parameter name="P" class="java.lang.String"/>
	<queryString language="plsql">
		<![CDATA[SELECT 1 FROM DUAL]]>
	</queryString>
<field name="A" class="java.lang.String"/>`);
  const raiz = comQuery.documentElement;
  assert.deepEqual(lerQuery(raiz), { texto: 'SELECT 1 FROM DUAL', linguagem: 'plsql' });
  assert.equal(ehLinguagemSql('plsql'), false);
  assert.equal(ehLinguagemSql('SQL'), true);
  const texto = "SELECT ']]>' AS FIM, $P{P} AS P\nFROM DUAL";
  gravarQuery(raiz, texto);
  const xml = serializarJrxml(comQuery);
  assert.match(
    xml,
    /<queryString language="plsql">\n\t\t<!\[CDATA\[SELECT '\]\]\]\]><!\[CDATA\[>'/,
  );
  assert.match(xml, /FROM DUAL\]\]>\n\t<\/queryString>/);
  assert.deepEqual(lerQuery(analisarJrxml(xml).documentElement).texto, texto);

  // Só texto e CDATA: comentário dentro da queryString não entra na query.
  const comComentario = relatorio(
    '<queryString><!-- gerada pelo iReport --><![CDATA[SELECT 2]]> <![CDATA[FROM DUAL]]></queryString>',
  );
  assert.equal(lerQuery(comComentario.documentElement).texto, 'SELECT 2 FROM DUAL');

  for (const dtd of [false, true]) {
    const semQuery = relatorio(
      '<parameter name="P" class="java.lang.String"/>\n<field name="A" class="java.lang.String"/>',
      { dtd },
    );
    const principal = semQuery.documentElement;
    gravarQuery(principal, '');
    assert.equal(filho(principal, 'queryString'), null, 'texto vazio não cria a query');
    gravarQuery(principal, 'SELECT 1 FROM DUAL');
    const query = filho(principal, 'queryString');
    assert.equal(query.previousSibling.previousSibling.localName, 'parameter');
    assert.equal(query.nextSibling.nextSibling.localName, 'field');
    assert.equal(query.hasAttribute('language'), false);
    assert.deepEqual(erros(semQuery), [], `dtd=${dtd}`);
  }
});

test('dataset da query: subDataset, definição dele, elemento da jr:table, célula do crosstab e principal', () => {
  const doc = abrirAmostra('estoque_tabela.jrxml');
  const raiz = doc.documentElement;
  const [subDataset] = filhos(raiz, 'subDataset');
  assert.equal(datasetDaQuery(subDataset), subDataset);
  assert.equal(datasetDaQuery(filhos(subDataset, 'field')[0]), subDataset);
  const naTabela = Array.from(doc.getElementsByTagNameNS(NS, 'textFieldExpression')).find(
    (no) => !no.textContent.includes('$P{'),
  );
  assert.equal(datasetDaQuery(naTabela.parentNode), subDataset);
  assert.equal(
    datasetDaQuery(doc.getElementsByTagNameNS(NS, 'componentElement').item(0)),
    subDataset,
  );
  // Banda, frame e raiz não procuram o datasetRun nos elementos de dentro: principal.
  const componente = doc.getElementsByTagNameNS(NS, 'componentElement').item(0);
  assert.equal(datasetDaQuery(raiz), raiz);
  assert.equal(datasetDaQuery(componente.parentNode), raiz, 'banda com a tabela');
  const frame = doc.createElementNS(NS, 'frame');
  componente.parentNode.insertBefore(frame, componente);
  frame.appendChild(componente);
  assert.equal(datasetDaQuery(frame), raiz, 'frame com a tabela');
  assert.equal(datasetDaQuery(componente), subDataset);
  assert.equal(datasetDaQuery(null), null);
  const comGrafico = relatorio(`<subDataset name="G"/>
<detail><band height="100"><pieChart><chart><reportElement x="0" y="0" width="100" height="100"/></chart>
<pieDataset><dataset><datasetRun subDataset="G"/></dataset><keyExpression><![CDATA[""]]></keyExpression>
<valueExpression><![CDATA[1]]></valueExpression></pieDataset><piePlot><plot/></piePlot></pieChart></band></detail>`);
  const grafico = comGrafico.getElementsByTagNameNS(NS, 'pieChart').item(0);
  assert.equal(datasetDaQuery(grafico), filhos(comGrafico.documentElement, 'subDataset')[0]);
  assert.equal(datasetDaQuery(grafico.parentNode), comGrafico.documentElement);
  const crosstab = abrirAmostra('vendas_crosstab.jrxml');
  const celula = crosstab.getElementsByTagNameNS(NS, 'crosstabCell').item(0);
  assert.equal(
    datasetDaQuery(celula.getElementsByTagNameNS(NS, 'textField').item(0)),
    crosstab.documentElement,
  );
  assert.equal(
    lerQuery(subDataset).texto.startsWith('/*Estoque por depósito da Loja Exemplo*/'),
    true,
  );
});

// Diferença aplicada num subDataset: query e campos dentro dele, na ordem do esquema; o principal não muda.
function semSubDatasets(doc) {
  const copia = doc.documentElement.cloneNode(true);
  for (const sub of filhos(copia, 'subDataset')) copia.removeChild(sub);
  return new XMLSerializer().serializeToString(copia);
}

function editarSubDataset(doc) {
  const [sub] = filhos(doc.documentElement, 'subDataset');
  const colunas = [
    ...filhos(sub, 'field').map((no) => ({
      nome: no.getAttribute('name'),
      classe: 'java.lang.String',
    })),
    { nome: 'CODVEND', classe: 'java.math.BigDecimal', tipo: 'NUMBER' },
  ];
  gravarQuery(sub, "SELECT ']]>' AS X FROM DUAL");
  aplicarDiferenca(sub, diferencaDosCampos(sub, colunas));
  return sub;
}

test('diferença num subDataset: query e campo novo dentro dele, na ordem do esquema, sem tocar no principal', () => {
  const doc = abrirAmostra('estoque_tabela.jrxml');
  const principalAntes = semSubDatasets(doc);
  const camposAntes = filhos(filhos(doc.documentElement, 'subDataset')[0], 'field').length;
  const sub = editarSubDataset(doc);
  const campos = filhos(sub, 'field');
  assert.equal(campos.length, camposAntes + 1);
  assert.equal(campos.at(-1).getAttribute('name'), 'CODVEND');
  assert.equal(lerQuery(sub).texto, "SELECT ']]>' AS X FROM DUAL");
  assert.equal(semSubDatasets(doc), principalAntes);
  assert.deepEqual(erros(doc), []);

  // subDataset sem query: criada entre os parâmetros e os campos dele, e o principal continua sem query.
  const semQuery = relatorio(`<subDataset name="DS">
	<parameter name="P" class="java.lang.String"/>
	<field name="A" class="java.lang.String"/>
</subDataset>
<detail><band height="20"/></detail>`);
  const [ds] = filhos(semQuery.documentElement, 'subDataset');
  gravarQuery(ds, 'SELECT A, B FROM T');
  aplicarDiferenca(
    ds,
    diferencaDosCampos(ds, [
      { nome: 'A', classe: 'java.lang.String' },
      { nome: 'B', classe: 'java.math.BigDecimal' },
    ]),
  );
  assert.deepEqual(
    filhos(ds).map((no) => no.localName),
    ['parameter', 'queryString', 'field', 'field'],
  );
  assert.equal(filho(semQuery.documentElement, 'queryString'), null);
  assert.deepEqual(filhos(semQuery.documentElement, 'field'), []);
  assert.deepEqual(erros(semQuery), []);
});

// Todas as classes que o mapeamento produz, numa query com $P{}, $P!{}, $X{} e ]]> num literal.
const COLUNAS_DA_SONDA = [...COLUNAS_DO_ORACLE, ...COLUNAS_DO_SQLSERVER].map(
  ([classe, tipo], indice) => ({ nome: `C${indice}`, classe, tipo }),
);
const QUERY_DA_SONDA =
  "SELECT ']]>' AS C0 FROM TGFCAB WHERE NUNOTA = $P{NUNOTA} AND $X{IN, CODPARC, CODS} ORDER BY $P!{ORDEM}";

test('sonda JR 4.0.0: query e campos gravados como o "Ler campos" grava carregam e compilam (namespace, DTD e subDataset)', (contexto) => {
  if (!sondaDisponivel()) {
    contexto.skip(MOTIVO_SEM_SONDA);
    return;
  }
  const pasta = mkdtempSync(join(tmpdir(), 'irw-query-'));
  try {
    const caminhos = ['pedido_venda.jrxml', 'etiqueta_produto.jrxml', 'modelo_vazio_a4.jrxml'].map(
      (nome) => {
        const doc = abrirAmostra(nome);
        const raiz = doc.documentElement;
        for (const [parametro, classe] of [
          ['NUNOTA', 'java.math.BigDecimal'],
          ['CODS', 'java.util.List'],
          ['ORDEM', 'java.lang.String'],
        ]) {
          if (!filhos(raiz, 'parameter').some((no) => no.getAttribute('name') === parametro))
            criarDefinicao(raiz, 'parameter', parametro, { classe });
        }
        gravarQuery(raiz, QUERY_DA_SONDA);
        const diferenca = diferencaDosCampos(raiz, COLUNAS_DA_SONDA);
        assert.equal(diferenca.novos.length, COLUNAS_DA_SONDA.length, nome);
        aplicarDiferenca(raiz, { novos: diferenca.novos });
        assert.deepEqual(erros(doc), [], nome);
        const caminho = join(pasta, nome);
        writeFileSync(caminho, codificarJrxml(doc));
        return caminho;
      },
    );
    const tabela = abrirAmostra('estoque_tabela.jrxml');
    editarSubDataset(tabela);
    const caminhoDaTabela = join(pasta, 'estoque_tabela.jrxml');
    writeFileSync(caminhoDaTabela, codificarJrxml(tabela));
    assert.deepEqual(
      validarNoJr400([...caminhos, caminhoDaTabela]).filter(({ ok }) => !ok),
      [],
    );
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
});
