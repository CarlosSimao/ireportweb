import './ambiente-dom.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ARQUIVO_DO_ESQUEMA, gerarEsquemaJr400 } from '../ferramentas/gerar-esquema.mjs';
import {
  MOTIVO_SEM_SONDA,
  sondaDisponivel,
  validarNoJr400,
} from '../ferramentas/validar-jr400.mjs';
import {
  NS_JASPER,
  criarElemento,
  definirTextoCdata,
  filho,
  filhos,
} from '../index/app/nucleo/dom.js';
import { definicao, posicaoDeInsercao } from '../index/app/nucleo/esquema.js';
import { secoes } from '../index/app/nucleo/relatorio.js';
import { analisarJrxml, codificarJrxml, decodificarJrxml } from '../index/app/nucleo/xml.js';

const PASTA_DOS_TESTES = dirname(fileURLToPath(import.meta.url));
const PASTA_DOS_XSD = join(PASTA_DOS_TESTES, 'xsd');
// Onde cada XSD está dentro do jar do JR 4.0.0 do servidor.
const XSD_NO_JAR = {
  'jasperreport.xsd': 'net/sf/jasperreports/engine/dtds/jasperreport.xsd',
  'jasperreport-dtd-compat.xsd': 'net/sf/jasperreports/engine/dtds/jasperreport-dtd-compat.xsd',
  'components.xsd': 'net/sf/jasperreports/components/components.xsd',
};
// O jar do Jasper do servidor se chama jasperreports-1.1.0.jar, mas é o 4.0.0; o de fontes fica de fora.
const JAR_DO_JASPER = /^jasperreports-[\d.]+\.jar$/;

function abrirAmostra(nome) {
  return analisarJrxml(decodificarJrxml(readFileSync(join(PASTA_DOS_TESTES, 'amostras', nome))));
}

function titulo(doc) {
  return secoes(doc).find((secao) => secao.secao === 'title').no;
}

// Índice do grupo de cada filho conhecido pelo esquema: a sequência do XSD exige que não diminua.
function gruposDosFilhos(pai) {
  const grupos = definicao(pai).filhos;
  return filhos(pai)
    .map((no) => grupos.findIndex((grupo) => grupo.includes(`jr:${no.localName}`)))
    .filter((indice) => indice >= 0);
}

function assertOrdemDoEsquema(pai) {
  const indices = gruposDosFilhos(pai);
  assert.deepEqual(
    indices,
    [...indices].sort((a, b) => a - b),
    `ordem dos filhos de ${pai.localName}`,
  );
}

function inserir(pai, novo) {
  pai.insertBefore(novo, posicaoDeInsercao(pai, novo.localName));
  return novo;
}

function novoComAtributos(doc, nome, atributos) {
  const elemento = criarElemento(doc, nome);
  for (const [atributo, valor] of Object.entries(atributos)) elemento.setAttribute(atributo, valor);
  return elemento;
}

function novoTextoFixo(doc) {
  const textoFixo = criarElemento(doc, 'staticText');
  textoFixo.appendChild(
    novoComAtributos(doc, 'reportElement', { x: '0', y: '0', width: '100', height: '10' }),
  );
  const texto = criarElemento(doc, 'text');
  definirTextoCdata(texto, 'Inserido na ordem do esquema');
  textoFixo.appendChild(texto);
  return textoFixo;
}

// Parâmetro e estilo no meio das definições da raiz, printWhenExpression antes dos elementos da banda e box entre
// reportElement e textElement: todos os pontos em que inserir no fim quebraria a carga.
function inserirEmPosicoesDoMeio(doc) {
  const raiz = doc.documentElement;
  inserir(
    raiz,
    novoComAtributos(doc, 'parameter', { name: 'IRW_NOVO', class: 'java.lang.String' }),
  );
  inserir(raiz, novoComAtributos(doc, 'style', { name: 'irw_novo' }));
  const banda = titulo(doc);
  const condicao = inserir(banda, criarElemento(doc, 'printWhenExpression'));
  definirTextoCdata(condicao, 'Boolean.TRUE');
  const textoFixo = inserir(banda, novoTextoFixo(doc));
  inserir(textoFixo, criarElemento(doc, 'box'));
  return { raiz, banda, textoFixo };
}

test('o esquema-jr400.js está em dia com os XSD de testes/xsd (regerar e comparar)', () => {
  assert.equal(readFileSync(ARQUIVO_DO_ESQUEMA, 'utf8'), gerarEsquemaJr400());
});

