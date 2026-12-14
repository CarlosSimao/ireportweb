import assert from 'node:assert/strict';
import { test } from 'node:test';
import { iniciarServidor } from '../ferramentas/servidor-dev.mjs';

test('servidor-dev: URL malformada dá 400, caminho fora da pasta não é servido e o servidor continua de pé', async () => {
  const servidor = await iniciarServidor(0);
  const endereco = `http://127.0.0.1:${servidor.address().port}`;
  try {
    assert.equal((await fetch(`${endereco}/%E0%A4%A`)).status, 400);
    // ".." é resolvido a partir da raiz servida; caminho absoluto de disco é recusado (403 no Windows, 404 fora dele).
    assert.notEqual((await fetch(`${endereco}/C:/Windows/win.ini`)).status, 200);
    const casca = await fetch(`${endereco}/`);
    assert.equal(casca.status, 200);
    assert.match(await casca.text(), /principal\.js/);
  } finally {
    servidor.close();
  }
});
