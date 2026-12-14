// Gera index/app/nucleo/esquema-jr400.js a partir dos XSD do JasperReports 4.0.0 (DESENHO.md 1.5).
// Os XSD em testes/xsd/ são cópias byte a byte do jasperreports-1.1.0.jar do servidor (que é o JR 4.0.0).
// Uso: node ferramentas/gerar-esquema.mjs
//
// É um módulo JS (export default) e não um .json: import de JSON exige Chrome 123+ (import attributes), e fetch
// tornaria o núcleo assíncrono.
//
// O esquema tem dois vocabulários:
// - xsd: jasperreport.xsd + components.xsd, para os arquivos com namespace;
// - dtd: jasperreport-dtd-compat.xsd, com que o JR 4.0.0 valida os arquivos com DOCTYPE. É mais antigo que o
//   jasperreport.xsd (ex.: band sem splitType, sem componentElement).
// Em cada um, o elemento é guardado pelo nome qualificado (jr:band, c:table) com:
// - atributos: {nome: {tipo?, valores?, padrao?, obrigatorio?}};
// - filhos: grupos na ordem da sequência do XSD. Os nomes de um mesmo grupo (uma choice) podem vir em qualquer ordem
//   entre si; um grupo inteiro vem antes do seguinte.

import { DOMParser } from '@xmldom/xmldom';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const NS_XSD = 'http://www.w3.org/2001/XMLSchema';
// O XSD das DTD (sem namespace) usa o prefixo jr, como o principal.
const PREFIXOS = new Map([
  ['http://jasperreports.sourceforge.net/jasperreports', 'jr'],
  ['http://jasperreports.sourceforge.net/jasperreports/components', 'c'],
  [null, 'jr'],
]);
const NO_ELEMENTO = 1;

const PASTA_DO_PROJETO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PASTA_DOS_XSD = join(PASTA_DO_PROJETO, 'testes', 'xsd');
const XSD_POR_VOCABULARIO = {
  xsd: ['jasperreport.xsd', 'components.xsd'],
  dtd: ['jasperreport-dtd-compat.xsd'],
};
export const ARQUIVO_DO_ESQUEMA = join(
  PASTA_DO_PROJETO,
  'index',
  'app',
  'nucleo',
  'esquema-jr400.js',
);
// Nomes declarados em mais de um lugar com atributos diferentes; a consulta é por nome, então os atributos se somam.
// jr:valueExpression: global (gráficos, sem atributos) e local em genericElementParameter (com class). Limite: class
// num valueExpression de gráfico passa no cliente e só o servidor recusa. Um nome novo aqui precisa de decisão.
const DECLARACOES_SOMADAS = ['jr:valueExpression'];

// Texto do esquema-jr400.js que os XSD de testes/xsd/ geram.
export function gerarEsquemaJr400() {
  const vocabularios = Object.entries(XSD_POR_VOCABULARIO).map(([vocabulario, arquivos]) => [
    vocabulario,
    gerarVocabulario(arquivos.map((arquivo) => readFileSync(join(PASTA_DOS_XSD, arquivo), 'utf8'))),
  ]);
  return formatarEsquema(Object.fromEntries(vocabularios));
}

// Uma linha por elemento: o diff do arquivo gerado mostra só o que mudou.
function formatarEsquema(vocabularios) {
  const cabecalho =
    '// Gerado por ferramentas/gerar-esquema.mjs a partir dos XSD do JR 4.0.0. Não editar à mão.\n' +
    '// Derivado dos esquemas do JasperReports 4.0.0, Copyright (C) 2001 - 2011 Jaspersoft Corporation, licenciados sob\n' +
    '// a GNU Lesser General Public License, versão 3 (https://www.gnu.org/licenses/lgpl-3.0.html); este arquivo segue\n' +
    '// a mesma licença. O restante do iReportWeb é MIT (LICENSE e NOTICE do repositório).\n';
  const blocos = Object.entries(vocabularios).map(([vocabulario, elementos]) => {
    const linhas = Object.entries(elementos).map(
      ([nome, definicao]) => `    ${JSON.stringify(nome)}: ${JSON.stringify(definicao)}`,
    );
    return `  ${JSON.stringify(vocabulario)}: {\n${linhas.join(',\n')}\n  }`;
  });
  return `${cabecalho}export default {\n${blocos.join(',\n')}\n};\n`;
}

