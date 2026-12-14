// Editor de expressões (card 14): dataset do contexto, trechos, verificação leve e a sonda (o que o editor insere
// compila em Java e em Groovy; o que a verificação acusa como posterior ao Java 1.5 o JR 4.0.0 recusa de fato).

import './ambiente-dom.mjs';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  MOTIVO_SEM_SONDA,
  sondaDisponivel,
  validarNoJr400,
} from '../ferramentas/validar-jr400.mjs';
import { verificarCompatibilidade } from '../index/app/nucleo/compatibilidade.js';
import {
  PARAMETROS_EMBUTIDOS,
  PARAMETROS_EMBUTIDOS_DO_RELATORIO,
  referenciasInexistentes,
} from '../index/app/nucleo/dados.js';
import {
  PRESETS_DE_IMPRESSAO,
  TRECHOS,
  aplicarTrecho,
  definicoesDoContexto,
  referencia,
  verificarExpressao,
} from '../index/app/nucleo/expressao.js';
import { gravarPropriedade, propriedadePorId } from '../index/app/nucleo/propriedades-def.js';
import { analisarJrxml, codificarJrxml, decodificarJrxml } from '../index/app/nucleo/xml.js';

const PASTA_DOS_CASOS = join(dirname(fileURLToPath(import.meta.url)), 'casos');
const NS = 'http://jasperreports.sourceforge.net/jasperreports';
const QUANTOS_CAMPOS = 40;
const NS_COMPONENTES = 'http://jasperreports.sourceforge.net/jasperreports/components';
const SO_NO_PRINCIPAL = PARAMETROS_EMBUTIDOS_DO_RELATORIO.map(({ nome }) => nome);
const TODOS_OS_EMBUTIDOS = [...PARAMETROS_EMBUTIDOS, ...PARAMETROS_EMBUTIDOS_DO_RELATORIO];
// Constam de versões mais novas do JR (e da lista antiga do fragmento.js), mas não existem no 4.0.0.
const INEXISTENTES_NO_JR_400 = ['FILTER', 'REPORT_CONTEXT'];
// Comentário // sem código depois (com ou sem quebra de linha): o JR apara o texto e gera
// value = (Classe)(<expressão>); numa linha. Com código depois, compila.
const COMENTARIOS_NO_FIM = ['"a" // comentário', '"a" // comentário\n'];
const COMENTARIO_NO_MEIO = '"a" // comentário\n+ "b"';
const AVISO_DO_COMENTARIO =
  'Comentário // no fim da expressão: o JR 4.0.0 fecha a expressão na mesma linha e ela não compila.';
// Referência sozinha com a class de um supertipo do tipo dela: o cast compila.
const SUPERTIPOS = [
  ['$F{DTNEG}', 'java.util.Date'],
  ['$F{VLRNOTA}', 'java.lang.Number'],
  ['$V{REPORT_COUNT}', 'java.lang.Number'],
];

// Argumento e class de cada trecho na sonda: o trecho envolve a referência selecionada.
const USO_DOS_TRECHOS = {
  'Data dd/MM/aaaa': ['$F{DTNEG}', 'java.lang.String'],
  'Data e hora': ['$F{DTNEG}', 'java.lang.String'],
  'Número 1.234,56': ['$F{VLRNOTA}', 'java.lang.String'],
  'Texto sem nulo': ['$F{NOMEPARC}', 'java.lang.String'],
  'Número sem nulo (zero)': ['$F{VLRNOTA}', 'java.math.BigDecimal'],
  'Data de hoje': ['', 'java.util.Date'],
  'Página atual': ['', 'java.lang.String'],
  Subrelatório: ['', 'java.lang.String'],
  'Quando não for nulo': ['$F{NOMEPARC}', null],
};
// Cada uma é acusada em relatório Java e recusada pelo compilador do servidor.
const POSTERIORES_AO_JAVA_15 = [
  ['diamond <>', 'new java.util.ArrayList<>().toString()'],
  ['lambda ->', '((java.util.concurrent.Callable<String>) () -> "x").toString()'],
  [
    'referência de método ::',
    'String.valueOf(((java.util.Comparator<String>) String::compareTo).hashCode())',
  ],
  ['literal binário 0b', 'String.valueOf(0b101)'],
  ['número com _', 'String.valueOf(1_000)'],
];

