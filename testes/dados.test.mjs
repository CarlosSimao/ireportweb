// Cadastro de dados (card 13): regras de nome, criar, renomear com as referências, usos, excluir, editores do painel
// e a sonda JR 4.0.0 com pedido_venda (namespace, Groovy) e etiqueta_produto (DTD).
import './ambiente-dom.mjs';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { verificarCompatibilidade } from '../index/app/nucleo/compatibilidade.js';
import {
  criarDefinicao,
  criarEstiloCondicional,
  excluirDefinicao,
  nomeSugerido,
  referenciasInexistentes,
  renomearDefinicao,
  usosDaDefinicao,
  validarClasse,
  validarNome,
} from '../index/app/nucleo/dados.js';
import { filho, filhos } from '../index/app/nucleo/dom.js';
import { campoDeTexto, inserir } from '../index/app/nucleo/fabrica.js';
import {
  opcoesDoDocumento,
  propriedadesDe,
  validarValor,
} from '../index/app/nucleo/propriedades-def.js';
import { secoes } from '../index/app/nucleo/relatorio.js';
import {
  analisarJrxml,
  codificarJrxml,
  decodificarJrxml,
  serializarJrxml,
} from '../index/app/nucleo/xml.js';
import {
  MOTIVO_SEM_SONDA,
  sondaDisponivel,
  validarNoJr400,
} from '../ferramentas/validar-jr400.mjs';

const PASTA_DAS_AMOSTRAS = join(dirname(fileURLToPath(import.meta.url)), 'amostras');
const NS = 'http://jasperreports.sourceforge.net/jasperreports';
const DOCTYPE =
  '<!DOCTYPE jasperReport PUBLIC "//JasperReports//DTD Report Design//EN" "http://jasperreports.sourceforge.net/dtds/jasperreport.dtd">';

function relatorio(corpo, { dtd = false } = {}) {
  const abertura = dtd
    ? `${DOCTYPE}\n<jasperReport name="r">`
    : `<jasperReport xmlns="${NS}" name="r">`;
  return analisarJrxml(
    `<?xml version="1.0" encoding="UTF-8"?>\n${abertura}\n${corpo}\n</jasperReport>`,
  );
}

function abrirAmostra(nome) {
  return analisarJrxml(decodificarJrxml(readFileSync(join(PASTA_DAS_AMOSTRAS, nome))));
}

function definicao(dono, tipo, nome) {
  return filhos(dono, tipo).find((no) => no.getAttribute('name') === nome);
}

function contagemPorRegra(doc) {
  const contagem = {};
  for (const { regra } of verificarCompatibilidade(doc))
    contagem[regra] = (contagem[regra] ?? 0) + 1;
  return contagem;
}

const COM_SUBDATASET = `<style name="Base"/>
<subDataset name="DS">
	<parameter name="FILTRO" class="java.lang.String"/>
	<field name="VALOR" class="java.math.BigDecimal"/>
	<group name="GD"/>
</subDataset>
<parameter name="P_INI" class="java.sql.Timestamp"/>
<field name="VALOR" class="java.math.BigDecimal"/>
<group name="G"/>`;

test('nome: identificador Java, sem duplicata no dataset e sem colidir com os embutidos (regras do card 3)', () => {
  const doc = relatorio(`${COM_SUBDATASET}\n<scriptlet name="S" class="x.Y"/>`);
  const raiz = doc.documentElement;
  const ds = filho(raiz, 'subDataset');
  const recusa = (dono, tipo, nome) => validarNome(dono, tipo, nome);
  assert.match(recusa(raiz, 'field', ''), /Informe/);
  for (const invalido of ['1A', 'A B', 'A-B', 'A.B']) {
    assert.match(recusa(raiz, 'field', invalido), /identificador Java/, invalido);
  }
  assert.equal(recusa(raiz, 'field', 'Ação_$1'), null);
  // Duplicata só no mesmo dataset e no mesmo tipo.
  assert.match(recusa(raiz, 'field', 'VALOR'), /Já existe campo/);
  assert.match(recusa(ds, 'field', 'VALOR'), /Já existe campo/);
  assert.equal(recusa(ds, 'field', 'OUTRO'), null);
  assert.equal(recusa(raiz, 'variable', 'VALOR'), null);
  // Parâmetros embutidos: todos os datasets; REPORT_VIRTUALIZER e IS_IGNORE_PAGINATION só o relatório; scriptlet.
  assert.match(recusa(raiz, 'parameter', 'REPORT_CONNECTION'), /embutido/);
  assert.match(recusa(ds, 'parameter', 'REPORT_CONNECTION'), /embutido/);
  assert.match(recusa(raiz, 'parameter', 'REPORT_VIRTUALIZER'), /embutido/);
  assert.equal(recusa(ds, 'parameter', 'REPORT_VIRTUALIZER'), null);
  assert.match(recusa(raiz, 'parameter', 'S_SCRIPTLET'), /embutido/);
  // Variáveis embutidas e a de contagem de cada grupo.
  assert.match(recusa(raiz, 'variable', 'PAGE_NUMBER'), /embutida/);
  assert.equal(recusa(ds, 'variable', 'PAGE_NUMBER'), null);
  assert.match(recusa(ds, 'variable', 'REPORT_COUNT'), /embutida/);
  assert.match(recusa(raiz, 'variable', 'G_COUNT'), /contagem do grupo G/);
  assert.match(recusa(ds, 'variable', 'GD_COUNT'), /contagem do grupo GD/);
  assert.match(recusa(raiz, 'group', 'PAGE'), /PAGE_COUNT/);
  assert.match(recusa(raiz, 'group', 'G'), /Já existe grupo/);
  // Estilo: nome livre, mas sem espaço nas pontas e único no relatório.
  assert.equal(recusa(raiz, 'style', 'Cabeçalho da coluna'), null);
  assert.match(recusa(raiz, 'style', ' Base'), /espaço/);
  assert.match(recusa(raiz, 'style', 'Base'), /Já existe estilo/);
  // O nome atual da própria definição não conta como duplicado.
  assert.equal(validarNome(raiz, 'field', 'VALOR', definicao(raiz, 'field', 'VALOR')), null);
  assert.equal(nomeSugerido(raiz, 'parameter'), 'parametro1');
  assert.equal(validarClasse('java.math.BigDecimal'), null);
  assert.equal(validarClasse('byte[]'), null);
  assert.match(validarClasse('java.math.'), /classe Java/);
});

