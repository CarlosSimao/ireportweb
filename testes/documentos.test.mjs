import './ambiente-dom.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { estaNoDocumento } from '../index/app/nucleo/dom.js';
import {
  criarDocumentos,
  documentos,
  jrxmlDoSubrelatorio,
} from '../index/app/nucleo/documentos.js';
import {
  ErroDeAbertura,
  ErroDeXml,
  analisarJrxml,
  decodificarJrxml,
  serializarJrxml,
} from '../index/app/nucleo/xml.js';

const PASTA_DAS_AMOSTRAS = join(dirname(fileURLToPath(import.meta.url)), 'amostras');
const LOCAL = { tipo: 'local' };
const SANKHYA = { tipo: 'sankhya', nurfe: 142, sequencia: 1, nome: 'pedido_venda.jrxml' };
const TEXTO_BLANK = decodificarJrxml(
  readFileSync(join(PASTA_DAS_AMOSTRAS, 'modelo_vazio_a4.jrxml')),
);

function gerenciadorComEventos() {
  const gerenciador = criarDocumentos();
  const eventos = [];
  gerenciador.aoMudar(({ tipo, documento }) => eventos.push(`${tipo}:${documento.nome}`));
  return { gerenciador, eventos };
}

function abrir(gerenciador, nome, texto = TEXTO_BLANK) {
  return gerenciador.abrir({ nome, texto, origem: LOCAL });
}

function renomear(nome) {
  return (doc) => doc.documentElement.setAttribute('name', nome);
}

test('abrir cria o documento conforme o contrato e o torna atual', () => {
  const { gerenciador, eventos } = gerenciadorComEventos();
  const documento = abrir(gerenciador, 'modelo_vazio_a4.jrxml');
  assert.deepEqual(Object.keys(documento).sort(), [
    'alterado',
    'conversoes',
    'doc',
    'finalDeLinha',
    'historico',
    'id',
    'malformado',
    'nome',
    'origem',
  ]);
  assert.equal(documento.malformado, null);
  assert.equal(documento.alterado, false);
  assert.deepEqual(documento.conversoes, []);
  assert.equal(documento.finalDeLinha, '\r\n');
  assert.equal(documento.doc.documentElement.localName, 'jasperReport');
  assert.equal(gerenciador.atual(), documento);
  assert.deepEqual(eventos, ['abrir:modelo_vazio_a4.jrxml']);
});

test('o histórico público só consulta: nada que mude o documento fica exposto', () => {
  const documento = abrir(criarDocumentos(), 'a');
  assert.deepEqual(Object.keys(documento.historico).sort(), ['podeDesfazer', 'podeRefazer']);
  assert.equal(documento.historico.podeDesfazer(), false);
});

test('fechar o atual escolhe o vizinho e avisa o novo atual', () => {
  const { gerenciador, eventos } = gerenciadorComEventos();
  const [a, b, c] = ['a', 'b', 'c'].map((nome) => abrir(gerenciador, nome));
  assert.deepEqual(
    gerenciador.lista().map((documento) => documento.nome),
    ['a', 'b', 'c'],
  );
  gerenciador.ativar(b.id);
  gerenciador.fechar(b.id);
  assert.equal(gerenciador.atual(), c);
  gerenciador.fechar(c.id);
  assert.equal(gerenciador.atual(), a);
  gerenciador.fechar(a.id);
  assert.equal(gerenciador.atual(), null);
  assert.deepEqual(eventos.slice(3), [
    'ativar:b',
    'fechar:b',
    'ativar:c',
    'fechar:c',
    'ativar:a',
    'fechar:a',
  ]);
});

test('fechar um documento que não é o atual mantém o atual e não avisa ativar', () => {
  const { gerenciador, eventos } = gerenciadorComEventos();
  const a = abrir(gerenciador, 'a');
  const b = abrir(gerenciador, 'b');
  gerenciador.fechar(a.id);
  assert.equal(gerenciador.atual(), b);
  assert.deepEqual(eventos.slice(2), ['fechar:a']);
});

