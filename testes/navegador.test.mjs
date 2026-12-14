// Roda testes/navegador.html no Chrome headless (round-trip com o DOMParser/XMLSerializer do Chrome e XSS na
// interface real). Usa IRW_CHROME ou o Chrome instalado no lugar padrão; sem Chrome, o teste é ignorado com aviso.

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { iniciarServidor } from '../ferramentas/servidor-dev.mjs';
import {
  MOTIVO_SEM_SONDA,
  sondaDisponivel,
  validarNoJr400,
} from '../ferramentas/validar-jr400.mjs';

const PASTA_DAS_AMOSTRAS = join(dirname(fileURLToPath(import.meta.url)), 'amostras');
// Tempo virtual (avança com os temporizadores da página): a suíte usa uns 10 s; a folga cobre a máquina carregada,
// em que as esperas por condição dão mais voltas. Página que termina antes não espera o resto.
const TEMPO_VIRTUAL_MS = 60000;
const TEMPO_LIMITE_MS = 90000;
// O --dump-dom devolve a página inteira, com o canvas das amostras abertas.
const SAIDA_MAXIMA_DO_CHROME = 64 * 1024 * 1024;
const CANDIDATOS_DO_CHROME = [
  process.env.IRW_CHROME,
  process.env.LOCALAPPDATA &&
    join(process.env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'),
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean);
const CHROME = CANDIDATOS_DO_CHROME.find((caminho) => existsSync(caminho));
const RESULTADO = /<pre id="resultado-dos-testes">([\s\S]*?)<\/pre>/;
const BAIXADOS = /<pre id="arquivos-baixados">([\s\S]*?)<\/pre>/;
const PROGRESSO = /<pre id="progresso-dos-testes"[^>]*>([\s\S]*?)<\/pre>/;

function desfazerEntidades(texto) {
  return texto
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&amp;', '&');
}

async function rodarNoChrome(url) {
  const perfil = mkdtempSync(join(tmpdir(), 'irw-chrome-'));
  try {
    const { stdout } = await promisify(execFile)(
      CHROME,
      [
        '--headless=new',
        '--disable-gpu',
        '--no-first-run',
        `--user-data-dir=${perfil}`,
        `--virtual-time-budget=${TEMPO_VIRTUAL_MS}`,
        '--dump-dom',
        url,
      ],
      { timeout: TEMPO_LIMITE_MS, maxBuffer: SAIDA_MAXIMA_DO_CHROME },
    );
    return stdout;
  } finally {
    rmSync(perfil, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

// Aceite 2 do card 11: o que a interface baixou carrega e compila na sonda.
function passarNaSonda(baixados) {
  assert.ok(baixados.length > 0, 'nenhum arquivo baixado pela interface');
  const pasta = mkdtempSync(join(tmpdir(), 'irw-baixados-'));
  try {
    const caminhos = baixados.map(({ nome, texto }, indice) => {
      const caminho = join(pasta, `${indice}-${nome}`);
      writeFileSync(caminho, texto, 'utf8');
      return caminho;
    });
    assert.deepEqual(
      validarNoJr400(caminhos).filter(({ ok }) => !ok),
      [],
    );
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
}

test(
  'navegador: round-trip das amostras no Chrome e XSS na interface',
  {
    skip: CHROME ? false : 'Chrome não encontrado (defina IRW_CHROME)',
    timeout: TEMPO_LIMITE_MS + 10000,
  },
  async (contexto) => {
    const amostras = readdirSync(PASTA_DAS_AMOSTRAS).filter((nome) => nome.endsWith('.jrxml'));
    const servidor = await iniciarServidor(0);
    try {
      const url = `http://127.0.0.1:${servidor.address().port}/testes/navegador.html?amostras=${amostras.join(',')}`;
      const dom = await rodarNoChrome(url);
      const achado = RESULTADO.exec(dom);
      const progresso = PROGRESSO.exec(dom);
      assert.ok(
        achado,
        `a página de testes não publicou o resultado (progresso: ${progresso ? desfazerEntidades(progresso[1]) : 'nenhum'})`,
      );
      const resultados = JSON.parse(desfazerEntidades(achado[1]));
      const falhas = resultados.filter(({ ok }) => !ok);
      contexto.diagnostic(
        `${resultados.length - falhas.length}/${resultados.length} verificações no Chrome`,
      );
      // O nome de cada falha vai também para o diagnóstico, numa linha só: a diferença do assert é truncada por quem
      // resume a saída, e uma falha intermitente sem nome não tem como ser investigada (card 18).
      for (const { nome, detalhe } of falhas)
        contexto.diagnostic(`FALHOU: ${nome}${detalhe ? ` (${detalhe.slice(0, 300)})` : ''}`);
      assert.deepEqual(falhas, []);
      await contexto.test(
        'card 11: arquivos baixados pela interface carregam e compilam no JR 4.0.0',
        { skip: sondaDisponivel() ? false : MOTIVO_SEM_SONDA },
        () => passarNaSonda(JSON.parse(desfazerEntidades(BAIXADOS.exec(dom)[1]))),
      );
    } finally {
      servidor.close();
    }
  },
);