for (const amostra of ['pedido_venda.jrxml', 'etiqueta_produto.jrxml']) {
  test(`criar cada definição no ${amostra}: namespace, ordem do esquema, recuo e nenhuma regra nova`, () => {
    const doc = abrirAmostra(amostra);
    const raiz = doc.documentElement;
    const antes = contagemPorRegra(doc);
    const estilo = criarDefinicao(raiz, 'style', 'novoEstilo');
    criarEstiloCondicional(estilo);
    criarDefinicao(raiz, 'parameter', 'P_PARC', {
      classe: 'java.math.BigDecimal',
      descricao: 'Parceiro',
      tabela: 'TGFPAR',
    });
    criarDefinicao(raiz, 'parameter', 'PK_NUNOTA2', {
      classe: 'java.math.BigDecimal',
      pedir: false,
    });
    criarDefinicao(raiz, 'field', 'NOVO_CAMPO', { classe: 'java.sql.Timestamp' });
    criarDefinicao(raiz, 'variable', 'NOVA_VAR', { classe: 'java.math.BigDecimal' });
    const grupo = criarDefinicao(raiz, 'group', 'NOVO_GRUPO');
    assert.deepEqual(contagemPorRegra(doc), antes);
    const texto = serializarJrxml(doc, '\n');
    assert.doesNotMatch(texto, /xmlns=""/);
    const ordem = filhos(raiz).map((no) => no.localName);
    const ultima = (nome) => ordem.lastIndexOf(nome);
    assert.ok(ultima('style') < ordem.indexOf('parameter'));
    assert.ok(ultima('parameter') < ordem.indexOf('field'));
    assert.ok(ultima('field') < ultima('variable'));
    assert.ok(ultima('group') < ordem.indexOf('background') || !ordem.includes('background'));
    // Grupo novo com cabeçalho e rodapé, cada um com uma banda (splitType só com namespace).
    const bandas = filhos(grupo).map((secao) => filho(secao, 'band'));
    assert.deepEqual(
      filhos(grupo).map((secao) => secao.localName),
      ['groupHeader', 'groupFooter'],
    );
    assert.ok(bandas.every((banda) => banda.getAttribute('height') === '50'));
    const dtd = amostra.startsWith('etiqueta');
    assert.ok(bandas.every((banda) => banda.hasAttribute('splitType') === !dtd));
    assert.match(
      texto,
      /\n\t<parameter name="P_PARC" class="java.math.BigDecimal">\n\t\t<property name="nomeTabela" value="TGFPAR"\/>\n\t\t<parameterDescription><!\[CDATA\[Parceiro\]\]><\/parameterDescription>\n\t<\/parameter>\n/,
    );
    assert.match(
      texto,
      /\n\t<parameter name="PK_NUNOTA2" class="java.math.BigDecimal" isForPrompting="false"\/>\n/,
    );
    assert.match(
      texto,
      /\n\t\t<conditionalStyle>\n\t\t\t<conditionExpression><!\[CDATA\[Boolean.TRUE\]\]><\/conditionExpression>\n\t\t\t<style\/>\n\t\t<\/conditionalStyle>\n/,
    );
    assert.throws(() => criarDefinicao(raiz, 'field', 'NOVO_CAMPO'), /Já existe campo/);
  });
}

