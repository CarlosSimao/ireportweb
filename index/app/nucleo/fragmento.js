// Fragmento XML da área de transferência (card 7): os elementos copiados viram texto (text/plain), e o texto colado,
// de outro documento aberto, de outra aba do navegador ou de um editor de texto, vira elementos do documento de
// destino. Funções puras sobre o DOM (DOM Core), testadas no Node. Fica fora de geometria.js porque usa as conversões
// de compatibilidade.js, que já importa geometria.js.

import { conversoesParaJr400 } from './compatibilidade.js';
import { datasetDoContexto, nomesDoDataset } from './dados.js';
import { NS_JASPER, criarElemento, ehElemento, filhos } from './dom.js';
import {
  caixaAbsoluta,
  contentorDoElemento,
  definirGeometria,
  ordemDoDocumento,
  origemDoContentor,
  semDescendentesDeOutros,
} from './geometria.js';
import { reportElementDe } from './relatorio.js';
import { ErroDeXml, analisarJrxml } from './xml.js';

const NO_ELEMENTO = 1;
const NS_COMPONENTES = 'http://jasperreports.sourceforge.net/jasperreports/components';
const DECLARACAO_XML = /^\s*<\?xml[^>]*\?>/;
const REFERENCIA_NA_EXPRESSAO = /\$([FPV])!?\{([^}]+)\}/g;
const TEXTO_PROIBIDO_NO_FRAGMENTO = /<!(DOCTYPE|ENTITY)/i;

// Os elementos serializados, um por linha, na ordem do documento (a ordem z). O x/y fica relativo ao contentor do
// primeiro: quem vem de outro contentor guarda a posição que tinha na página em relação a ele.
export function fragmentoDosElementos(nos) {
  const lista = ordemDoDocumento(semDescendentesDeOutros(nos));
  const contentorDoPrimeiro = contentorDoElemento(lista[0]);
  const base = origemDoContentor(contentorDoPrimeiro);
  const serializador = new XMLSerializer();
  return lista
    .map((no) => {
      const copia = no.cloneNode(true);
      if (contentorDoElemento(no) !== contentorDoPrimeiro) {
        const caixa = caixaAbsoluta(no);
        definirGeometria(copia, { x: caixa.x - base.x, y: caixa.y - base.y });
      }
      return serializador.serializeToString(copia);
    })
    .join('\n');
}

// Elementos gráficos (e elementGroup) do texto colado, soltos e já no documento de destino: conversões do JR 4.0.0
// aplicadas (DESENHO.md 1.5; tira o uuid) e o namespace do destino (nulo no arquivo com DTD). O resto do texto é
// ignorado. Lança ErroDeXml (ou ErroDeAbertura) se o texto não for XML. conversoes: mensagens, para exibir por
// textContent.
export function elementosDoFragmento(texto, docDestino) {
  // Entidade declarada no texto colado poderia expandir conteúdo ou citar arquivo externo: recusada antes do parse.
  if (TEXTO_PROIBIDO_NO_FRAGMENTO.test(texto))
    throw new ErroDeXml(
      'XML inválido: DOCTYPE e declaração de entidade não são aceitos no texto colado.',
    );
  const envolto =
    `<jasperReport xmlns="${NS_JASPER}" xmlns:jr="${NS_COMPONENTES}" xmlns:c="${NS_COMPONENTES}">` +
    `${texto.replace(DECLARACAO_XML, '')}</jasperReport>`;
  const doc = analisarJrxml(envolto);
  const conversoes = conversoesParaJr400(doc);
  conversoes.forEach((conversao) => conversao.aplicar());
  const elementos = filhos(doc.documentElement)
    .filter((no) => reportElementDe(no) || ehElemento(no, 'elementGroup'))
    .map((no) => adotar(no, docDestino));
  return { elementos, conversoes: conversoes.map(({ mensagem }) => mensagem) };
}

// Cópia do nó no documento de destino. O que é do JasperReports (com ou sem namespace) passa para o namespace do
// destino; componentes e outros namespaces ficam como estão.
function adotar(no, doc) {
  if (no.nodeType !== NO_ELEMENTO) return doc.importNode(no, false);
  if (!ehDoJasper(no)) return doc.importNode(no, true);
  const copia = criarElemento(doc, no.localName);
  for (const atributo of Array.from(no.attributes)) {
    // A declaração do namespace padrão viria do texto colado; vale a do destino.
    if (atributo.name === 'xmlns') continue;
    copia.setAttributeNS(atributo.namespaceURI, atributo.name, atributo.value);
  }
  for (let filhoDoNo = no.firstChild; filhoDoNo; filhoDoNo = filhoDoNo.nextSibling) {
    copia.appendChild(adotar(filhoDoNo, doc));
  }
  return copia;
}

function ehDoJasper(no) {
  const namespace = no.namespaceURI || null;
  return namespace === NS_JASPER || namespace === null;
}

