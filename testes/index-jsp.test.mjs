// Backend do index.jsp (card 6, DESENHO 1.6): o Java do próprio JSP, compilado com javac 8 e rodado com dublês de
// requisição, sessão e Connection (ferramentas/testar-index-jsp.mjs). Sem JAVA/IRW_JR_LIB, é ignorado com aviso.

import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, sep } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  CAMINHO_DO_JSP,
  MOTIVO_SEM_VERIFICADOR,
  executarVerificador,
  verificadorDisponivel,
} from '../ferramentas/testar-index-jsp.mjs';

const PASTA_DAS_AMOSTRAS = join(dirname(fileURLToPath(import.meta.url)), 'amostras');
const PASTA = mkdtempSync(join(tmpdir(), 'irw-jsp-casos-'));
const LIMITE_DO_CORPO = 5 * 1024 * 1024;
const DOCTYPE_JR =
  '<!DOCTYPE jasperReport PUBLIC "-//JasperReports//DTD Report Design//EN" "http://jasperreports.sourceforge.net/dtds/jasperreport.dtd"';
let contador = 0;

function arquivo(conteudo, extensao = 'txt') {
  const caminho = join(PASTA, `caso-${++contador}.${extensao}`);
  writeFileSync(caminho, conteudo);
  return caminho;
}

const propriedades = (objeto) =>
  arquivo(
    Object.entries(objeto)
      .map(
        ([chave, valor]) =>
          `${chave}=${String(valor).replace(/\\/g, '\\\\').replace(/\n/g, '\\n')}`,
      )
      .join('\n'),
    'properties',
  );

// Saída do atender: status, corpo (JSON ou o resumo do PDF), as chamadas à conexão do banco falso (com falso.banco) e
// as linhas da auditoria.
async function atenderComBanco(cenario, opcoes) {
  const [status, corpo, chamadas, auditoria] = (
    await executarVerificador(['atender', propriedades(cenario)], opcoes)
  ).split('\n');
  return {
    status: Number(status),
    json: JSON.parse(corpo),
    chamadas: JSON.parse(chamadas),
    auditoria: JSON.parse(auditoria),
  };
}

async function atender(cenario, opcoes) {
  const { status, json } = await atenderComBanco(cenario, opcoes);
  return { status, json };
}

async function preparar(sql, parametros = {}, dialeto = 'oracle') {
  return JSON.parse(
    await executarVerificador(['preparar', arquivo(sql), propriedades(parametros), dialeto]),
  );
}

// metadados-query inteira com a conexão falsa: produto do banco e modo do getMetaData (ok, nulo, falha).
async function consulta(produto, modo, sql, parametros = {}) {
  const saida = await executarVerificador([
    'consulta',
    produto,
    modo,
    arquivo(sql),
    propriedades(parametros),
  ]);
  const quebra = saida.indexOf('\n');
  return {
    chamadas: JSON.parse(saida.slice(0, quebra)),
    json: JSON.parse(saida.slice(quebra + 1)),
  };
}

async function comDuasPartes(argumentos, opcoes) {
  const saida = await executarVerificador(argumentos, opcoes);
  const quebra = saida.indexOf('\n');
  return { chamadas: JSON.parse(saida.slice(0, quebra)), resultado: saida.slice(quebra + 1) };
}

// validar/carregar aceitam vários arquivos numa JVM só e devolvem uma linha por arquivo.
const linhasDe = async (comando, caminhos) =>
  (await executarVerificador([comando, ...caminhos])).trimEnd().split(/\r?\n/);
const validar = async (conteudos) =>
  (
    await linhasDe(
      'validar',
      conteudos.map((conteudo) => arquivo(conteudo, 'jrxml')),
    )
  ).map((linha) => JSON.parse(linha));
const amostra = (nome) => readFileSync(join(PASTA_DAS_AMOSTRAS, nome), 'utf8');
const LOGADO = { usuario: 5, cabecalho: 1 };

function pularSemVerificador(contexto) {
  if (verificadorDisponivel()) return false;
  contexto.diagnostic(MOTIVO_SEM_VERIFICADOR);
  contexto.skip(MOTIVO_SEM_VERIFICADOR);
  return true;
}

