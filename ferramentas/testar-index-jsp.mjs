// Compila o Java do index.jsp com javac 8 e roda as funções dele com dublês.
// O bloco <%! %> entra no molde ferramentas/sonda/VerificadorJsp.java; os falsos das classes do ERP
// (AuthenticationInfo, MGEAuthorizationManager, JapeSession) ficam numa pasta própria, para rodar com ou sem eles.
// Variáveis: JAVA (JDK 1.8), IRW_JR_LIB (jars do servidor: o JSP usa o JasperReports para a validar-carga),
// IRW_SERVLET_API (jar da servlet API 4.0) e IRW_XERCES (xercesImpl 2.12, o mesmo parser XML do WildFly do servidor,
// em que o processamento seguro é testado). Sem alguma delas, os testes do verificador são ignorados com aviso.

import { execFile, execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const PASTA_DO_PROJETO = join(dirname(fileURLToPath(import.meta.url)), '..');
export const CAMINHO_DO_JSP = join(PASTA_DO_PROJETO, 'index', 'index.jsp');
const MOLDE = join(PASTA_DO_PROJETO, 'ferramentas', 'sonda', 'VerificadorJsp.java');
const PASTA_DOS_FALSOS = join(PASTA_DO_PROJETO, 'ferramentas', 'sonda', 'falsos');
const SAIDA_MAXIMA_EM_BYTES = 16 * 1024 * 1024;
const PRAZO_DO_JAVA_MS = 60000;
const executarArquivo = promisify(execFile);

const servletApi = () => process.env.IRW_SERVLET_API ?? '';
const xerces = () => process.env.IRW_XERCES ?? '';

export function verificadorDisponivel() {
  return Boolean(
    process.env.JAVA && process.env.IRW_JR_LIB && existsSync(servletApi()) && existsSync(xerces()),
  );
}

export const MOTIVO_SEM_VERIFICADOR =
  'Verificador do index.jsp ignorado: defina JAVA (JDK 1.8), IRW_JR_LIB (jars do servidor), IRW_SERVLET_API (servlet API 4.0) e IRW_XERCES (xercesImpl 2.12).';

let compilado = null;

// Classe de teste com as importações e as declarações do JSP. Devolve {classes, falsos}: pastas para o classpath.
function compilarVerificador() {
  if (compilado) return compilado;
  const jsp = readFileSync(CAMINHO_DO_JSP, 'utf8');
  const importacoes = [...jsp.matchAll(/<%@ page import="([^"]+)" %>/g)].map(
    (m) => `import ${m[1]};`,
  );
  const declaracoes = jsp.match(/<%!([\s\S]*?)%>/)[1];
  const fonte = readFileSync(MOLDE, 'utf8')
    .replace('// IMPORTACOES_DO_JSP', importacoes.join('\n'))
    .replace('    // DECLARACOES_DO_JSP', declaracoes);
  const pasta = mkdtempSync(join(tmpdir(), 'irw-jsp-'));
  const classes = join(pasta, 'classes');
  const falsos = join(pasta, 'falsos');
  mkdirSync(classes);
  mkdirSync(falsos);
  writeFileSync(join(pasta, 'VerificadorJsp.java'), fonte);
  const javac = (destino, arquivos, classpath) =>
    execFileSync(
      executavel('javac'),
      [
        '-encoding',
        'UTF-8',
        '-source',
        '8',
        '-target',
        '8',
        '-cp',
        classpath,
        '-d',
        destino,
        ...arquivos,
      ],
      {
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
  javac(falsos, fontesDosFalsos(), xerces());
  javac(
    classes,
    [join(pasta, 'VerificadorJsp.java')],
    [servletApi(), xerces(), ...jarsDoServidor()].join(delimiter),
  );
  compilado = { classes, falsos };
  return compilado;
}

/*
 * Roda um comando do VerificadorJsp (assíncrono: o teste de XXE mantém um servidor HTTP vivo no mesmo processo).
 * comFalsos: põe os falsos do ERP no classpath; propriedades: -D da JVM (ex.: falso.siglas=C).
 */
export async function executarVerificador(
  argumentos,
  { comFalsos = true, propriedades = {} } = {},
) {
  const { classes, falsos } = compilarVerificador();
  const classpath = [
    classes,
    ...(comFalsos ? [falsos] : []),
    servletApi(),
    xerces(),
    ...jarsDoServidor(),
  ].join(delimiter);
  const definicoes = Object.entries(propriedades).map(([chave, valor]) => `-D${chave}=${valor}`);
  const { stdout } = await executarArquivo(
    executavel('java'),
    [
      '-Djava.awt.headless=true',
      '-Dfile.encoding=UTF-8',
      ...definicoes,
      '-cp',
      classpath,
      'VerificadorJsp',
      ...argumentos,
    ],
    { encoding: 'utf8', maxBuffer: SAIDA_MAXIMA_EM_BYTES, timeout: PRAZO_DO_JAVA_MS },
  );
  return stdout;
}

function fontesDosFalsos() {
  return readdirSync(PASTA_DOS_FALSOS, { recursive: true })
    .filter((nome) => nome.endsWith('.java'))
    .map((nome) => join(PASTA_DOS_FALSOS, nome));
}

function jarsDoServidor() {
  const pasta = process.env.IRW_JR_LIB;
  return readdirSync(pasta)
    .filter((nome) => nome.toLowerCase().endsWith('.jar'))
    .map((nome) => join(pasta, nome));
}

function executavel(nome) {
  return join(process.env.JAVA, 'bin', nome);
}
