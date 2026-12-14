// Preferências da interface em localStorage com o prefixo "ireportweb:" (DESENHO.md 2.7). O storage pode estar
// bloqueado no iframe: sem ele, as preferências simplesmente não persistem.

const PREFIXO = 'ireportweb:';

export function lerPreferencia(chave) {
  try {
    return localStorage.getItem(PREFIXO + chave);
  } catch {
    return null;
  }
}

export function gravarPreferencia(chave, valor) {
  try {
    localStorage.setItem(PREFIXO + chave, valor);
  } catch {
    // Storage bloqueado ou cheio: a preferência vale só nesta sessão.
  }
}