test('regras comuns: 401 sem usuarioLogado (mesmo com a thread autenticada), 403 sem cabeçalho, 405, 413 e 400', async (contexto) => {
  if (pularSemVerificador(contexto)) return;
  assert.equal((await atender({ acao: 'sessao', sessao: false, cabecalho: 1 })).status, 401);
  const comThread = await atender({
    acao: 'sessao',
    usuario: '',
    threadAutenticada: 0,
    cabecalho: 1,
  });
  assert.equal(comThread.status, 401, 'a thread autenticada não substitui a sessão');
  assert.match(comThread.json.erro, /Sess\u00e3o do Sankhya/);
  assert.equal((await atender({ acao: 'sessao', usuario: 5 })).status, 403, 'sem cabeçalho');
  assert.equal(
    (await atender({ acao: 'sessao', usuario: 5, cabecalho: 'sim' })).status,
    403,
    'cabeçalho com outro valor',
  );
  assert.equal((await atender({ ...LOGADO, acao: 'apagar-tudo' })).status, 400);
  for (const acao of ['validar-carga', 'metadados-query']) {
    assert.equal(
      (await atender({ ...LOGADO, acao, metodo: 'GET' })).status,
      405,
      `${acao} exige POST`,
    );
  }
  const declarado = await atender({
    ...LOGADO,
    acao: 'validar-carga',
    metodo: 'POST',
    contentLength: LIMITE_DO_CORPO + 1,
  });
  assert.equal(declarado.status, 413, 'Content-Length acima do limite');
  const corpoGrande = arquivo(Buffer.alloc(LIMITE_DO_CORPO + 1, 0x20));
  const semTamanho = await atender({
    ...LOGADO,
    acao: 'validar-carga',
    metodo: 'POST',
    contentLength: -1,
    corpo: corpoGrande,
  });
  assert.equal(semTamanho.status, 413, 'corpo sem Content-Length cortado na leitura');
  const jsp = readFileSync(CAMINHO_DO_JSP, 'utf8');
  assert.doesNotMatch(jsp, /getCurrentOrNull|getCurrent\(/, 'o usuário vem só da sessão');
});

test('validar-carga pela requisição: amostra válida, uuid com linha e recusa de query de escrita', async (contexto) => {
  if (pularSemVerificador(contexto)) return;
  const valida = await atender({
    ...LOGADO,
    acao: 'validar-carga',
    metodo: 'POST',
    'p.nome': 'pedido_venda.jrxml',
    corpo: join(PASTA_DAS_AMOSTRAS, 'pedido_venda.jrxml'),
  });
  assert.deepEqual(valida, { status: 200, json: { sucesso: true, valido: true } });
  const comUuid = await atender({
    ...LOGADO,
    acao: 'validar-carga',
    metodo: 'POST',
    corpo: arquivo(
      amostra('modelo_vazio_a4.jrxml').replace('<band height="80"', '<band uuid="1" height="80"'),
    ),
  });
  assert.equal(comUuid.json.valido, false);
  const [erro] = comUuid.json.erros;
  assert.ok(erro.linha > 1 && erro.coluna > 0, 'erro com linha e coluna');
  assert.match(erro.mensagem, /uuid/);
  const escrita = await consulta('Oracle', 'ok', 'DELETE FROM TGFCAB');
  assert.match(escrita.json.erro, /SELECT ou WITH/);
  assert.ok(
    !escrita.chamadas.some((chamada) => chamada.startsWith('prepare')),
    'recusa antes do prepare',
  );
  const semValor = await consulta('Oracle', 'ok', 'SELECT * FROM TGFCAB ORDER BY $P!{ORDEM}', {
    'padrao.ORDEM': '$P{OUTRO}',
  });
  assert.deepEqual(semValor.json, { sucesso: true, precisaDeValor: ['ORDEM'] });
});

test('erro interno: 500 com código de correlação, sem a mensagem da exceção; nosniff no JSP', async (contexto) => {
  if (pularSemVerificador(contexto)) return;
  // Fora do WildFly não há JNDI: a ação falha dentro do servidor, como um erro de banco ou de datasource.
  const falha = await atender({ ...LOGADO, acao: 'sessao' });
  assert.equal(falha.status, 500);
  assert.match(
    falha.json.erro,
    /^Falha no servidor \(c\u00f3digo [0-9a-f]{8}\)\. O detalhe est\u00e1 no server\.log\.$/,
  );
  const jsp = readFileSync(CAMINHO_DO_JSP, 'utf8');
  assert.match(jsp, /response\.setHeader\("X-Content-Type-Options", "nosniff"\)/);
});

test('metadados-query: desligada no SQL Server; no Oracle, erro do banco só com a primeira linha', async (contexto) => {
  if (pularSemVerificador(contexto)) return;
  const sqlServer = await consulta('Microsoft SQL Server', 'ok', 'SELECT NUNOTA FROM TGFCAB');
  assert.match(sqlServer.json.erro, /SQL Server .* desligada .* Crie os campos \u00e0 m\u00e3o/);
  assert.deepEqual(sqlServer.chamadas, [], 'nem prepare nem getMetaData no SQL Server');
  const oracle = await consulta('Oracle', 'ok', 'SELECT NUNOTA, DTNEG FROM TGFCAB');
  assert.equal(oracle.json.campos.length, 2);
  const erroDoBanco = await consulta('Oracle', 'falha', 'SELECT X FROM T');
  assert.deepEqual(erroDoBanco.json, {
    sucesso: false,
    erro: 'O banco recusou a query: ORA-00942: table or view does not exist',
  });
  assert.ok(erroDoBanco.chamadas.includes('rollback'));
  // Erro sem código ORA (rede, driver) não vira recusa: sobe para o erroInterno, que só devolve o código.
  const erroDeRede = await consulta('Oracle', 'rede', 'SELECT X FROM T');
  assert.equal(erroDeRede.json, 'EXCECAO IO Error: Connection reset by 10.0.0.5:1521');
  assert.ok(erroDeRede.chamadas.includes('rollback'));
});

test('metadados-query no SQL Server: lote sem ";", SET FMTONLY OFF, q-quote e "--" com CR são recusados', async (contexto) => {
  if (pularSemVerificador(contexto)) return;
  const recusadasNoSqlServer = {
    '1a SET FMTONLY OFF + CONVERT':
      'SELECT 1 AS A SET FMTONLY OFF SELECT CONVERT(INT,(SELECT TOP 1 NOMEUSU FROM TSIUSU))',
    "1b q'' não é string no T-SQL":
      "SELECT q'[' FROM (SELECT 1 AS q) t SET FMTONLY OFF DELETE FROM TGFCAB COMMIT --]'",
    '1c "--" termina no CR': 'SELECT 1 AS A --\rDELETE FROM TGFCAB',
    USE: 'SELECT 1 AS A USE master',
    IF: "SELECT 1 AS A IF 1=1 PRINT 'x'",
    WHILE: 'SELECT 1 AS A WHILE 1=1 SELECT 2',
    RAISERROR: "SELECT 1 AS A RAISERROR('x', 16, 1)",
    BULK: "SELECT 1 AS A BULK INSERT T FROM 'c:\\x'",
    CHECKPOINT: 'SELECT 1 AS A CHECKPOINT',
  };
  for (const [caso, sql] of Object.entries(recusadasNoSqlServer)) {
    assert.notEqual(
      (await preparar(sql, {}, 'sqlserver')).recusa,
      null,
      `deveria recusar: ${caso}`,
    );
  }
  assert.notEqual(
    (await preparar('SELECT 1 AS A FROM DUAL --\rDELETE FROM TGFCAB')).recusa,
    null,
    '"--" termina no CR também no Oracle',
  );
  assert.equal(
    (await preparar("SELECT q'[x; DELETE]' AS A FROM DUAL")).recusa,
    null,
    "no Oracle, q'[...]' continua sendo string",
  );
  assert.equal(
    (await preparar('SELECT TOP 10 NUNOTA, [SET] FROM TGFCAB ORDER BY 1', {}, 'sqlserver')).recusa,
    null,
    'consulta comum do SQL Server passa',
  );
});

test('$P!{} com defaultValueExpression longo não estoura a pilha e acima do limite pede valor', async (contexto) => {
  if (pularSemVerificador(contexto)) return;
  const sql = 'SELECT * FROM T ORDER BY $P!{A}';
  const medio = 'x'.repeat(3000);
  assert.equal(
    (await preparar(sql, { 'padrao.A': `"${medio}"` })).sql,
    `SELECT * FROM T ORDER BY ${medio}`,
  );
  const longo = await preparar(sql, { 'padrao.A': `"${'y'.repeat(200000)}"` });
  assert.deepEqual(longo.precisaDeValor, ['A']);
  const escapes = await preparar(sql, { 'padrao.A': '"a\\"b\\\\c"' });
  assert.equal(escapes.sql, 'SELECT * FROM T ORDER BY a"b\\c');
  for (const naoLiteral of ['"a" + "b"', '"a\\"', '"a\\u0041"', '"a"b"']) {
    assert.deepEqual(
      (await preparar(sql, { 'padrao.A': naoLiteral })).precisaDeValor,
      ['A'],
      naoLiteral,
    );
  }
});

test('auditoria: nome sem controle nem quebra de linha Unicode (U+0085, U+2028, U+2029)', async (contexto) => {
  if (pularSemVerificador(contexto)) return;
  const nome = 'a\u0085b\u2028c\u2029d\r\ne\u0007f';
  assert.equal(await executarVerificador(['log', arquivo(nome)]), 'a?b?c?d??e?f');
});

test('metadados-query: recusa escrita, INTO, OPEN*, dois comandos, BEGIN e DBMS_/UTL_ fora de strings e comentários', async (contexto) => {
  if (pularSemVerificador(contexto)) return;
  const recusadas = {
    DELETE: 'DELETE FROM TGFCAB',
    'FOR UPDATE': 'SELECT NUNOTA FROM TGFCAB WHERE NUNOTA = 1 FOR UPDATE',
    'SELECT INTO (SQL Server)': 'SELECT NUNOTA INTO #COPIA FROM TGFCAB',
    'SELECT INTO (PL/SQL)': 'SELECT NUNOTA INTO V_NOTA FROM TGFCAB',
    OPENROWSET:
      "SELECT * FROM OPENROWSET('SQLNCLI', 'Server=x;Trusted_Connection=yes;', 'SELECT 1')",
    OPENQUERY: "SELECT * FROM OPENQUERY(SERVIDOR, 'SELECT 1')",
    OPENDATASOURCE: "SELECT * FROM OPENDATASOURCE('SQLNCLI', 'Data Source=x').BANCO.dbo.T",
    'dois comandos': 'SELECT 1 FROM DUAL; DELETE FROM TGFCAB',
    BEGIN: 'BEGIN DELETE FROM TGFCAB; END;',
    'WITH com DELETE': 'WITH A AS (SELECT 1 X FROM DUAL) DELETE FROM TGFCAB',
    EXEC: 'EXEC sp_who',
    'lote sem ; (SQL Server)': 'SELECT 1 AS X SHUTDOWN WITH NOWAIT',
    'WAITFOR (SQL Server)': "SELECT 1 AS X WAITFOR DELAY '00:01:00'",
    'COMMIT no lote': 'SELECT 1 AS X COMMIT',
    DBMS_: "SELECT DBMS_PIPE.RECEIVE_MESSAGE('a', 10) FROM DUAL",
    UTL_: "SELECT UTL_HTTP.REQUEST('http://x') FROM DUAL",
    "q'' esconde ;": "SELECT q'[it's]' FROM DUAL; DELETE FROM TGFCAB",
    'comentário sem fim': 'SELECT 1 FROM DUAL /* sem fim',
    'string sem fim': "SELECT 'sem fim FROM DUAL",
  };
  for (const [caso, sql] of Object.entries(recusadas)) {
    assert.notEqual((await preparar(sql)).recusa, null, `deveria recusar: ${caso}`);
  }
  const injetado = await preparar('SELECT * FROM TGFCAB WHERE $P!{FILTRO}', {
    'valor.FILTRO': '1=1; DELETE FROM TGFCAB',
  });
  assert.notEqual(injetado.recusa, null, 'o valor de $P!{} passa pela mesma checagem');

  const aceitas = {
    'string com ; e palavras': "SELECT 'a;b DELETE INTO' AS X FROM DUAL",
    comentários: 'SELECT 1 /* DELETE; */ FROM DUAL -- INTO\n',
    'identificador entre aspas': 'SELECT 1 AS "INTO", "UPDATE" FROM DUAL',
    'identificador entre colchetes': 'SELECT [UPDATE], [INTO] FROM T',
    "q'' do Oracle": "SELECT q'{it's; DELETE}' FROM DUAL",
    'apóstrofo dobrado': "SELECT 'it''s; DELETE' FROM DUAL",
    'ponto e vírgula final': 'SELECT 1 FROM DUAL;\n',
    'parênteses no início': '(SELECT 1 FROM DUAL)',
  };
  for (const [caso, sql] of Object.entries(aceitas)) {
    assert.equal((await preparar(sql)).recusa, null, `deveria aceitar: ${caso}`);
  }
});

test('metadados-query: $P{}, $P!{} e $X{} nos dois dialetos', async (contexto) => {
  if (pularSemVerificador(contexto)) return;
  const oracle = await preparar(
    'WITH NOTAS AS (SELECT NUNOTA, DTNEG FROM TGFCAB WHERE CODEMP = $P{CODEMP} AND $X{IN, CODPARC, PARCEIROS})\n' +
      'SELECT * FROM NOTAS WHERE NUNOTA > $P{ NUINICIAL } ORDER BY $P!{ORDEM}',
    { 'padrao.ORDEM': ' "DTNEG DESC" ' },
  );
  assert.deepEqual(oracle, {
    sql:
      'WITH NOTAS AS (SELECT NUNOTA, DTNEG FROM TGFCAB WHERE CODEMP = ? AND 1=1)\n' +
      'SELECT * FROM NOTAS WHERE NUNOTA > ? ORDER BY DTNEG DESC',
    precisaDeValor: [],
    recusa: null,
  });
  const sqlServer = await preparar(
    "WITH NOTAS AS (SELECT TOP 10 NUNOTA FROM TGFCAB WHERE DTNEG >= $P{DTINI} AND OBSERVACAO <> '$P!{TEXTO}')\n" +
      'SELECT * FROM NOTAS ORDER BY 1',
    { 'padrao.TEXTO': '"it\\"s \\\\ ok"' },
  );
  assert.equal(sqlServer.recusa, null);
  assert.match(sqlServer.sql, /DTNEG >= \? AND OBSERVACAO <> 'it"s \\ ok'\)/);

  const semLiteral = await preparar(
    'SELECT * FROM T WHERE A = $P!{A} AND B = $P!{B} AND C = $P!{A}',
    {
      'padrao.A': '"x" + "y"',
      'padrao.B': '$P{OUTRO}',
    },
  );
  assert.deepEqual(
    semLiteral.precisaDeValor,
    ['A', 'B'],
    'cada parâmetro sem literal uma vez, na ordem',
  );
  const digitado = await preparar('SELECT * FROM T ORDER BY $P!{A}', {
    'padrao.A': '"PADRAO"',
    'valor.A': 'DIGITADO',
  });
  assert.equal(
    digitado.sql,
    'SELECT * FROM T ORDER BY DIGITADO',
    'o valor digitado vence o padrão',
  );
});