function relatorio(linguagem, textFields) {
  const campos = Array.from(
    { length: textFields },
    (_, indice) => `<textField>
				<reportElement x="0" y="0" width="200" height="10"/>
				<textElement/>
				<textFieldExpression><![CDATA[""]]></textFieldExpression>
			</textField>`,
  ).join('\n\t\t\t');
  return analisarJrxml(`<?xml version="1.0" encoding="UTF-8"?>
<jasperReport xmlns="${NS}" name="expr" language="${linguagem}" pageWidth="595" pageHeight="842" columnWidth="555" leftMargin="20" rightMargin="20" topMargin="20" bottomMargin="20">
	<parameter name="SUBREPORT_DIR" class="java.lang.String"/>
	<parameter name="P_CODEMP" class="java.math.BigDecimal"/>
	<field name="DTNEG" class="java.sql.Timestamp"/>
	<field name="VLRNOTA" class="java.math.BigDecimal"/>
	<field name="NOMEPARC" class="java.lang.String"/>
	<variable name="TOTAL" class="java.math.BigDecimal" calculation="Sum">
		<variableExpression><![CDATA[$F{VLRNOTA}]]></variableExpression>
	</variable>
	<group name="Parceiro">
		<groupExpression><![CDATA[$F{NOMEPARC}]]></groupExpression>
	</group>
	<detail>
		<band height="20">
			${campos}
		</band>
	</detail>
</jasperReport>`);
}

// Um textField na célula de uma jr:table sobre o subDataset "itens".
function relatorioComTabela(expressao) {
  return analisarJrxml(`<?xml version="1.0" encoding="UTF-8"?>
<jasperReport xmlns="${NS}" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="${NS} http://jasperreports.sourceforge.net/xsd/jasperreport.xsd" name="tabela" pageWidth="595" pageHeight="842" columnWidth="555" leftMargin="20" rightMargin="20" topMargin="20" bottomMargin="20">
	<subDataset name="itens">
		<field name="VALOR" class="java.math.BigDecimal"/>
	</subDataset>
	<title>
		<band height="60">
			<componentElement>
				<reportElement x="0" y="0" width="200" height="40"/>
				<c:table xmlns:c="${NS_COMPONENTES}" xsi:schemaLocation="${NS_COMPONENTES} http://jasperreports.sourceforge.net/xsd/components.xsd">
					<datasetRun subDataset="itens">
						<dataSourceExpression><![CDATA[new net.sf.jasperreports.engine.JREmptyDataSource()]]></dataSourceExpression>
					</datasetRun>
					<c:column width="200">
						<c:detailCell height="20">
							<textField>
								<reportElement x="0" y="0" width="200" height="20"/>
								<textElement/>
								<textFieldExpression class="java.lang.String"><![CDATA[${expressao}]]></textFieldExpression>
							</textField>
						</c:detailCell>
					</c:column>
				</c:table>
			</componentElement>
		</band>
	</title>
</jasperReport>`);
}

const juntarReferencias = (tipo, lista) =>
  `"" + ${lista.map(({ nome }) => referencia(tipo, nome)).join(' + "" + ')}`;

function abrirCaso(nome) {
  return analisarJrxml(decodificarJrxml(readFileSync(join(PASTA_DOS_CASOS, nome))));
}

const nomes = (lista) => lista.map(({ nome }) => nome);

