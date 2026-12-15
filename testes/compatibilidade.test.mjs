import './ambiente-dom.mjs';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  MOTIVO_SEM_SONDA,
  sondaDisponivel,
  validarNoJr400,
} from '../ferramentas/validar-jr400.mjs';
import { filho } from '../index/app/nucleo/dom.js';
import {
  conversoesParaJr400,
  regras,
  verificarCompatibilidade,
} from '../index/app/nucleo/compatibilidade.js';
import {
  analisarJrxml,
  codificarJrxml,
  decodificarJrxml,
  serializarJrxml,
} from '../index/app/nucleo/xml.js';

const PASTA_DOS_TESTES = dirname(fileURLToPath(import.meta.url));
const PASTA_DAS_AMOSTRAS = join(PASTA_DOS_TESTES, 'amostras');
const PASTA_DOS_CASOS = join(PASTA_DOS_TESTES, 'casos');
const AMOSTRAS = readdirSync(PASTA_DAS_AMOSTRAS).filter((nome) => nome.endsWith('.jrxml'));

// Caso → quantidade de conversões. Depois de convertido, o caso não tem ocorrência de regra nenhuma.
const CASOS_DE_CONVERSAO = {
  'conversao-uuid.jrxml': 2,
  'conversao-textAdjust.jrxml': 3,
  'conversao-paragraph.jrxml': 2,
  'conversao-patternExpression.jrxml': 1,
  'conversao-kind.jrxml': 1,
  'conversao-tamanho-fracionado.jrxml': 2,
};
// Caso → ocorrências esperadas por regra, e nenhuma outra.
const CASOS_DE_REGRA = {
  'regra-esquema.jrxml': { esquema: 2 },
  'regra-jr-map.jrxml': { esquema: 1 },
  'regra-numero-invalido.jrxml': { 'numero-invalido': 1 },
  'regra-fora-da-banda.jrxml': { 'elemento-fora-da-banda': 1 },
  'regra-banda-alta.jrxml': { 'banda-maior-que-a-pagina': 1 },
  'regra-banda-alta-grupo.jrxml': { 'banda-maior-que-a-pagina': 1 },
  'regra-banda-alta-pageheader-immediate.jrxml': { 'banda-maior-que-a-pagina': 1 },
  'regra-banda-alta-immediate.jrxml': {},
  'regra-banda-alta-grupo-immediate.jrxml': {},
  // Sozinhos, title e groupHeader Immediate passam; juntos, a soma do grupo conta o title pela altura cheia.
  'regra-banda-alta-titulo-e-grupo-immediate.jrxml': { 'banda-maior-que-a-pagina': 2 },
  'regra-largura-colunas.jrxml': { 'colunas-maiores-que-a-pagina': 1 },
  'regra-largura-colunas-padrao.jrxml': { 'colunas-maiores-que-a-pagina': 1 },
  'regra-variavel-embutida.jrxml': { 'variavel-embutida': 1 },
  'regra-variavel-de-grupo.jrxml': { 'variavel-embutida': 1 },
  'regra-variavel-de-grupo-subdataset.jrxml': { 'variavel-embutida': 1 },
  'regra-nome-duplicado.jrxml': { 'nome-duplicado': 1 },
  'regra-java-15.jrxml': { 'java-posterior-ao-1.5': 3 },
  'regra-class-ausente.jrxml': { 'class-ausente-java': 2 },
  'regra-class-ausente-tabela.jrxml': { 'class-ausente-java': 1 },
  'regra-class-ausente-groovy.jrxml': { 'class-ausente': 1 },
  'base-tabela.jrxml': {},
  'regra-y-negativo.jrxml': { 'y-negativo': 1 },
  'regra-imagem-local.jrxml': { 'imagem-com-caminho-local': 1 },
  'regra-subreport.jrxml': { 'subreport-fora-da-convencao': 2 },
  'regra-fonte.jrxml': { 'fonte-fora-do-servidor': 1 },
  'regra-comentario.jrxml': { 'comentario-ou-linha-em-branco': 2 },
};
const SEVERIDADE = Object.fromEntries(regras.map(({ id, severidade }) => [id, severidade]));
const CASOS_DE_ERRO = Object.keys(CASOS_DE_REGRA).filter((caso) =>
  Object.keys(CASOS_DE_REGRA[caso]).some((regra) => SEVERIDADE[regra] === 'erro'),
);
// Casos sem erro que o JR 4.0.0 precisa aceitar: provam que a regra não acusa falso erro.
const CASOS_QUE_O_JR_ACEITA = [
  'regra-banda-alta-immediate.jrxml',
  'regra-banda-alta-grupo-immediate.jrxml',
  'regra-class-ausente-groovy.jrxml',
  'base-tabela.jrxml',
];
// Cada linha muda um atributo do base-tabela.jrxml (válido) para um valor que o JR 4.0.0 recusa: NumberFormatException
// no load, erro de XSD (unsignedInt) ou, no c:column com 2147483648, largura de célula 0 no compile.
const NUMEROS_INVALIDOS = [
  ['font', 'size', 'dez'],
  ['box', 'padding', '2.5'],
  ['box', 'leftPadding', '2147483648'],
  ['style', 'fontSize', 'x'],
  ['style', 'padding', '1.5'],
  ['band', 'height', '2147483648'],
  ['c:column', 'width', '2147483648'],
  ['c:columnHeader', 'height', '20.5'],
  ['c:detailCell', 'height', '-2147483649'],
];

