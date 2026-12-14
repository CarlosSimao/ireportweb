// Gera o zip do componente HTML5 a partir da pasta index/ (DESENHO.md 1.7).
// Uso: node ferramentas/empacotar.mjs [pastaIndex] [zipDeSaida]   (ou npm run empacotar)
// Sem argumentos, empacota index/ em iReportWeb.zip, na raiz do projeto.
//
// O Sankhya responde 500 quando o zip não traz as entradas de diretório, por isso cada pasta vira uma entrada própria.
// O index.jsp é conferido: o WildFly mostra "?" para caracteres acima de U+00FF no fonte do JSP.

import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateRawSync } from 'node:zlib';

const PASTA_DO_PROJETO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PASTA_PADRAO = join(PASTA_DO_PROJETO, 'index');
const ZIP_PADRAO = join(PASTA_DO_PROJETO, 'iReportWeb.zip');
const RAIZ_NO_ZIP = 'index/';
const CARACTERE_FORA_DO_LATIN1 = /[^\x00-\xff]/;

// Estruturas do ZIP (APPNOTE.TXT 4.3.7, 4.3.12 e 4.3.16): tamanho fixo e [deslocamento, bytes] de cada campo usado.
export const CABECALHO_LOCAL = {
  assinatura: 0x04034b50,
  tamanho: 30,
  campos: {
    assinatura: [0, 4],
    versao: [4, 2],
    flags: [6, 2],
    metodo: [8, 2],
    data: [12, 2],
    crc: [14, 4],
    comprimido: [18, 4],
    original: [22, 4],
    tamanhoDoNome: [26, 2],
    tamanhoDosExtras: [28, 2],
  },
};
export const CABECALHO_CENTRAL = {
  assinatura: 0x02014b50,
  tamanho: 46,
  campos: {
    assinatura: [0, 4],
    versaoCriadora: [4, 2],
    versao: [6, 2],
    flags: [8, 2],
    metodo: [10, 2],
    data: [14, 2],
    crc: [16, 4],
    comprimido: [20, 4],
    original: [24, 4],
    tamanhoDoNome: [28, 2],
    tamanhoDosExtras: [30, 2],
    tamanhoDoComentario: [32, 2],
    atributosExternos: [38, 4],
    posicaoLocal: [42, 4],
  },
};
export const FIM_DO_DIRETORIO = {
  assinatura: 0x06054b50,
  tamanho: 22,
  campos: {
    assinatura: [0, 4],
    entradasNoDisco: [8, 2],
    entradas: [10, 2],
    tamanhoDoDiretorio: [12, 4],
    posicaoDoDiretorio: [16, 4],
  },
};
const BYTES_DE_UINT32 = 4;
const METODO_GUARDADO = 0;
export const METODO_DEFLATE = 8;
const VERSAO_NECESSARIA = 20;
// Bit 11: nome do arquivo em UTF-8.
const FLAG_UTF8 = 0x0800;
// 1980-01-01 00:00 no formato DOS: o zip sai igual a cada execução.
const DATA_DOS_FIXA = (0 << 9) | (1 << 5) | 1;
const ATRIBUTO_DE_DIRETORIO = 0x10;

export function listarEntradas(pastaIndex) {
  const entradas = [{ nome: RAIZ_NO_ZIP, conteudo: null }];
  const percorrer = (pasta) => {
    for (const nome of readdirSync(pasta).sort()) {
      const caminho = join(pasta, nome);
      const nomeNoZip = RAIZ_NO_ZIP + relative(pastaIndex, caminho).split(sep).join('/');
      if (statSync(caminho).isDirectory()) {
        entradas.push({ nome: `${nomeNoZip}/`, conteudo: null });
        percorrer(caminho);
      } else {
        entradas.push({ nome: nomeNoZip, conteudo: readFileSync(caminho) });
      }
    }
  };
  percorrer(pastaIndex);
  return entradas;
}