test('dataset do contexto: principal com as embutidas, subDataset da jr:table e célula de crosstab desconhecida', () => {
  const doc = relatorio('java', 1);
  const principal = definicoesDoContexto(doc.getElementsByTagName('textField')[0]);
  assert.equal(principal.nome, 'dataset principal');
  assert.deepEqual(nomes(principal.campos), ['DTNEG', 'VLRNOTA', 'NOMEPARC']);
  assert.deepEqual(principal.campos[1], {
    nome: 'VLRNOTA',
    classe: 'java.math.BigDecimal',
    embutida: false,
  });
  assert.deepEqual(nomes(principal.parametros), [
    'SUBREPORT_DIR',
    'P_CODEMP',
    ...nomes(TODOS_OS_EMBUTIDOS),
  ]);
  assert.equal(TODOS_OS_EMBUTIDOS.length, 17);
  assert.deepEqual(SO_NO_PRINCIPAL, ['REPORT_VIRTUALIZER', 'IS_IGNORE_PAGINATION']);
  assert.deepEqual(nomes(principal.variaveis), [
    'TOTAL',
    'PAGE_NUMBER',
    'REPORT_COUNT',
    'PAGE_COUNT',
    'COLUMN_NUMBER',
    'COLUMN_COUNT',
    'Parceiro_COUNT',
  ]);

  const tabela = abrirCaso('regra-class-ausente-tabela.jrxml');
  const [fora, naCelula] = Array.from(tabela.getElementsByTagName('textField'));
  assert.equal(definicoesDoContexto(fora).nome, 'dataset principal');
  const doSub = definicoesDoContexto(naCelula);
  assert.equal(doSub.nome, 'subDataset itens');
  assert.deepEqual(doSub.campos, [
    { nome: 'VALOR', classe: 'java.math.BigDecimal', embutida: false },
  ]);
  assert.deepEqual(nomes(doSub.variaveis), ['REPORT_COUNT']);
  assert.deepEqual(nomes(doSub.parametros), nomes(PARAMETROS_EMBUTIDOS));

  // O reportElement do crosstab vale no contexto de fora; nas células, $V e $P são do próprio crosstab (dados.js).
  const comCrosstab = analisarJrxml(
    `<jasperReport xmlns="${NS}" name="r"><summary><band height="50"><crosstab><reportElement x="0" y="0" width="10" height="10"/><crosstabCell><cellContents><textField><reportElement x="0" y="0" width="10" height="10"/></textField></cellContents></crosstabCell></crosstab></band></summary></jasperReport>`,
  );
  const [doCrosstab, daCelula] = Array.from(comCrosstab.getElementsByTagName('reportElement'));
  assert.equal(definicoesDoContexto(doCrosstab).nome, 'dataset principal');
  assert.equal(definicoesDoContexto(daCelula), null);
});

test('editor e regra referencia-inexistente usam o mesmo "definido no contexto" (dados.js), também na definição', () => {
  const doc = analisarJrxml(
    `<jasperReport xmlns="${NS}" name="r"><subDataset name="itens"><field name="VALOR" class="java.math.BigDecimal"/><variable name="SOMA" class="java.math.BigDecimal" calculation="Sum"><variableExpression><![CDATA[$F{VALOR}]]></variableExpression></variable></subDataset><parameter name="P1"/><variable name="X" class="java.lang.String"><variableExpression><![CDATA[$P!{P1} + $P!{AUSENTE} + $F{VALOR}]]></variableExpression></variable></jasperReport>`,
  );
  const [soma, x] = Array.from(doc.getElementsByTagName('variable'));
  const noSub = definicoesDoContexto(soma);
  assert.equal(noSub.nome, 'subDataset itens');
  assert.deepEqual(
    verificarExpressao('$F{VALOR} + $V{SOMA}', { java: true, definicoes: noSub }),
    [],
  );
  const referenciaDe = (mensagem) => mensagem.match(/^\$[^ :]+/)[0];
  const doEditor = verificarExpressao(x.textContent, {
    java: true,
    definicoes: definicoesDoContexto(x),
  });
  const daRegra = referenciasInexistentes(doc).map(({ mensagem }) => mensagem);
  assert.deepEqual(doEditor.map(referenciaDe), ['$P!{AUSENTE}', '$F{VALOR}']);
  assert.deepEqual(daRegra.map(referenciaDe), doEditor.map(referenciaDe));
});