const REFERENCIAS = `<style name="Base"/>
<style name="Filho" style="Base"/>
<subDataset name="DS">
	<parameter name="FILTRO" class="java.lang.String"/>
	<field name="X" class="java.lang.String"/>
	<queryString><![CDATA[select x from t where a = $P{FILTRO}]]></queryString>
	<variable name="V" class="java.lang.Integer" calculation="Count"><variableExpression><![CDATA[$F{X}]]></variableExpression></variable>
</subDataset>
<parameter name="P" class="java.lang.String"/>
<queryString><![CDATA[select x from t where a = $P{P} and b in ($P!{P}) and c = '$P{P}' -- $P{P}]]></queryString>
<field name="X" class="java.lang.String"/>
<field name="XY" class="java.lang.String"/>
<sortField name="X"/>
<sortField name="TOTAL" type="Variable"/>
<variable name="TOTAL" class="java.lang.Integer" resetType="Group" resetGroup="G" calculation="Count">
	<variableExpression><![CDATA[$F{X}]]></variableExpression>
</variable>
<group name="G">
	<groupExpression><![CDATA[$F{X}]]></groupExpression>
	<groupFooter><band height="40">
		<textField evaluationTime="Group" evaluationGroup="G">
			<reportElement style="Filho" x="0" y="0" width="100" height="20" printWhenGroupChanges="G">
				<printWhenExpression><![CDATA[$V{G_COUNT} > 1]]></printWhenExpression>
			</reportElement>
			<textFieldExpression><![CDATA["$F{X}" + $F{X} + $F{XY} /* $F{X} */ + $P{P} // $F{X}
+ '$F{X}' + $V{TOTAL} + $R{X}]]></textFieldExpression>
		</textField>
		<staticText>
			<reportElement x="0" y="20" width="100" height="20"/>
			<text><![CDATA[$F{X}]]></text>
		</staticText>
	</band></groupFooter>
</group>
<detail><band height="40">
	<subreport>
		<reportElement x="300" y="0" width="100" height="20"/>
		<returnValue subreportVariable="TOTAL" toVariable="TOTAL"/>
		<subreportExpression><![CDATA["x.jasper"]]></subreportExpression>
	</subreport>
	<componentElement>
		<reportElement x="0" y="0" width="200" height="40"/>
		<jr:list xmlns:jr="http://jasperreports.sourceforge.net/jasperreports/components" printOrder="Vertical">
			<datasetRun subDataset="DS">
				<datasetParameter name="FILTRO"><datasetParameterExpression><![CDATA[$F{X} + $P{P}]]></datasetParameterExpression></datasetParameter>
			</datasetRun>
			<jr:listContents height="20">
				<textField>
					<reportElement x="0" y="0" width="100" height="20"/>
					<textFieldExpression><![CDATA[$F{X} + $P{FILTRO}]]></textFieldExpression>
				</textField>
			</jr:listContents>
		</jr:list>
	</componentElement>
</band></detail>`;

function expressaoDoGrupo(doc) {
  return doc.getElementsByTagName('textFieldExpression')[0].textContent;
}

// O JR 4.0.0 lê $P/$F/$V{} em qualquer ponto da expressão, inclusive em literal e comentário (sonda): tudo conta.
test('usos: expressões (com literais e comentários) e atributos do dataset da definição; texto fixo não', () => {
  const raiz = relatorio(REFERENCIAS).documentElement;
  const ds = filho(raiz, 'subDataset');
  // X: variável, grupo, as 5 do textField (literais e comentários inclusive), datasetRun e sortField. $F{XY} e
  // $R{X} não contam.
  assert.equal(usosDaDefinicao(definicao(raiz, 'field', 'X')), 9);
  assert.equal(usosDaDefinicao(definicao(raiz, 'field', 'XY')), 1);
  // P: a query conta tudo ($P, $P! e até dentro do literal SQL e do comentário), o textField e o datasetRun.
  assert.equal(usosDaDefinicao(definicao(raiz, 'parameter', 'P')), 6);
  assert.equal(usosDaDefinicao(definicao(raiz, 'group', 'G')), 4);
  // TOTAL: textField, sortField e o returnValue do subreport (o subreportVariable é do outro relatório).
  assert.equal(usosDaDefinicao(definicao(raiz, 'variable', 'TOTAL')), 3);
  assert.equal(usosDaDefinicao(definicao(raiz, 'style', 'Base')), 1);
  assert.equal(usosDaDefinicao(definicao(raiz, 'style', 'Filho')), 1);
  // No subDataset: a query, a variável, a lista e o datasetParameter que passa o valor.
  assert.equal(usosDaDefinicao(definicao(ds, 'field', 'X')), 2);
  assert.equal(usosDaDefinicao(definicao(ds, 'parameter', 'FILTRO')), 3);
});

