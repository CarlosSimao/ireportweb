// Editor de expressões (card 14, DESENHO.md 3), como o Expression Editor do iReport: diálogo modal com a expressão,
// a lista de parâmetros, campos e variáveis do dataset do contexto e os trechos prontos, inseridos no cursor por duplo
// clique ou Enter. A verificação leve (nucleo/expressao.js) aparece enquanto se digita e não bloqueia.
//
// Aplicar (botão ou Ctrl+Enter) grava a expressão, e a class quando muda, em todos os nós da seleção num passo de
// desfazer; Esc ou Cancelar descartam. A expressão e os nomes do arquivo entram só por value e textContent.
//
// "Validar no servidor" (card 15, com compilarNoServidor): compila uma cópia do documento com a expressão e a class do
// diálogo aplicadas e lista os erros do servidor que são desta expressão (os demais só contados). Não grava nada.

import { ehRelatorioJava } from '../nucleo/compatibilidade.js';
import { caminhoDoNo, estaNoDocumento, noPeloCaminho } from '../nucleo/dom.js';
import {
  PRESETS_DE_IMPRESSAO,
  TRECHOS,
  aplicarTrecho,
  definicoesDoContexto,
  referencia,
  verificarExpressao,
} from '../nucleo/expressao.js';
import {
  datasetDaPropriedade,
  gravarPropriedade,
  lerPropriedade,
  propriedadePorId,
  validarValor,
} from '../nucleo/propriedades-def.js';
import { mensagemDaFalhaDoServidor } from './aba-preview.js';
import { elemento } from './layout.js';

const PREFIXO_DO_ID = 'irw-expr-';
const SUFIXO_DA_CLASSE = '@class';
const EXPRESSAO_DO_CAMPO = 'textFieldExpression';
const IMPRIMIR_QUANDO = /(^|\/)printWhenExpression$/;
const DIVERGENTE = '—';
const LINHAS_DA_EXPRESSAO = 10;
const LINHAS_DA_LISTA = 16;
const FOCAVEIS = 'textarea, select, button';
const GRUPOS_DE_REFERENCIA = [
  ['Campos', 'campos', 'F'],
  ['Variáveis', 'variaveis', 'V'],
  ['Parâmetros', 'parametros', 'P'],
];
const SEM_PROBLEMAS = 'Nenhum problema encontrado.';
const DICA =
  'Duplo clique ou Enter na lista insere no cursor; com texto selecionado, o trecho envolve a seleção. ' +
  'Ctrl+Enter aplica, Esc cancela.';

