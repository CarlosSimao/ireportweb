// Carrega e compila JRXML no JasperReports 4.0.0 real (ferramentas/sonda/Sonda.java).
// Variáveis: JAVA = pasta do JDK 1.8; IRW_JR_LIB = pasta com os jars do servidor (pesquisa de
// compatibilidade, documento interno: Jasper 4.0.0, Groovy 2.2.1, iText 2.1.7-snk, fontes, digester, beanutils, collections,
// logging, ecj 4.5.1 e skw-ireport-pdf-fonts).
// Uso: node ferramentas/validar-jr400.mjs arquivo.jrxml [...]

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const FONTE_DA_SONDA = join(dirname(fileURLToPath(import.meta.url)), 'sonda', 'Sonda.java');
const SAIDA_MAXIMA_EM_BYTES = 16 * 1024 * 1024;
// Mesmo file.encoding do WildFly do Sankhya; a saída da sonda vem em UTF-8 para não perder acentos.
const PROPRIEDADES_DA_JVM = [
  '-Djava.awt.headless=true',
  '-Dfile.encoding=ISO-8859-1',
  '-Dsun.stdout.encoding=UTF-8',
];

let pastaDaSondaCompilada = null;

export function sondaDisponivel() {
  return Boolean(process.env.JAVA && process.env.IRW_JR_LIB);
}

export const MOTIVO_SEM_SONDA =
  'Sonda JR 4.0.0 ignorada: defina JAVA (pasta do JDK 1.8) e IRW_JR_LIB (jars do servidor).';

// Devolve, na ordem dos caminhos, {caminho, ok, etapa, mensagem}. pastaDeModelos: também preenche o relatório, com
// PDIR_MODELO apontando para ela (Sonda.java).
export function validarNoJr400(caminhos, { pastaDeModelos } = {}) {
  if (!sondaDisponivel()) throw new Error(MOTIVO_SEM_SONDA);
  const classpath = [compilarSonda(), ...jarsDoServidor()].join(delimiter);
  const saida = execFileSync(
    executavel('java'),
    [
      ...PROPRIEDADES_DA_JVM,
      ...(pastaDeModelos ? [`-Dsonda.pastaDeModelos=${resolve(pastaDeModelos)}`] : []),
      '-cp',
      classpath,
      'Sonda',
      ...caminhos.map((caminho) => resolve(caminho)),
    ],
    // stderr só tem avisos de depreciação do JR; num erro da JVM, ele vem na exceção do execFileSync.
    { encoding: 'utf8', maxBuffer: SAIDA_MAXIMA_EM_BYTES, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  return saida
    .split(/\r?\n/)
    .filter(Boolean)
    .map((linha) => {
      const [situacao, caminho, etapa = null, mensagem = null] = linha.split('\t');
      return { caminho, ok: situacao === 'OK', etapa, mensagem };
    });
}

function compilarSonda() {
  if (pastaDaSondaCompilada) return pastaDaSondaCompilada;
  const pasta = mkdtempSync(join(tmpdir(), 'irw-sonda-'));
  execFileSync(executavel('javac'), [
    '-encoding',
    'UTF-8',
    '-cp',
    jarsDoServidor().join(delimiter),
    '-d',
    pasta,
    FONTE_DA_SONDA,
  ]);
  pastaDaSondaCompilada = pasta;
  return pasta;
}

function jarsDoServidor() {
  const pasta = process.env.IRW_JR_LIB;
  const jars = readdirSync(pasta).filter((nome) => nome.toLowerCase().endsWith('.jar'));
  if (!jars.length) throw new Error(`Nenhum jar em IRW_JR_LIB (${pasta}).`);
  return jars.map((nome) => join(pasta, nome));
}

function executavel(nome) {
  return join(process.env.JAVA, 'bin', nome);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const resultados = validarNoJr400(process.argv.slice(2));
  for (const { caminho, ok, etapa, mensagem } of resultados) {
    console.log(ok ? `OK    ${caminho}` : `FALHA ${caminho} [${etapa}] ${mensagem}`);
  }
  process.exitCode = resultados.every((resultado) => resultado.ok) ? 0 : 1;
}
