// Contraste dos tokens de tema (DESENHO.md 2.6 e 2.9): texto com AA (4,5:1) e elementos gráficos (foco, seleção,
// divisor de banda) com 3:1, nos dois temas. Lê os valores do próprio base.css.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const BASE_CSS = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '..', 'index', 'app', 'base.css'),
  'utf8',
);
const MINIMO_TEXTO = 4.5;
const MINIMO_GRAFICO = 3;
const LIMIAR_LINEAR = 0.03928;
const PARES_DE_TEXTO = [
  ['texto', 'fundo'],
  ['texto', 'painel'],
  ['texto', 'painel-2'],
  ['texto-2', 'fundo'],
  ['texto-2', 'painel'],
  ['texto-2', 'painel-2'],
  ['destaque-texto', 'fundo'],
  ['destaque-texto', 'painel'],
  ['destaque-texto', 'painel-2'],
  ['texto-no-destaque', 'destaque'],
  ['aviso', 'painel'],
];
const PARES_GRAFICOS = [
  ['destaque', 'fundo'],
  ['destaque', 'painel'],
  ['banda', 'pagina'],
  ['banda', 'fundo'],
  ['banda', 'margem'],
];

function tokensDoTema(tema) {
  const bloco = new RegExp(String.raw`\[data-theme='${tema}'\]\s*\{([^}]*)\}`).exec(BASE_CSS)[1];
  return Object.fromEntries(
    [...bloco.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\s*;/gi)].map(([, nome, cor]) => [nome, cor]),
  );
}

function luminancia(cor) {
  const [r, g, b] = [1, 3, 5].map((inicio) => {
    const canal = parseInt(cor.slice(inicio, inicio + 2), 16) / 255;
    return canal <= LIMIAR_LINEAR ? canal / 12.92 : ((canal + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contraste(a, b) {
  const [clara, escura] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (clara + 0.05) / (escura + 0.05);
}

for (const tema of ['escuro', 'claro']) {
  test(`contraste dos tokens no tema ${tema}`, () => {
    const tokens = tokensDoTema(tema);
    const falhas = [
      ...PARES_DE_TEXTO.map((par) => [...par, MINIMO_TEXTO]),
      ...PARES_GRAFICOS.map((par) => [...par, MINIMO_GRAFICO]),
    ]
      .map(([frente, fundo, minimo]) => ({
        par: `${frente}/${fundo}`,
        razao: contraste(tokens[frente], tokens[fundo]),
        minimo,
      }))
      .filter(({ razao, minimo }) => !(razao >= minimo));
    assert.deepEqual(falhas, []);
  });
}