function abrir(pasta, nome) {
  return analisarJrxml(decodificarJrxml(readFileSync(join(pasta, nome))));
}

function abrirConvertido(nome) {
  const doc = abrir(PASTA_DOS_CASOS, nome);
  const conversoes = conversoesParaJr400(doc);
  conversoes.forEach((conversao) => conversao.aplicar());
  return { doc, mensagens: conversoes.map((conversao) => conversao.mensagem) };
}

function contagemPorRegra(ocorrencias) {
  const contagem = {};
  for (const { regra } of ocorrencias) contagem[regra] = (contagem[regra] ?? 0) + 1;
  return contagem;
}

test('as amostras não têm conversão nem erro de compatibilidade', () => {
  for (const nome of AMOSTRAS) {
    const doc = abrir(PASTA_DAS_AMOSTRAS, nome);
    assert.deepEqual(conversoesParaJr400(doc), [], nome);
    const erros = verificarCompatibilidade(doc).filter((o) => o.severidade === 'erro');
    assert.deepEqual(
      erros.map((o) => o.mensagem),
      [],
      nome,
    );
  }
});

test('listar as conversões não muda o documento; só aplicar() muda', () => {
  const doc = abrir(PASTA_DOS_CASOS, 'conversao-uuid.jrxml');
  const antes = serializarJrxml(doc);
  const conversoes = conversoesParaJr400(doc);
  assert.equal(serializarJrxml(doc), antes);
  conversoes.forEach((conversao) => conversao.aplicar());
  assert.ok(!serializarJrxml(doc).includes('uuid='));
});

test('cada conversão produz as mensagens e deixa o caso sem ocorrência', () => {
  for (const [nome, quantidade] of Object.entries(CASOS_DE_CONVERSAO)) {
    const { doc, mensagens } = abrirConvertido(nome);
    assert.equal(mensagens.length, quantidade, nome);
    assert.deepEqual(conversoesParaJr400(doc), [], `${nome}: converter de novo não faz nada`);
    assert.deepEqual(verificarCompatibilidade(doc), [], nome);
  }
});

test('textAdjust: StretchHeight vira isStretchWithOverflow; ScaleFont e CutText são removidos com aviso', () => {
  const { doc, mensagens } = abrirConvertido('conversao-textAdjust.jrxml');
  const campos = Array.from(doc.getElementsByTagName('textField'));
  assert.deepEqual(
    campos.map((campo) => campo.getAttribute('isStretchWithOverflow')),
    ['true', '', ''],
  );
  assert.ok(campos.every((campo) => !campo.hasAttribute('textAdjust')));
  assert.deepEqual(mensagens, [
    'textAdjust="StretchHeight" convertido em isStretchWithOverflow="true".',
    'textAdjust="ScaleFont" removido: não há equivalente no JR 4.0.0.',
    'textAdjust="CutText" removido: não há equivalente no JR 4.0.0.',
  ]);
});

