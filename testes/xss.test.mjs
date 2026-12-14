// Varredura do código da interface (DESENHO.md 1.2, aceite 4 do card 2): HTML só entra na página como markup fixo.
// innerHTML/outerHTML/insertAdjacentHTML só com literal de string; nada de document.write, eval, new Function nem
// atributo on* por setAttribute. O comportamento real com o payload (xss.jrxml) é testado no Chrome (navegador.test.mjs).

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const PASTA_DO_APP = join(dirname(fileURLToPath(import.meta.url)), '..', 'index', 'app');
const LITERAL = String.raw`(['"])(?:(?!\1)[^\\\n]|\\.)*\1`;
const REGRAS = [
  {
    motivo: 'innerHTML/outerHTML com valor que não é literal',
    padrao: new RegExp(
      String.raw`\.(?:innerHTML|outerHTML)\s*\+?=(?!\s*${LITERAL}\s*(?:;|$))`,
      'm',
    ),
  },
  {
    motivo: 'insertAdjacentHTML com valor que não é literal',
    padrao: new RegExp(String.raw`\.insertAdjacentHTML\s*\([^,]+,(?!\s*${LITERAL}\s*,?\s*\))`),
  },
  { motivo: 'document.write', padrao: /\bdocument\.write(?:ln)?\s*\(/ },
  { motivo: 'eval ou new Function', padrao: /\beval\s*\(|\bnew\s+Function\s*\(/ },
  // onErrorType é atributo da image no JRXML (fábrica, card 8), não um evento do HTML: o único on* do esquema 4.0.0.
  {
    motivo: 'atributo on* por setAttribute',
    padrao: /\.setAttribute\s*\(\s*(['"`])on(?!ErrorType\1)/i,
  },
];

// Varre o arquivo inteiro, e não linha a linha: atribuição quebrada em várias linhas também é pega.
function infracoes(codigo) {
  return REGRAS.flatMap(({ motivo, padrao }) =>
    [...codigo.matchAll(new RegExp(padrao.source, `${padrao.flags}g`))].map(
      (achado) => `linha ${codigo.slice(0, achado.index).split('\n').length}: ${motivo}`,
    ),
  );
}

function arquivosJs(pasta) {
  return readdirSync(pasta, { withFileTypes: true }).flatMap((entrada) => {
    const caminho = join(pasta, entrada.name);
    if (entrada.isDirectory()) return arquivosJs(caminho);
    return entrada.name.endsWith('.js') ? [caminho] : [];
  });
}

test('a varredura pega os usos proibidos e deixa passar markup fixo', () => {
  const proibidos = [
    'no.innerHTML = texto;',
    'no.innerHTML = `<b>${nome}</b>`;',
    "no.innerHTML += '<b>' + nome;",
    'no.outerHTML = html;',
    "no.insertAdjacentHTML('beforeend', html);",
    "no.insertAdjacentHTML('beforeend', `<i>${x}</i>`);",
    'document.write(x);',
    'eval(codigo);',
    "new Function('a', corpo);",
    "no.setAttribute('onclick', acao);",
    'no.innerHTML =\n  texto;',
    "no.insertAdjacentHTML(\n  'beforeend',\n  html,\n);",
    "no\n  .setAttribute(\n    'onerror', x);",
    "no.setAttribute('onerrortypex', x);",
  ];
  for (const trecho of proibidos) assert.equal(infracoes(trecho).length, 1, trecho);
  const permitidos = [
    "no.innerHTML = '';",
    'no.innerHTML = "<hr>";',
    "no.insertAdjacentHTML('beforeend', '<hr>');",
    'no.textContent = texto;',
    "no.setAttribute('aria-label', texto);",
    "no.innerHTML =\n  '';",
    "no.insertAdjacentHTML(\n  'beforeend',\n  '<hr>',\n);",
    "imagem.setAttribute('onErrorType', 'Blank');",
  ];
  for (const trecho of permitidos) assert.deepEqual(infracoes(trecho), [], trecho);
});

test('nenhum arquivo .js do app usa HTML com valor variável', () => {
  const arquivos = arquivosJs(PASTA_DO_APP);
  assert.ok(
    arquivos.some((arquivo) => arquivo.includes(`${join('app', 'ui')}`)),
    'a pasta ui/ precisa existir',
  );
  const encontradas = arquivos.flatMap((arquivo) =>
    infracoes(readFileSync(arquivo, 'utf8')).map(
      (infracao) => `${relative(PASTA_DO_APP, arquivo)} ${infracao}`,
    ),
  );
  assert.deepEqual(encontradas, []);
});
