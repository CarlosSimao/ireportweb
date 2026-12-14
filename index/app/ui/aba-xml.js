// Aba XML (card 5): o documento inteiro como texto, com números de linha, tabulação e localizar.
// Ao entrar, serializa o documento atual. "Aplicar", ou sair da aba com alteração, faz o parse e troca a raiz por
// documentos.editar: um único passo de desfazer. Texto que dá o mesmo documento (só mudou a forma) não cria passo.
// Com erro, nada muda no documento: a aba não deixa sair, mostra linha e coluna e põe o cursor no ponto do erro.
//
// Pendência (texto editado e não aplicado):
// - trocar de documento aplica antes; se o XML não passar, o documento editado volta a ser o atual;
// - baixar e fechar disparam "irw:aplicar-pendencias" (cancelável) no document; com erro, a ação é cancelada;
// - "irw:pendencias" ({detail: {id}}) avisa qual documento tem pendência (null: nenhum), para contar como alterado;
// - se o documento muda por fora (desfazer, refazer), o texto do usuário fica e Aplicar o sobrescreve, com aviso.
//
// Documento com XML malformado (card 11; doc null, malformado {texto, erro}): a aba mostra o texto lido com o erro e
// o cursor na linha; Aplicar chama documentos.corrigir, e o documento passa a ter Document (o Designer volta).
// "irw:ir-para-linha" ({detail: {linha, coluna}}) põe o cursor numa linha do texto (erros da validar-carga).
//
// O DOCTYPE, os comentários fora de <jasperReport> e o nome e o namespace da raiz não mudam por aqui: o histórico
// guarda só a raiz (DESENHO.md 1.3) e o desfazer não traria o resto de volta.
//
// O texto do arquivo vai para o textarea por value e as mensagens de erro (que trazem trechos do arquivo) por
// textContent (DESENHO.md 1.3).

import { namespaceDoDocumento } from '../nucleo/dom.js';
import {
  analisarJrxml,
  ErroDeAbertura,
  ErroDeXml,
  posicaoDaLinhaEColuna,
  serializarJrxml,
} from '../nucleo/xml.js';
import { botao, elemento } from './layout.js';

const TABULACAO = '\t';
const MENSAGEM_DE_ESTRUTURA =
  'A aba XML não muda o nome nem o namespace (xmlns) da raiz <jasperReport>, nem o que fica fora dela (DOCTYPE, ' +
  'comentários). Desfaça essa parte da alteração.';
const MENSAGEM_DE_PENDENCIA = 'Alterações não aplicadas';
const MENSAGEM_DE_MUDANCA_POR_FORA =
  'O documento mudou fora da aba XML (desfazer ou refazer); Aplicar sobrescreve com este texto';

// Serializa o que está fora da raiz (DOCTYPE, comentários e instruções antes e depois de <jasperReport>).
function nosForaDaRaiz(doc) {
  const serializador = new XMLSerializer();
  return Array.from(doc.childNodes)
    .filter((no) => no !== doc.documentElement)
    .map((no) => serializador.serializeToString(no))
    .join('\n');
}

function mesmaEstrutura(novo, atual) {
  return (
    nosForaDaRaiz(novo) === nosForaDaRaiz(atual) &&
    namespaceDoDocumento(novo) === namespaceDoDocumento(atual)
  );
}

// Lança ErroDeXml ou Error com a mensagem da aba (as recusas da abertura falam de arquivo, não de edição).
function documentoDoTexto(texto, docAtual) {
  let novo;
  try {
    novo = analisarJrxml(texto);
  } catch (falha) {
    throw falha instanceof ErroDeAbertura ? new Error(MENSAGEM_DE_ESTRUTURA) : falha;
  }
  if (!mesmaEstrutura(novo, docAtual)) throw new Error(MENSAGEM_DE_ESTRUTURA);
  return novo;
}

function mensagemDoErro(falha) {
  if (!(falha instanceof ErroDeXml) || !falha.linha) return falha.message;
  return `Linha ${falha.linha}, coluna ${falha.coluna ?? '?'}: ${falha.message}`;
}

// Sem split: roda a cada tecla, e o texto pode ter milhares de linhas.
function contarLinhas(texto) {
  let total = 1;
  for (let quebra = texto.indexOf('\n'); quebra !== -1; quebra = texto.indexOf('\n', quebra + 1)) {
    total++;
  }
  return total;
}

