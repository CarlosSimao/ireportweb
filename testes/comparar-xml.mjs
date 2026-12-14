// Equivalência canônica (DESENHO.md 1.4): mesma árvore de elementos e ordem, mesmo conjunto de atributos, mesmo
// texto e CDATA, comentários e DOCTYPE iguais. Espaços entre elementos podem mudar.

const NO_ELEMENTO = 1;
const NO_TEXTO = 3;
const NO_INSTRUCAO = 7;
const NO_DOCTYPE = 10;
const MAXIMO_DE_DIFERENCAS = 20;

// Devolve a lista de diferenças; vazia quando os documentos são equivalentes.
export function diferencasCanonicas(docA, docB) {
  const diferencas = [];
  compararListas(nosDoDocumento(docA), nosDoDocumento(docB), '', diferencas);
  return diferencas.slice(0, MAXIMO_DE_DIFERENCAS);
}

function nosDoDocumento(doc) {
  return Array.from(doc.childNodes).filter(
    (no) => no.nodeType !== NO_TEXTO && !(no.nodeType === NO_INSTRUCAO && no.target === 'xml'),
  );
}

function nosSignificativos(elemento) {
  return Array.from(elemento.childNodes).filter(
    (no) => !(no.nodeType === NO_TEXTO && !no.data.trim()),
  );
}

function compararListas(listaA, listaB, caminho, diferencas) {
  if (listaA.length !== listaB.length) {
    diferencas.push(`${caminho}: ${listaA.length} nós × ${listaB.length} nós`);
    return;
  }
  listaA.forEach((no, indice) =>
    compararNos(no, listaB[indice], `${caminho}/${indice}`, diferencas),
  );
}

function compararNos(a, b, caminho, diferencas) {
  const assinaturaA = assinatura(a);
  const assinaturaB = assinatura(b);
  if (assinaturaA !== assinaturaB) {
    diferencas.push(`${caminho}: ${assinaturaA} × ${assinaturaB}`);
    return;
  }
  if (a.nodeType === NO_ELEMENTO) {
    compararListas(
      nosSignificativos(a),
      nosSignificativos(b),
      `${caminho}<${a.localName}>`,
      diferencas,
    );
  }
}

function assinatura(no) {
  if (no.nodeType === NO_ELEMENTO) {
    const atributos = Array.from(no.attributes)
      .map((atributo) => `${atributo.name}=${JSON.stringify(atributo.value)}`)
      .sort();
    return `elemento {${no.namespaceURI || ''}}${no.localName} [${atributos.join(' ')}]`;
  }
  if (no.nodeType === NO_DOCTYPE) {
    return `doctype ${no.name} ${semAspas(no.publicId)} ${semAspas(no.systemId)}`;
  }
  // Sem normalizar quebras: o parser já troca CR literal por \n, e um \r restante veio de &#13; e precisa sobreviver.
  return `${no.nodeName} ${JSON.stringify(String(no.data ?? ''))}`;
}

// O @xmldom/xmldom 0.8 devolve publicId e systemId com as aspas do arquivo.
function semAspas(texto) {
  return String(texto ?? '').replace(/^["']|["']$/g, '');
}