test('metadados-query: só getMetaData, readOnly, sem autocommit, prazo e rollback, e a conexão volta ao estado do pool', async (contexto) => {
  if (pularSemVerificador(contexto)) return;
  const sql =
    'WITH A AS (SELECT NUNOTA, DTNEG FROM TGFCAB WHERE CODEMP = ?) SELECT * FROM A ORDER BY 1';
  const { chamadas, resultado } = await comDuasPartes(['metadados', arquivo(sql + ';'), 'ok']);
  assert.deepEqual(chamadas, [
    'getAutoCommit',
    'isReadOnly',
    'setAutoCommit(false)',
    'setReadOnly(true)',
    `prepareStatement(${sql})`,
    'setQueryTimeout(10)',
    'getMetaData',
    'close',
    'rollback',
    'setReadOnly(false)',
    'setAutoCommit(true)',
  ]);
  assert.deepEqual(JSON.parse(resultado), {
    sucesso: true,
    campos: [
      { nome: 'NUNOTA', classe: 'java.math.BigDecimal', tipo: 'NUMBER' },
      { nome: 'DTNEG', classe: 'java.sql.Timestamp', tipo: 'DATE' },
    ],
  });
  const nulo = await comDuasPartes(['metadados', arquivo(sql), 'nulo']);
  assert.match(JSON.parse(nulo.resultado).erro, /Crie os campos \u00e0 m\u00e3o/);
  assert.ok(nulo.chamadas.includes('rollback'));
  const falha = await comDuasPartes(['metadados', arquivo(sql), 'falha']);
  assert.match(falha.resultado, /^EXCECAO ORA-00942/);
  assert.deepEqual(
    falha.chamadas.slice(-3),
    ['rollback', 'setReadOnly(false)', 'setAutoCommit(true)'],
    'restaura mesmo com erro',
  );
});

test('dicionario: SQL fixo dos dois dialetos, prefixo com curinga escapado, 200 linhas e opções', async (contexto) => {
  if (pularSemVerificador(contexto)) return;
  const tabelas = await comDuasPartes(['tabelas', ' ad_x%', '3']);
  assert.deepEqual(tabelas.chamadas, [
    "prepareStatement(SELECT NOMETAB, DESCRTAB FROM TDDTAB WHERE NOMETAB LIKE ? ESCAPE '\\' ORDER BY NOMETAB)",
    'setQueryTimeout(10)',
    'setMaxRows(201)',
    'setString(AD\\_X\\%%)',
  ]);
  const json = JSON.parse(tabelas.resultado);
  assert.equal(json.tabelas.length, 3);
  assert.deepEqual(json.tabelas[0], { nome: 'T001', descricao: 'Tabela \u00e1 <b>1</b>' });
  assert.equal(json.truncado, false);
  assert.equal(JSON.parse((await comDuasPartes(['tabelas', 'T', '201'])).resultado).truncado, true);
  const exatas = JSON.parse((await comDuasPartes(['tabelas', 'T', '200'])).resultado);
  assert.deepEqual([exatas.tabelas.length, exatas.truncado], [200, false]);

  const colunas = await comDuasPartes(['colunas', ' tgfcab ', '3', 'vlr_']);
  assert.match(
    colunas.chamadas[0],
    /FROM TDDCAM C LEFT JOIN TDDOPC O ON O\.NUCAMPO = C\.NUCAMPO WHERE C\.NOMETAB = \? AND C\.NOMECAMPO LIKE \? ESCAPE/,
  );
  assert.deepEqual(
    colunas.chamadas.filter((chamada) => chamada.startsWith('setString')),
    ['setString(TGFCAB)', 'setString(VLR\\_%)'],
  );
  const semPrefixo = await comDuasPartes(['colunas', 'TGFCAB', '1']);
  assert.ok(
    semPrefixo.chamadas.includes('setString(%)'),
    'sem prefixo, todas as colunas (até 200)',
  );
  assert.deepEqual(JSON.parse(colunas.resultado).colunas[0], {
    nome: 'C001',
    descricao: 'Campo \u00e1',
    tipo: 'S',
    opcoes: [
      { valor: 'A', rotulo: 'Op\u00e7\u00e3o "A"' },
      { valor: 'B', rotulo: 'Op\u00e7\u00e3o B' },
    ],
  });
  assert.deepEqual(JSON.parse(colunas.resultado).colunas[1].opcoes, []);
  const muitas = JSON.parse((await comDuasPartes(['colunas', 'T', '201'])).resultado);
  assert.deepEqual([muitas.colunas.length, muitas.truncado], [200, true]);
});

test('sessao: dialeto Oracle e SQL Server; outro banco é recusado', async (contexto) => {
  if (pularSemVerificador(contexto)) return;
  assert.equal(await executarVerificador(['dialeto', 'Oracle']), 'oracle');
  assert.equal(await executarVerificador(['dialeto', 'Microsoft SQL Server']), 'sqlserver');
  await assert.rejects(executarVerificador(['dialeto', 'PostgreSQL']), /Banco n.o suportado/);
});

test('podeExecutar: inclusão ou alteração em Relatórios Formatados, SUP sempre, e falha fechada', async (contexto) => {
  if (pularSemVerificador(contexto)) return;
  const pode = (codUsu, opcoes) => executarVerificador(['pode-executar', String(codUsu)], opcoes);
  assert.equal(await pode(0, { comFalsos: false }), 'true -', 'SUP sem consultar a API');
  assert.equal(await pode(5, { comFalsos: false }), 'false -', 'sem a API do ERP: só o SUP');
  const comSiglas = (siglas) => ({ propriedades: { 'falso.siglas': siglas } });
  assert.equal(await pode(5, comSiglas('C')), 'false 1/1', 'só consulta não basta');
  assert.equal(await pode(5, comSiglas('CE')), 'false 1/1', 'consulta e exclusão não bastam');
  assert.equal(await pode(5, comSiglas('I')), 'true 1/1');
  assert.equal(await pode(5, comSiglas('A')), 'true 1/1');
  assert.equal(
    await pode(5, comSiglas('erro')),
    'false 1/1',
    'erro da API nega e fecha a JapeSession',
  );
  assert.equal(await pode(0, comSiglas('')), 'true 0/0');
});

