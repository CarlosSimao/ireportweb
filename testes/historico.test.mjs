import './ambiente-dom.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { caminhoDoNo, criarElemento, filho, noPeloCaminho } from '../index/app/nucleo/dom.js';
import { criarHistorico } from '../index/app/nucleo/historico.js';
import { elementos, secoes } from '../index/app/nucleo/relatorio.js';
import { analisarJrxml, decodificarJrxml, serializarJrxml } from '../index/app/nucleo/xml.js';

const PASTA_DAS_AMOSTRAS = join(dirname(fileURLToPath(import.meta.url)), 'amostras');
const MUDANCAS = 12;

function abrirAmostra(nome) {
  return analisarJrxml(decodificarJrxml(readFileSync(join(PASTA_DAS_AMOSTRAS, nome))));
}

function primeiroElemento(doc) {
  return elementos(secoes(doc).find((item) => item.secao === 'title').no)[0];
}

// Mudanças variadas: atributo, inserção e remoção.
function mudar(doc, passo) {
  const reportElement = filho(primeiroElemento(doc), 'reportElement');
  if (passo % 3 === 0) reportElement.setAttribute('x', String(passo));
  if (passo % 3 === 1) {
    doc.documentElement
      .appendChild(criarElemento(doc, 'import'))
      .setAttribute('value', `p${passo}`);
  }
  if (passo % 3 === 2) primeiroElemento(doc).parentNode.removeChild(primeiroElemento(doc));
}

function renomear(nome) {
  return (doc) => doc.documentElement.setAttribute('name', nome);
}

function falhar() {
  throw new Error('falhou');
}

// Estado completo do histórico observável de fora: XML, pilhas e o que desfazer/refazer devolveriam.
function retrato(doc, historico) {
  return {
    xml: serializarJrxml(doc),
    podeDesfazer: historico.podeDesfazer(),
    podeRefazer: historico.podeRefazer(),
    geracao: historico.geracao(),
  };
}

for (const nome of ['pedido_venda.jrxml', 'etiqueta_produto.jrxml']) {
  test(`desfazer depois de ${MUDANCAS} mudanças volta ao XML idêntico: ${nome}`, () => {
    const doc = abrirAmostra(nome);
    const historico = criarHistorico(doc);
    const estados = [serializarJrxml(doc)];
    for (let passo = 0; passo < MUDANCAS; passo++) {
      historico.aplicar((documento) => mudar(documento, passo));
      estados.push(serializarJrxml(doc));
    }
    for (let passo = MUDANCAS - 1; passo >= 0; passo--) {
      assert.ok(historico.desfazer());
      assert.equal(serializarJrxml(doc), estados[passo]);
    }
    assert.equal(historico.desfazer(), null);
    for (let passo = 1; passo <= MUDANCAS; passo++) {
      assert.ok(historico.refazer());
      assert.equal(serializarJrxml(doc), estados[passo]);
    }
    assert.equal(historico.refazer(), null);
  });
}

test('nova ação depois de desfazer descarta o refazer', () => {
  const doc = abrirAmostra('modelo_vazio_a4.jrxml');
  const historico = criarHistorico(doc);
  historico.aplicar(renomear('a'));
  historico.desfazer();
  historico.aplicar(renomear('b'));
  assert.equal(historico.podeRefazer(), false);
  assert.equal(historico.podeDesfazer(), true);
});

test('guarda no máximo o limite de estados, descartando os mais antigos', () => {
  const doc = abrirAmostra('modelo_vazio_a4.jrxml');
  const limite = 3;
  const historico = criarHistorico(doc, limite);
  for (let passo = 1; passo <= 5; passo++) historico.aplicar(renomear(`n${passo}`));
  let desfeitos = 0;
  while (historico.desfazer()) desfeitos++;
  assert.equal(desfeitos, limite);
  assert.equal(doc.documentElement.getAttribute('name'), 'n2');
});