// editar(alterar): o editar do canvas (um passo de desfazer, com a seleção). compilarNoServidor(doc) → Promise dos
// erros do servidor (aba-preview.js); sem ele, o botão "Validar no servidor" não aparece.
export function criarEditorDeExpressao({ editar, compilarNoServidor }) {
  const tela = criarTela();
  tela.validar.hidden = !compilarNoServidor;
  // Cada abertura invalida a resposta de uma validação anterior ainda em voo.
  let geracao = 0;
  document.body.append(tela.dialogo);
  // Ação de cada opção da lista (inserir a referência ou o trecho).
  const acoes = new WeakMap();
  // {nos, propriedade, classe, original, classeOriginal, definicoes, java, retorno} do diálogo aberto.
  let aberto = null;

  function abrir({ nos, propriedade, valor }) {
    if (tela.dialogo.open || !nos.length) return;
    const [no] = nos;
    const classe = propriedadePorId(no, propriedade.id + SUFIXO_DA_CLASSE);
    aberto = {
      nos,
      propriedade,
      classe,
      original: valor,
      classeOriginal: classe ? valorComum(nos, classe) : null,
      definicoes: mesmoDataset(nos, propriedade)
        ? definicoesDoContexto(no, datasetDaPropriedade(no, propriedade))
        : null,
      java: ehRelatorioJava(no.ownerDocument),
      retorno: document.activeElement,
    };
    const quantos = nos.length > 1 ? ` (${nos.length} elementos)` : '';
    tela.titulo.textContent = `Expressão: ${propriedade.rotulo}${quantos}`;
    tela.contexto.textContent = textoDoContexto(aberto);
    tela.campo.value = valor;
    preencherClasse(aberto);
    preencherLista(aberto);
    tela.erro.textContent = '';
    tela.servidor.replaceChildren();
    geracao++;
    tela.dialogo.showModal();
    tela.campo.focus();
    atualizarVerificacao();
  }

  function preencherClasse({ classe, classeOriginal }) {
    tela.linhaDaClasse.hidden = !classe;
    if (!classe) return;
    const opcoes = [
      elemento('option', { texto: `(padrão: ${classe.padrao})`, atributos: { value: '' } }),
      ...(classe.valores ?? []).map((valor) =>
        elemento('option', { texto: valor, atributos: { value: valor } }),
      ),
    ];
    if (classeOriginal === DIVERGENTE) {
      opcoes.unshift(
        elemento('option', { texto: DIVERGENTE, atributos: { value: DIVERGENTE, disabled: '' } }),
      );
    } else if (classeOriginal && !(classe.valores ?? []).includes(classeOriginal)) {
      opcoes.push(
        elemento('option', { texto: classeOriginal, atributos: { value: classeOriginal } }),
      );
    }
    tela.classe.replaceChildren(...opcoes);
    tela.classe.value = classeOriginal;
  }

  function preencherLista({ definicoes, propriedade }) {
    const grupos = definicoes
      ? GRUPOS_DE_REFERENCIA.map(([rotulo, chave, tipo]) =>
          grupoDaLista(
            rotulo,
            definicoes[chave].map((definicao) => opcaoDaReferencia(tipo, definicao)),
          ),
        )
      : [];
    if (IMPRIMIR_QUANDO.test(propriedade.id)) {
      grupos.push(grupoDaLista('Imprimir quando', PRESETS_DE_IMPRESSAO.map(opcaoDoTrecho)));
    }
    grupos.push(grupoDaLista('Trechos', TRECHOS.map(opcaoDoTrecho)));
    tela.lista.replaceChildren(...grupos);
  }

  function opcaoDaReferencia(tipo, { nome, classe }) {
    const texto = referencia(tipo, nome);
    const opcao = elemento('option', {
      texto: `${nome} · ${classe.split('.').at(-1)}`,
      atributos: { title: `${texto}: ${classe}` },
    });
    acoes.set(opcao, () => inserir({ texto, cursor: texto.length }));
    return opcao;
  }

  function opcaoDoTrecho(trecho) {
    const opcao = elemento('option', {
      texto: trecho.rotulo,
      atributos: { title: trecho.partes.join('…') },
    });
    acoes.set(opcao, () => inserir(aplicarTrecho(trecho, textoSelecionado())));
    return opcao;
  }

  function textoSelecionado() {
    const { value, selectionStart, selectionEnd } = tela.campo;
    return value.slice(selectionStart, selectionEnd);
  }

  // Substitui a seleção da expressão e põe o cursor na posição indicada dentro do inserido.
  function inserir({ texto, cursor }) {
    const { campo } = tela;
    const inicio = campo.selectionStart;
    campo.setRangeText(texto, inicio, campo.selectionEnd);
    const posicao = inicio + cursor;
    campo.focus();
    campo.setSelectionRange(posicao, posicao);
    atualizarVerificacao();
  }

  function atualizarVerificacao() {
    if (!aberto) return;
    const { definicoes, java, classe } = aberto;
    const mensagens = verificarExpressao(tela.campo.value, {
      java,
      definicoes,
      classe: classe && classeEscolhida(classe),
    });
    tela.avisos.dataset.estado = mensagens.length ? 'aviso' : 'ok';
    tela.avisos.replaceChildren(
      ...(mensagens.length ? mensagens : [SEM_PROBLEMAS]).map((texto) => elemento('li', { texto })),
    );
  }

  // Com a class divergente na seleção, não há uma class para conferir: null.
  function classeEscolhida(classe) {
    const valor = tela.classe.value;
    if (valor === DIVERGENTE) return null;
    return valor || classe.padrao;
  }

  // Valida e grava antes de fechar: com erro da validação (como no painel) ou da gravação (ex.: connectionExpression
  // com dataSourceExpression), o diálogo fica aberto com o motivo.
  function aplicar() {
    const { nos, propriedade, classe, original, classeOriginal } = aberto;
    const texto = tela.campo.value;
    const novaClasse = classe ? tela.classe.value : classeOriginal;
    const mudouTexto = texto !== original;
    const mudouClasse = novaClasse !== classeOriginal;
    if (!(mudouTexto || mudouClasse) || !nos.every(estaNoDocumento)) {
      fechar();
      return;
    }
    const resultados = nos.map((no) => validarValor(propriedade, texto, no));
    const falha = resultados.find((resultado) => resultado.erro);
    tela.erro.textContent = falha?.erro ?? '';
    if (falha) return;
    try {
      editar(() =>
        nos.forEach((no, indice) => {
          if (mudouTexto) gravarPropriedade(no, propriedade, resultados[indice].valor);
          // Sem a expressão (texto apagado), a class recriaria o nó vazio só com ela.
          if (mudouClasse && lerPropriedade(no, propriedade).valor !== null)
            gravarPropriedade(no, classe, novaClasse || null);
        }),
      );
    } catch (erro) {
      tela.erro.textContent = erro.message;
      return;
    }
    fechar();
  }

  // Cópia do documento com a expressão (e a class) do diálogo nos nós da seleção, pelo caminho de índices.
  function copiaComAExpressao(texto) {
    const { nos, propriedade, classe } = aberto;
    const copia = nos[0].ownerDocument.cloneNode(true);
    const novaClasse = classe ? classeEscolhida(classe) : null;
    for (const no of nos) {
      const alvo = noPeloCaminho(copia, caminhoDoNo(no));
      const { valor, erro } = validarValor(propriedade, texto, alvo);
      if (erro) throw new Error(erro);
      gravarPropriedade(alvo, propriedade, valor);
      if (novaClasse && lerPropriedade(alvo, propriedade).valor !== null)
        gravarPropriedade(alvo, classe, novaClasse);
    }
    return copia;
  }

  function mostrarDoServidor(linhas) {
    tela.servidor.replaceChildren(...linhas.map((linha) => elemento('li', { texto: linha })));
  }

  async function validarNoServidor() {
    const texto = tela.campo.value;
    let copia;
    try {
      copia = copiaComAExpressao(texto);
    } catch (erro) {
      // Valor recusado pela validação do campo (a mesma do Aplicar): nada vai ao servidor.
      mostrarDoServidor([erro.message]);
      return;
    }
    const minhaGeracao = geracao;
    tela.validar.disabled = true;
    mostrarDoServidor(['Compilando no servidor…']);
    let linhas;
    try {
      linhas = linhasDoServidor(texto, await compilarNoServidor(copia));
    } catch (erro) {
      linhas = [mensagemDaFalhaDoServidor(erro)];
    } finally {
      tela.validar.disabled = false;
    }
    if (minhaGeracao === geracao) mostrarDoServidor(linhas);
  }

  function fechar() {
    tela.dialogo.close();
    encerrar();
  }

  // Também no evento close, para qualquer outro fechamento. O diálogo devolve o foco a quem o abriu; se a gravação
  // redesenhou o painel, vai ao elemento novo de mesmo id.
  function encerrar() {
    if (!aberto) return;
    const { retorno } = aberto;
    aberto = null;
    if (!retorno?.isConnected && retorno?.id) document.getElementById(retorno.id)?.focus();
  }

  function inserirDaLista() {
    const opcao = tela.lista.selectedOptions[0];
    acoes.get(opcao)?.();
  }

  tela.campo.addEventListener('input', atualizarVerificacao);
  tela.classe.addEventListener('change', atualizarVerificacao);
  tela.lista.addEventListener('dblclick', (evento) => {
    if (evento.target.tagName === 'OPTION') inserirDaLista();
  });
  tela.lista.addEventListener('keydown', (evento) => {
    if (evento.key !== 'Enter' || evento.ctrlKey || evento.metaKey) return;
    evento.preventDefault();
    inserirDaLista();
  });
  tela.aplicar.addEventListener('click', aplicar);
  tela.validar.addEventListener('click', () => void validarNoServidor());
  tela.cancelar.addEventListener('click', fechar);
  // Esc fecha já no cancel, sem esperar o close, que o Chrome entrega numa tarefa à parte.
  tela.dialogo.addEventListener('cancel', (evento) => {
    evento.preventDefault();
    fechar();
  });
  // O close de um fechamento anterior pode chegar depois de reabrir: só encerra com o diálogo fechado.
  tela.dialogo.addEventListener('close', () => {
    if (!tela.dialogo.open) encerrar();
  });
  tela.dialogo.addEventListener('keydown', (evento) => {
    if (evento.key === 'Enter' && (evento.ctrlKey || evento.metaKey)) {
      evento.preventDefault();
      aplicar();
    } else if (evento.key === 'Tab') {
      prenderFoco(evento, tela.dialogo);
    }
  });

  return {
    abrir,
    // Enter, F2 ou duplo clique num campo de texto no canvas (texto-no-lugar.js).
    editarCampoDeTexto(no) {
      const propriedade = propriedadePorId(no, EXPRESSAO_DO_CAMPO);
      if (propriedade)
        abrir({ nos: [no], propriedade, valor: lerPropriedade(no, propriedade).valor ?? '' });
    },
  };
}

