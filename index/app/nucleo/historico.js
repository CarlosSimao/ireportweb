// Desfazer e refazer por snapshot do documentElement, uma pilha por documento. Uso interno de documentos.js.
// Cada passo guarda também a geração do conteúdo (para saber se voltou ao estado salvo) e um estado opaco da
// interface (ex.: caminhos dos nós selecionados), devolvido ao desfazer e ao refazer.

const LIMITE_DE_ESTADOS = 100;

export function criarHistorico(doc, limite = LIMITE_DE_ESTADOS) {
  const anteriores = [];
  const posteriores = [];
  let geracaoAtual = 0;
  let ultimaGeracao = 0;

  // Só empilha se alterar terminar bem; se falhar, o documento e as pilhas ficam como estavam.
  function aplicar(alterar, estadoDaInterface) {
    const raizAntes = doc.documentElement.cloneNode(true);
    try {
      alterar(doc);
      if (!doc.documentElement) throw new Error('A edição removeu a raiz do relatório.');
    } catch (falha) {
      restaurarSemEsconder(falha, raizAntes);
    }
    anteriores.push({ raiz: raizAntes, geracao: geracaoAtual, estado: estadoDaInterface });
    if (anteriores.length > limite) anteriores.shift();
    posteriores.length = 0;
    geracaoAtual = ++ultimaGeracao;
  }

  function restaurarSemEsconder(falha, raizAntes) {
    try {
      trocarRaiz(doc, raizAntes);
    } catch (falhaAoRestaurar) {
      throw new AggregateError(
        [falha, falhaAoRestaurar],
        'A edição falhou e o documento não pôde ser restaurado.',
      );
    }
    throw falha;
  }

  // Devolve {estado} do passo restaurado, ou null se a pilha de origem está vazia.
  function mover(origem, destino, estadoDaInterface) {
    const passo = origem.pop();
    if (!passo) return null;
    destino.push({
      raiz: trocarRaiz(doc, passo.raiz),
      geracao: geracaoAtual,
      estado: estadoDaInterface,
    });
    geracaoAtual = passo.geracao;
    return { estado: passo.estado };
  }

  return {
    aplicar,
    desfazer: (estadoDaInterface) => mover(anteriores, posteriores, estadoDaInterface),
    refazer: (estadoDaInterface) => mover(posteriores, anteriores, estadoDaInterface),
    podeDesfazer: () => anteriores.length > 0,
    podeRefazer: () => posteriores.length > 0,
    geracao: () => geracaoAtual,
  };
}

// Põe novaRaiz no lugar da atual e devolve a que saiu. Sem raiz (uma edição a removeu), só insere.
// Remover antes de inserir: no @xmldom/xmldom, replaceChild na raiz deixa documentElement nulo.
function trocarRaiz(doc, novaRaiz) {
  const raizAtual = doc.documentElement;
  if (!raizAtual) {
    doc.appendChild(novaRaiz);
    return null;
  }
  const proximo = raizAtual.nextSibling;
  doc.removeChild(raizAtual);
  doc.insertBefore(novaRaiz, proximo);
  return raizAtual;
}