test('edição que falha com refazer pendente não muda o documento nem as pilhas', () => {
  const doc = abrirAmostra('modelo_vazio_a4.jrxml');
  const historico = criarHistorico(doc);
  historico.aplicar(renomear('a'));
  historico.aplicar(renomear('b'));
  historico.desfazer();
  const antes = retrato(doc, historico);
  assert.equal(antes.podeRefazer, true);
  assert.throws(
    () =>
      historico.aplicar((documento) => {
        renomear('meio')(documento);
        falhar();
      }),
    /falhou/,
  );
  assert.deepEqual(retrato(doc, historico), antes);
  assert.ok(historico.refazer());
  assert.equal(doc.documentElement.getAttribute('name'), 'b');
});

test('edição que falha com o histórico cheio não descarta o estado mais antigo', () => {
  const doc = abrirAmostra('modelo_vazio_a4.jrxml');
  const limite = 3;
  const historico = criarHistorico(doc, limite);
  for (let passo = 1; passo <= limite; passo++) historico.aplicar(renomear(`n${passo}`));
  const antes = retrato(doc, historico);
  assert.throws(() => historico.aplicar(falhar), /falhou/);
  assert.deepEqual(retrato(doc, historico), antes);
  let desfeitos = 0;
  while (historico.desfazer()) desfeitos++;
  assert.equal(desfeitos, limite);
  assert.equal(doc.documentElement.getAttribute('name'), 'Modelo vazio A4');
});

test('edição que remove a raiz e falha: erro original preservado e raiz de volta', () => {
  const doc = abrirAmostra('etiqueta_produto.jrxml');
  const historico = criarHistorico(doc);
  const original = serializarJrxml(doc);
  assert.throws(
    () =>
      historico.aplicar((documento) => {
        documento.removeChild(documento.documentElement);
        throw new Error('erro original');
      }),
    /erro original/,
  );
  assert.ok(doc.documentElement);
  assert.equal(serializarJrxml(doc), original);
  assert.equal(historico.podeDesfazer(), false);
});

test('edição que remove a raiz sem lançar é recusada e desfeita', () => {
  const doc = abrirAmostra('modelo_vazio_a4.jrxml');
  const historico = criarHistorico(doc);
  const original = serializarJrxml(doc);
  assert.throws(
    () => historico.aplicar((documento) => documento.removeChild(documento.documentElement)),
    /removeu a raiz/,
  );
  assert.equal(serializarJrxml(doc), original);
  assert.equal(historico.podeDesfazer(), false);
});

test('estado da interface volta em desfazer e refazer; a seleção é reencontrada pelo caminho', () => {
  const doc = abrirAmostra('etiqueta_produto.jrxml');
  const historico = criarHistorico(doc);
  const selecaoAntes = { caminhos: [caminhoDoNo(primeiroElemento(doc))] };
  historico.aplicar(
    (documento) => primeiroElemento(documento).setAttribute('key', 'k'),
    selecaoAntes,
  );
  const selecaoDepois = { caminhos: [] };
  const desfeito = historico.desfazer(selecaoDepois);
  assert.equal(desfeito.estado, selecaoAntes);
  assert.equal(noPeloCaminho(doc, desfeito.estado.caminhos[0]), primeiroElemento(doc));
  assert.equal(historico.refazer({ caminhos: ['x'] }).estado, selecaoDepois);
  assert.ok(serializarJrxml(doc).includes('<!DOCTYPE jasperReport'));
});

test('geração volta à do estado inicial ao desfazer tudo', () => {
  const doc = abrirAmostra('modelo_vazio_a4.jrxml');
  const historico = criarHistorico(doc);
  const inicial = historico.geracao();
  historico.aplicar(renomear('a'));
  const depoisDeA = historico.geracao();
  assert.notEqual(depoisDeA, inicial);
  historico.desfazer();
  assert.equal(historico.geracao(), inicial);
  historico.refazer();
  assert.equal(historico.geracao(), depoisDeA);
  historico.desfazer();
  historico.aplicar(renomear('b'));
  assert.notEqual(historico.geracao(), depoisDeA, 'conteúdo novo nunca reaproveita geração');
});