function criarElementos() {
  return {
    campo: elemento('textarea', {
      classe: 'xml-texto',
      atributos: {
        'aria-label': 'XML do documento',
        'aria-describedby': 'xml-dica',
        spellcheck: 'false',
        autocomplete: 'off',
        autocapitalize: 'off',
        wrap: 'off',
      },
    }),
    busca: elemento('input', {
      classe: 'xml-busca',
      atributos: { type: 'search', 'aria-label': 'Localizar no XML', placeholder: 'Localizar' },
    }),
    numeros: elemento('pre', { classe: 'xml-numeros', atributos: { 'aria-hidden': 'true' } }),
    erro: elemento('div', { classe: 'xml-erro', atributos: { role: 'alert' } }),
    situacao: elemento('span', { classe: 'xml-situacao', atributos: { role: 'status' } }),
    dica: elemento('span', {
      classe: 'xml-dica',
      texto:
        'Tab insere tabulação (Esc e Tab sai do texto) · Ctrl+F localiza · F3 / Shift+F3 próxima / anterior',
      atributos: { id: 'xml-dica' },
    }),
  };
}

function criarBotoes(aba) {
  return {
    aplicar: botao({
      rotulo: 'Aplicar',
      titulo: 'Aplicar o XML ao documento',
      classe: 'botao botao-primario',
      aoClicar: () => aplicarTexto(aba),
    }),
    descartar: botao({
      rotulo: 'Descartar',
      titulo: 'Voltar ao XML do documento',
      aoClicar: () => carregar(aba),
    }),
    anterior: botao({
      icone: '↑',
      titulo: 'Ocorrência anterior (Shift+F3)',
      aoClicar: () => localizar(aba, -1),
    }),
    proximo: botao({
      icone: '↓',
      titulo: 'Próxima ocorrência (F3)',
      aoClicar: () => localizar(aba, 1),
    }),
  };
}

function montarPainel(painel, aba) {
  const { botoes, campo, busca, numeros, erro, situacao, dica } = aba;
  painel.classList.add('aba-xml');
  painel.append(
    elemento('div', { classe: 'xml-barra' }, [
      botoes.aplicar,
      botoes.descartar,
      situacao,
      elemento('span', { classe: 'espaco' }),
      busca,
      botoes.anterior,
      botoes.proximo,
    ]),
    erro,
    elemento('div', { classe: 'xml-editor' }, [numeros, campo]),
    dica,
  );
}

const pendente = (aba) => Boolean(aba.documento) && aba.campo.value !== aba.textoDoDocumento;

function atualizarEstado(aba) {
  const haPendencia = pendente(aba);
  aba.botoes.aplicar.disabled = !haPendencia;
  aba.botoes.descartar.disabled = !haPendencia;
  if (!haPendencia) aba.mudouPorFora = false;
  // Só se mudou: reescrever o texto a cada tecla refaz o layout do painel, e o textarea grande junto.
  const situacao = textoDaSituacao(haPendencia, aba.mudouPorFora);
  if (aba.situacao.textContent !== situacao) aba.situacao.textContent = situacao;
  avisarPendencia(aba, haPendencia ? aba.documento.id : null);
  atualizarNumeros(aba);
}

function textoDaSituacao(haPendencia, mudouPorFora) {
  if (!haPendencia) return '';
  return mudouPorFora ? MENSAGEM_DE_MUDANCA_POR_FORA : MENSAGEM_DE_PENDENCIA;
}

function avisarPendencia(aba, id) {
  if (aba.idAvisado === id) return;
  aba.idAvisado = id;
  document.dispatchEvent(new CustomEvent('irw:pendencias', { detail: { id } }));
}