test('documento fechado ou de outra instância é recusado em todas as operações', () => {
  const gerenciador = criarDocumentos();
  const outro = criarDocumentos();
  const fechado = abrir(gerenciador, 'fechado');
  gerenciador.fechar(fechado.id);
  abrir(gerenciador, 'aberto');
  const deOutraInstancia = abrir(outro, 'outro');
  for (const id of [fechado.id, deOutraInstancia.id]) {
    assert.throws(() => gerenciador.ativar(id), /não está aberto/);
    assert.throws(() => gerenciador.fechar(id), /não está aberto/);
    assert.throws(() => gerenciador.editar(id, renomear('x')), /não está aberto/);
    assert.throws(() => gerenciador.desfazer(id), /não está aberto/);
    assert.throws(() => gerenciador.refazer(id), /não está aberto/);
    assert.throws(() => gerenciador.marcarSalvo(id), /não está aberto/);
  }
  assert.equal(deOutraInstancia.doc.documentElement.getAttribute('name'), 'Modelo vazio A4');
});

test('origem Sankhya é guardada como veio', () => {
  const documento = criarDocumentos().abrir({ nome: 'o', texto: TEXTO_BLANK, origem: SANKHYA });
  assert.deepEqual(documento.origem, SANKHYA);
});

test('origem inválida, XML malformado e arquivo recusado não abrem nada', () => {
  const gerenciador = criarDocumentos();
  assert.throws(
    () => gerenciador.abrir({ nome: 'x', texto: TEXTO_BLANK, origem: { tipo: 'ftp' } }),
    /Origem inválida/,
  );
  assert.throws(() => abrir(gerenciador, 'x', '<jasperReport'), ErroDeXml);
  assert.throws(() => abrir(gerenciador, 'x', '<outro/>'), ErroDeAbertura);
  assert.deepEqual(gerenciador.lista(), []);
  assert.equal(gerenciador.atual(), null);
});

test('XML malformado com aceitarMalformado abre sem Document e é corrigido pelo texto (card 11)', () => {
  const { gerenciador, eventos } = gerenciadorComEventos();
  const quebrado = TEXTO_BLANK.replace('</jasperReport>', '');
  assert.throws(
    () =>
      gerenciador.abrir({ nome: 'x', texto: '<outro/>', origem: LOCAL, aceitarMalformado: true }),
    ErroDeAbertura,
  );
  const documento = gerenciador.abrir({
    nome: 'q.jrxml',
    texto: quebrado,
    origem: LOCAL,
    aceitarMalformado: true,
  });
  assert.equal(documento.doc, null);
  assert.equal(documento.malformado.texto, quebrado);
  assert.ok(documento.malformado.erro instanceof ErroDeXml);
  assert.equal(documento.alterado, false);
  assert.equal(documento.historico.podeDesfazer(), false);
  assert.equal(gerenciador.desfazer(documento.id), null);
  assert.throws(() => gerenciador.editar(documento.id, renomear('z')), /malformado/);
  assert.throws(() => gerenciador.marcarSalvo(documento.id), /malformado/);
  assert.throws(() => gerenciador.corrigir(documento.id, '<jasperReport'), ErroDeXml);
  assert.equal(documento.doc, null);
  gerenciador.corrigir(
    documento.id,
    TEXTO_BLANK.replace(/<jasperReport /, '<jasperReport uuid="u" '),
  );
  assert.equal(documento.malformado, null);
  assert.equal(documento.doc.documentElement.localName, 'jasperReport');
  assert.equal(documento.conversoes.length, 1);
  assert.equal(documento.alterado, true, 'o conteúdo corrigido nunca foi salvo');
  gerenciador.desfazer(documento.id);
  assert.equal(documento.alterado, true);
  assert.throws(() => gerenciador.corrigir(documento.id, TEXTO_BLANK), /não está malformado/);
  gerenciador.marcarSalvo(documento.id);
  assert.equal(documento.alterado, false);
  assert.deepEqual(eventos, [
    'abrir:q.jrxml',
    'editar:q.jrxml',
    'desfazer:q.jrxml',
    'salvar:q.jrxml',
  ]);
});