test('renomear campo, parâmetro, variável, grupo e estilo troca só as referências do dataset', () => {
  const doc = relatorio(REFERENCIAS);
  const raiz = doc.documentElement;
  const ds = filho(raiz, 'subDataset');
  assert.equal(renomearDefinicao(definicao(raiz, 'field', 'X'), 'CODIGO'), 9);
  assert.equal(
    expressaoDoGrupo(doc),
    '"$F{CODIGO}" + $F{CODIGO} + $F{XY} /* $F{CODIGO} */ + $P{P} // $F{CODIGO}\n+ \'$F{CODIGO}\' + $V{TOTAL} + $R{X}',
  );
  assert.equal(doc.getElementsByTagName('groupExpression')[0].textContent, '$F{CODIGO}');
  assert.equal(filho(raiz, 'sortField').getAttribute('name'), 'CODIGO');
  assert.equal(
    doc.getElementsByTagName('datasetParameterExpression')[0].textContent,
    '$F{CODIGO} + $P{P}',
  );
  // O campo X do subDataset e o texto fixo não mudam.
  assert.equal(doc.getElementsByTagName('variableExpression')[0].textContent, '$F{X}');
  assert.equal(
    doc.getElementsByTagName('textFieldExpression')[1].textContent,
    '$F{X} + $P{FILTRO}',
  );
  assert.equal(doc.getElementsByTagName('text')[0].textContent, '$F{X}');

  renomearDefinicao(definicao(raiz, 'parameter', 'P'), 'P_NOVO');
  assert.equal(
    filho(raiz, 'queryString').textContent,
    "select x from t where a = $P{P_NOVO} and b in ($P!{P_NOVO}) and c = '$P{P_NOVO}' -- $P{P_NOVO}",
  );
  renomearDefinicao(definicao(raiz, 'group', 'G'), 'PEDIDO');
  const caixa = doc.getElementsByTagName('reportElement')[0];
  assert.equal(caixa.getAttribute('printWhenGroupChanges'), 'PEDIDO');
  assert.equal(doc.getElementsByTagName('textField')[0].getAttribute('evaluationGroup'), 'PEDIDO');
  assert.equal(definicao(raiz, 'variable', 'TOTAL').getAttribute('resetGroup'), 'PEDIDO');
  assert.equal(filho(caixa, 'printWhenExpression').textContent, '$V{PEDIDO_COUNT} > 1');
  renomearDefinicao(definicao(raiz, 'variable', 'TOTAL'), 'SOMA');
  assert.match(expressaoDoGrupo(doc), /\$V\{SOMA\} \+ \$R\{X\}$/);
  assert.equal(filhos(raiz, 'sortField')[1].getAttribute('name'), 'SOMA');
  const retorno = doc.getElementsByTagName('returnValue')[0];
  assert.deepEqual(
    [retorno.getAttribute('toVariable'), retorno.getAttribute('subreportVariable')],
    ['SOMA', 'TOTAL'],
  );
  renomearDefinicao(definicao(raiz, 'style', 'Base'), 'Estilo base');
  assert.equal(definicao(raiz, 'style', 'Filho').getAttribute('style'), 'Estilo base');
  renomearDefinicao(definicao(raiz, 'style', 'Filho'), 'Destaque');
  assert.equal(caixa.getAttribute('style'), 'Destaque');

  // No subDataset: query, variável, lista e o datasetParameter.
  renomearDefinicao(definicao(ds, 'parameter', 'FILTRO'), 'BUSCA');
  renomearDefinicao(definicao(ds, 'field', 'X'), 'NOME');
  assert.equal(filho(ds, 'queryString').textContent, 'select x from t where a = $P{BUSCA}');
  assert.equal(doc.getElementsByTagName('variableExpression')[0].textContent, '$F{NOME}');
  assert.equal(
    doc.getElementsByTagName('textFieldExpression')[1].textContent,
    '$F{NOME} + $P{BUSCA}',
  );
  assert.equal(doc.getElementsByTagName('datasetParameter')[0].getAttribute('name'), 'BUSCA');
  // CDATA continua CDATA.
  assert.match(serializarJrxml(doc, '\n'), /<groupExpression><!\[CDATA\[\$F\{CODIGO\}\]\]>/);
});

test('renomear sem atualizar os usos e recusa de nome inválido', () => {
  const doc = relatorio(REFERENCIAS);
  const raiz = doc.documentElement;
  const campo = definicao(raiz, 'field', 'X');
  assert.equal(renomearDefinicao(campo, 'Y', { atualizarUsos: false }), 0);
  assert.equal(doc.getElementsByTagName('groupExpression')[0].textContent, '$F{X}');
  assert.throws(() => renomearDefinicao(campo, 'XY'), /Já existe campo/);
  assert.throws(
    () => renomearDefinicao(definicao(raiz, 'variable', 'TOTAL'), 'G_COUNT'),
    /contagem/,
  );
  assert.equal(campo.getAttribute('name'), 'Y');
});

test('excluir tira a definição e o recuo; grupo leva as bandas', () => {
  const doc = relatorio(REFERENCIAS);
  const raiz = doc.documentElement;
  const antes = serializarJrxml(doc, '\n');
  excluirDefinicao(definicao(raiz, 'field', 'XY'));
  assert.equal(
    serializarJrxml(doc, '\n'),
    antes.replace('\n<field name="XY" class="java.lang.String"/>', ''),
  );
  excluirDefinicao(definicao(raiz, 'group', 'G'));
  assert.equal(doc.getElementsByTagName('groupFooter').length, 0);
  assert.ok(secoes(doc).every(({ grupo }) => !grupo));
});