// Dentro do iframe do Sankhya, o Tab do último controle sairia para a página de fora: volta ao primeiro.
function prenderFoco(evento, dialogo) {
  const focaveis = [...dialogo.querySelectorAll(FOCAVEIS)].filter(
    (no) => !no.disabled && !no.closest('[hidden]'),
  );
  const alvo = evento.shiftKey ? focaveis[0] : focaveis.at(-1);
  if (document.activeElement !== alvo) return;
  evento.preventDefault();
  (evento.shiftKey ? focaveis.at(-1) : focaveis[0]).focus();
}

// Seleção com nós de datasets diferentes não tem uma lista de referências que valha para todos.
function mesmoDataset(nos, propriedade) {
  const datasets = new Set(nos.map((no) => datasetDaPropriedade(no, propriedade)));
  return datasets.size === 1;
}

// Valor comum da propriedade na seleção: o valor (ou '' sem valor) ou DIVERGENTE.
function valorComum(nos, propriedade) {
  const valores = new Set(nos.map((no) => lerPropriedade(no, propriedade).valor ?? ''));
  return valores.size === 1 ? [...valores][0] : DIVERGENTE;
}

function textoDoContexto({ definicoes, java }) {
  const linguagem = java ? 'Java (nível 1.5)' : 'Groovy';
  const dataset = definicoes
    ? definicoes.nome
    : 'dataset desconhecido (crosstab, subDataset ausente ou seleção em datasets diferentes)';
  return `${dataset} · ${linguagem}`;
}