test('validar-carga: amostras e etiqueta com DTD carregam; DOCTYPE fora da lista, entidade e UTF-16 são recusados', async (contexto) => {
  if (pularSemVerificador(contexto)) return;
  const nomes = readdirSync(PASTA_DAS_AMOSTRAS).filter((nome) => nome.endsWith('.jrxml'));
  const amostras = await validar(nomes.map((nome) => readFileSync(join(PASTA_DAS_AMOSTRAS, nome))));
  nomes.forEach((nome, indice) =>
    assert.deepEqual(amostras[indice], { sucesso: true, valido: true }, nome),
  );
  const raiz = '<jasperReport name="a"/>';
  const recusados = {
    'SYSTEM externo': `<?xml version="1.0"?>\n<!DOCTYPE jasperReport SYSTEM "http://127.0.0.1:1/x.dtd">\n${raiz}`,
    'subconjunto interno': `<?xml version="1.0"?>\n${DOCTYPE_JR} [<!ATTLIST jasperReport a CDATA "x">]>\n${raiz}`,
    'outro system id': `${DOCTYPE_JR.replace('jasperreport.dtd', 'outra.dtd')}>\n${raiz}`,
    'outro public id': `${DOCTYPE_JR.replace('Report Design', 'Outro')}>\n${raiz}`,
    '">" dentro do literal': `<!DOCTYPE jasperReport PUBLIC "-//JasperReports//DTD Report Design//EN" "http://x>y" [<!ATTLIST a b CDATA "c">]>\n${raiz}`,
    'ENTITY fora do DOCTYPE': `<?xml version="1.0"?>\n<!-- <!ENTITY e SYSTEM "file:///C:/Windows/win.ini"> -->\n${raiz}`,
  };
  const utf16 = Buffer.from(
    `\ufeff<?xml version="1.0" encoding="UTF-16"?>\n<!DOCTYPE jasperReport SYSTEM "http://127.0.0.1:1/x">${raiz}`,
    'utf16le',
  );
  const resultados = await validar([...Object.values(recusados), utf16]);
  Object.keys(recusados).forEach((caso, indice) => {
    assert.equal(resultados[indice].valido, false, caso);
    assert.match(resultados[indice].erros[0].mensagem, /DOCTYPE n\u00e3o aceito|ENTITY/, caso);
  });
  assert.match(resultados.at(-1).erros[0].mensagem, /Codifica\u00e7\u00e3o/, 'UTF-16');
});

test('validar-carga: falha do JasperReports sem local no XML vai ao cliente só com código', async (contexto) => {
  if (pularSemVerificador(contexto)) return;
  // Passa no XSD e falha no JRXmlLoader (JRValidationException, sem SAXParseException).
  const grupoInexistente = amostra('modelo_vazio_a4.jrxml').replace(
    '<background>',
    '<variable name="v" class="java.lang.Integer" resetType="Group" resetGroup="grupoQueNaoExiste"/>\n\t<background>',
  );
  const [resultado] = await validar([grupoInexistente]);
  assert.equal(resultado.valido, false);
  assert.match(
    resultado.erros[0].mensagem,
    /^O JasperReports n\u00e3o carregou o arquivo \(c\u00f3digo [0-9a-f]{8}\)\. O detalhe est\u00e1 no server\.log\.$/,
  );
});

test('validar-carga: o parser não busca DTD, entidade nem XSD externos (anti-XXE/SSRF)', async (contexto) => {
  if (pularSemVerificador(contexto)) return;
  const acessos = [];
  const servidor = createServer((pedido, resposta) => {
    acessos.push(pedido.url);
    resposta.end('<!ENTITY x "y">');
  });
  await new Promise((pronto) => servidor.listen(0, '127.0.0.1', pronto));
  const endereco = `http://127.0.0.1:${servidor.address().port}`;
  const blank = amostra('modelo_vazio_a4.jrxml');
  // "carregar" pula a lista branca de propósito: prova a segunda barreira, o resolvedor de entidades do parser.
  const casos = {
    'DTD externa': `<?xml version="1.0"?>\n<!DOCTYPE jasperReport SYSTEM "${endereco}/x.dtd">\n<jasperReport name="a"/>`,
    'entidade externa por http': `${DOCTYPE_JR} [<!ENTITY e SYSTEM "${endereco}/e">]>\n<jasperReport name="a">&e;</jasperReport>`,
    'entidade externa de arquivo': `${DOCTYPE_JR} [<!ENTITY e SYSTEM "file:///C:/Windows/win.ini">]>\n<jasperReport name="a">&e;</jasperReport>`,
    'XSD de outro namespace': blank
      .replace(
        'xsi:schemaLocation="',
        `xmlns:m="urn:mal" xsi:schemaLocation="urn:mal ${endereco}/m.xsd `,
      )
      .replace('<title>', '<m:x/><title>'),
    'XSD do JasperReports trocado': blank.replace(
      /xsi:schemaLocation="[^"]*"/,
      `xsi:schemaLocation="http://jasperreports.sourceforge.net/jasperreports ${endereco}/j.xsd"`,
    ),
  };
  try {
    const resultados = await linhasDe('carregar', [
      ...Object.values(casos).map((conteudo) => arquivo(conteudo, 'jrxml')),
      join(PASTA_DAS_AMOSTRAS, 'modelo_vazio_a4.jrxml'),
      join(PASTA_DAS_AMOSTRAS, 'etiqueta_produto.jrxml'),
    ]);
    Object.keys(casos).forEach((caso, indice) => {
      assert.match(resultados[indice], /^FALHA /, caso);
      assert.doesNotMatch(
        resultados[indice],
        /\[fonts\]|for 16-bit app support/i,
        `${caso}: conteúdo de arquivo local não aparece`,
      );
    });
    assert.deepEqual(
      resultados.slice(-2),
      ['OK', 'OK'],
      'XSD e DTD do próprio jar continuam valendo',
    );
  } finally {
    servidor.close();
  }
  assert.deepEqual(acessos, [], 'nenhum acesso à rede');
});

test('validar-carga: só UTF-8, US-ASCII ou ISO-8859-1 começando com "<" (EBCDIC e ISO-2022-JP escondiam o DOCTYPE)', async (contexto) => {
  if (pularSemVerificador(contexto)) return;
  // Com o DOCTYPE e a entidade visíveis só depois de decodificar, a lista branca lida em Latin-1 não os enxergava.
  const subconjuntoComEntidade = `${DOCTYPE_JR} [<!ENTITY lol "lol">]>\n<jasperReport name="&lol;"/>`;
  const ebcdic = join(PASTA, 'ebcdic.jrxml');
  await executarVerificador([
    'codificar',
    'IBM037',
    arquivo(`<?xml version="1.0" encoding="IBM037"?>\n${subconjuntoComEntidade}`),
    ebcdic,
  ]);
  const esc = '\u001b(B';
  const iso2022 = Buffer.from(
    `<?xml version="1.0" encoding="ISO-2022-JP"?>\n<!DOC${esc}TYPE jasperReport PUBLIC ` +
      `"-//JasperReports//DTD Report Design//EN" "http://jasperreports.sourceforge.net/dtds/jasperreport.dtd" ` +
      `[<!EN${esc}TITY lol "lol">]>\n<jasperReport name="&lol;"/>`,
    'latin1',
  );
  const recusados = {
    EBCDIC: readFileSync(ebcdic),
    'ISO-2022-JP com ESC ( B': iso2022,
    'windows-1252 declarado': `<?xml version="1.0" encoding="windows-1252"?>\n<jasperReport name="a"/>`,
    'espaço antes do "<"': ` <jasperReport name="a"/>`,
    'declaração sem fim': `<?xml version="1.0" encoding="UTF-8"${' '.repeat(300)}`,
  };
  const resultados = await validar(Object.values(recusados));
  Object.keys(recusados).forEach((caso, indice) => {
    assert.equal(resultados[indice].valido, false, caso);
    assert.match(
      resultados[indice].erros[0].mensagem,
      /^Codifica\u00e7\u00e3o n\u00e3o aceita/,
      caso,
    );
  });
  const aceitos = await validar([
    `\ufeff<?xml version="1.0" encoding="UTF-8"?>\n${amostra('modelo_vazio_a4.jrxml').replace(/^<\?xml[^>]*>\s*/, '')}`,
    `<?xml version='1.0' encoding='us-ascii'?>\n<jasperReport xmlns="http://jasperreports.sourceforge.net/jasperreports" name="a"/>`,
  ]);
  aceitos.forEach((resultado, indice) => assert.equal(resultado.valido, true, `aceito ${indice}`));
});