test('os XSD de testes/xsd são cópias dos que estão no jar do JR 4.0.0', (contexto) => {
  if (!sondaDisponivel()) {
    contexto.skip(MOTIVO_SEM_SONDA);
    return;
  }
  const jar = readdirSync(process.env.IRW_JR_LIB).find((nome) => JAR_DO_JASPER.test(nome));
  const pasta = mkdtempSync(join(tmpdir(), 'irw-xsd-'));
  execFileSync(
    join(process.env.JAVA, 'bin', 'jar'),
    ['xf', join(process.env.IRW_JR_LIB, jar), ...Object.values(XSD_NO_JAR)],
    { cwd: pasta },
  );
  for (const [copia, entrada] of Object.entries(XSD_NO_JAR)) {
    assert.ok(
      readFileSync(join(PASTA_DOS_XSD, copia)).equals(readFileSync(join(pasta, entrada))),
      copia,
    );
  }
});

test('o vocabulário segue o tipo do arquivo: XSD com namespace, dtd-compat com DOCTYPE', () => {
  const comNamespace = abrirAmostra('pedido_venda.jrxml');
  const comDtd = abrirAmostra('etiqueta_produto.jrxml');
  assert.ok(Object.hasOwn(definicao(titulo(comNamespace)).atributos, 'splitType'));
  assert.ok(!Object.hasOwn(definicao(titulo(comDtd)).atributos, 'splitType'));
  assert.deepEqual(definicao(titulo(comNamespace)).atributos.splitType.valores, [
    'Stretch',
    'Prevent',
    'Immediate',
  ]);
  // Elemento do namespace do JasperReports dentro do arquivo com DTD não existe para o carregador.
  assert.equal(definicao(comDtd.createElementNS(NS_JASPER, 'band')), null);
  assert.equal(definicao(criarElemento(comNamespace, 'paragraph')), null);
});

test('posicaoDeInsercao respeita a sequência do XSD em arquivo com namespace', () => {
  const doc = abrirAmostra('pedido_venda.jrxml');
  const banda = titulo(doc);
  const primeiroDaBanda = filhos(banda)[0];
  assert.equal(posicaoDeInsercao(banda, 'printWhenExpression'), primeiroDaBanda);
  assert.equal(posicaoDeInsercao(banda, 'staticText'), null);
  assert.equal(posicaoDeInsercao(banda, 'componentElement'), null);
  const textField = filhos(banda).find((no) => no.localName === 'textField');
  assert.equal(posicaoDeInsercao(textField, 'box'), filho(textField, 'textElement'));
  assert.throws(() => posicaoDeInsercao(banda, 'field'), /não aceita field dentro de band/);

  const { raiz, banda: bandaAlterada, textoFixo } = inserirEmPosicoesDoMeio(doc);
  [raiz, bandaAlterada, textoFixo].forEach(assertOrdemDoEsquema);
  assert.equal(filhos(bandaAlterada)[0].localName, 'printWhenExpression');
});

test('posicaoDeInsercao respeita a sequência em arquivo com DTD (vocabulário da DTD)', () => {
  const doc = abrirAmostra('etiqueta_produto.jrxml');
  const { raiz, banda, textoFixo } = inserirEmPosicoesDoMeio(doc);
  [raiz, banda, textoFixo].forEach(assertOrdemDoEsquema);
  assert.equal(filhos(banda).at(-1).localName, 'staticText');
  // A DTD do 4.0.0 não tem componentElement na banda.
  assert.throws(() => posicaoDeInsercao(banda, 'componentElement'), /não aceita componentElement/);
});

test('sonda JR 4.0.0: inserções pela posição do esquema carregam e compilam, com e sem DTD', (contexto) => {
  if (!sondaDisponivel()) {
    contexto.skip(MOTIVO_SEM_SONDA);
    return;
  }
  const pasta = mkdtempSync(join(tmpdir(), 'irw-esquema-'));
  const caminhos = ['pedido_venda.jrxml', 'etiqueta_produto.jrxml'].map((nome) => {
    const doc = abrirAmostra(nome);
    inserirEmPosicoesDoMeio(doc);
    const caminho = join(pasta, nome);
    writeFileSync(caminho, codificarJrxml(doc));
    return caminho;
  });
  assert.deepEqual(
    validarNoJr400(caminhos).filter((resultado) => !resultado.ok),
    [],
  );
});