test('painel: editores próprios de cada definição pelo esquema do documento (xsd × dtd)', () => {
  const corpo = `${COM_SUBDATASET}
<variable name="TOTAL" class="java.lang.Integer"/>
<group name="G2"/>`;
  for (const dtd of [false, true]) {
    const doc = relatorio(corpo, { dtd });
    const raiz = doc.documentElement;
    const ids = (no) => propriedadesDe(no).map(({ id }) => id);
    const parametro = ids(definicao(raiz, 'parameter', 'P_INI'));
    for (const id of [
      '@class',
      '@isForPrompting',
      'parameterDescription',
      'defaultValueExpression',
    ]) {
      assert.ok(parametro.includes(id), id);
    }
    assert.ok(ids(definicao(raiz, 'field', 'VALOR')).includes('fieldDescription'));
    const variavel = propriedadesDe(definicao(raiz, 'variable', 'TOTAL'));
    const porId = (lista, id) => lista.find((propriedade) => propriedade.id === id);
    assert.equal(porId(variavel, '@resetGroup').tipo, 'grupo');
    assert.equal(porId(variavel, '@calculation').tipo, 'enumeracao');
    assert.equal(porId(variavel, 'variableExpression').tipo, 'expressao');
    assert.equal(porId(variavel, '@class').tipo, 'classe');
    const grupo = ids(definicao(raiz, 'group', 'G'));
    assert.ok(grupo.includes('groupExpression') && grupo.includes('@minHeightToStartNewPage'));
    // footerPosition e keepTogether não existem no vocabulário da DTD.
    assert.equal(grupo.includes('@footerPosition'), !dtd);
    assert.ok(Object.values({ parametro, grupo }).every((lista) => !lista.includes('@name')));
    const estilo = definicao(raiz, 'style', 'Base');
    const condicional = criarEstiloCondicional(estilo);
    const doCondicional = propriedadesDe(condicional);
    assert.equal(doCondicional[0].id, 'conditionExpression');
    assert.ok(porId(doCondicional, 'style@forecolor'));
    assert.ok(!porId(doCondicional, 'style@name') && !porId(doCondicional, 'style@isDefault'));
    assert.equal(porId(propriedadesDe(estilo), '@style').tipo, 'estilo');
    assert.deepEqual(validarValor(porId(variavel, '@class'), 'java.lang'), { valor: 'java.lang' });
    assert.ok(validarValor(porId(variavel, '@class'), 'java..lang').erro);
  }
  // Grupos oferecidos: os do dataset do nó.
  const doc = relatorio(corpo);
  const ds = filho(doc.documentElement, 'subDataset');
  assert.deepEqual(opcoesDoDocumento(filho(ds, 'field'), 'grupo'), ['GD']);
  assert.deepEqual(opcoesDoDocumento(doc.documentElement, 'grupo'), ['G', 'G2']);
  assert.deepEqual(opcoesDoDocumento(filho(ds, 'field'), 'estilo'), ['Base']);
});

// Edita como o usuário faria: cria um de cada, renomeia o que tem uso, exclui o que não tem e solta campo de
// texto das origens novas. Prova também as recusas: os nomes que o cadastro recusa o JR 4.0.0 recusa também.
function editarAmostra(amostra) {
  const doc = abrirAmostra(amostra);
  const raiz = doc.documentElement;
  const banda = secoes(doc).find(({ altura }) => altura >= 40).no;
  const estilo = criarDefinicao(raiz, 'style', 'Zebra');
  const condicional = criarEstiloCondicional(estilo);
  filho(condicional, 'style').setAttribute('backcolor', '#EEEEEE');
  const origens = [
    criarDefinicao(raiz, 'parameter', 'P_CODPARC', {
      classe: 'java.math.BigDecimal',
      descricao: 'Parceiro',
      tabela: 'TGFPAR',
    }),
    criarDefinicao(raiz, 'field', 'DTNEG2', { classe: 'java.sql.Timestamp' }),
    criarDefinicao(raiz, 'variable', 'CONTA', { classe: 'java.lang.Integer' }),
  ];
  criarDefinicao(raiz, 'group', 'GRUPO_NOVO');
  for (const origem of origens) inserir(banda, campoDeTexto(origem), { x: 0, y: 0 });
  const renomear = {
    'pedido_venda.jrxml': [
      ['field', 'SITUACAO', 'STATUS_PEDIDO'],
      ['parameter', 'PK_PEDIDO', 'PK_NUMPEDIDO'],
      ['variable', 'TOTAL_PEDIDO', 'TOTAL_DO_PEDIDO'],
      ['group', 'PEDIDO', 'GRUPO_PEDIDO'],
      ['style', 'estilo_situacao', 'Situação'],
    ],
    'etiqueta_produto.jrxml': [
      ['field', 'PRECO', 'PRECO_NORMAL'],
      ['parameter', 'P_LOTE', 'P_NUMERO_LOTE'],
      ['field', 'DESCRICAO', 'DESCRICAO_PRODUTO'],
    ],
  }[amostra];
  for (const [tipo, antigo, novo] of renomear) {
    const no = definicao(raiz, tipo, antigo);
    assert.ok(usosDaDefinicao(no) > 0, `${amostra}: ${antigo} sem uso`);
    renomearDefinicao(no, novo);
  }
  const semUso = filhos(raiz, 'field').find((no) => !usosDaDefinicao(no));
  excluirDefinicao(semUso);
  return doc;
}

// Recusas que o cadastro faz e que o JR 4.0.0 também faz (o nome passaria no XML).
const RECUSAS = [
  ['parametro-embutido', '<parameter name="REPORT_CONNECTION" class="java.sql.Connection"/>'],
  ['variavel-do-grupo', '<variable name="G_COUNT" class="java.lang.Integer"/>\n<group name="G"/>'],
  ['campo-duplicado', '<field name="A"/>\n<field name="A"/>'],
];