test('trecho envolve o selecionado com o cursor no fim; sem seleção, o cursor fica no lugar do argumento', () => {
  const nulo = TRECHOS.find(({ rotulo }) => rotulo === 'Texto sem nulo');
  assert.deepEqual(aplicarTrecho(nulo, '$F{A}'), {
    texto: '($F{A} == null ? "" : $F{A}.toString())',
    cursor: '($F{A} == null ? "" : $F{A}.toString())'.length,
  });
  assert.deepEqual(aplicarTrecho(nulo, ''), {
    texto: '( == null ? "" : .toString())',
    cursor: 1,
  });
  const hoje = TRECHOS.find(({ rotulo }) => rotulo === 'Data de hoje');
  assert.deepEqual(aplicarTrecho(hoje, 'apagado'), {
    texto: 'new java.util.Date()',
    cursor: 20,
  });
  assert.equal(referencia('F', 'NUNOTA'), '$F{NUNOTA}');
});

test('verificação leve: delimitadores, referências, Java 1.5 só em Java, e class da referência sozinha', () => {
  const definicoes = definicoesDoContexto(
    relatorio('java', 1).getElementsByTagName('textField')[0],
  );
  const verificar = (texto, opcoes = {}) =>
    verificarExpressao(texto, { java: true, definicoes, ...opcoes });

  assert.deepEqual(verificar('"(" + $F{NOMEPARC} /* ) */ + \'}\' // ]\n+ ""'), []);
  for (const comentario of COMENTARIOS_NO_FIM)
    assert.deepEqual(verificar(comentario), [AVISO_DO_COMENTARIO]);
  assert.deepEqual(verificar(COMENTARIO_NO_MEIO), []);
  assert.deepEqual(verificar('"// dentro da string"'), []);
  assert.deepEqual(verificar('"""a\n(b""" + \'\'\'c\'\'\'', { java: false }), []);
  assert.deepEqual(verificar('"""a', { java: false }), ['Aspas """ sem fechamento.']);
  assert.deepEqual(verificar('($F{NOMEPARC}'), ['"(" sem ")".']);
  assert.deepEqual(verificar('$F{NOMEPARC})'), ['")" sem "(" correspondente.']);
  assert.deepEqual(verificar('foo(a[1)]'), ['")" sem "(" correspondente.']);
  assert.deepEqual(verificar('"abc'), ['Aspas " sem fechamento.']);
  assert.deepEqual(verificar('"a\\"'), ['Aspas " sem fechamento.']);
  assert.deepEqual(verificar("'a"), ["Aspas ' sem fechamento."]);
  assert.deepEqual(verificar('1 /* x'), ['Comentário /* sem fechamento.']);

  assert.deepEqual(verificar('$F{X} + $P{Y} + $F{X} + $V{REPORT_COUNT} + $P{REPORT_LOCALE}'), [
    '$F{X} não existe no dataset principal.',
    '$P{Y} não existe no dataset principal.',
  ]);
  // O JR troca a referência mesmo dentro de aspas.
  assert.deepEqual(verificar('"$F{X}"'), ['$F{X} não existe no dataset principal.']);
  assert.deepEqual(verificarExpressao('$F{X}', { java: true, definicoes: null }), []);

  for (const [nome, expressao] of POSTERIORES_AO_JAVA_15) {
    assert.deepEqual(verificar(expressao), [
      `Usa ${nome}, que o compilador do servidor (Java 1.5) recusa.`,
    ]);
    assert.deepEqual(verificar(expressao, { java: false }), []);
  }
  assert.deepEqual(verificar('"a -> b <> c :: 0b1 1_0" /* () -> x */'), []);
  assert.deepEqual(verificar('$F{VLRNOTA_1} + "x_1"'), [
    '$F{VLRNOTA_1} não existe no dataset principal.',
  ]);

  assert.deepEqual(verificar(' $F{VLRNOTA} ', { classe: 'java.lang.String' }), [
    '$F{VLRNOTA} é java.math.BigDecimal, mas a class escolhida é java.lang.String.',
  ]);
  assert.deepEqual(verificar('$F{VLRNOTA}', { classe: 'java.math.BigDecimal' }), []);
  assert.deepEqual(verificar('$F{VLRNOTA}.abs()', { classe: 'java.lang.String' }), []);
  for (const [expressao, classe] of SUPERTIPOS)
    assert.deepEqual(verificar(expressao, { classe }), []);
  assert.deepEqual(verificar('$F{NOMEPARC}', { classe: 'java.lang.Object' }), []);
  assert.deepEqual(verificar('$F{DTNEG}', { classe: 'java.lang.Number' }), [
    '$F{DTNEG} é java.sql.Timestamp, mas a class escolhida é java.lang.Number.',
  ]);
});

