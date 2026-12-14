// Compilar e preview no servidor (card 15; DESENHO.md 1.6 e 3).
//
// - Barra: "Compilar" (o principal e os subrelatórios abertos no editor, no JasperReports do servidor) e "Preview"
//   (abre a aba Preview; sem parâmetro a pedir, já gera o PDF).
// - Aba Preview: formulário dos parâmetros pedidos (isForPrompting e os PK_/P_ do Sankhya), com o padrão como dica
//   (vazio = defaultValueExpression), "Gerar PDF" e o PDF num <iframe> por blob:, sem abrir janela nova.
// - Erros de carga, compilação e preenchimento vão para a gaveta de avisos (avisos.registrarDoServidor): o nó vem da
//   expressão ou do nome que o servidor devolve, e o clique o seleciona; erro de subrelatório entra com o nome do
//   arquivo na mensagem. Subrelatório referenciado e não aberto vira aviso (o servidor não o encontra).
// - Uma chamada de cada vez; a resposta é marcada como desatualizada se o documento mudou durante ela.
// Texto do arquivo e do servidor entra só por textContent e value (DESENHO.md 1.2).

import { ehElemento, filho, filhos } from '../nucleo/dom.js';
import { jrxmlDoSubrelatorio } from '../nucleo/documentos.js';
import { codificarJrxml } from '../nucleo/xml.js';
import { aplicarPendencias } from './arquivo.js';
import { botao, elemento } from './layout.js';
import { ErroDoServidor, compilar, preview } from './servidor.js';

const EXTENSAO_DO_JRXML = /\.jrxml$/i;
// O servidor grava o sub como <nome>.jasper: mesmo conjunto seguro do index.jsp, sem ".." nem dispositivo do Windows.
const NOME_DE_SUB_ACEITO = /^[\p{L}\p{N}_][\p{L}\p{N}_ .-]{0,99}$/u;
const DISPOSITIVO_DO_WINDOWS = /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\.|$)/i;
const PREFIXOS_DO_SANKHYA = /^(PK_|P_)/;
// Fornecidos pelo próprio preview (DESENHO.md 1.6, fidelidade): não se digitam.
const PARAMETROS_DO_SERVIDOR = new Set(['SUBREPORT_DIR', 'PDIR_MODELO', 'REPORT_CONNECTION']);
const TIPO_DE_ENTRADA = {
  'java.sql.Timestamp': 'datetime-local',
  'java.util.Date': 'datetime-local',
  'java.sql.Date': 'date',
};
const NUMERICOS = new Set([
  'java.math.BigDecimal',
  'java.lang.Integer',
  'java.lang.Long',
  'java.lang.Short',
  'java.lang.Double',
  'java.lang.Float',
]);
const CLASSE_PADRAO = 'java.lang.String';
const HTTP_NAO_AUTENTICADO = 401;
const HTTP_NAO_ENCONTRADO = 404;
const MUDANCAS = ['editar', 'desfazer', 'refazer'];
const NOTA_DE_FIDELIDADE =
  'Preview aproximado; o resultado final é o do Relatórios Formatados. Até 500 linhas e 50 páginas, 30 s no máximo.';
const MENSAGEM_SEM_SESSAO =
  'Sessão do Sankhya expirada ou ausente (HTTP 401): entre de novo no Sankhya.';
const MENSAGEM_SEM_SERVIDOR =
  'Servidor do iReportWeb indisponível (modo de desenvolvimento ou fora do Sankhya): compilar e preview só rodam no Sankhya.';

const nomeSemExtensao = (nome) => nome.replace(EXTENSAO_DO_JRXML, '');

// Parâmetros do principal que o preview pede: isForPrompting (padrão true) ou PK_/P_ do Sankhya, que o ERP preenche
// pela tela mesmo com isForPrompting="false". [{nome, classe, descricao, padrao}]
export function parametrosDoFormulario(doc) {
  return filhos(doc.documentElement, 'parameter')
    .filter((parametro) => {
      const nome = parametro.getAttribute('name') ?? '';
      if (!nome || PARAMETROS_DO_SERVIDOR.has(nome)) return false;
      return parametro.getAttribute('isForPrompting') !== 'false' || PREFIXOS_DO_SANKHYA.test(nome);
    })
    .map((parametro) => ({
      nome: parametro.getAttribute('name'),
      classe: parametro.getAttribute('class') || CLASSE_PADRAO,
      descricao: filho(parametro, 'parameterDescription')?.textContent.trim() ?? '',
      padrao: filho(parametro, 'defaultValueExpression')?.textContent.trim() ?? '',
    }));
}

