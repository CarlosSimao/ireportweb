// Acesso ao DOM do JRXML. Usa só DOM Core (nível 2) para rodar igual no navegador e no Node (@xmldom/xmldom).
// Toda comparação de nome considera o namespace do documento: nulo nos arquivos com DTD, o do JasperReports nos demais.

export const NS_JASPER = 'http://jasperreports.sourceforge.net/jasperreports';

const NO_ELEMENTO = 1;
const FIM_DE_CDATA = ']]>';

export function namespaceDoDocumento(doc) {
  return doc.documentElement.namespaceURI || null;
}

export function ehElemento(no, nome) {
  return (
    no.nodeType === NO_ELEMENTO &&
    no.localName === nome &&
    (no.namespaceURI || null) === namespaceDoDocumento(no.ownerDocument)
  );
}

// Sem nome, devolve todos os filhos elemento, inclusive os de outro namespace (componentes jr:).
export function filhos(no, nome) {
  const lista = [];
  for (let filho = no.firstChild; filho; filho = filho.nextSibling) {
    if (nome === undefined ? filho.nodeType === NO_ELEMENTO : ehElemento(filho, nome))
      lista.push(filho);
  }
  return lista;
}

export function filho(no, nome) {
  for (let atual = no.firstChild; atual; atual = atual.nextSibling) {
    if (ehElemento(atual, nome)) return atual;
  }
  return null;
}

// Nó criado em outro namespace faz o XMLSerializer emitir xmlns e o servidor recusa o arquivo.
export function criarElemento(doc, nome) {
  return doc.createElementNS(namespaceDoDocumento(doc), nome);
}

// "]]>" não pode ficar dentro de uma seção CDATA: o texto é dividido em seções vizinhas (]]]]><![CDATA[>).
// Quebras viram \n, como o parser faria ao reler: CDATA não guarda \r.
export function definirTextoCdata(elemento, texto) {
  while (elemento.firstChild) elemento.removeChild(elemento.firstChild);
  const partes = texto.replace(/\r\n?/g, '\n').split(FIM_DE_CDATA);
  partes.forEach((parte, indice) => {
    const inicio = indice === 0 ? '' : '>';
    const fim = indice === partes.length - 1 ? '' : ']]';
    elemento.appendChild(elemento.ownerDocument.createCDATASection(inicio + parte + fim));
  });
}

// Caminho de índices em childNodes a partir do documentElement; serve para reencontrar o nó depois de desfazer.
export function caminhoDoNo(no) {
  const raiz = no.ownerDocument.documentElement;
  const caminho = [];
  for (let atual = no; atual !== raiz; atual = atual.parentNode) {
    if (!atual) throw new Error('O nó não está dentro do relatório.');
    let indice = 0;
    for (let irmao = atual.previousSibling; irmao; irmao = irmao.previousSibling) indice++;
    caminho.unshift(indice);
  }
  return caminho;
}

export function noPeloCaminho(doc, caminho) {
  let atual = doc.documentElement;
  for (const indice of caminho) {
    atual = atual?.childNodes[indice];
  }
  return atual ?? null;
}

// O nó ainda faz parte do documento? Desfazer e refazer trocam a raiz, e os nós do estado anterior ficam soltos.
// Serve para filtrar listas guardadas antes (documento.conversoes, ocorrências das regras).
export function estaNoDocumento(no) {
  let atual = no;
  while (atual.parentNode) atual = atual.parentNode;
  return atual === no.ownerDocument;
}