// O que os elementos colados citam do relatório de origem e o destino não tem (o JR 4.0.0 não carrega o arquivo com
// nome que não existe):
// - estilo, evaluationGroup e printWhenGroupChanges ausentes: o atributo sai, com mensagem, como nas conversões;
//   sem o grupo, evaluationTime="Group" volta ao padrão;
// - subDataset ausente (datasetRun de jr:table, jr:list, gráfico ou crosstab): recusa, porque não há o que tirar;
// - $F{}, $P{} e $V{} das expressões que o destino não declara: só aviso (a compilação aponta).
// Muda só os elementos soltos. Mensagens com nomes do arquivo: exibir só por textContent.
export function adequarAoDestino(elementos, docDestino) {
  const raiz = docDestino.documentElement;
  const nomes = (tag) => new Set(filhos(raiz, tag).map((no) => no.getAttribute('name')));
  const recusa = recusaPorSubDataset(elementos, nomes('subDataset'));
  if (recusa) return { ajustes: [], avisos: [], recusa };
  const nosDoJasper = elementos.flatMap(descendentesDoJasper);
  const ajustes = [
    ...tirarEstilosAusentes(nosDoJasper, nomes('style')),
    ...tirarGruposAusentes(nosDoJasper, nomes('group')),
  ];
  const ausentes = referenciasAusentes(nosDoJasper);
  const avisos = ausentes.length
    ? [`O relatório não declara ${ausentes.join(', ')}: a compilação falha até que existam.`]
    : [];
  return { ajustes, avisos, recusa: null };
}

function recusaPorSubDataset(elementos, subDatasets) {
  const execucao = elementos
    .flatMap(todosOsDescendentes)
    .find(
      (no) =>
        no.localName === 'datasetRun' &&
        no.hasAttribute('subDataset') &&
        !subDatasets.has(no.getAttribute('subDataset')),
    );
  if (!execucao) return null;
  return (
    `O subDataset "${execucao.getAttribute('subDataset')}" (de ${nomeDoDono(execucao)}) não existe ` +
    'neste relatório: crie-o antes, pela aba XML.'
  );
}

function tirarEstilosAusentes(nos, estilos) {
  return nos
    .filter((no) => no.hasAttribute('style') && !estilos.has(no.getAttribute('style')))
    .map((no) => {
      const estilo = no.getAttribute('style');
      no.removeAttribute('style');
      return `style="${estilo}" removido de ${nomeDoDono(no)}: o estilo não existe neste relatório.`;
    });
}

function tirarGruposAusentes(nos, grupos) {
  const mensagens = [];
  for (const no of nos) {
    for (const atributo of ['evaluationGroup', 'printWhenGroupChanges']) {
      const grupo = no.getAttribute(atributo);
      if (!no.hasAttribute(atributo) || grupos.has(grupo)) continue;
      no.removeAttribute(atributo);
      const porGrupo =
        atributo === 'evaluationGroup' && no.getAttribute('evaluationTime') === 'Group';
      if (porGrupo) no.removeAttribute('evaluationTime');
      const padrao = porGrupo ? ' (e evaluationTime="Group" voltou ao padrão)' : '';
      mensagens.push(
        `${atributo}="${grupo}" removido de ${nomeDoDono(no)}${padrao}: o grupo não existe neste relatório.`,
      );
    }
  }
  return mensagens;
}

// $F{}, $P{} e $V{} citados nas expressões e não definidos no dataset em que cada uma é avaliada no destino
// (datasetDoContexto e nomesDoDataset, o mesmo "definido" da regra referencia-inexistente), sem repetição. A expressão
// do gráfico ligado a um subDataset confere nele (card 19); a das células do crosstab (null) não é conferida.
function referenciasAusentes(nos) {
  const declaradosPorDataset = new Map();
  const ausentes = new Set();
  for (const no of nos.filter((candidato) => candidato.localName.endsWith('Expression'))) {
    const dataset = datasetDoContexto(no);
    if (!dataset) continue;
    if (!declaradosPorDataset.has(dataset)) {
      const nomes = nomesDoDataset(dataset);
      declaradosPorDataset.set(dataset, { F: nomes.field, P: nomes.parameter, V: nomes.variable });
    }
    const declarados = declaradosPorDataset.get(dataset);
    const onde =
      dataset === dataset.ownerDocument.documentElement
        ? ''
        : ` (subDataset ${dataset.getAttribute('name')})`;
    for (const [, tipo, nome] of no.textContent.matchAll(REFERENCIA_NA_EXPRESSAO)) {
      if (!declarados[tipo].has(nome)) ausentes.add(`$${tipo}{${nome}}${onde}`);
    }
  }
  return [...ausentes];
}

// O elemento a que o nó pertence (o textField do reportElement, o pieChart do <chart> e do datasetRun, o jr:table do
// datasetRun dele), pelo nome que o usuário reconhece; fora de elemento, o próprio nó.
function nomeDoDono(no) {
  let dono = no;
  while (dono && !reportElementDe(dono)) dono = dono.parentNode;
  if (!dono || dono.nodeType !== NO_ELEMENTO) return no.localName;
  const componente = ehElemento(dono, 'componentElement') && filhos(dono).at(-1);
  return componente ? componente.nodeName : dono.localName;
}

// O nó e os descendentes no namespace do documento, sem entrar em componentes (jr:table, jr:list): o que há dentro
// deles se refere ao subDataset, e não ao relatório.
function descendentesDoJasper(no) {
  if (!ehDoJasper(no)) return [];
  return [no, ...filhos(no).flatMap(descendentesDoJasper)];
}

function todosOsDescendentes(no) {
  return [no, ...filhos(no).flatMap(todosOsDescendentes)];
}