// O principal e, em profundidade, os subrelatórios dele que estão abertos no editor (pelo nome que a expressão ou o
// key indicam, como na navegação do card 12; principal do Sankhya: só os do mesmo NURFE, como abas-documento.js). {arquivos: [{nome, bytes}], ausentes: ['X.jrxml'], recusados: [...]}:
// recusados são os abertos cujo nome o servidor não grava como arquivo (iriam derrubar o pedido inteiro com 400).
export function arquivosParaEnviar(documento, documentos, doc = documento.doc) {
  const arquivos = [
    { nome: nomeSemExtensao(documento.nome), bytes: codificarJrxml(doc, documento.finalDeLinha) },
  ];
  const vistos = new Set([documento.nome.toLowerCase()]);
  const ausentes = [];
  const recusados = [];
  const pendentes = [doc];
  while (pendentes.length) {
    for (const sub of subrelatoriosDe(pendentes.shift())) {
      const arquivo = jrxmlDoSubrelatorio(sub);
      if (!arquivo || vistos.has(arquivo.nome.toLowerCase())) continue;
      vistos.add(arquivo.nome.toLowerCase());
      const aberto = documentos.buscarSubrelatorio(documento, arquivo.nome);
      if (!aberto?.doc) {
        ausentes.push(arquivo.nome);
        continue;
      }
      const nome = nomeSemExtensao(arquivo.nome);
      if (!nomeDeSubAceito(nome)) {
        recusados.push(arquivo.nome);
        continue;
      }
      arquivos.push({
        nome,
        bytes: codificarJrxml(aberto.doc, aberto.finalDeLinha),
      });
      pendentes.push(aberto.doc);
    }
  }
  return { arquivos, ausentes, recusados };
}

const nomeDeSubAceito = (nome) =>
  NOME_DE_SUB_ACEITO.test(nome) && !nome.includes('..') && !DISPOSITIVO_DO_WINDOWS.test(nome);

function subrelatoriosDe(doc) {
  return Array.from(doc.getElementsByTagName('*')).filter((no) => ehElemento(no, 'subreport'));
}

// Nó do erro no documento: a k-ésima expressão com o mesmo texto (o servidor não sabe de qual elemento ela é) ou o
// campo/parâmetro/variável/grupo/estilo pelo nome. usadas: texto → quantas já foram atribuídas.
export function noDoErro(doc, { expressao, nome }, usadas = new Map()) {
  if (expressao) {
    const texto = expressao.trim();
    const iguais = Array.from(doc.getElementsByTagName('*')).filter(
      (no) => no.localName.endsWith('Expression') && no.textContent.trim() === texto,
    );
    const indice = usadas.get(texto) ?? 0;
    usadas.set(texto, indice + 1);
    return iguais[indice] ?? iguais[0] ?? null;
  }
  if (!nome) return null;
  return filhos(doc.documentElement).find((no) => no.getAttribute('name') === nome) ?? null;
}

// Ocorrências para a gaveta: nó (ou linha do XML, só do próprio arquivo) e mensagem com o arquivo e a posição na
// expressão quando o servidor as deu.
export function ocorrenciasDosErros(documento, erros) {
  const principal = nomeSemExtensao(documento.nome);
  const usadas = new Map();
  return erros.map((erro) => {
    const doProprio = !erro.arquivo || erro.arquivo === principal;
    const posicao = erro.colunaDaExpressao
      ? ` (linha ${erro.linhaDaExpressao ?? 1}, coluna ${erro.colunaDaExpressao} da expressão)`
      : '';
    const ocorrencia = {
      mensagem: `${doProprio ? '' : `${erro.arquivo}.jrxml: `}${erro.mensagem}${posicao}`,
    };
    if (!doProprio) return ocorrencia;
    if (erro.linha) return { ...ocorrencia, linha: erro.linha, coluna: erro.coluna };
    return { ...ocorrencia, no: noDoErro(documento.doc, erro, usadas) };
  });
}

export function mensagemDaFalhaDoServidor(erro) {
  if (!(erro instanceof ErroDoServidor))
    return `Falha ao chamar o servidor: ${erro?.message ?? erro}`;
  if (erro.status === HTTP_NAO_AUTENTICADO) return MENSAGEM_SEM_SESSAO;
  if (erro.status === HTTP_NAO_ENCONTRADO) return MENSAGEM_SEM_SERVIDOR;
  return erro.message;
}

