// Documentos abertos no editor (contrato da seção 1.3 do DESENHO.md). A interface só lê por aqui.
// O documento é identificado sempre pelo id; id de documento fechado ou de outra instância é recusado.

import { ErroDeXml, analisarJrxml, finalDeLinhaDe } from './xml.js';
import { criarHistorico } from './historico.js';
import { conversoesParaJr400 } from './compatibilidade.js';
import { filho } from './dom.js';

const TIPOS_DE_ORIGEM = ['local', 'sankhya'];
// "X.jasper" ou $P{SUBREPORT_DIR} + "X.jasper" (convenção do Sankhya), sem pasta nem escape no nome. Dentro das aspas
// tudo é nome: espaço na ponta não é aparado (o JR procuraria " X.jasper"), então a expressão não vale.
const EXPRESSAO_DO_SUBRELATORIO =
  /^\s*(?:\$P\{SUBREPORT_DIR\}\s*\+\s*)?"([^"\\/:*?<>|\s](?:[^"\\/:*?<>|]*[^"\\/:*?<>|\s])?)\.jasper"\s*$/;
const NOME_DE_ARQUIVO = /^[^"\\/:*?<>|]+$/;
// Key que o iReport põe sozinho no elemento ("subreport-1", "element-3"): não diz nada sobre o arquivo.
const CHAVE_AUTOMATICA = /^(?:subreport|element)(?:-\d+)?$/i;
const EXTENSAO_DO_JRXML = '.jrxml';

// Sequência do módulo, e não da instância: um id nunca se repete entre instâncias.
let sequenciaDeIds = 0;

// Arquivo .jrxml de um <subreport>: {nome, fonte}. Pela expressão (fonte 'expressao') só quando é literal ou a
// convenção do Sankhya ($P{SUBREPORT_DIR} + "Itens.jasper" → Itens.jrxml); senão pelo key do reportElement (fonte
// 'key'), que a convenção iguala ao nome (DESENHO.md 1.5) e pode estar errado. Key automático do iReport não vale.
// A expressão nunca é executada. null quando nenhum dos dois serve.
export function jrxmlDoSubrelatorio(subreport) {
  const expressao = filho(subreport, 'subreportExpression')?.textContent ?? '';
  const literal = EXPRESSAO_DO_SUBRELATORIO.exec(expressao)?.[1];
  if (literal) return { nome: `${literal}${EXTENSAO_DO_JRXML}`, fonte: 'expressao' };
  const chave = filho(subreport, 'reportElement')?.getAttribute('key')?.trim() ?? '';
  if (!NOME_DE_ARQUIVO.test(chave) || CHAVE_AUTOMATICA.test(chave)) return null;
  return { nome: `${chave}${EXTENSAO_DO_JRXML}`, fonte: 'key' };
}

export function criarDocumentos() {
  const abertos = [];
  // Operações mutáveis do histórico e geração salva ficam fora do objeto público.
  const internos = new Map();
  const ouvintes = new Set();
  let idAtual = null;

  function avisar(tipo, documento) {
    for (const ouvinte of ouvintes) ouvinte({ tipo, documento });
  }

  function buscar(id) {
    const documento = abertos.find((aberto) => aberto.id === id);
    if (!documento) throw new Error(`Documento ${String(id)} não está aberto aqui.`);
    return documento;
  }

  // "alterado" compara a geração do conteúdo com a do último salvar (ou da abertura). Geração salva null: o conteúdo
  // nunca foi salvo (rascunho recuperado, XML malformado corrigido).
  function atualizarAlterado(documento) {
    const { historico, geracaoSalva } = internos.get(documento.id);
    documento.alterado = historico.geracao() !== geracaoSalva;
  }

  // O documento malformado ainda não tem Document nem histórico.
  function historicoDe(documento) {
    if (documento.malformado) {
      throw new Error(`${documento.nome} tem XML malformado: corrija na aba XML.`);
    }
    return internos.get(documento.id).historico;
  }

  // Document lido (na abertura ou na correção do malformado): histórico, conversões e estado salvo. A abertura é o
  // estado salvo (salvo = true): com conversões, o documento já nasce alterado.
  function prepararConteudo(documento, doc, salvo) {
    const historico = criarHistorico(doc);
    const geracaoSalva = salvo ? historico.geracao() : null;
    documento.doc = doc;
    documento.historico = {
      podeDesfazer: historico.podeDesfazer,
      podeRefazer: historico.podeRefazer,
    };
    documento.conversoes = adequarAoJr400(doc, historico);
    documento.malformado = null;
    internos.set(documento.id, { historico, geracaoSalva });
    atualizarAlterado(documento);
  }

  // Primeiro passo do histórico ("Adequar ao JR 4.0.0", DESENHO.md 1.5): desfazê-lo volta ao arquivo como foi lido.
  // documento.conversoes é o registro da abertura e não muda com desfazer/refazer; as que valem no estado atual são
  // as de nó ainda no documento (dom.estaNoDocumento).
  function adequarAoJr400(doc, historico) {
    const conversoes = conversoesParaJr400(doc);
    if (conversoes.length) {
      historico.aplicar(() => conversoes.forEach((conversao) => conversao.aplicar()));
    }
    return conversoes.map(({ no, mensagem }) => ({ no, mensagem }));
  }

  function mudarPeloHistorico(id, operacao, estadoDaInterface) {
    const documento = buscar(id);
    if (documento.malformado) return null;
    const resultado = internos.get(id).historico[operacao](estadoDaInterface);
    if (!resultado) return null;
    atualizarAlterado(documento);
    avisar(operacao, documento);
    return resultado;
  }

  return {
    // texto já decodificado (ver decodificarJrxml). Lança ErroDeXml ou ErroDeAbertura sem abrir nada.
    // aceitarMalformado: XML malformado (ErroDeXml) abre sem Document (doc null e malformado {texto, erro}), para ser
    // corrigido na aba XML por corrigir(); ErroDeAbertura continua recusando (DESENHO.md 2.5).
    // rascunho: o texto não é o que está salvo (rascunho recuperado) e o documento nasce alterado.
    abrir({ nome, texto, origem, aceitarMalformado = false, rascunho = false }) {
      if (!TIPOS_DE_ORIGEM.includes(origem?.tipo)) {
        throw new Error(`Origem inválida: ${origem?.tipo}.`);
      }
      let doc = null;
      let malformado = null;
      try {
        doc = analisarJrxml(texto);
      } catch (erro) {
        if (!aceitarMalformado || !(erro instanceof ErroDeXml)) throw erro;
        malformado = { texto, erro };
      }
      const documento = {
        id: `d${++sequenciaDeIds}`,
        nome,
        origem,
        doc: null,
        historico: { podeDesfazer: () => false, podeRefazer: () => false },
        alterado: false,
        conversoes: [],
        finalDeLinha: finalDeLinhaDe(texto),
        malformado,
      };
      if (doc) prepararConteudo(documento, doc, !rascunho);
      abertos.push(documento);
      idAtual = documento.id;
      avisar('abrir', documento);
      return documento;
    },
    // Documento malformado: o texto corrigido (aba XML) vira o Document, com as conversões como primeiro passo, e o
    // documento fica alterado até salvar. Lança ErroDeXml ou ErroDeAbertura sem mudar nada. Avisa "editar".
    corrigir(id, texto) {
      const documento = buscar(id);
      if (!documento.malformado) throw new Error(`${documento.nome} não está malformado.`);
      prepararConteudo(documento, analisarJrxml(texto), false);
      avisar('editar', documento);
    },
    lista: () => [...abertos],
    atual: () => abertos.find((aberto) => aberto.id === idAtual) ?? null,
    // Subrelatório aberto de um pai: se o pai veio do Sankhya, só o arquivo do mesmo relatório (NURFE); senão, o
    // primeiro aberto com o nome. null quando não está aberto.
    buscarSubrelatorio(pai, nome) {
      const procurado = nome.toLowerCase();
      const doMesmoRelatorio = ({ origem }) =>
        pai.origem.tipo !== 'sankhya' ||
        (origem.tipo === 'sankhya' && origem.nurfe === pai.origem.nurfe);
      return (
        abertos.find(
          (aberto) => aberto.nome.toLowerCase() === procurado && doMesmoRelatorio(aberto),
        ) ?? null
      );
    },
    // Primeiro aberto com esse nome de arquivo, sem diferenciar maiúsculas (associação do subrelatório), ou null.
    buscarPeloNome(nome) {
      const procurado = nome.toLowerCase();
      return abertos.find((aberto) => aberto.nome.toLowerCase() === procurado) ?? null;
    },
    ativar(id) {
      const documento = buscar(id);
      idAtual = id;
      avisar('ativar', documento);
    },
    // Avisa "fechar" e, se o fechado era o atual e sobrou outro, "ativar" com o novo atual.
    fechar(id) {
      const documento = buscar(id);
      const indice = abertos.indexOf(documento);
      abertos.splice(indice, 1);
      internos.delete(id);
      const eraAtual = idAtual === id;
      if (eraAtual) idAtual = (abertos[indice] ?? abertos[indice - 1])?.id ?? null;
      avisar('fechar', documento);
      if (eraAtual && idAtual) avisar('ativar', buscar(idAtual));
    },
    // Uma ação confirmada = um passo de desfazer. Se alterar falhar, nada muda (documento e histórico).
    // estadoDaInterface é o estado antes da ação; volta em desfazer().
    editar(id, alterar, estadoDaInterface) {
      const documento = buscar(id);
      historicoDe(documento).aplicar(alterar, estadoDaInterface);
      atualizarAlterado(documento);
      avisar('editar', documento);
    },
    // Recebem o estado atual da interface (guardado para a volta) e devolvem {estado} do passo restaurado, ou null.
    desfazer: (id, estadoDaInterface) => mudarPeloHistorico(id, 'desfazer', estadoDaInterface),
    refazer: (id, estadoDaInterface) => mudarPeloHistorico(id, 'refazer', estadoDaInterface),
    marcarSalvo(id) {
      const documento = buscar(id);
      internos.get(id).geracaoSalva = historicoDe(documento).geracao();
      atualizarAlterado(documento);
      avisar('salvar', documento);
    },
    aoMudar(ouvinte) {
      ouvintes.add(ouvinte);
      return () => ouvintes.delete(ouvinte);
    },
  };
}

export const documentos = criarDocumentos();