// Só os números das linhas à vista (mais uma): com milhares de linhas, refazer o <pre> inteiro a cada Enter custava
// ~150 ms. O deslocamento dentro da primeira linha vai para o scrollTop do <pre>.
function atualizarNumeros({ campo, numeros }) {
  const alturaDaLinha = parseFloat(getComputedStyle(campo).lineHeight);
  const primeira = Math.floor(campo.scrollTop / alturaDaLinha);
  const visiveis = Math.ceil(campo.clientHeight / alturaDaLinha) + 1;
  const ultima = Math.max(primeira, Math.min(contarLinhas(campo.value), primeira + visiveis));
  const faixa = `${primeira}-${ultima}`;
  if (numeros.dataset.faixa !== faixa) {
    numeros.dataset.faixa = faixa;
    numeros.textContent = Array.from(
      { length: ultima - primeira },
      (_, indice) => primeira + indice + 1,
    ).join('\n');
  }
  numeros.scrollTop = campo.scrollTop - primeira * alturaDaLinha;
}

function textoDoDocumento(documento) {
  if (!documento) return '';
  return documento.malformado ? documento.malformado.texto : serializarJrxml(documento.doc);
}

// Serializa o documento atual. O texto só é trocado se mudou, para o cursor e a rolagem ficarem onde estavam.
// Malformado: o texto lido, com o erro e o cursor na linha dele.
function carregar(aba) {
  const { campo } = aba;
  aba.documento = aba.documentos.atual();
  aba.textoDoDocumento = textoDoDocumento(aba.documento);
  if (campo.value !== aba.textoDoDocumento) campo.value = aba.textoDoDocumento;
  campo.disabled = !aba.documento;
  campo.placeholder = aba.documento ? '' : 'Nenhum documento aberto.';
  aba.erro.textContent = '';
  atualizarEstado(aba);
  if (aba.documento?.malformado) mostrarErro(aba, aba.documento.malformado.erro, campo.value);
}

// true quando não há o que aplicar ou deu certo (e o texto volta a ser o do documento); false com o erro na tela e o
// documento intacto.
function aplicarTexto(aba) {
  if (!pendente(aba)) return true;
  const texto = aba.campo.value;
  try {
    if (aba.documento.malformado) {
      corrigirMalformado(aba, texto);
    } else {
      const novo = documentoDoTexto(texto, aba.documento.doc);
      if (serializarJrxml(novo) !== aba.textoDoDocumento) trocarRaiz(aba, novo.documentElement);
    }
  } catch (falha) {
    mostrarErro(aba, falha, texto);
    return false;
  }
  carregar(aba);
  return true;
}

// Não testável no Node: o replaceChild do @xmldom/xmldom na raiz deixa documentElement nulo (historico.js).
function trocarRaiz(aba, novaRaiz) {
  aba.aplicando = true;
  try {
    aba.documentos.editar(aba.documento.id, (doc) =>
      doc.replaceChild(doc.importNode(novaRaiz, true), doc.documentElement),
    );
  } finally {
    aba.aplicando = false;
  }
}

function corrigirMalformado(aba, texto) {
  aba.aplicando = true;
  try {
    aba.documentos.corrigir(aba.documento.id, texto);
  } finally {
    aba.aplicando = false;
  }
}

function mostrarErro(aba, falha, texto) {
  aba.erro.textContent = mensagemDoErro(falha);
  if (falha instanceof ErroDeXml && falha.linha) {
    irPara(aba.campo, posicaoDaLinhaEColuna(texto, falha.linha, falha.coluna ?? 1));
  }
}

// Seleciona o trecho e rola o textarea até a linha dele (o navegador nem sempre rola sozinho).
function irPara(campo, inicio, fim = inicio) {
  campo.focus();
  campo.setSelectionRange(inicio, fim);
  const linha = contarLinhas(campo.value.slice(0, inicio));
  const alturaDaLinha = parseFloat(getComputedStyle(campo).lineHeight);
  campo.scrollTop = Math.max(0, (linha - 1) * alturaDaLinha - campo.clientHeight / 2);
}

// Sem diferenciar maiúsculas; ao chegar na ponta, continua do outro lado.
function localizar({ campo, busca, situacao }, direcao) {
  const termo = busca.value.toLowerCase();
  if (!termo) return;
  const texto = campo.value.toLowerCase();
  const adiante = direcao > 0;
  let indice = adiante
    ? texto.indexOf(termo, campo.selectionEnd)
    : texto.lastIndexOf(termo, campo.selectionStart - 1);
  if (indice === -1) indice = adiante ? texto.indexOf(termo) : texto.lastIndexOf(termo);
  situacao.textContent = indice === -1 ? `"${busca.value}" não encontrado` : '';
  if (indice !== -1) irPara(campo, indice, indice + termo.length);
}