test('rascunho recuperado nasce alterado até salvar (card 11)', () => {
  const gerenciador = criarDocumentos();
  const documento = gerenciador.abrir({
    nome: 'r',
    texto: TEXTO_BLANK,
    origem: LOCAL,
    rascunho: true,
  });
  assert.equal(documento.alterado, true);
  gerenciador.editar(documento.id, renomear('r1'));
  gerenciador.desfazer(documento.id);
  assert.equal(documento.alterado, true);
  gerenciador.marcarSalvo(documento.id);
  assert.equal(documento.alterado, false);
});

test('"alterado" volta a false ao desfazer ou refazer até o estado salvo ou aberto', () => {
  const gerenciador = criarDocumentos();
  const { id } = abrir(gerenciador, 'a');
  const documento = gerenciador.atual();
  gerenciador.editar(id, renomear('a1'));
  assert.equal(documento.alterado, true);
  gerenciador.desfazer(id);
  assert.equal(documento.alterado, false, 'voltou ao estado aberto');
  gerenciador.refazer(id);
  gerenciador.marcarSalvo(id);
  assert.equal(documento.alterado, false);
  gerenciador.editar(id, renomear('a2'));
  assert.equal(documento.alterado, true);
  gerenciador.desfazer(id);
  assert.equal(documento.alterado, false, 'voltou ao estado salvo');
  gerenciador.desfazer(id);
  assert.equal(documento.alterado, true, 'antes do salvo também é alteração');
  gerenciador.refazer(id);
  assert.equal(documento.alterado, false);
});

test('as conversões ao JR 4.0.0 são o primeiro passo do histórico e desfazê-las volta ao arquivo lido', () => {
  const texto = decodificarJrxml(
    readFileSync(join(PASTA_DAS_AMOSTRAS, '..', 'casos', 'conversao-uuid.jrxml')),
  );
  const { gerenciador, eventos } = gerenciadorComEventos();
  const documento = abrir(gerenciador, 'studio', texto);
  const comoFoiLido = serializarJrxml(analisarJrxml(texto));
  assert.equal(documento.conversoes.length, 2);
  assert.deepEqual(Object.keys(documento.conversoes[0]).sort(), ['mensagem', 'no']);
  assert.equal(documento.alterado, true, 'o documento convertido já difere do arquivo');
  assert.ok(!serializarJrxml(documento.doc).includes('uuid='));
  assert.equal(documento.historico.podeDesfazer(), true);

  const vigentes = () => documento.conversoes.filter(({ no }) => estaNoDocumento(no));
  assert.equal(vigentes().length, 2);

  gerenciador.desfazer(documento.id);
  assert.equal(serializarJrxml(documento.doc), comoFoiLido);
  assert.equal(documento.alterado, false);
  assert.equal(documento.historico.podeDesfazer(), false);
  assert.equal(documento.conversoes.length, 2, 'o registro da abertura não muda');
  assert.equal(vigentes().length, 0, 'depois de desfazer, nenhum nó convertido está no documento');
  gerenciador.refazer(documento.id);
  assert.ok(!serializarJrxml(documento.doc).includes('uuid='));
  assert.equal(vigentes().length, 2);
  assert.deepEqual(eventos, ['abrir:studio', 'desfazer:studio', 'refazer:studio']);
});