test('validar-carga: billion laughs recusado pela lista branca e, sem ela, pelo limite de expansão do parser', async (contexto) => {
  if (pularSemVerificador(contexto)) return;
  const niveis = ['<!ENTITY l0 "lol">'];
  for (let nivel = 1; nivel <= 6; nivel++) {
    niveis.push(`<!ENTITY l${nivel} "${`&l${nivel - 1};`.repeat(10)}">`);
  }
  const bomba = `<?xml version="1.0"?>\n<!DOCTYPE jasperReport [${niveis.join('')}]>\n<jasperReport name="&l6;"/>`;
  const [validado] = await validar([bomba]);
  assert.match(validado.erros[0].mensagem, /ENTITY/);
  // Segunda barreira: o JSP liga FEATURE_SECURE_PROCESSING. O Xerces do servidor já vem com ele ligado; aqui o
  // parser é trocado por um sem a proteção, e só o limite ligado pelo próprio JSP segura as 10^6 expansões.
  const carregado = await executarVerificador(['carregar', arquivo(bomba, 'jrxml')], {
    propriedades: { 'javax.xml.parsers.SAXParserFactory': 'FabricaXercesSemProtecao' },
  });
  assert.match(carregado, /^FALHA .*entity expansions/i);
});

// ------------------------------------------------------------------------- compilar e preview (card 15)

const PAGINA_A4 =
  'pageWidth="595" pageHeight="842" columnWidth="555" leftMargin="20" rightMargin="20" topMargin="20" bottomMargin="20"';
const SUP = { usuario: 0, cabecalho: 1, metodo: 'POST' };

// JRXML mínimo na ordem do XSD: subDatasets, parâmetros, query, campos e o detail (com a banda).
function relatorio({
  nome = 'teste',
  linguagem = 'java',
  subDatasets = '',
  parametros = '',
  query = '',
  campos = '',
  detalhe = '<band height="20"/>',
}) {
  const consulta = query ? `<queryString><![CDATA[${query}]]></queryString>` : '';
  return `<?xml version="1.0" encoding="UTF-8"?>
<jasperReport xmlns="http://jasperreports.sourceforge.net/jasperreports" name="${nome}" language="${linguagem}" ${PAGINA_A4}>
${subDatasets}${parametros}${consulta}${campos}<detail>${detalhe}</detail></jasperReport>`;
}

const campoDeTexto = (expressao, y = 0, classe = 'java.lang.String') =>
  `<textField><reportElement x="0" y="${y}" width="200" height="20"/><textElement/>` +
  `<textFieldExpression class="${classe}"><![CDATA[${expressao}]]></textFieldExpression></textField>`;

// Corpo de compilar/preview: "<nome>\n<tamanho>\n<bytes>" por arquivo, o principal primeiro.
function corpoDosArquivos(arquivos) {
  const partes = arquivos.flatMap(({ nome, texto }) => {
    const bytes = Buffer.from(texto, 'utf8');
    return [Buffer.from(`${nome}\n${bytes.length}\n`, 'utf8'), bytes];
  });
  return arquivo(Buffer.concat(partes), 'bin');
}

const comBanco = (propriedades = {}) => ({
  propriedades: { 'falso.banco': 'Oracle', ...propriedades },
});

async function executarAcao(acao, arquivos, { parametros = {}, cenario = SUP, banco = {} } = {}) {
  const extras = Object.fromEntries(
    Object.entries(parametros).map(([nome, valor]) => [`p.param.${nome}`, valor]),
  );
  return atenderComBanco(
    { ...cenario, acao, corpo: corpoDosArquivos(arquivos), ...extras },
    comBanco(banco),
  );
}

test('compilar e preview: 403 sem permissão, 503 com o interruptor desligado (sessão sem podeExecutar)', async (contexto) => {
  if (pularSemVerificador(contexto)) return;
  const arquivos = [{ nome: 'a', texto: relatorio({}) }];
  for (const acao of ['compilar', 'preview']) {
    const semPermissao = await executarAcao(acao, arquivos, {
      cenario: { ...SUP, usuario: 5 },
      banco: { 'falso.siglas': 'C' },
    });
    assert.equal(semPermissao.status, 403, acao);
    assert.match(semPermissao.json.erro, /Relatórios Formatados/);
    assert.equal(
      (await atender({ ...LOGADO, acao, metodo: 'GET' })).status,
      405,
      `${acao} exige POST`,
    );
  }
  const desligada = { 'ireportweb.execucao': 'desligada' };
  const sup = await executarAcao('preview', arquivos, { banco: desligada });
  assert.equal(sup.status, 503, 'o interruptor vale até para o SUP');
  assert.match(sup.json.erro, /ireportweb\.execucao=desligada/);
  assert.equal(
    await executarVerificador(['pode-executar', '0'], { propriedades: desligada }),
    'false 0/0',
    'sessão sem podeExecutar, nem para o SUP, e sem consultar a API do ERP',
  );
  const comInclusao = await executarAcao('compilar', arquivos, {
    cenario: { ...SUP, usuario: 5 },
    banco: { 'falso.siglas': 'I' },
  });
  assert.deepEqual(
    comInclusao.json,
    { sucesso: true, erros: [] },
    'inclusão em Relatórios Formatados compila',
  );
});

test('compilar: corpo mal formado (nome com "..", tamanho maior que o corpo, nome repetido) é 400', async (contexto) => {
  if (pularSemVerificador(contexto)) return;
  const texto = relatorio({});
  for (const arquivos of [
    [{ nome: '../fora', texto }],
    [{ nome: 'a/b', texto }],
    [
      { nome: 'A', texto },
      { nome: 'a', texto },
    ],
  ]) {
    const resposta = await executarAcao('compilar', arquivos);
    assert.equal(resposta.status, 400, arquivos.map((a) => a.nome).join(','));
  }
  const curto = await atender(
    { ...SUP, acao: 'compilar', corpo: arquivo('a\n999\n<jasperReport/>') },
    comBanco(),
  );
  assert.equal(curto.status, 400);
});

test('compilar: erro do JDT e do Groovy ligados à expressão com linha e coluna; JRVerifier com a origem', async (contexto) => {
  if (pularSemVerificador(contexto)) return;
  const java = relatorio({
    nome: 'java',
    detalhe: `<band height="40">${campoDeTexto('"a" + "b"')}${campoDeTexto('Thread.sleepx(1) + "x"', 20)}</band>`,
  });
  const groovy = relatorio({
    nome: 'groovy',
    linguagem: 'groovy',
    detalhe: `<band height="20">${campoDeTexto('"a" + (1 +')}</band>`,
  });
  const verificador = relatorio({
    nome: 'campo',
    detalhe: `<band height="20">${campoDeTexto('$F{NAOEXISTE}')}</band>`,
  });
  const { json } = await executarAcao('compilar', [
    { nome: 'java', texto: java },
    { nome: 'groovy', texto: groovy },
    { nome: 'campo', texto: verificador },
  ]);
  assert.equal(json.erros.length, 3, JSON.stringify(json));
  const [doJdt, doGroovy, doVerificador] = json.erros;
  assert.deepEqual(
    [doJdt.arquivo, doJdt.expressao, doJdt.linhaDaExpressao, doJdt.colunaDaExpressao],
    ['java', 'Thread.sleepx(1) + "x"', 1, 8],
    'o JDT repete o erro nos três métodos de avaliação: sai um só, na coluna de sleepx',
  );
  assert.match(doJdt.mensagem, /sleepx\(int\) is undefined/);
  assert.equal(doGroovy.arquivo, 'groovy');
  assert.equal(
    doGroovy.expressao,
    '"a" + (1 +',
    'o Groovy não tem mapa de linhas: vale o id da expressão no código gerado',
  );
  assert.deepEqual([doGroovy.linhaDaExpressao, doGroovy.colunaDaExpressao], [1, 10]);
  assert.match(doGroovy.mensagem, /expecting '\)'/);
  assert.deepEqual(
    [doVerificador.expressao, doVerificador.mensagem],
    ['$F{NAOEXISTE}', 'Field not found : NAOEXISTE'],
  );
  const semErro = await executarAcao('compilar', [{ nome: 'ok', texto: relatorio({}) }]);
  assert.deepEqual(semErro.json, { sucesso: true, erros: [] });
  const invalido = await executarAcao('compilar', [
    { nome: 'uuid', texto: relatorio({ detalhe: '<band height="20" uuid="1"/>' }) },
  ]);
  assert.ok(invalido.json.erros[0].linha > 1, 'erro de carga com a linha do XML');
});