// F3 / Shift+F3, no texto e no campo de busca da aba (não é atalho global).
function localizarPeloF3(aba, evento) {
  if (evento.key !== 'F3') return false;
  evento.preventDefault();
  localizar(aba, evento.shiftKey ? -1 : 1);
  return true;
}

// Tab insere tabulação; Esc seguido de Tab deixa o foco sair (o textarea não prende o teclado). Shift+Tab sai.
function teclaNoTexto(aba, evento) {
  const comModificador = evento.ctrlKey || evento.altKey || evento.metaKey;
  if (evento.key === 'Tab' && !evento.shiftKey && !comModificador && !aba.tabSaiDoTexto) {
    evento.preventDefault();
    // execCommand mantém o desfazer nativo do textarea; setRangeText o perderia.
    document.execCommand('insertText', false, TABULACAO);
  } else if (evento.ctrlKey && evento.key.toLowerCase() === 'f') {
    evento.preventDefault();
    aba.busca.select();
    aba.busca.focus();
  } else {
    localizarPeloF3(aba, evento);
  }
  aba.tabSaiDoTexto = evento.key === 'Escape';
}

function teclaNaBusca(aba, evento) {
  if (localizarPeloF3(aba, evento) || evento.key !== 'Enter') return;
  evento.preventDefault();
  localizar(aba, evento.shiftKey ? -1 : 1);
}

// Outro documento ficou atual com o XML pendente: aplica no editado ou, com erro, volta a ele. Se o editado foi
// fechado por fora (sem passar pelo irw:aplicar-pendencias), o texto se perde com ele.
function trocarComPendencia(aba) {
  const editadoAberto = aba.documentos.lista().includes(aba.documento);
  if (!editadoAberto || aplicarTexto(aba)) carregar(aba);
  else aba.documentos.ativar(aba.documento.id);
}

// O documento editado mudou por fora com pendência: o texto do usuário fica, com aviso de que Aplicar sobrescreve.
function acompanharMudancaPorFora(aba) {
  const textoNovo = serializarJrxml(aba.documento.doc);
  if (textoNovo === aba.textoDoDocumento) return;
  aba.textoDoDocumento = textoNovo;
  aba.mudouPorFora = true;
  atualizarEstado(aba);
}

function aoMudarDocumento(aba) {
  if (!aba.ativa || aba.aplicando) return;
  if (!pendente(aba)) carregar(aba);
  else if (aba.documentos.atual() !== aba.documento) trocarComPendencia(aba);
  else acompanharMudancaPorFora(aba);
}

function ligarEventos(painel, aba) {
  const { campo, busca, documentos } = aba;
  campo.addEventListener('input', () => atualizarEstado(aba));
  campo.addEventListener('keydown', (evento) => teclaNoTexto(aba, evento));
  campo.addEventListener('scroll', () => atualizarNumeros(aba));
  new ResizeObserver(() => atualizarNumeros(aba)).observe(campo);
  busca.addEventListener('keydown', (evento) => teclaNaBusca(aba, evento));
  painel.addEventListener('irw:entrar', () => {
    aba.ativa = true;
    carregar(aba);
  });
  painel.addEventListener('irw:sair', (evento) => {
    if (aplicarTexto(aba)) aba.ativa = false;
    else evento.preventDefault();
  });
  document.addEventListener('irw:aplicar-pendencias', (evento) => {
    if (!aplicarTexto(aba)) evento.preventDefault();
  });
  document.addEventListener('irw:ir-para-linha', ({ detail: { linha, coluna } }) => {
    irPara(campo, posicaoDaLinhaEColuna(campo.value, linha, coluna ?? 1));
  });
  documentos.aoMudar(() => aoMudarDocumento(aba));
}

export function criarAbaXml(painel, { documentos }) {
  const aba = {
    ...criarElementos(),
    documentos,
    documento: null,
    textoDoDocumento: '',
    idAvisado: null,
    ativa: false,
    aplicando: false,
    mudouPorFora: false,
    tabSaiDoTexto: false,
  };
  aba.botoes = criarBotoes(aba);
  montarPainel(painel, aba);
  ligarEventos(painel, aba);
}