test('sonda JR 4.0.0: pedido_venda (Groovy) e etiqueta_produto (DTD) editados pelo cadastro carregam e compilam; recusas confirmadas', (contexto) => {
  if (!sondaDisponivel()) {
    contexto.skip(MOTIVO_SEM_SONDA);
    return;
  }
  const pasta = mkdtempSync(join(tmpdir(), 'irw-dados-'));
  try {
    const caminhos = ['pedido_venda.jrxml', 'etiqueta_produto.jrxml'].map((amostra) => {
      const caminho = join(pasta, amostra);
      const doc = editarAmostra(amostra);
      assert.deepEqual(
        verificarCompatibilidade(doc).filter(({ severidade }) => severidade === 'erro'),
        [],
        amostra,
      );
      writeFileSync(caminho, codificarJrxml(doc));
      return caminho;
    });
    const recusas = RECUSAS.map(([nome, corpo]) => {
      const caminho = join(pasta, `${nome}.jrxml`);
      writeFileSync(
        caminho,
        codificarJrxml(relatorio(`${corpo}\n<detail><band height="20"/></detail>`)),
      );
      return caminho;
    });
    const resultados = validarNoJr400([...caminhos, ...recusas]);
    assert.deepEqual(
      resultados.slice(0, 2).filter(({ ok }) => !ok),
      [],
    );
    assert.deepEqual(
      resultados.slice(2).map(({ ok, mensagem }) => !ok && /Duplicate declaration/.test(mensagem)),
      [true, true, true],
      JSON.stringify(resultados.slice(2)),
    );
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
});

// Crosstab alimentado pelo subDataset DS e jr:table do mesmo DS. O JR confere bucket, medida, incrementWhen e o
// resetGroup do <dataset> no DS; reportElement e parâmetros do crosstab, no relatório; nas células, $V e $P são do
// crosstab (provado na sonda).
const COM_CROSSTAB = `<subDataset name="DS">
	<field name="FDS" class="java.lang.String"/>
	<group name="GD"><groupExpression><![CDATA[$F{FDS}]]></groupExpression></group>
</subDataset>
<field name="FM" class="java.lang.String"/>
<group name="GM"><groupExpression><![CDATA[$F{FM}]]></groupExpression></group>
<summary><band height="130">
	<crosstab>
		<reportElement x="0" y="0" width="200" height="60"><printWhenExpression><![CDATA[$F{FM} != null]]></printWhenExpression></reportElement>
		<crosstabParameter name="X"><parameterValueExpression><![CDATA[$F{FM}]]></parameterValueExpression></crosstabParameter>
		<crosstabDataset><dataset resetType="Group" resetGroup="GD">
			<incrementWhenExpression><![CDATA[new Boolean($F{FDS} != null)]]></incrementWhenExpression>
			<datasetRun subDataset="DS"><dataSourceExpression><![CDATA[new net.sf.jasperreports.engine.JREmptyDataSource()]]></dataSourceExpression></datasetRun>
		</dataset></crosstabDataset>
		<rowGroup name="L" width="50"><bucket><bucketExpression class="java.lang.String"><![CDATA[$F{FDS}]]></bucketExpression></bucket><crosstabRowHeader><cellContents/></crosstabRowHeader></rowGroup>
		<columnGroup name="C" height="20"><bucket><bucketExpression class="java.lang.String"><![CDATA["c"]]></bucketExpression></bucket><crosstabColumnHeader><cellContents/></crosstabColumnHeader></columnGroup>
		<measure name="M" class="java.lang.Integer" calculation="Count"><measureExpression><![CDATA[$F{FDS}]]></measureExpression></measure>
		<crosstabCell width="50" height="20"><cellContents><textField><reportElement x="0" y="0" width="50" height="20"/><textFieldExpression class="java.lang.String"><![CDATA[String.valueOf($V{M}) + $P{X}]]></textFieldExpression></textField></cellContents></crosstabCell>
	</crosstab>
	<componentElement>
		<reportElement x="0" y="70" width="200" height="60"/>
		<c:table xmlns:c="http://jasperreports.sourceforge.net/jasperreports/components">
			<datasetRun subDataset="DS"><dataSourceExpression><![CDATA[new net.sf.jasperreports.engine.JREmptyDataSource()]]></dataSourceExpression></datasetRun>
			<c:column width="200">
				<c:groupHeader groupName="GD"><c:cell height="20"/></c:groupHeader>
				<c:detailCell height="20"><textField><reportElement x="0" y="0" width="200" height="20"/><textFieldExpression class="java.lang.String"><![CDATA[$F{FDS}]]></textFieldExpression></textField></c:detailCell>
			</c:column>
		</c:table>
	</componentElement>
</band></summary>`;

test('escopo do crosstab e da jr:table: dataset do datasetRun, contexto de fora e células do crosstab', () => {
  const doc = relatorio(COM_CROSSTAB);
  const raiz = doc.documentElement;
  const ds = filho(raiz, 'subDataset');
  // FM: printWhen do reportElement e o parâmetro do crosstab (contexto de fora).
  assert.equal(usosDaDefinicao(definicao(raiz, 'field', 'FM')), 3);
  // FDS: incrementWhen, bucket, medida e a célula da tabela.
  assert.equal(usosDaDefinicao(definicao(ds, 'field', 'FDS')), 5);
  // GD: resetGroup do <dataset> do crosstab e groupName da tabela.
  assert.equal(usosDaDefinicao(definicao(ds, 'group', 'GD')), 2);
  assert.equal(usosDaDefinicao(definicao(raiz, 'group', 'GM')), 0);
  renomearDefinicao(definicao(ds, 'group', 'GD'), 'GRUPO_DS');
  renomearDefinicao(definicao(ds, 'field', 'FDS'), 'CAMPO_DS');
  renomearDefinicao(definicao(raiz, 'field', 'FM'), 'CAMPO');
  const texto = serializarJrxml(doc, '\n');
  assert.ok(!/\b(FDS|FM|GD)\b/.test(texto.replace(/<field name="CAMPO"[^>]*>/, '')), texto);
  // Na célula do crosstab, $P{X} é o parâmetro do crosstab: fica.
  assert.match(texto, /String\.valueOf\(\$V\{M\}\) \+ \$P\{X\}/);
  assert.deepEqual(referenciasInexistentes(doc), []);
});

// Uma ocorrência por tipo de referência sem definição; cada caso é recusado pelo JR 4.0.0 (sonda abaixo).
const TEXTO = (expressao) =>
  `<textField><reportElement x="0" y="0" width="100" height="20"/><textFieldExpression class="java.lang.String"><![CDATA[${expressao}]]></textFieldExpression></textField>`;
const banda = (conteudo) => `<detail><band height="20">${conteudo}</band></detail>`;
const RECUSAS_POR_REFERENCIA = {
  'parametro-no-literal': banda(TEXTO('"$P{NAOEXISTE}"')),
  'campo-no-comentario': banda(TEXTO('"a" // $F{NAOEXISTE}')),
  'variavel-na-gstring': banda(TEXTO('"x ${1} $V{NAOEXISTE}"')),
  'parametro-na-query': `<queryString><![CDATA[select 1 from dual where $P!{NAOEXISTE} = 1]]></queryString>${banda('')}`,
  'reset-group': `<variable name="V" class="java.lang.Integer" resetType="Group" resetGroup="NAOEXISTE" calculation="Count"><variableExpression><![CDATA[1]]></variableExpression></variable>${banda('')}`,
  'increment-group': `<variable name="V" class="java.lang.Integer" incrementType="Group" incrementGroup="NAOEXISTE" calculation="Count"><variableExpression><![CDATA[1]]></variableExpression></variable>${banda('')}`,
  'evaluation-group': banda(
    TEXTO('""').replace(
      '<textField>',
      '<textField evaluationTime="Group" evaluationGroup="NAOEXISTE">',
    ),
  ),
  'print-when-group-changes': banda(
    TEXTO('""').replace('height="20"/>', 'height="20" printWhenGroupChanges="NAOEXISTE"/>'),
  ),
  'group-name': COM_CROSSTAB.replace('groupName="GD"', 'groupName="NAOEXISTE"'),
  'reset-group-do-dataset': COM_CROSSTAB.replace('resetGroup="GD"', 'resetGroup="GM"'),
  'to-variable': banda(
    `<subreport><reportElement x="0" y="0" width="100" height="20"/><returnValue subreportVariable="X" toVariable="NAOEXISTE"/><subreportExpression class="java.lang.String"><![CDATA["x.jasper"]]></subreportExpression></subreport>`,
  ),
  'sort-field': `<field name="A"/><sortField name="NAOEXISTE"/>${banda('')}`,
  'sort-field-variavel': `<sortField name="NAOEXISTE" type="Variable"/>${banda('')}`,
  'dataset-parameter': COM_CROSSTAB.replace(
    '<datasetRun subDataset="DS"><dataSourceExpression>',
    '<datasetRun subDataset="DS"><datasetParameter name="NAOEXISTE"><datasetParameterExpression><![CDATA[null]]></datasetParameterExpression></datasetParameter><dataSourceExpression>',
  ),
  'campo-do-relatorio-no-bucket': COM_CROSSTAB.replace(
    '<![CDATA[$F{FDS}]]></bucketExpression>',
    '<![CDATA[$F{FM}]]></bucketExpression>',
  ),
};
// O style inexistente passa no load e no compile e cai no fill ("Could not resolve style(s)").
const ESTILO_INEXISTENTE = banda(
  '<staticText><reportElement style="NAOEXISTE" x="0" y="0" width="100" height="20"/><text><![CDATA[a]]></text></staticText>',
);

test('regra referência a definição inexistente: uma ocorrência por caso; nada nas amostras, nos casos e nos embutidos', () => {
  for (const [nome, corpo] of Object.entries({
    ...RECUSAS_POR_REFERENCIA,
    estilo: ESTILO_INEXISTENTE,
  })) {
    const ocorrencias = verificarCompatibilidade(relatorio(corpo)).filter(
      ({ regra }) => regra === 'referencia-inexistente',
    );
    assert.equal(
      ocorrencias.length,
      1,
      `${nome}: ${JSON.stringify(ocorrencias.map((o) => o.mensagem))}`,
    );
    assert.equal(ocorrencias[0].severidade, 'erro');
  }
  // Embutidos, grupo só quando o tipo pede grupo, estilo de <template> e célula do crosstab: nada.
  const validos = relatorio(`<template><![CDATA["estilos.jrtx"]]></template>
<scriptlet name="S" class="x.Y"/>
<group name="G"/>
<sortField name="REPORT_COUNT" type="Variable"/>
<variable name="V" class="java.lang.Integer" resetType="Report" resetGroup="NAOEXISTE" incrementGroup="NAOEXISTE"/>
<detail><band height="20">${TEXTO('$P{REPORT_CONNECTION} + $P{REPORT_VIRTUALIZER} + $P{S_SCRIPTLET} + $V{PAGE_NUMBER} + $V{G_COUNT} + $R{chave}')}
<staticText><reportElement style="doTemplate" x="0" y="0" width="10" height="10"/><text><![CDATA[$F{NAOEXISTE}]]></text></staticText>
</band></detail>`);
  assert.deepEqual(referenciasInexistentes(validos), []);
  // No subDataset, PAGE_NUMBER e REPORT_VIRTUALIZER não são embutidos.
  const noSubDataset = relatorio(
    COM_CROSSTAB.replace(
      '$F{FDS}]]></measureExpression>',
      '$V{PAGE_NUMBER}]]></measureExpression>',
    ),
  );
  assert.equal(referenciasInexistentes(noSubDataset).length, 1);
  for (const pasta of [PASTA_DAS_AMOSTRAS, join(PASTA_DAS_AMOSTRAS, '..', 'casos')]) {
    for (const nome of readdirSync(pasta).filter((arquivo) => arquivo.endsWith('.jrxml'))) {
      const doc = analisarJrxml(decodificarJrxml(readFileSync(join(pasta, nome))));
      assert.deepEqual(referenciasInexistentes(doc), [], nome);
    }
  }
});

test('estilo pai: sem o próprio estilo nem os que herdam dele', () => {
  const doc = relatorio(`<style name="A"/>
<style name="B" style="A"/>
<style name="C" style="B"/>
<style name="D"/>
<style name="E" style="E"/>`);
  const estilo = (nome) => definicao(doc.documentElement, 'style', nome);
  assert.deepEqual(opcoesDoDocumento(estilo('A'), 'estilo'), ['D', 'E']);
  assert.deepEqual(opcoesDoDocumento(estilo('C'), 'estilo'), ['A', 'B', 'D', 'E']);
  assert.deepEqual(opcoesDoDocumento(estilo('E'), 'estilo'), ['A', 'B', 'C', 'D']);
  // Num elemento, todos.
  assert.equal(opcoesDoDocumento(doc.documentElement, 'estilo').length, 5);
});

test('sonda JR 4.0.0: referências em literal e comentário renomeadas compilam; crosstab e tabela renomeados compilam; cada referência sem definição é recusada', (contexto) => {
  if (!sondaDisponivel()) {
    contexto.skip(MOTIVO_SEM_SONDA);
    return;
  }
  const pasta = mkdtempSync(join(tmpdir(), 'irw-referencias-'));
  const gravar = (nome, doc) => {
    const caminho = join(pasta, `${nome}.jrxml`);
    writeFileSync(caminho, codificarJrxml(doc));
    return caminho;
  };
  try {
    const literais = relatorio(
      `<field name="X" class="java.lang.String"/>\n${banda(TEXTO('"$F{X}" + $F{X} // $F{X}\n+ ""'))}`,
    );
    const semTrocar = analisarJrxml(serializarJrxml(literais));
    renomearDefinicao(definicao(literais.documentElement, 'field', 'X'), 'Y');
    renomearDefinicao(definicao(semTrocar.documentElement, 'field', 'X'), 'Y', {
      atualizarUsos: false,
    });
    // Uma ocorrência por referência que sobrou: a do literal, a do código e a do comentário.
    assert.equal(referenciasInexistentes(semTrocar).length, 3);
    const crosstab = relatorio(COM_CROSSTAB);
    const ds = filho(crosstab.documentElement, 'subDataset');
    renomearDefinicao(definicao(ds, 'group', 'GD'), 'GRUPO_DS');
    renomearDefinicao(definicao(ds, 'field', 'FDS'), 'CAMPO_DS');
    renomearDefinicao(definicao(crosstab.documentElement, 'field', 'FM'), 'CAMPO');
    const amostra = abrirAmostra('vendas_crosstab.jrxml');
    const codvendedor = definicao(amostra.documentElement, 'field', 'CODVENDEDOR');
    assert.ok(usosDaDefinicao(codvendedor) > 0);
    renomearDefinicao(codvendedor, 'COD_VENDEDOR');
    const aceitos = [
      gravar('literais', literais),
      gravar('crosstab', crosstab),
      gravar('amostra-crosstab', amostra),
    ];
    const recusas = Object.entries(RECUSAS_POR_REFERENCIA).map(([nome, corpo]) =>
      gravar(nome, relatorio(corpo)),
    );
    const resultados = validarNoJr400([...aceitos, gravar('sem-trocar', semTrocar), ...recusas]);
    assert.deepEqual(
      resultados.slice(0, aceitos.length).filter(({ ok }) => !ok),
      [],
    );
    const recusados = resultados.slice(aceitos.length);
    assert.deepEqual(
      recusados.filter(({ ok }) => ok).map(({ caminho }) => caminho),
      [],
    );
    // O style inexistente só cai no preenchimento.
    const [estilo] = validarNoJr400([gravar('estilo', relatorio(ESTILO_INEXISTENTE))], {
      pastaDeModelos: pasta,
    });
    assert.deepEqual([estilo.ok, estilo.etapa], [false, 'fill']);
    assert.match(estilo.mensagem, /Could not resolve style/);
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
});