test('preview: DML recusado antes de compilar (Oracle e SQL Server), em sub e em subDataset, sem preparar a query', async (contexto) => {
  if (pularSemVerificador(contexto)) return;
  const comErroDeCompilacao = (query) =>
    relatorio({ query, detalhe: `<band height="20">${campoDeTexto('Thread.sleepx(1)')}</band>` });
  const casos = [
    [
      [{ nome: 'p', texto: comErroDeCompilacao('DELETE FROM TGFCAB') }],
      'Oracle',
      /^p: Somente consultas/,
    ],
    [
      [{ nome: 'p', texto: comErroDeCompilacao('SELECT 1 AS A SET FMTONLY OFF SELECT 2') }],
      'Microsoft SQL Server',
      /"SET" não é aceito/,
    ],
    [
      [
        { nome: 'p', texto: relatorio({ query: 'SELECT 1 FROM DUAL' }) },
        { nome: 'Itens', texto: relatorio({ nome: 'Itens', query: 'SELECT * FROM T FOR UPDATE' }) },
      ],
      'Oracle',
      /^Itens: Somente consultas: "UPDATE"/,
    ],
    [
      [
        {
          nome: 'p',
          texto: relatorio({
            subDatasets:
              '<subDataset name="DS"><queryString><![CDATA[SELECT 1 FROM DUAL; DROP TABLE X]]></queryString></subDataset>',
          }),
        },
      ],
      'Oracle',
      /há ";" no meio/,
    ],
    [
      [
        {
          nome: 'p',
          texto: relatorio({
            parametros: '<parameter name="FILTRO" class="java.lang.String"/>',
            query: 'SELECT * FROM T WHERE $P!{FILTRO}',
          }),
        },
      ],
      'Oracle',
      /"DELETE"/,
      { FILTRO: '1=1 UNION SELECT * FROM T WHERE 0=(DELETE)' },
    ],
  ];
  for (const [arquivos, banco, esperado, parametros] of casos) {
    const resposta = await executarAcao('preview', arquivos, {
      banco: { 'falso.banco': banco },
      parametros,
    });
    assert.equal(resposta.json.sucesso, false, JSON.stringify(resposta.json));
    assert.match(resposta.json.erro, esperado);
    assert.ok(
      !resposta.chamadas.some((chamada) => chamada.startsWith('prepare')),
      `query não preparada: ${resposta.chamadas}`,
    );
  }
});

test('preview: PDF com a conexão em somente leitura, rollback e estado do pool de volta; sub em SUBREPORT_DIR', async (contexto) => {
  if (pularSemVerificador(contexto)) return;
  const principal = relatorio({
    query: 'SELECT NOME FROM T WHERE ID = $P{P_ID}',
    parametros:
      '<parameter name="P_ID" class="java.math.BigDecimal"/><parameter name="SUBREPORT_DIR" class="java.lang.String"/>',
    campos: '<field name="NOME" class="java.lang.String"/>',
    detalhe:
      `<band height="40">${campoDeTexto('$F{NOME}')}<subreport><reportElement key="Sub" x="0" y="20" width="200" height="20"/>` +
      '<connectionExpression><![CDATA[$P{REPORT_CONNECTION}]]></connectionExpression>' +
      '<subreportExpression class="java.lang.String"><![CDATA[$P{SUBREPORT_DIR} + "Sub.jasper"]]></subreportExpression></subreport></band>',
  });
  const sub = relatorio({
    nome: 'Sub',
    query: 'SELECT NOME FROM T',
    campos: '<field name="NOME" class="java.lang.String"/>',
    detalhe: `<band height="20">${campoDeTexto('$F{NOME}')}</band>`,
  });
  const banco = { 'falso.linhas': 2, 'falso.colunas': 'NOME' };
  const pdf = await executarAcao(
    'preview',
    [
      { nome: 'p', texto: principal },
      { nome: 'Sub', texto: sub },
    ],
    { banco, parametros: { P_ID: '12,5' } },
  );
  assert.deepEqual(pdf.json, { pdf: true, paginas: 1, inicio: '%PDF-' }, JSON.stringify(pdf));
  const conexao = pdf.chamadas.filter((chamada) => !chamada.startsWith('prepare'));
  assert.deepEqual(conexao.slice(0, 4), [
    'getAutoCommit',
    'isReadOnly',
    'setAutoCommit(false)',
    'setReadOnly(true)',
  ]);
  assert.deepEqual(conexao.slice(-5), [
    'rollback',
    'setReadOnly(false)',
    'setAutoCommit(true)',
    'close',
    'linhasLidas=6',
  ]);
  const semSub = await executarAcao('preview', [{ nome: 'p', texto: principal }], { banco });
  assert.equal(
    semSub.json.erro,
    'Subrelatório não encontrado: Sub.jasper. Abra o JRXML dele no editor para o preview incluí-lo.',
    'sem a pasta temporária do servidor na mensagem',
  );
  const invalido = await executarAcao('preview', [{ nome: 'p', texto: principal }], {
    banco,
    parametros: { P_ID: 'doze' },
  });
  assert.equal(invalido.json.erro, 'Parâmetro P_ID: valor inválido para java.math.BigDecimal.');
  const vazio = await executarAcao('preview', [{ nome: 'p', texto: principal }], {
    banco: { 'falso.linhas': 0, 'falso.colunas': 'NOME' },
  });
  assert.match(vazio.json.erro, /não gerou páginas/);
});

test('preview: valor digitado com acento chega inteiro mesmo com a URL decodificada em ISO-8859-1 (WildFly do Sankhya)', async (contexto) => {
  if (pularSemVerificador(contexto)) return;
  const principal = relatorio({
    query: "SELECT NOME FROM T WHERE X = '$P!{P_TEXTO}'",
    parametros: '<parameter name="P_TEXTO" class="java.lang.String"/>',
    campos: '<field name="NOME" class="java.lang.String"/>',
    detalhe: `<band height="20">${campoDeTexto('$F{NOME}')}</band>`,
  });
  const resposta = await executarAcao('preview', [{ nome: 'p', texto: principal }], {
    banco: { 'falso.linhas': 1, 'falso.colunas': 'NOME' },
    parametros: { P_TEXTO: 'Integração €' },
  });
  assert.equal(resposta.json.pdf, true, JSON.stringify(resposta.json));
  assert.ok(
    resposta.chamadas.includes("prepareStatement(SELECT NOME FROM T WHERE X = 'Integração €')"),
    resposta.chamadas.join(' | '),
  );
});

test('preview: 10 mil linhas param em 500 (REPORT_MAX_COUNT) e em 50 páginas (governor)', async (contexto) => {
  if (pularSemVerificador(contexto)) return;
  const campos = '<field name="NOME" class="java.lang.String"/>';
  const banco = { 'falso.linhas': 10000, 'falso.colunas': 'NOME' };
  const baixo = relatorio({
    query: 'SELECT NOME FROM T',
    campos,
    detalhe: `<band height="20">${campoDeTexto('$F{NOME}')}</band>`,
  });
  const linhas = await executarAcao('preview', [{ nome: 'p', texto: baixo }], { banco });
  assert.equal(linhas.json.pdf, true, JSON.stringify(linhas.json));
  assert.equal(linhas.chamadas.at(-1), 'linhasLidas=500');
  assert.equal(linhas.json.paginas, Math.ceil(500 / Math.floor(802 / 20)));
  const alto = relatorio({
    query: 'SELECT NOME FROM T',
    campos,
    detalhe: `<band height="700">${campoDeTexto('$F{NOME}')}</band>`,
  });
  const paginas = await executarAcao('preview', [{ nome: 'p', texto: alto }], { banco });
  assert.match(paginas.json.erro, /passou de 50 páginas/);
  const lidas = Number(paginas.chamadas.at(-1).split('=')[1]);
  assert.ok(lidas <= 52, `parou perto da página 50: ${lidas} linhas lidas`);
  assert.ok(paginas.chamadas.includes('rollback'));
});

test('preview: erro de expressão no fill volta ligado à expressão, com a causa; classe anônima tem mensagem própria', async (contexto) => {
  if (pularSemVerificador(contexto)) return;
  const texto = relatorio({
    query: 'SELECT NOME FROM T',
    campos: '<field name="NOME" class="java.lang.String"/>',
    detalhe: `<band height="20">${campoDeTexto('$F{NOME}.substring(5)')}</band>`,
  });
  const { json } = await executarAcao('preview', [{ nome: 'p', texto }], {
    banco: { 'falso.linhas': 1, 'falso.colunas': 'NOME' },
  });
  assert.equal(json.erros.length, 1, JSON.stringify(json));
  assert.equal(json.erros[0].expressao, '$F{NOME}.substring(5)');
  assert.match(
    json.erros[0].mensagem,
    /^Erro ao avaliar a expressão: StringIndexOutOfBoundsException/,
  );
  // Classe anônima compila no JDT, mas o JR 4.0.0 só carrega o avaliador (achado no Sankhya local).
  const anonima = relatorio({
    query: 'SELECT NOME FROM T',
    campos: '<field name="NOME" class="java.lang.String"/>',
    detalhe: `<band height="20">${campoDeTexto('new Object() { public String toString() { return "x"; } }.toString()')}</band>`,
  });
  const comAnonima = await executarAcao('preview', [{ nome: 'p', texto: anonima }], {
    banco: { 'falso.linhas': 1, 'falso.colunas': 'NOME' },
  });
  assert.match(
    comAnonima.json.erro ?? JSON.stringify(comAnonima.json),
    /^Classe anônima ou interna em expressão/,
  );
});