function criarTela() {
  const formulario = elemento('form', {
    classe: 'preview-parametros',
    atributos: { novalidate: '' },
  });
  const campos = elemento('div', { classe: 'preview-campos' });
  const gerar = elemento('button', {
    classe: 'botao botao-primario',
    texto: 'Gerar PDF',
    atributos: { type: 'submit' },
  });
  const situacao = elemento('p', { classe: 'preview-situacao', atributos: { role: 'status' } });
  formulario.append(campos, elemento('div', { classe: 'preview-acoes' }, [gerar, situacao]));
  const vazio = elemento('p', {
    classe: 'vazio',
    texto: 'Abra um relatório para gerar o preview.',
  });
  // Só entra na página com um PDF para mostrar.
  const quadro = elemento('iframe', {
    classe: 'preview-pdf',
    atributos: { title: 'PDF do preview' },
  });
  const nota = elemento('p', { classe: 'preview-nota', texto: NOTA_DE_FIDELIDADE });
  return { formulario, campos, gerar, situacao, vazio, quadro, nota };
}

function entradaDoParametro({ nome, classe, padrao }, valor) {
  const atributos = { id: `irw-param-${nome}`, name: nome, 'data-classe': classe };
  if (classe === 'java.lang.Boolean') {
    const lista = elemento('select', { atributos }, [
      elemento('option', { texto: '(padrão)', atributos: { value: '' } }),
      elemento('option', { texto: 'true', atributos: { value: 'true' } }),
      elemento('option', { texto: 'false', atributos: { value: 'false' } }),
    ]);
    lista.value = valor;
    return lista;
  }
  const tipo = TIPO_DE_ENTRADA[classe] ?? 'text';
  const entrada = elemento('input', { atributos: { ...atributos, type: tipo } });
  if (NUMERICOS.has(classe)) entrada.inputMode = 'decimal';
  if (tipo === 'text') entrada.placeholder = padrao ? `padrão: ${padrao}` : '(vazio)';
  entrada.value = valor;
  return entrada;
}

function linhaDoParametro(parametro, valor) {
  const entrada = entradaDoParametro(parametro, valor);
  const classeCurta = parametro.classe.split('.').at(-1);
  const rotulo = elemento('label', {
    texto: `${parametro.nome} · ${classeCurta}`,
    atributos: { for: entrada.id },
  });
  if (parametro.descricao) rotulo.title = parametro.descricao;
  return elemento('div', { classe: 'preview-campo' }, [rotulo, entrada]);
}

