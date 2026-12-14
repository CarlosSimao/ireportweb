import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { crc32, inflateRawSync } from 'node:zlib';
import {
  CABECALHO_CENTRAL,
  CABECALHO_LOCAL,
  FIM_DO_DIRETORIO,
  METODO_DEFLATE,
  conferirJsp,
  listarEntradas,
  montarZip,
} from '../ferramentas/empacotar.mjs';

const PASTA_DO_PROJETO = join(dirname(fileURLToPath(import.meta.url)), '..');
const PASTA_INDEX = join(PASTA_DO_PROJETO, 'index');
const ZIP_VERSIONADO = join(PASTA_DO_PROJETO, 'iReportWeb.zip');
const BYTES_DE_UINT32 = 4;
const DIRETORIOS_OBRIGATORIOS = ['index/', 'index/app/', 'index/app/nucleo/', 'index/app/ui/'];

function ler(zip, estrutura, inicio, campo) {
  const [deslocamento, tamanho] = estrutura.campos[campo];
  return tamanho === BYTES_DE_UINT32
    ? zip.readUInt32LE(inicio + deslocamento)
    : zip.readUInt16LE(inicio + deslocamento);
}

// Lê o diretório central e extrai cada entrada pelo cabeçalho local, como um leitor de zip faria.
function lerZip(zip) {
  const assinaturaDoFim = Buffer.alloc(4);
  assinaturaDoFim.writeUInt32LE(FIM_DO_DIRETORIO.assinatura);
  const fim = zip.lastIndexOf(assinaturaDoFim);
  const quantidade = ler(zip, FIM_DO_DIRETORIO, fim, 'entradas');
  let posicao = ler(zip, FIM_DO_DIRETORIO, fim, 'posicaoDoDiretorio');
  const entradas = [];
  for (let i = 0; i < quantidade; i++) {
    const campo = (nome) => ler(zip, CABECALHO_CENTRAL, posicao, nome);
    const inicioDoNome = posicao + CABECALHO_CENTRAL.tamanho;
    const nome = zip.toString('utf8', inicioDoNome, inicioDoNome + campo('tamanhoDoNome'));
    const local = campo('posicaoLocal');
    const inicioDosDados =
      local +
      CABECALHO_LOCAL.tamanho +
      ler(zip, CABECALHO_LOCAL, local, 'tamanhoDoNome') +
      ler(zip, CABECALHO_LOCAL, local, 'tamanhoDosExtras');
    const dados = zip.subarray(inicioDosDados, inicioDosDados + campo('comprimido'));
    entradas.push({
      nome,
      crc: campo('crc'),
      conteudo: campo('metodo') === METODO_DEFLATE ? inflateRawSync(dados) : dados,
    });
    posicao +=
      CABECALHO_CENTRAL.tamanho +
      campo('tamanhoDoNome') +
      campo('tamanhoDosExtras') +
      campo('tamanhoDoComentario');
  }
  return entradas;
}

test('zip traz as entradas de diretório e o conteúdo íntegro de cada arquivo', () => {
  const entradas = listarEntradas(PASTA_INDEX);
  const lidas = lerZip(montarZip(entradas));
  assert.deepEqual(
    lidas.map(({ nome }) => nome),
    entradas.map(({ nome }) => nome),
  );
  for (const diretorio of DIRETORIOS_OBRIGATORIOS) {
    assert.ok(
      lidas.some(({ nome }) => nome === diretorio),
      diretorio,
    );
  }
  assert.ok(lidas.some(({ nome }) => nome === 'index/index.jsp'));
  for (const [indice, lida] of lidas.entries()) {
    const original = entradas[indice].conteudo ?? Buffer.alloc(0);
    assert.deepEqual(lida.conteudo, original, lida.nome);
    assert.equal(lida.crc, crc32(original), lida.nome);
  }
});

// O zip é versionado e determinístico: se index/ mudou e o zip não foi regerado, este teste falha.
test('iReportWeb.zip versionado está em dia com index/', () => {
  const esperado = montarZip(listarEntradas(PASTA_INDEX));
  assert.ok(
    readFileSync(ZIP_VERSIONADO).equals(esperado),
    'iReportWeb.zip desatualizado: rode npm run empacotar',
  );
});

test('JSP com caractere acima de U+00FF é recusado', () => {
  const jsp = (texto) => [{ nome: 'index/index.jsp', conteudo: Buffer.from(texto, 'utf8') }];
  assert.doesNotThrow(() => conferirJsp(jsp('<p>Ol&aacute; é</p>')));
  assert.throws(() => conferirJsp(jsp('linha 1\n<p>…</p>')), /index\/index\.jsp:2/);
  assert.doesNotThrow(() => conferirJsp(listarEntradas(PASTA_INDEX)));
});