test('editar, desfazer, refazer e salvar avisam; desfazer de um não afeta o outro', () => {
  const { gerenciador, eventos } = gerenciadorComEventos();
  const documento = abrir(gerenciador, 'a');
  const outro = abrir(gerenciador, 'b');
  const original = serializarJrxml(documento.doc);
  gerenciador.editar(documento.id, renomear('novo'));
  gerenciador.editar(outro.id, renomear('outro'));
  gerenciador.marcarSalvo(documento.id);
  assert.ok(gerenciador.desfazer(documento.id));
  assert.equal(serializarJrxml(documento.doc), original);
  assert.equal(outro.doc.documentElement.getAttribute('name'), 'outro');
  assert.equal(gerenciador.desfazer(documento.id), null);
  assert.ok(gerenciador.refazer(documento.id));
  assert.equal(documento.doc.documentElement.getAttribute('name'), 'novo');
  assert.deepEqual(eventos.slice(2), [
    'editar:a',
    'editar:b',
    'salvar:a',
    'desfazer:a',
    'refazer:a',
  ]);
});

test('estado da interface passa por editar, desfazer e refazer', () => {
  const gerenciador = criarDocumentos();
  const { id } = abrir(gerenciador, 'a');
  const selecaoAntes = { caminhos: [[1, 3]] };
  const selecaoDepois = { caminhos: [] };
  gerenciador.editar(id, renomear('x'), selecaoAntes);
  assert.equal(gerenciador.desfazer(id, selecaoDepois).estado, selecaoAntes);
  assert.equal(gerenciador.refazer(id).estado, selecaoDepois);
});

test('edição que falha não muda documento, histórico, "alterado" nem avisa', () => {
  const { gerenciador, eventos } = gerenciadorComEventos();
  const documento = abrir(gerenciador, 'a');
  gerenciador.editar(documento.id, renomear('b'));
  gerenciador.desfazer(documento.id);
  const xml = serializarJrxml(documento.doc);
  assert.throws(
    () =>
      gerenciador.editar(documento.id, (doc) => {
        renomear('meio')(doc);
        throw new Error('falhou');
      }),
    /falhou/,
  );
  assert.equal(serializarJrxml(documento.doc), xml);
  assert.equal(documento.alterado, false);
  assert.equal(documento.historico.podeDesfazer(), false);
  assert.equal(documento.historico.podeRefazer(), true);
  assert.deepEqual(eventos, ['abrir:a', 'editar:a', 'desfazer:a']);
});

test('aoMudar devolve a função que cancela a inscrição', () => {
  const gerenciador = criarDocumentos();
  let chamadas = 0;
  const cancelar = gerenciador.aoMudar(() => chamadas++);
  cancelar();
  abrir(gerenciador, 'a');
  assert.equal(chamadas, 0);
});

test('existe uma instância compartilhada para a interface', () => {
  assert.equal(typeof documentos.abrir, 'function');
  assert.deepEqual(documentos.lista(), []);
});

const NS = 'http://jasperreports.sourceforge.net/jasperreports';
const DOCTYPE =
  '<!DOCTYPE jasperReport PUBLIC "//JasperReports//DTD Report Design//EN" "http://jasperreports.sourceforge.net/dtds/jasperreport.dtd">';

function subreport({ expressao, chave, semNamespace = false }) {
  const ns = semNamespace ? '' : ` xmlns="${NS}"`;
  const doctype = semNamespace ? DOCTYPE : '';
  const reportElement = `<reportElement${chave === undefined ? '' : ` key="${chave}"`} x="0" y="0" width="1" height="1"/>`;
  const corpo =
    expressao === undefined
      ? ''
      : `<subreportExpression><![CDATA[${expressao}]]></subreportExpression>`;
  const doc = analisarJrxml(
    `${doctype}<jasperReport${ns} name="r"><detail><band height="1"><subreport>${reportElement}${corpo}</subreport></band></detail></jasperReport>`,
  );
  return doc.getElementsByTagName('subreport')[0];
}

const EXPRESSAO = (nome) => ({ nome, fonte: 'expressao' });
const PELO_KEY = (nome) => ({ nome, fonte: 'key' });