test('paragraph: lineSpacing do 4.0.0 vai para o textElement; o resto é descartado com aviso', () => {
  const { doc, mensagens } = abrirConvertido('conversao-paragraph.jrxml');
  const [duplo, proporcional] = Array.from(doc.getElementsByTagName('textElement'));
  assert.equal(duplo.getAttribute('lineSpacing'), 'Double');
  assert.equal(proporcional.hasAttribute('lineSpacing'), false);
  assert.equal(doc.getElementsByTagName('paragraph').length, 0);
  assert.deepEqual(mensagens, [
    'paragraph removido; lineSpacing="Double" passou para o textElement.',
    'paragraph removido; descartado sem equivalente no JR 4.0.0: lineSpacing, lineSpacingSize, leftIndent, tabStop.',
  ]);
});

test('patternExpression é removido e o pattern estático fica', () => {
  const { doc, mensagens } = abrirConvertido('conversao-patternExpression.jrxml');
  const campo = doc.getElementsByTagName('textField')[0];
  assert.equal(filho(campo, 'patternExpression'), null);
  assert.equal(campo.getAttribute('pattern'), '#,##0.00');
  assert.match(mensagens[0], /pattern estático "#,##0.00" foi mantido/);
});

test('tamanho de fonte fracionado do Studio é arredondado, com aviso', () => {
  const { doc, mensagens } = abrirConvertido('conversao-tamanho-fracionado.jrxml');
  assert.equal(doc.getElementsByTagName('font')[0].getAttribute('size'), '11');
  assert.equal(doc.getElementsByTagName('style')[0].getAttribute('fontSize'), '10');
  assert.deepEqual(mensagens, [
    'fontSize="9.5" arredondado para 10: o JR 4.0.0 só aceita tamanho inteiro.',
    'size="10.5" arredondado para 11: o JR 4.0.0 só aceita tamanho inteiro.',
  ]);
});

function comNumeroInvalido([elemento, atributo, valor]) {
  const doc = abrir(PASTA_DOS_CASOS, 'base-tabela.jrxml');
  doc.getElementsByTagName(elemento)[0].setAttribute(atributo, valor);
  return doc;
}

test('numero-invalido cobre fonte, paddings, células da tabela e o limite do int do Java', () => {
  for (const mudanca of NUMEROS_INVALIDOS) {
    const ocorrencias = verificarCompatibilidade(comNumeroInvalido(mudanca));
    assert.deepEqual(contagemPorRegra(ocorrencias), { 'numero-invalido': 1 }, mudanca.join(' '));
  }
});

test('class-ausente usa os campos do subDataset dentro de jr:table', () => {
  const [ocorrencia] = verificarCompatibilidade(
    abrir(PASTA_DOS_CASOS, 'regra-class-ausente-tabela.jrxml'),
  );
  assert.equal(ocorrencia.no.parentNode.parentNode.localName, 'detailCell');
  assert.match(ocorrencia.mensagem, /java\.math\.BigDecimal/);
});

test('cada regra produz a ocorrência esperada, com o nó, e nenhuma outra', () => {
  for (const [nome, esperado] of Object.entries(CASOS_DE_REGRA)) {
    const ocorrencias = verificarCompatibilidade(abrir(PASTA_DOS_CASOS, nome));
    assert.deepEqual(contagemPorRegra(ocorrencias), esperado, nome);
    for (const ocorrencia of ocorrencias) {
      assert.equal(ocorrencia.severidade, SEVERIDADE[ocorrencia.regra]);
      assert.equal(ocorrencia.no.nodeType, 1, `${nome}: a ocorrência aponta um elemento`);
    }
  }
});

test('o elemento desconhecido é apontado uma vez, sem os filhos dele', () => {
  const [ocorrencia] = verificarCompatibilidade(abrir(PASTA_DOS_CASOS, 'regra-jr-map.jrxml'));
  assert.equal(ocorrencia.mensagem, 'O elemento c:map não existe no JR 4.0.0.');
});

test('a sintaxe Java posterior ao 1.5 só é procurada em relatório Java', () => {
  const doc = abrir(PASTA_DOS_CASOS, 'regra-java-15.jrxml');
  doc.documentElement.setAttribute('language', 'groovy');
  assert.deepEqual(verificarCompatibilidade(doc), []);
});