test('as construções acusadas pelo editor são as mesmas da regra java-posterior-ao-1.5 do card 3', () => {
  const doc = relatorio('java', POSTERIORES_AO_JAVA_15.length);
  Array.from(doc.getElementsByTagName('textFieldExpression')).forEach((no, indice) => {
    no.textContent = POSTERIORES_AO_JAVA_15[indice][1];
  });
  const ocorrencias = verificarCompatibilidade(doc).filter(
    ({ regra }) => regra === 'java-posterior-ao-1.5',
  );
  assert.equal(ocorrencias.length, POSTERIORES_AO_JAVA_15.length);
});

// Grava como o editor (ui/expressao.js): expressão e class pelas propriedades do painel.
function gravarComoOEditor(textField, expressao, classe) {
  gravarPropriedade(textField, propriedadePorId(textField, 'textFieldExpression'), expressao);
  const daClasse = propriedadePorId(textField, 'textFieldExpression@class');
  gravarPropriedade(textField, daClasse, classe);
}

function gravarImprimirQuando(textField, expressao) {
  const propriedade = propriedadePorId(textField, 'reportElement/printWhenExpression');
  gravarPropriedade(textField, propriedade, expressao);
}

// Todos os trechos, presets e referências (declaradas e embutidas) num relatório, sem aviso da verificação leve.
function relatorioComTudoQueOEditorInsere(linguagem) {
  const doc = relatorio(linguagem, QUANTOS_CAMPOS);
  const textFields = Array.from(doc.getElementsByTagName('textField'));
  const definicoes = definicoesDoContexto(textFields[0]);
  const usados = [];
  const proximo = () => {
    const textField = textFields[usados.length];
    usados.push(textField);
    return textField;
  };
  const conferir = (expressao, classe) =>
    assert.deepEqual(
      verificarExpressao(expressao, { java: linguagem === 'java', definicoes, classe }),
      [],
      expressao,
    );
  for (const trecho of TRECHOS) {
    const [selecionado, classe] = USO_DOS_TRECHOS[trecho.rotulo];
    const { texto } = aplicarTrecho(trecho, selecionado);
    conferir(texto, classe);
    gravarComoOEditor(proximo(), texto, classe);
  }
  for (const preset of PRESETS_DE_IMPRESSAO) {
    const [selecionado] = USO_DOS_TRECHOS[preset.rotulo] ?? [''];
    const { texto } = aplicarTrecho(preset, selecionado);
    conferir(texto, null);
    gravarImprimirQuando(proximo(), texto);
  }
  for (const [tipo, chave] of [
    ['P', 'parametros'],
    ['F', 'campos'],
    ['V', 'variaveis'],
  ]) {
    const texto = definicoes[chave].map(({ nome }) => referencia(tipo, nome)).join(' + "" + ');
    conferir(`"" + ${texto}`, 'java.lang.String');
    gravarComoOEditor(proximo(), `"" + ${texto}`, 'java.lang.String');
  }
  for (const [expressao, classe] of SUPERTIPOS) {
    conferir(expressao, classe);
    gravarComoOEditor(proximo(), expressao, classe);
  }
  conferir(COMENTARIO_NO_MEIO, 'java.lang.String');
  gravarComoOEditor(proximo(), COMENTARIO_NO_MEIO, 'java.lang.String');
  // Referência sozinha com a class do tipo dela.
  for (const { nome, classe } of definicoes.campos) {
    conferir(referencia('F', nome), classe);
    gravarComoOEditor(proximo(), referencia('F', nome), classe);
  }
  assert.ok(usados.length <= QUANTOS_CAMPOS);
  return doc;
}