test('preview (sonda): pedido_venda + Itens (Groovy, subrelatórios, logo em PDIR_MODELO) preenchem com o banco falso', async (contexto) => {
  if (pularSemVerificador(contexto)) return;
  const capa = amostra('pedido_venda.jrxml');
  const itens = amostra('Itens.jrxml');
  const campos = new Set(
    [...`${capa}${itens}`.matchAll(/<field name="([^"]+)"/g)].map(([, nome]) => nome),
  );
  const modelos = mkdtempSync(join(tmpdir(), 'irw-modelos-'));
  // PNG 1x1 transparente.
  writeFileSync(
    join(modelos, 'logo.png'),
    Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
      'base64',
    ),
  );
  const resposta = await executarAcao(
    'preview',
    [
      { nome: 'pedido_venda', texto: capa },
      { nome: 'Itens', texto: itens },
      // O pedido espera TOTAL_MATERIAIS do Itens_mat: a cópia do Itens leva a variável com esse nome.
      {
        nome: 'Itens_mat',
        texto: itens
          .replace('name="Itens"', 'name="Itens_mat"')
          .replaceAll('TOTAL_ITENS', 'TOTAL_MATERIAIS'),
      },
    ],
    {
      banco: {
        'falso.linhas': 1,
        'falso.colunas': [...campos].join(','),
        'dir.modelos': `${modelos}${sep}`,
      },
      parametros: { PK_PEDIDO: '1' },
    },
  );
  assert.equal(resposta.json.pdf, true, JSON.stringify(resposta.json));
  assert.ok(resposta.json.paginas >= 1);
});

test('limites: 409 com preview do mesmo usuário, 503 sem vaga, cancelamento no prazo e Thread.stop auditado', async (contexto) => {
  if (pularSemVerificador(contexto)) return;
  const resultado = JSON.parse(await executarVerificador(['limites']));
  assert.deepEqual(
    [resultado.conflito, resultado.semVaga, resultado.depoisDeTerminar],
    [409, 503, 200],
  );
  assert.equal(resultado.prazo.cancelou, true, 'cancelFill chamado no fim do prazo');
  assert.match(resultado.prazo.json.erro, /foi cancelado\.$/);
  assert.ok(
    resultado.prazo.ms < 3000,
    `o sleep(60000) terminou no cancelamento: ${resultado.prazo.ms} ms`,
  );
  assert.equal(resultado.prazo.vagasDepois, 0);
  assert.deepEqual([resultado.parada.vagasDepois, resultado.parada.depois], [0, 200]);
  assert.match(resultado.teimoso.json.erro, /ocupa uma vaga até o reinício/);
  assert.deepEqual(
    [resultado.teimoso.duranteATeimosia, resultado.teimoso.depois],
    [409, 200],
    'a vaga só sai quando a thread termina de verdade',
  );
  const auditoria = resultado.auditoria.join('\n');
  assert.match(auditoria, /Thread\.stop em iReportWeb-preview-9/);
  assert.match(
    auditoria,
    /falha [0-9a-f]{8} depois do cancelamento do preview/,
    'falha da thread depois do stop vai ao log',
  );
  assert.match(
    auditoria,
    /CODUSU=9 preview fim nome=teste 9 duracao=\d+ms resultado=parado-por-Thread\.stop/,
  );
  assert.match(auditoria, /CODUSU=8 preview fim .* resultado=cancelado/);
  assert.match(auditoria, /CODUSU=5 preview fim .* resultado=recusado http=409/);
  assert.match(auditoria, /CODUSU=7 preview fim .* resultado=recusado http=503/);
});

// ------------------------------------------------------------------- revisão de segurança do card 15

const expressaoQueNaoTermina =
  '"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa!".matches("(a+)+b") ? "x" : "y"';

test('revisão 1: preview parado por Thread.stop aborta a conexão (sem rollback nem volta ao pool como está)', async (contexto) => {
  if (pularSemVerificador(contexto)) return;
  const texto = relatorio({
    query: 'SELECT NOME FROM T',
    campos: '<field name="NOME" class="java.lang.String"/>',
    detalhe: `<band height="20">${campoDeTexto(expressaoQueNaoTermina)}</band>`,
  });
  const [json, chamadas, auditoria] = (
    await executarVerificador(
      ['parada-do-preview', arquivo(texto, 'jrxml')],
      comBanco({ 'falso.linhas': 1, 'falso.colunas': 'NOME' }),
    )
  )
    .split('\n')
    .map((linha) => JSON.parse(linha));
  assert.match(json.erro, /foi cancelado\./);
  const conexao = chamadas.filter(
    (chamada) => !chamada.startsWith('prepare') && !chamada.startsWith('linhas'),
  );
  assert.ok(conexao.includes('setReadOnly(true)'), `o fill chegou a rodar: ${conexao}`);
  assert.ok(
    !conexao.includes('abort-falhou'),
    'o interrupt do cancelamento é limpo antes do abort (o ojdbc falharia)',
  );
  const indiceDoAbort = conexao.findIndex((chamada) => chamada.startsWith('abort('));
  assert.ok(indiceDoAbort > 0, `abort na conexão: ${conexao}`);
  assert.equal(conexao.at(-1), 'close', 'a casca é fechada depois do abort');
  assert.ok(
    !conexao.includes('rollback'),
    'sem rollback numa conexão parada no meio de uma chamada',
  );
  assert.match(auditoria.join('\n'), /Thread\.stop em iReportWeb-preview-12/);
  assert.match(auditoria.join('\n'), /conexao do preview parado por Thread\.stop abortada/);
});

test('revisão 2: IS_IGNORE_PAGINATION forçado a false (o governor vale) e REPORT_MAX_COUNT também nos subrelatórios', async (contexto) => {
  if (pularSemVerificador(contexto)) return;
  const campos = '<field name="NOME" class="java.lang.String"/>';
  const semPaginacao = relatorio({
    query: 'SELECT NOME FROM T',
    campos,
    detalhe: `<band height="700">${campoDeTexto('$F{NOME}')}</band>`,
  }).replace('language="java"', 'language="java" isIgnorePagination="true"');
  const paginas = await executarAcao('preview', [{ nome: 'p', texto: semPaginacao }], {
    banco: { 'falso.linhas': 10000, 'falso.colunas': 'NOME' },
  });
  assert.match(paginas.json.erro ?? JSON.stringify(paginas.json), /passou de 50 p\u00e1ginas/);
  // Principal com 1 linha (comentário lido pelo banco falso); o sub, 10 mil.
  const principal = relatorio({
    query: 'SELECT NOME FROM T /*linhas=1*/',
    parametros: '<parameter name="SUBREPORT_DIR" class="java.lang.String"/>',
    campos,
    detalhe:
      '<band height="20"><subreport><reportElement x="0" y="0" width="200" height="20"/>' +
      '<subreportParameter name="REPORT_MAX_COUNT"><subreportParameterExpression><![CDATA[new java.lang.Integer(100000)]]></subreportParameterExpression></subreportParameter>' +
      '<connectionExpression><![CDATA[$P{REPORT_CONNECTION}]]></connectionExpression>' +
      '<subreportExpression class="java.lang.String"><![CDATA[$P{SUBREPORT_DIR} + "Sub.jasper"]]></subreportExpression></subreport></band>',
  });
  const sub = relatorio({
    nome: 'Sub',
    query: 'SELECT NOME FROM T',
    campos,
    detalhe: `<band height="20">${campoDeTexto('$F{NOME}')}</band>`,
  });
  const comSub = await executarAcao(
    'preview',
    [
      { nome: 'p', texto: principal },
      { nome: 'Sub', texto: sub },
    ],
    { banco: { 'falso.linhas': 10000, 'falso.colunas': 'NOME' }, parametros: {} },
  );
  // 1 do principal + 500 do sub, mesmo com o REPORT_MAX_COUNT 100000 do próprio elemento (sem o limite, o sub leria
  // até o governor parar, perto de 2 mil).
  assert.equal(comSub.json.pdf, true, JSON.stringify(comSub.json));
  assert.equal(comSub.chamadas.at(-1), 'linhasLidas=501');
});

