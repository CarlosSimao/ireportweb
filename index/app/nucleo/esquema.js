// Consulta ao esquema do JR 4.0.0 (esquema-jr400.js, gerado por ferramentas/gerar-esquema.mjs a partir dos XSD do
// jar do servidor). Arquivo com namespace usa o vocabulário do jasperreport.xsd; arquivo com DOCTYPE, o do
// jasperreport-dtd-compat.xsd, que é com o que o JR 4.0.0 valida cada um.

import dados from './esquema-jr400.js';
import { filhos, namespaceDoDocumento } from './dom.js';

export const NS_COMPONENTES = 'http://jasperreports.sourceforge.net/jasperreports/components';

// {atributos: {nome: {tipo?, valores?, padrao?, obrigatorio?}}, filhos: [[nomes qualificados], ...]}, ou null se o
// elemento não existe no JR 4.0.0 (inclusive se está no namespace errado para o documento).
export function definicao(no) {
  const nome = nomeQualificado(no);
  return (nome && vocabulario(no.ownerDocument)[nome]) ?? null;
}

// Como definicao(no), pelo nome qualificado (jr:font), para um nó que ainda não existe no documento.
export function definicaoPorNome(doc, nome) {
  return vocabulario(doc)[nome] ?? null;
}

// Nó antes do qual um novo filho entra (para insertBefore), ou null para inserir no fim. nomeDoFilho é o nome local
// de um elemento no namespace do documento, ou o nome qualificado (c:codeExpression, dos componentes). Os filhos que o
// esquema não conhece não mudam a posição.
export function posicaoDeInsercao(pai, nomeDoFilho) {
  const grupos = definicao(pai)?.filhos ?? [];
  const grupoDoNovo = indiceDoGrupo(grupos, qualificar(nomeDoFilho));
  if (grupoDoNovo < 0) {
    throw new Error(`O JR 4.0.0 não aceita ${nomeDoFilho} dentro de ${pai.localName}.`);
  }
  return (
    filhos(pai).find((filho) => indiceDoGrupo(grupos, nomeQualificado(filho)) > grupoDoNovo) ?? null
  );
}

function vocabulario(doc) {
  return namespaceDoDocumento(doc) === null ? dados.dtd : dados.xsd;
}

// jr:band (namespace do documento), c:table (componentes) ou null (namespace que o JR 4.0.0 não conhece).
export function nomeQualificado(no) {
  const namespace = no.namespaceURI || null;
  if (namespace === namespaceDoDocumento(no.ownerDocument)) return `jr:${no.localName}`;
  if (namespace === NS_COMPONENTES) return `c:${no.localName}`;
  return null;
}

// Nome local do namespace do documento (band) vira jr:band; o já qualificado (c:barbecue) fica como está.
export function qualificar(nome) {
  return nome.includes(':') ? nome : `jr:${nome}`;
}

function indiceDoGrupo(grupos, nome) {
  return grupos.findIndex((grupo) => grupo.includes(nome));
}