// layout, documentos e avisos: os da tela (principal.js).
export function criarAbaPreview({ layout, documentos, avisos }) {
  const tela = criarTela();
  const painel = layout.areas.preview;
  painel.classList.add('aba-preview');
  painel.append(tela.vazio, tela.formulario, tela.nota);
  // id do documento → {PARAMETRO: texto}; contador de mudanças; o PDF à vista ({id, url}).
  const valores = new Map();
  const versoes = new Map();
  let pdf = null;
  let ocupado = false;

  const compilarBotao = botao({
    icone: '⚙',
    rotulo: 'Compilar',
    titulo: 'Compilar no JasperReports do servidor (com os subrelatórios abertos)',
    aoClicar: () => void executar('compilar'),
  });
  const previewBotao = botao({
    icone: '▶',
    rotulo: 'Preview',
    titulo: 'Gerar o PDF no servidor com os dados do Sankhya',
    aoClicar: () => abrirPreview(),
  });
  layout.registrarGrupo('Servidor', [compilarBotao, previewBotao]);

  function desenhar() {
    const atual = documentos.atual();
    const desenhavel = atual?.doc ? atual : null;
    tela.vazio.hidden = Boolean(desenhavel);
    tela.formulario.hidden = !desenhavel;
    const mostrarPdf = Boolean(desenhavel && pdf?.id === desenhavel.id);
    if (!mostrarPdf) {
      tela.quadro.remove();
      tela.quadro.removeAttribute('src');
    } else if (tela.quadro.src !== pdf.url) {
      tela.quadro.src = pdf.url;
      painel.append(tela.quadro);
    }
    for (const botaoDeAcao of [compilarBotao, previewBotao, tela.gerar])
      botaoDeAcao.disabled = !desenhavel || ocupado;
    if (!desenhavel) return;
    const digitados = valores.get(desenhavel.id) ?? {};
    tela.campos.replaceChildren(
      ...parametrosDoFormulario(desenhavel.doc).map((parametro) =>
        linhaDoParametro(parametro, digitados[parametro.nome] ?? ''),
      ),
    );
  }

  function situacao(texto, estado = '') {
    tela.situacao.textContent = texto;
    tela.situacao.dataset.estado = estado;
  }

  function abrirPreview() {
    layout.mostrarAbaCentral('preview');
    const primeiro = tela.campos.querySelector('input, select');
    if (primeiro) primeiro.focus();
    else void executar('preview');
  }

  function mostrarPdf(documento, blob, paginas) {
    if (pdf) URL.revokeObjectURL(pdf.url);
    pdf = { id: documento.id, url: URL.createObjectURL(blob) };
    situacao(`PDF com ${paginas ?? '?'} página(s).`, 'ok');
  }

  async function executar(acao) {
    if (ocupado || !aplicarPendencias()) return;
    const documento = documentos.atual();
    if (!documento?.doc) return;
    const { arquivos, ausentes, recusados } = arquivosParaEnviar(documento, documentos);
    if (ausentes.length) {
      layout.avisar(
        `Subrelatório não aberto no editor: ${ausentes.join(', ')}. Abra-o para o servidor incluí-lo.`,
      );
    }
    if (recusados.length) {
      layout.avisar(
        `Subrelatório com nome que o servidor não aceita (letras, números, espaço, "_", "." ou "-"): ${recusados.join(', ')}. Ficou de fora.`,
      );
    }
    const versao = versoes.get(documento.id) ?? 0;
    ocupado = true;
    situacao(acao === 'compilar' ? 'Compilando no servidor…' : 'Gerando o PDF no servidor…');
    desenhar();
    try {
      const resposta =
        acao === 'compilar'
          ? await compilar(arquivos)
          : await preview(arquivos, valores.get(documento.id) ?? {});
      if (resposta.pdf) mostrarPdf(documento, resposta.pdf, resposta.paginas);
      const erros = ocorrenciasDosErros(documento, resposta.erros ?? []);
      const desatualizado = (versoes.get(documento.id) ?? 0) !== versao;
      avisos.registrarDoServidor(documento, { origem: acao, erros, desatualizado });
      if (erros.length) situacao(`${erros.length} erro(s): veja a lista de avisos.`, 'erro');
      else if (acao === 'compilar') situacao('Compilou sem erro.', 'ok');
    } catch (erro) {
      const mensagem = mensagemDaFalhaDoServidor(erro);
      situacao(mensagem, 'erro');
      if (acao === 'compilar') layout.avisar(`Compilar: ${mensagem}`, 'erro');
    } finally {
      ocupado = false;
      desenhar();
    }
  }

  // Alt+3 com a aba já à vista (DESENHO.md 2.3, card 18): gera como o botão, com os parâmetros digitados.
  painel.addEventListener('irw:repetir', () => {
    if (!tela.gerar.disabled) tela.formulario.requestSubmit(tela.gerar);
  });
  tela.formulario.addEventListener('submit', (evento) => {
    evento.preventDefault();
    void executar('preview');
  });
  tela.formulario.addEventListener('input', (evento) => {
    const documento = documentos.atual();
    if (!documento || !evento.target.name) return;
    valores.set(documento.id, {
      ...valores.get(documento.id),
      [evento.target.name]: evento.target.value,
    });
  });
  painel.addEventListener('irw:entrar', desenhar);
  documentos.aoMudar(({ tipo, documento }) => {
    if (MUDANCAS.includes(tipo)) versoes.set(documento.id, (versoes.get(documento.id) ?? 0) + 1);
    if (tipo === 'fechar') {
      valores.delete(documento.id);
      versoes.delete(documento.id);
      if (pdf?.id === documento.id) {
        URL.revokeObjectURL(pdf.url);
        pdf = null;
      }
    }
    if (tipo !== 'editar' || !painel.hidden) desenhar();
  });
  desenhar();

  return {
    // Gancho do editor de expressões (card 14): compila uma cópia do documento atual, com os subrelatórios abertos,
    // e devolve os erros do servidor como vieram ({arquivo, expressao, mensagem, ...}). Lança ErroDoServidor.
    async compilarCopia(doc) {
      const documento = documentos.atual();
      const { arquivos } = arquivosParaEnviar(documento, documentos, doc);
      return (await compilar(arquivos)).erros ?? [];
    },
  };
}