export function conferirJsp(entradas) {
  for (const { nome, conteudo } of entradas) {
    if (!nome.endsWith('.jsp')) continue;
    const linhas = conteudo.toString('utf8').split('\n');
    const indice = linhas.findIndex((linha) => CARACTERE_FORA_DO_LATIN1.test(linha));
    if (indice >= 0) {
      throw new Error(`${nome}:${indice + 1} tem caractere acima de U+00FF; use escape \\uXXXX.`);
    }
  }
}

export function montarZip(entradas) {
  const partesLocais = [];
  const partesCentrais = [];
  let posicao = 0;
  for (const { nome, conteudo } of entradas) {
    const nomeEmBytes = Buffer.from(nome, 'utf8');
    const original = conteudo ?? Buffer.alloc(0);
    const comprimido = conteudo ? deflateRawSync(original) : original;
    const metodo = conteudo ? METODO_DEFLATE : METODO_GUARDADO;
    const campos = {
      metodo,
      crc: crc32(original),
      comprimido: comprimido.length,
      original: original.length,
    };
    const local = cabecalhoLocal(campos, nomeEmBytes.length);
    const central = cabecalhoCentral(campos, nomeEmBytes.length, posicao, conteudo === null);
    partesLocais.push(local, nomeEmBytes, comprimido);
    partesCentrais.push(central, nomeEmBytes);
    posicao += local.length + nomeEmBytes.length + comprimido.length;
  }
  const diretorio = Buffer.concat(partesCentrais);
  return Buffer.concat([
    ...partesLocais,
    diretorio,
    fimDoDiretorio(entradas.length, diretorio.length, posicao),
  ]);
}

// Monta a estrutura com os valores dados; campo não informado fica 0.
function escrever(estrutura, valores) {
  const bytes = Buffer.alloc(estrutura.tamanho);
  for (const [nome, valor] of Object.entries({ assinatura: estrutura.assinatura, ...valores })) {
    const [deslocamento, tamanho] = estrutura.campos[nome];
    if (tamanho === BYTES_DE_UINT32) bytes.writeUInt32LE(valor, deslocamento);
    else bytes.writeUInt16LE(valor, deslocamento);
  }
  return bytes;
}

function cabecalhoLocal({ metodo, crc, comprimido, original }, tamanhoDoNome) {
  return escrever(CABECALHO_LOCAL, {
    versao: VERSAO_NECESSARIA,
    flags: FLAG_UTF8,
    metodo,
    data: DATA_DOS_FIXA,
    crc,
    comprimido,
    original,
    tamanhoDoNome,
  });
}

function cabecalhoCentral(
  { metodo, crc, comprimido, original },
  tamanhoDoNome,
  posicaoLocal,
  ehDiretorio,
) {
  return escrever(CABECALHO_CENTRAL, {
    versaoCriadora: VERSAO_NECESSARIA,
    versao: VERSAO_NECESSARIA,
    flags: FLAG_UTF8,
    metodo,
    data: DATA_DOS_FIXA,
    crc,
    comprimido,
    original,
    tamanhoDoNome,
    atributosExternos: ehDiretorio ? ATRIBUTO_DE_DIRETORIO : 0,
    posicaoLocal,
  });
}

function fimDoDiretorio(quantidade, tamanhoDoDiretorio, posicaoDoDiretorio) {
  return escrever(FIM_DO_DIRETORIO, {
    entradasNoDisco: quantidade,
    entradas: quantidade,
    tamanhoDoDiretorio,
    posicaoDoDiretorio,
  });
}

export function empacotar(pastaIndex = PASTA_PADRAO, zipDeSaida = ZIP_PADRAO) {
  const entradas = listarEntradas(pastaIndex);
  conferirJsp(entradas);
  writeFileSync(zipDeSaida, montarZip(entradas));
  return { zipDeSaida, entradas: entradas.length };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [pastaIndex, zipDeSaida] = process.argv.slice(2);
  const { zipDeSaida: gerado, entradas } = empacotar(
    pastaIndex ? resolve(pastaIndex) : undefined,
    zipDeSaida ? resolve(zipDeSaida) : undefined,
  );
  console.log(`${gerado}: ${entradas} entradas`);
}