test('subrelatório: o nome do .jrxml vem da expressão literal ou da convenção do Sankhya', () => {
  const casos = [
    ['$P{SUBREPORT_DIR} + "Itens.jasper"', 'Itens.jrxml'],
    ['$P{SUBREPORT_DIR}+"Itens_mat.jasper"', 'Itens_mat.jrxml'],
    ['  "Itens com espaço.jasper"  ', 'Itens com espaço.jrxml'],
    ['$P{SUBREPORT_DIR} + "Orçamento - itens.jasper"', 'Orçamento - itens.jrxml'],
    ['"I.jasper"', 'I.jrxml'],
  ];
  for (const [expressao, esperado] of casos) {
    assert.deepEqual(
      jrxmlDoSubrelatorio(subreport({ expressao, chave: 'outro' })),
      EXPRESSAO(esperado),
      expressao,
    );
  }
  assert.deepEqual(
    jrxmlDoSubrelatorio(subreport({ expressao: '"Itens.jasper"', semNamespace: true })),
    EXPRESSAO('Itens.jrxml'),
    'arquivo com DTD (sem namespace)',
  );
});

test('subrelatório: expressão que não é literal nunca é interpretada; vale o key, avisado como tal', () => {
  const naoLiterais = [
    '$P{SUB_REPORT_Itens}',
    '$P{SUBREPORT_DIR} + $F{NOME} + ".jasper"',
    '$P{PDIR_MODELO} + "Itens.jasper"',
    '"Itens" + ".jasper"',
    '"sub/Itens.jasper"',
    '"C:\\rel\\Itens.jasper"',
    '"Itens.jrxml"',
    '"Itens\\".jasper"',
    '" Itens.jasper"',
    '"Itens .jasper"',
    '".jasper"',
    '',
  ];
  for (const expressao of naoLiterais) {
    assert.deepEqual(
      jrxmlDoSubrelatorio(subreport({ expressao, chave: 'Itens' })),
      PELO_KEY('Itens.jrxml'),
      expressao,
    );
    assert.equal(jrxmlDoSubrelatorio(subreport({ expressao })), null, `${expressao} sem key`);
  }
  assert.deepEqual(
    jrxmlDoSubrelatorio(subreport({ chave: 'Itens' })),
    PELO_KEY('Itens.jrxml'),
    'sem expressão',
  );
  const invalidas = ['', '  ', '../Itens', 'a/b', 'a&quot;b'];
  const automaticas = ['subreport-1', 'subreport-12', 'element-3', 'Subreport', 'element'];
  for (const chave of [...invalidas, ...automaticas]) {
    assert.equal(
      jrxmlDoSubrelatorio(subreport({ expressao: '$P{X}', chave })),
      null,
      `key ${chave}`,
    );
  }
  assert.deepEqual(
    jrxmlDoSubrelatorio(subreport({ expressao: '$P{X}', chave: 'subreport-itens' })),
    PELO_KEY('subreport-itens.jrxml'),
    'só o padrão automático é ignorado',
  );
});

test('subrelatório: pedido_venda associa os dois subreports aos irmãos abertos', () => {
  const gerenciador = criarDocumentos();
  const texto = (nome) => decodificarJrxml(readFileSync(join(PASTA_DAS_AMOSTRAS, nome)));
  const capa = abrir(gerenciador, 'pedido_venda.jrxml', texto('pedido_venda.jrxml'));
  const itens = abrir(gerenciador, 'itens.JRXML', texto('Itens.jrxml'));
  const [primeiro, segundo] = Array.from(capa.doc.getElementsByTagName('subreport')).map(
    (no) => jrxmlDoSubrelatorio(no).nome,
  );
  assert.equal(primeiro, 'Itens.jrxml');
  assert.equal(segundo, 'Itens_mat.jrxml');
  assert.equal(gerenciador.buscarPeloNome(primeiro), itens, 'sem diferenciar maiúsculas');
  assert.equal(gerenciador.buscarPeloNome(segundo), null, 'Itens_mat não está aberto');
  gerenciador.fechar(itens.id);
  assert.equal(gerenciador.buscarPeloNome('Itens.jrxml'), null, 'fechado não é achado');
});