// Recebe o texto dos XSD de um vocabulário e devolve {"jr:band": {atributos, filhos}, ...}, em ordem alfabética.
function gerarVocabulario(textosDosXsd) {
  const globais = indexarGlobais(textosDosXsd.map(lerXml));
  const elementos = new Map();
  const leitor = criarLeitor(globais, elementos);
  for (const [nome, no] of globais.elementos) {
    if (no.getAttribute('abstract') !== 'true') registrar(elementos, nome, leitor.lerElemento(no));
  }
  return Object.fromEntries([...elementos].sort(([a], [b]) => (a < b ? -1 : 1)));
}

function lerXml(texto) {
  const lancar = (mensagem) => {
    throw new Error(mensagem);
  };
  const errorHandler = { warning: lancar, error: lancar, fatalError: lancar };
  return new DOMParser({ errorHandler }).parseFromString(texto, 'application/xml');
}

function filhosXsd(no, nome) {
  const lista = [];
  for (let filho = no.firstChild; filho; filho = filho.nextSibling) {
    const ehXsd = filho.nodeType === NO_ELEMENTO && filho.namespaceURI === NS_XSD;
    if (ehXsd && (nome === undefined || filho.localName === nome)) lista.push(filho);
  }
  return lista;
}

function filhoXsd(no, nome) {
  return filhosXsd(no, nome)[0] ?? null;
}

// QName do XSD ("jr:band", "string") para "jr:band", ou {embutido: "string"} para os tipos do próprio XSD.
function resolverNome(no, valor) {
  const [prefixo, local] = valor.includes(':') ? valor.split(':') : [null, valor];
  const namespace = no.lookupNamespaceURI(prefixo ?? '') || null;
  if (namespace === NS_XSD) return { embutido: local };
  if (!PREFIXOS.has(namespace))
    throw new Error(`Namespace desconhecido em "${valor}": ${namespace}.`);
  return `${PREFIXOS.get(namespace)}:${local}`;
}

function nomeDeclarado(no) {
  const namespace = no.ownerDocument.documentElement.getAttribute('targetNamespace') || null;
  return `${PREFIXOS.get(namespace)}:${no.getAttribute('name')}`;
}

function indexarGlobais(esquemas) {
  const globais = { elementos: new Map(), tipos: new Map(), substitutos: new Map() };
  for (const esquema of esquemas) {
    for (const no of filhosXsd(esquema.documentElement)) {
      if (no.localName === 'element') indexarElementoGlobal(globais, no);
      if (no.localName === 'complexType' || no.localName === 'simpleType')
        globais.tipos.set(nomeDeclarado(no), no);
    }
  }
  return globais;
}

function indexarElementoGlobal(globais, no) {
  globais.elementos.set(nomeDeclarado(no), no);
  const grupo = no.getAttribute('substitutionGroup');
  if (!grupo) return;
  const cabeca = resolverNome(no, grupo);
  globais.substitutos.set(cabeca, [...(globais.substitutos.get(cabeca) ?? []), nomeDeclarado(no)]);
}

// O mesmo nome declarado em mais de um lugar precisa ter a mesma definição, salvo os de DECLARACOES_SOMADAS.
function registrar(elementos, nome, definicao) {
  const existente = elementos.get(nome);
  if (existente && JSON.stringify(existente.filhos) !== JSON.stringify(definicao.filhos)) {
    throw new Error(`Elemento ${nome} tem duas ordens de filhos diferentes no XSD.`);
  }
  const atributosDiferentes =
    existente && JSON.stringify(existente.atributos) !== JSON.stringify(definicao.atributos);
  if (atributosDiferentes && !DECLARACOES_SOMADAS.includes(nome)) {
    throw new Error(`Elemento ${nome} tem atributos diferentes em duas declarações do XSD.`);
  }
  elementos.set(nome, {
    ...definicao,
    atributos: { ...existente?.atributos, ...definicao.atributos },
  });
}