// Erros desta expressão (com a posição dentro dela) e a contagem dos outros erros do documento.
function linhasDoServidor(texto, erros) {
  if (!erros.length) return ['Servidor: compilou sem erro.'];
  const daExpressao = erros.filter((erro) => erro.expressao?.trim() === texto.trim());
  const linhas = daExpressao.map((erro) => {
    const posicao = erro.colunaDaExpressao
      ? ` (linha ${erro.linhaDaExpressao ?? 1}, coluna ${erro.colunaDaExpressao})`
      : '';
    return `Servidor: ${erro.mensagem}${posicao}`;
  });
  const outros = erros.length - daExpressao.length;
  if (!daExpressao.length) linhas.push('Servidor: esta expressão compilou.');
  if (outros)
    linhas.push(`O documento tem mais ${outros} erro(s) de compilação: use Compilar na barra.`);
  return linhas;
}

function grupoDaLista(rotulo, opcoes) {
  return elemento('optgroup', { atributos: { label: rotulo } }, opcoes);
}

function criarTela() {
  const id = (nome) => PREFIXO_DO_ID + nome;
  const titulo = elemento('h2', { classe: 'dialogo-titulo', atributos: { id: id('titulo') } });
  const contexto = elemento('p', { classe: 'expr-contexto' });
  const campo = elemento('textarea', {
    classe: 'expr-texto',
    atributos: {
      id: id('texto'),
      rows: String(LINHAS_DA_EXPRESSAO),
      spellcheck: 'false',
      'aria-describedby': `${id('avisos')} ${id('dica')}`,
    },
  });
  const classe = elemento('select', { atributos: { id: id('classe') } });
  const linhaDaClasse = elemento('div', { classe: 'expr-classe' }, [
    elemento('label', { texto: 'Class', atributos: { for: classe.id } }),
    classe,
  ]);
  const lista = elemento('select', {
    classe: 'expr-lista',
    atributos: { id: id('lista'), size: String(LINHAS_DA_LISTA) },
  });
  const avisos = elemento('ul', {
    classe: 'expr-avisos',
    atributos: { id: id('avisos'), 'aria-live': 'polite', 'aria-label': 'Verificação' },
  });
  const erro = elemento('p', { classe: 'expr-erro', atributos: { role: 'alert' } });
  const servidor = elemento('ul', {
    classe: 'expr-avisos expr-servidor',
    atributos: { 'aria-live': 'polite', 'aria-label': 'Validação no servidor' },
  });
  const validar = elemento('button', {
    classe: 'botao',
    texto: 'Validar no servidor',
    atributos: { type: 'button', id: id('validar') },
  });
  const aplicar = elemento('button', {
    classe: 'botao botao-primario',
    texto: 'Aplicar',
    atributos: { type: 'button', id: id('aplicar') },
  });
  const cancelar = elemento('button', {
    classe: 'botao',
    texto: 'Cancelar',
    atributos: { type: 'button', id: id('cancelar') },
  });
  const dialogo = elemento(
    'dialog',
    { classe: 'dialogo dialogo-expressao', atributos: { 'aria-labelledby': titulo.id } },
    [
      titulo,
      contexto,
      elemento('div', { classe: 'expr-corpo' }, [
        elemento('div', { classe: 'expr-edicao' }, [
          elemento('label', { texto: 'Expressão', atributos: { for: campo.id } }),
          campo,
          linhaDaClasse,
          avisos,
          servidor,
        ]),
        elemento('div', { classe: 'expr-insercao' }, [
          elemento('label', { texto: 'Inserir', atributos: { for: lista.id } }),
          lista,
        ]),
      ]),
      elemento('p', { classe: 'expr-dica', texto: DICA, atributos: { id: id('dica') } }),
      erro,
      elemento('div', { classe: 'dialogo-botoes' }, [validar, cancelar, aplicar]),
    ],
  );
  return {
    dialogo,
    titulo,
    contexto,
    campo,
    classe,
    linhaDaClasse,
    lista,
    avisos,
    erro,
    servidor,
    validar,
    aplicar,
    cancelar,
  };
}