const JRXML_COM_EXPRESSAO = (linguagem, expressao) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<jasperReport xmlns="http://jasperreports.sourceforge.net/jasperreports" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://jasperreports.sourceforge.net/jasperreports http://jasperreports.sourceforge.net/xsd/jasperreport.xsd" name="r" ${linguagem}pageWidth="595" pageHeight="842" columnWidth="555" leftMargin="20" rightMargin="20" topMargin="20" bottomMargin="20">\n<field name="X" class="java.lang.String"/>\n<title><band height="20"><textField><reportElement x="0" y="0" width="100" height="20"/><textElement/><textFieldExpression class="java.lang.String"><![CDATA[${expressao}]]></textFieldExpression></textField></band></title>\n</jasperReport>`;

function ocorrenciasDaCifra(linguagem, expressao) {
  const doc = analisarJrxml(JRXML_COM_EXPRESSAO(linguagem, expressao));
  return verificarCompatibilidade(doc).filter((o) => o.regra === 'cifra-em-gstring-groovy');
}

test('cifra-em-gstring-groovy aponta $ solto em string de aspas duplas, só em Groovy', () => {
  const groovy = 'language="groovy" ';
  for (const expressao of [
    '"R$ " + new java.text.DecimalFormat("#,##0.00").format($F{X})',
    '"R$"',
    '"$ 5"',
  ]) {
    const [ocorrencia] = ocorrenciasDaCifra(groovy, expressao);
    assert.ok(ocorrencia, expressao);
    assert.equal(ocorrencia.severidade, 'erro');
    assert.match(ocorrencia.mensagem, /R\\\$/);
  }
  for (const expressao of [
    '$F{X}',
    '$P{X} + $V{PAGE_NUMBER} + $P!{X}',
    '"${x}"',
    '"$x"',
    '"R\\$ "',
    "'R$ '",
    '$F{X} /* "R$ " */',
  ]) {
    assert.deepEqual(ocorrenciasDaCifra(groovy, expressao), [], expressao);
  }
  assert.deepEqual(ocorrenciasDaCifra('', '"R$ "'), []);
  assert.deepEqual(ocorrenciasDaCifra('language="java" ', '"R$ "'), []);
});

test('sonda JR 4.0.0: conversões carregam, casos de erro falham e casos sem erro compilam', (contexto) => {
  if (!sondaDisponivel()) {
    contexto.skip(MOTIVO_SEM_SONDA);
    return;
  }
  const pasta = mkdtempSync(join(tmpdir(), 'irw-compatibilidade-'));
  const convertidos = Object.keys(CASOS_DE_CONVERSAO).map((nome) => {
    const caminho = join(pasta, nome);
    writeFileSync(caminho, codificarJrxml(abrirConvertido(nome).doc));
    return caminho;
  });
  const originais = Object.keys(CASOS_DE_CONVERSAO).map((nome) => join(PASTA_DOS_CASOS, nome));
  const deErro = CASOS_DE_ERRO.map((nome) => join(PASTA_DOS_CASOS, nome));
  const aceitos = CASOS_QUE_O_JR_ACEITA.map((nome) => join(PASTA_DOS_CASOS, nome));
  const numerosInvalidos = NUMEROS_INVALIDOS.map((mudanca, indice) => {
    const caminho = join(pasta, `numero-invalido-${indice}.jrxml`);
    writeFileSync(caminho, codificarJrxml(comNumeroInvalido(mudanca)));
    return caminho;
  });
  const resultados = validarNoJr400([
    ...convertidos,
    ...originais,
    ...deErro,
    ...aceitos,
    ...numerosInvalidos,
  ]);
  const porArquivo = (caminhos) =>
    resultados.filter((resultado) => caminhos.includes(resultado.caminho));

  assert.deepEqual(
    porArquivo(convertidos).filter((resultado) => !resultado.ok),
    [],
  );
  for (const resultado of porArquivo(originais)) {
    assert.equal(
      resultado.etapa,
      'load',
      `${basename(resultado.caminho)} falha ao carregar sem converter`,
    );
  }
  for (const resultado of porArquivo([...deErro, ...numerosInvalidos])) {
    assert.equal(resultado.ok, false, `${basename(resultado.caminho)} é recusado pelo JR 4.0.0`);
  }
  assert.deepEqual(
    porArquivo(aceitos).filter((resultado) => !resultado.ok),
    [],
  );
});