function criarLeitor(globais, elementos) {
  function lerElemento(no) {
    const tipoEmLinha = filhoXsd(no, 'complexType');
    if (tipoEmLinha) return lerTipoComplexo(tipoEmLinha);
    const tipo = no.getAttribute('type') && tipoNomeado(no, no.getAttribute('type'));
    if (tipo?.localName === 'complexType') return lerTipoComplexo(tipo);
    return { atributos: {}, filhos: [] };
  }

  function tipoNomeado(no, valor) {
    const nome = resolverNome(no, valor);
    return typeof nome === 'string' ? globais.tipos.get(nome) : null;
  }

  // Extensão: o conteúdo do tipo base vem antes do conteúdo acrescentado (regra do XSD).
  function lerTipoComplexo(tipo) {
    const extensao = filhoXsd(filhoXsd(tipo, 'complexContent') ?? tipo, 'extension');
    const corpo = extensao ?? tipo;
    const definicao = extensao
      ? lerTipoComplexo(tipoNomeado(extensao, extensao.getAttribute('base')))
      : { atributos: {}, filhos: [] };
    for (const particula of filhosXsd(corpo)) {
      if (particula.localName === 'sequence')
        definicao.filhos.push(...gruposDaSequencia(particula));
      if (particula.localName === 'choice' || particula.localName === 'all')
        definicao.filhos.push(nomesDaParticula(particula));
    }
    for (const atributo of filhosXsd(corpo, 'attribute')) {
      definicao.atributos[atributo.getAttribute('name')] = lerAtributo(atributo);
    }
    return definicao;
  }

  function gruposDaSequencia(sequencia) {
    return filhosXsd(sequencia).flatMap((particula) => {
      if (particula.localName === 'sequence') return gruposDaSequencia(particula);
      if (particula.localName === 'element') return [nomesDoElemento(particula)];
      return [nomesDaParticula(particula)];
    });
  }

  function nomesDaParticula(particula) {
    return filhosXsd(particula).flatMap((filho) =>
      filho.localName === 'element' ? nomesDoElemento(filho) : nomesDaParticula(filho),
    );
  }

  // Referência a elemento abstrato vale pelos membros do grupo de substituição (jr:component → c:table...).
  // Elemento local é registrado aqui, porque só existe dentro do tipo que o declara.
  function nomesDoElemento(no) {
    if (no.getAttribute('ref')) {
      const nome = resolverNome(no, no.getAttribute('ref'));
      return globais.substitutos.get(nome) ?? [nome];
    }
    const nome = nomeDeclarado(no);
    registrar(elementos, nome, lerElemento(no));
    return [nome];
  }

  function lerAtributo(atributo) {
    const descricao = {};
    const tipo = atributo.getAttribute('type');
    const tipoSimples = filhoXsd(atributo, 'simpleType') ?? (tipo && tipoNomeado(atributo, tipo));
    const restricao = tipoSimples && filhoXsd(tipoSimples, 'restriction');
    const nomeDoTipo = restricao
      ? resolverNome(restricao, restricao.getAttribute('base'))
      : tipo && resolverNome(atributo, tipo);
    if (nomeDoTipo?.embutido) descricao.tipo = nomeDoTipo.embutido;
    const valores = restricao
      ? filhosXsd(restricao, 'enumeration').map((e) => e.getAttribute('value'))
      : [];
    if (valores.length) descricao.valores = valores;
    if (atributo.hasAttribute('default')) descricao.padrao = atributo.getAttribute('default');
    if (atributo.getAttribute('use') === 'required') descricao.obrigatorio = true;
    return descricao;
  }

  return { lerElemento };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  writeFileSync(ARQUIVO_DO_ESQUEMA, gerarEsquemaJr400());
  console.log(`Gerado ${ARQUIVO_DO_ESQUEMA}`);
}