test('card 19: REPORT_MAX_COUNT também no datasetRun do gráfico e da jr:table (subDataset de 10 mil linhas lê só o limite)', async (contexto) => {
  if (pularSemVerificador(contexto)) return;
  const campos = '<field name="NOME" class="java.lang.String"/>';
  // Principal com 1 linha; o subDataset do gráfico, 10 mil (o gráfico agrega em memória, sem paginar).
  const principal = relatorio({
    subDatasets: `<subDataset name="DS"><queryString><![CDATA[SELECT NOME FROM T]]></queryString>${campos}</subDataset>`,
    query: 'SELECT NOME FROM T /*linhas=1*/',
    campos,
    detalhe:
      '<band height="150"><pieChart><chart><reportElement x="0" y="0" width="200" height="150"/></chart>' +
      '<pieDataset><dataset><datasetRun subDataset="DS">' +
      '<datasetParameter name="REPORT_MAX_COUNT"><datasetParameterExpression><![CDATA[new java.lang.Integer(100000)]]></datasetParameterExpression></datasetParameter>' +
      '<connectionExpression><![CDATA[$P{REPORT_CONNECTION}]]></connectionExpression></datasetRun></dataset>' +
      '<keyExpression><![CDATA["x"]]></keyExpression><valueExpression><![CDATA[Integer.valueOf(1)]]></valueExpression>' +
      '</pieDataset><piePlot><plot/></piePlot></pieChart></band>',
  });
  const grafico = await executarAcao('preview', [{ nome: 'p', texto: principal }], {
    banco: { 'falso.linhas': 10000, 'falso.colunas': 'NOME' },
  });
  // 1 do principal + 500 do subDataset, mesmo com o REPORT_MAX_COUNT 100000 do próprio datasetRun (sem o limite, 10001).
  assert.equal(grafico.json.pdf, true, JSON.stringify(grafico.json));
  assert.equal(grafico.chamadas.at(-1), 'linhasLidas=501');
  // jr:table: sem o limite, as 10 mil linhas do subDataset passariam das 50 páginas.
  const NS_C = 'http://jasperreports.sourceforge.net/jasperreports/components';
  const comTabela = relatorio({
    subDatasets: `<subDataset name="DS"><queryString><![CDATA[SELECT NOME FROM T]]></queryString>${campos}</subDataset>`,
    query: 'SELECT NOME FROM T /*linhas=1*/',
    campos,
    detalhe:
      `<band height="40"><componentElement><reportElement x="0" y="0" width="200" height="40"/>` +
      `<jr:table xmlns:jr="${NS_C}"><datasetRun subDataset="DS">` +
      '<connectionExpression><![CDATA[$P{REPORT_CONNECTION}]]></connectionExpression></datasetRun>' +
      '<jr:column width="200"><jr:detailCell height="20">' +
      campoDeTexto('$F{NOME}') +
      '</jr:detailCell></jr:column></jr:table></componentElement></band>',
  });
  const tabela = await executarAcao('preview', [{ nome: 'p', texto: comTabela }], {
    banco: { 'falso.linhas': 10000, 'falso.colunas': 'NOME' },
  });
  assert.equal(tabela.json.pdf, true, JSON.stringify(tabela.json));
  assert.equal(tabela.chamadas.at(-1), 'linhasLidas=501');
});

test('revisão 3: $P!{} em branco na checagem é o mesmo do fill (vale o padrão), no SQL Server', async (contexto) => {
  if (pularSemVerificador(contexto)) return;
  const texto = relatorio({
    parametros:
      '<parameter name="F" class="java.lang.String"><defaultValueExpression><![CDATA[" DELETE FROM TGFCAB"]]></defaultValueExpression></parameter>',
    query: 'SELECT 1 $P!{F}',
  });
  const resposta = await executarAcao('preview', [{ nome: 'p', texto }], {
    banco: { 'falso.banco': 'Microsoft SQL Server' },
    parametros: { F: '' },
  });
  assert.match(
    resposta.json.erro ?? JSON.stringify(resposta.json),
    /"DELETE" n\u00e3o \u00e9 aceito/,
  );
  assert.ok(!resposta.chamadas.some((chamada) => chamada.startsWith('prepare')));
  const digitado = await executarAcao('preview', [{ nome: 'p', texto }], {
    banco: { 'falso.banco': 'Microsoft SQL Server' },
    parametros: { F: ' FROM T' },
  });
  assert.ok(
    !/Somente consultas/.test(digitado.json.erro ?? ''),
    'com o valor digitado, vale o digitado e não o padrão',
  );
});

test('revisão 4 e 5: vaga liberada se a thread não sobe; interrupção da requisição e recusas do portão auditadas', async (contexto) => {
  if (pularSemVerificador(contexto)) return;
  const limites = JSON.parse(await executarVerificador(['limites']));
  assert.deepEqual(limites.semThread, { status: 500, vagasDepois: 0, depois: 200 });
  assert.deepEqual(limites.interrompida, { lancou: true, vagasDepois: 0 });
  const auditoria = limites.auditoria.join('\n');
  assert.match(auditoria, /CODUSU=11 preview fim .* resultado=falha ao iniciar a thread/);
  assert.match(auditoria, /CODUSU=13 preview fim .* resultado=requisicao interrompida/);
  const arquivos = [{ nome: 'Rel 1', texto: relatorio({}) }];
  const semPermissao = await executarAcao('compilar', arquivos, {
    cenario: { ...SUP, usuario: 5, 'p.nome': 'Rel 1' },
    banco: { 'falso.siglas': 'C' },
  });
  assert.match(
    semPermissao.auditoria.join('\n'),
    /CODUSU=5 compilar fim nome=Rel 1 duracao=0ms resultado=recusado http=403 sem permissao/,
  );
  const desligado = await executarAcao('preview', arquivos, {
    cenario: { ...SUP, 'p.nome': 'Rel 1' },
    banco: { 'ireportweb.execucao': 'desligada' },
  });
  assert.match(
    desligado.auditoria.join('\n'),
    /CODUSU=0 preview fim nome=Rel 1 .*recusado http=503 interruptor/,
  );
});

test('revisão 6: principal com "(", ")" e ","; subrelatório com nome de dispositivo do Windows recusado', async (contexto) => {
  if (pularSemVerificador(contexto)) return;
  const texto = relatorio({});
  const comParenteses = await executarAcao('compilar', [{ nome: 'Pedido (cópia), v2', texto }]);
  assert.deepEqual(comParenteses.json, { sucesso: true, erros: [] });
  for (const nome of ['CON', 'nul', 'Com1', 'LPT9.x', 'aux']) {
    const resposta = await executarAcao('compilar', [
      { nome: 'p', texto },
      { nome, texto },
    ]);
    assert.equal(resposta.status, 400, nome);
    assert.match(resposta.json.erro, /^Nome de arquivo n\u00e3o aceito: "/, nome);
  }
  const subComParenteses = await executarAcao('compilar', [
    { nome: 'p', texto },
    { nome: 'Itens (1)', texto },
  ]);
  assert.equal(subComParenteses.status, 400, 'o sub vira arquivo: só o conjunto seguro');
  const console = await executarAcao('compilar', [{ nome: 'CONSOLE', texto }]);
  assert.equal(console.status, 200, 'só o nome exato do dispositivo é recusado');
});

test('revisão 7 e 8: PDF inline com nome; mensagem do compilador fora do formato vai só com código', async (contexto) => {
  if (pularSemVerificador(contexto)) return;
  const jsp = readFileSync(CAMINHO_DO_JSP, 'utf8');
  assert.match(
    jsp,
    /response\.setHeader\("Content-Disposition", "inline; filename=\\"preview\.pdf\\""\)/,
  );
  const semFormato = JSON.parse(
    await executarVerificador([
      'erros-de-compilacao',
      arquivo(
        'Errors were encountered when compiling report expressions class file:\nfalha em C:\\wildfly\\tmp\\x.java',
      ),
    ]),
  );
  assert.equal(semFormato.length, 1);
  assert.match(
    semFormato[0].mensagem,
    /^O JasperReports n\u00e3o compilou o arquivo \(c\u00f3digo [0-9a-f]{8}\)/,
  );
  assert.doesNotMatch(semFormato[0].mensagem, /wildfly|x\.java/);
  const closure = JSON.parse(
    await executarVerificador([
      'erros-de-compilacao',
      arquivo(
        "Too many groovy classes were generated.\nPlease make sure that you don't use Groovy features such as closures",
      ),
    ]),
  );
  assert.match(
    closure[0].mensagem,
    /^Too many groovy classes/,
    'a do closure fala só do relatório e vai como está',
  );
});