test('sonda JR 4.0.0: o que o editor insere compila em Java e em Groovy; o acusado como Java > 1.5 é recusado', (contexto) => {
  if (!sondaDisponivel()) {
    contexto.skip(MOTIVO_SEM_SONDA);
    return;
  }
  const pasta = mkdtempSync(join(tmpdir(), 'irw-expressao-'));
  const gravar = (nome, doc) => {
    const caminho = join(pasta, nome);
    writeFileSync(caminho, codificarJrxml(doc));
    return caminho;
  };
  const aceitos = ['java', 'groovy'].map((linguagem) =>
    gravar(`tudo-${linguagem}.jrxml`, relatorioComTudoQueOEditorInsere(linguagem)),
  );
  const recusados = POSTERIORES_AO_JAVA_15.map(([, expressao], indice) => {
    const doc = relatorio('java', 1);
    gravarComoOEditor(doc.getElementsByTagName('textField')[0], expressao, 'java.lang.String');
    return gravar(`posterior-${indice}.jrxml`, doc);
  });
  const resultados = validarNoJr400([...aceitos, ...recusados]);
  assert.deepEqual(
    resultados.filter(({ caminho, ok }) => aceitos.includes(caminho) && !ok),
    [],
  );
  for (const resultado of resultados.filter(({ caminho }) => recusados.includes(caminho))) {
    assert.equal(resultado.ok, false, `${basename(resultado.caminho)} é recusado pelo JR 4.0.0`);
    assert.equal(resultado.etapa, 'compile', resultado.mensagem);
    assert.match(resultado.mensagem, /source level/);
  }
});

test('sonda JR 4.0.0: parâmetros embutidos por dataset e comentário // na última linha', (contexto) => {
  if (!sondaDisponivel()) {
    contexto.skip(MOTIVO_SEM_SONDA);
    return;
  }
  const pasta = mkdtempSync(join(tmpdir(), 'irw-embutidos-'));
  const gravar = (nome, doc) => {
    const caminho = join(pasta, nome);
    writeFileSync(caminho, codificarJrxml(doc));
    return caminho;
  };
  const naCelula = (doc) => doc.getElementsByTagName('textField')[0];
  // Os embutidos que o editor lista no subDataset, todos numa expressão da célula.
  const doSub = definicoesDoContexto(naCelula(relatorioComTabela('""'))).parametros;
  const aceitos = [gravar('sub-todos.jrxml', relatorioComTabela(juntarReferencias('P', doSub)))];
  const recusados = [
    ...SO_NO_PRINCIPAL.map((nome) =>
      gravar(`sub-${nome}.jrxml`, relatorioComTabela(`"" + $P{${nome}}`)),
    ),
    ...INEXISTENTES_NO_JR_400.map((nome) => {
      const doc = relatorio('java', 1);
      gravarComoOEditor(naCelula(doc), `"" + $P{${nome}}`, 'java.lang.String');
      return gravar(`principal-${nome}.jrxml`, doc);
    }),
    ...['java', 'groovy'].flatMap((linguagem) =>
      COMENTARIOS_NO_FIM.map((comentario, indice) => {
        const doc = relatorio(linguagem, 1);
        gravarComoOEditor(naCelula(doc), comentario, 'java.lang.String');
        return gravar(`comentario-${linguagem}-${indice}.jrxml`, doc);
      }),
    ),
  ];
  const resultados = validarNoJr400([...aceitos, ...recusados]);
  assert.deepEqual(
    resultados.filter(({ caminho, ok }) => aceitos.includes(caminho) && !ok),
    [],
  );
  for (const resultado of resultados.filter(({ caminho }) => recusados.includes(caminho))) {
    assert.equal(resultado.ok, false, `${basename(resultado.caminho)} é recusado pelo JR 4.0.0`);
    assert.equal(resultado.etapa, 'compile', resultado.mensagem);
    assert.match(resultado.mensagem, /Parameter not found|Syntax error|unexpected token/);
  }
});
