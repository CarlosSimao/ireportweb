// Editor da query (card 17, DESENHO.md 3), como o Report Query do iReport: a queryString do dataset do contexto
// (principal ou subDataset), os parâmetros do dataset e o navegador do dicionário (ação dicionario) inseridos no
// cursor, e "Ler campos", que pede ao servidor as colunas da query (metadados-query, describe sem executar) e mostra a
// diferença com os campos declarados para o usuário escolher. Aplicar grava a query e a escolha num passo de desfazer.
//
// Sem servidor (modo dev, sessão expirada) ou no SQL Server, a leitura mostra o motivo e o editor continua: os campos
// se criam à mão no inspector. A query nunca é executada no cliente; texto do arquivo e do servidor entra só por
// value e textContent.

import { filhos, estaNoDocumento } from '../nucleo/dom.js';
import {
  aplicarDiferenca,
  datasetDaQuery,
  diferencaDosCampos,
  ehLinguagemSql,
  gravarQuery,
  lerQuery,
  padroesDaQuery,
  parametrosNaoDeclarados,
} from '../nucleo/query.js';
import { ErroDoServidor, dicionario, metadadosDaQuery } from './servidor.js';
import { botao, elemento } from './layout.js';

const PREFIXO_DO_ID = 'irw-query-';
const LINHAS_DA_QUERY = 16;
const LINHAS_DAS_LISTAS = 7;
const ESPERA_DA_BUSCA_MS = 300;
const FOCAVEIS = 'textarea, input, select, button';
const ROTULO_DO_APLICAR = 'Aplicar';
const ROTULO_DA_CONFIRMACAO = 'Confirmar e aplicar';
const A_MAO = 'Crie os campos à mão pelo inspector.';
const DICA =
  'Duplo clique ou Enter nas listas insere no cursor. Ctrl+Enter aplica, Esc cancela. A query não é executada: o ' +
  'servidor só descreve as colunas.';
// marcado(item): a caixa começa marcada? Campo em uso não muda sem o usuário marcar.
const GRUPOS_DA_DIFERENCA = [
  { chave: 'novos', titulo: 'Campos novos', marcado: () => true },
  { chave: 'tipoMudou', titulo: 'Class que o JR não lê na coluna', marcado: ({ usos }) => !usos },
  { chave: 'ausentes', titulo: 'Campos fora da query', marcado: () => false },
];
const ACAO_EM_USO = { tipoMudou: 'trocar a class', ausentes: 'excluir' };

// layout: barra de ferramentas; documentos: o atual; canvas: seleção (contexto) e editar (um passo de desfazer).
export function criarEditorDeQuery({ layout, documentos, canvas }) {
  const tela = criarTela();
  document.body.append(tela.dialogo);
  const abrirPelaBarra = botao({
    rotulo: 'Query',
    titulo: 'Query do dataset (o da seleção ou o principal) e leitura dos campos',
    aoClicar: () => abrir(),
  });
  layout.registrarGrupo('Query', [abrirPelaBarra]);
  const atualizarBotao = () => {
    const atual = documentos.atual();
    abrirPelaBarra.disabled = !atual || Boolean(atual.malformado);
  };
  documentos.aoMudar(atualizarBotao);
  atualizarBotao();

  // Texto inserido por cada opção das listas, e item da diferença de cada caixa.
  const insercoes = new WeakMap();
  const itensDasCaixas = new WeakMap();
  // Estado do diálogo aberto: {dataset, original, linguagem, diferenca, valores, confirmado, leitura, lida, busca,
  // temporizadores, retorno}. leitura e busca numeram os pedidos: só a resposta do último vale.
  let aberto = null;

  function abrir() {
    const atual = documentos.atual();
    if (tela.dialogo.open || !atual || atual.malformado) return;
    const dataset = datasetDaQuery(canvas.selecionados()[0]) ?? atual.doc.documentElement;
    const { texto, linguagem } = lerQuery(dataset);
    aberto = {
      dataset,
      original: texto,
      linguagem,
      diferenca: null,
      valores: new Map(),
      confirmado: false,
      leitura: 0,
      lida: false,
      busca: 0,
      temporizadores: {},
      retorno: document.activeElement,
    };
    tela.contexto.textContent = `${nomeDoDataset(dataset)} · linguagem ${linguagem}`;
    tela.query.value = texto;
    preencherParametros(dataset);
    prepararLeitura(linguagem);
    limparDiferenca();
    tela.valores.replaceChildren();
    tela.filtroDeTabela.value = '';
    tela.filtroDeColuna.value = '';
    limparDicionario();
    limparErro();
    tela.dialogo.showModal();
    tela.query.focus();
    conferirParametros();
    buscarTabelas();
  }

  function prepararLeitura(linguagem) {
    const sql = ehLinguagemSql(linguagem);
    tela.lerCampos.disabled = !sql;
    situacao(
      sql
        ? 'Ler campos descreve a query no servidor e compara as colunas com os campos.'
        : `Ler campos só lê query SQL; esta é ${linguagem}. ${A_MAO}`,
    );
  }

  // ---------- Inserir no cursor ----------

  function preencherParametros(dataset) {
    const opcoes = filhos(dataset, 'parameter').map((parametro) => {
      const nome = parametro.getAttribute('name') ?? '';
      const classe = parametro.getAttribute('class') || 'java.lang.String';
      return opcaoQueInsere(`${nome} · ${classeCurta(classe)}`, `$P{${nome}}`, classe);
    });
    tela.parametros.replaceChildren(...opcoes);
    tela.parametros.disabled = !opcoes.length;
  }

  function opcaoQueInsere(texto, insercao, titulo) {
    const opcao = elemento('option', { texto, atributos: { title: titulo } });
    insercoes.set(opcao, insercao);
    return opcao;
  }

  function inserirDaLista(lista) {
    const texto = insercoes.get(lista.selectedOptions[0]);
    if (texto === undefined) return;
    const { query } = tela;
    query.setRangeText(texto, query.selectionStart, query.selectionEnd, 'end');
    query.focus();
    aoEditarQuery();
  }

  // ---------- Dicionário ----------

  function agendar(qual, buscar) {
    clearTimeout(aberto.temporizadores[qual]);
    aberto.temporizadores[qual] = setTimeout(buscar, ESPERA_DA_BUSCA_MS);
  }

  // Busca no servidor e devolve a resposta, ou null se outra busca (de tabelas ou de colunas) começou depois ou o
  // diálogo fechou: um contador só, para a resposta velha de tabelas não apagar as colunas pedidas depois.
  async function buscarNoDicionario(qual, pedido) {
    const estado = aberto;
    const numero = ++estado.busca;
    clearTimeout(estado.temporizadores[qual]);
    const atual = () => aberto === estado && estado.busca === numero;
    tela.situacaoDoDicionario.textContent = 'Buscando no dicionário…';
    try {
      const resposta = await dicionario(pedido);
      return atual() ? resposta : null;
    } catch (erro) {
      if (!atual()) return null;
      limparDicionario();
      tela.situacaoDoDicionario.textContent = `Dicionário indisponível: ${motivoDoErro(erro)}`;
      return null;
    }
  }

  function limparDicionario() {
    tela.tabelas.replaceChildren();
    tela.colunas.replaceChildren();
    tela.situacaoDoDicionario.textContent = '';
  }

  async function buscarTabelas() {
    const resposta = await buscarNoDicionario('tabelas', {
      prefixo: prefixoDe(tela.filtroDeTabela),
    });
    if (!resposta) return;
    const { tabelas, truncado } = resposta;
    tela.tabelas.replaceChildren(
      ...tabelas.map(({ nome, descricao }) =>
        opcaoQueInsere(rotuloComDescricao(nome, descricao), nome, descricao ?? nome),
      ),
    );
    tela.colunas.replaceChildren();
    tela.situacaoDoDicionario.textContent = contagem(tabelas.length, truncado, 'tabela', 'tabelas');
  }

  async function buscarColunas() {
    const tabela = insercoes.get(tela.tabelas.selectedOptions[0]);
    if (tabela === undefined) return;
    const resposta = await buscarNoDicionario('colunas', {
      tabela,
      prefixo: prefixoDe(tela.filtroDeColuna),
    });
    if (!resposta) return;
    const { colunas, truncado } = resposta;
    tela.colunas.replaceChildren(
      ...colunas.map(({ nome, descricao, tipo }) =>
        opcaoQueInsere(
          rotuloComDescricao(nome, descricao),
          nome,
          [descricao, tipo].filter(Boolean).join(' · '),
        ),
      ),
    );
    tela.situacaoDoDicionario.textContent = `${tabela}: ${contagem(colunas.length, truncado, 'coluna', 'colunas')}`;
  }

  // ---------- Ler campos ----------

  async function lerCampos() {
    const sql = tela.query.value;
    if (!sql.trim()) {
      situacao('Escreva a query antes de ler os campos.', 'erro');
      return;
    }
    const estado = aberto;
    const leitura = ++estado.leitura;
    const valida = () =>
      aberto === estado && estado.leitura === leitura && tela.query.value === sql;
    estado.lida = true;
    limparDiferenca();
    situacao('Lendo os campos no servidor…');
    tela.lerCampos.disabled = true;
    try {
      const resposta = await metadadosDaQuery({
        sql,
        padroes: padroesDaQuery(estado.dataset, sql),
        valores: Object.fromEntries(
          [...estado.valores].map(([nome, campo]) => [nome, campo.value]),
        ),
      });
      if (!valida()) return;
      if (resposta.precisaDeValor) pedirValores(resposta.precisaDeValor);
      else
        mostrarDiferenca(
          diferencaDosCampos(estado.dataset, resposta.campos),
          resposta.campos.length,
        );
    } catch (erro) {
      if (valida()) situacao(`Não foi possível ler os campos: ${motivoDoErro(erro)}`, 'erro');
    } finally {
      if (aberto === estado) tela.lerCampos.disabled = false;
    }
  }

  // $P!{X} troca texto do SQL: sem valor padrão literal, o servidor não consegue descrever. O valor serve só à leitura.
  function pedirValores(nomes) {
    for (const nome of nomes) {
      if (aberto.valores.has(nome)) continue;
      const campo = elemento('input', {
        atributos: { type: 'text', spellcheck: 'false', autocomplete: 'off' },
      });
      aberto.valores.set(nome, campo);
      tela.valores.append(
        elemento('label', { classe: 'query-valor' }, [
          elemento('span', { texto: `$P!{${nome}}` }),
          campo,
        ]),
      );
    }
    const lista = nomes.map((nome) => `$P!{${nome}}`).join(', ');
    situacao(
      `A query usa ${lista}, que muda o texto do SQL: informe o valor (só para a leitura) e clique em Ler campos.`,
    );
    aberto.valores.get(nomes[0])?.focus();
  }

  function mostrarDiferenca(diferenca, colunas) {
    aberto.diferenca = diferenca;
    const grupos = GRUPOS_DA_DIFERENCA.filter(({ chave }) => diferenca[chave].length).map(
      ({ chave, titulo, marcado }) =>
        grupoDaDiferenca(
          titulo,
          diferenca[chave].map((item) => caixaDaDiferenca(chave, item, marcado(item))),
        ),
    );
    if (diferenca.invalidas.length) {
      grupos.push(
        grupoDaDiferenca(
          'Colunas ignoradas',
          diferenca.invalidas.map(({ nome, motivo }) =>
            elemento('p', { classe: 'query-ignorada', texto: `${nome}: ${motivo}` }),
          ),
        ),
      );
    }
    tela.diferenca.replaceChildren(...grupos);
    tela.diferenca.hidden = !grupos.length;
    const pendentes =
      diferenca.novos.length + diferenca.tipoMudou.length + diferenca.ausentes.length;
    situacao(
      pendentes
        ? `${colunas} colunas lidas: marque o que aplicar.`
        : `Os campos já correspondem às ${colunas} colunas da query.`,
      'ok',
    );
  }

  function caixaDaDiferenca(chave, item, marcado) {
    const caixa = elemento('input', { atributos: { type: 'checkbox' } });
    caixa.checked = marcado;
    itensDasCaixas.set(caixa, { chave, item });
    return elemento('label', { classe: 'query-item' }, [caixa, ...textoDoItem(chave, item)]);
  }

  function escolhaDaDiferenca() {
    const escolha = { novos: [], tipoMudou: [], ausentes: [] };
    for (const caixa of tela.diferenca.querySelectorAll('input[type="checkbox"]')) {
      const { chave, item } = itensDasCaixas.get(caixa);
      if (caixa.checked) escolha[chave].push(item);
    }
    return escolha;
  }

  function limparDiferenca() {
    if (aberto) aberto.diferenca = null;
    tela.diferenca.replaceChildren();
    tela.diferenca.hidden = true;
    desconfirmar();
  }

  // ---------- Aplicar ----------

  // Campo em uso só sai ou troca de class com a confirmação: o primeiro Aplicar avisa os usos, o segundo grava.
  function aplicar() {
    const { dataset, original } = aberto;
    const texto = tela.query.value;
    const escolha = escolhaDaDiferenca();
    const mudancas = escolha.novos.length + escolha.tipoMudou.length + escolha.ausentes.length;
    if ((texto === original && !mudancas) || !estaNoDocumento(dataset)) {
      fechar();
      return;
    }
    const emUso = ['ausentes', 'tipoMudou'].flatMap((chave) =>
      escolha[chave].filter(({ usos }) => usos > 0).map((item) => ({ ...item, chave })),
    );
    if (emUso.length && !aberto.confirmado) {
      pedirConfirmacao(emUso);
      return;
    }
    try {
      canvas.editar(() => {
        if (texto !== original) gravarQuery(dataset, texto);
        aplicarDiferenca(dataset, escolha);
      });
    } catch (erro) {
      tela.erro.textContent = erro.message;
      return;
    }
    fechar();
  }

  function pedirConfirmacao(emUso) {
    const itens = emUso
      .map(({ nome, chave, usos }) => `${nome} (${ACAO_EM_USO[chave]}, ${textoDosUsos(usos)})`)
      .join(', ');
    tela.erro.textContent =
      `Em uso: ${itens}. Excluir deixa as expressões apontando para campo inexistente; trocar a class pode ` +
      `quebrar as que dependem do tipo. Clique em ${ROTULO_DA_CONFIRMACAO} para confirmar.`;
    tela.aplicar.textContent = ROTULO_DA_CONFIRMACAO;
    aberto.confirmado = true;
    tela.aplicar.focus();
  }

  function desconfirmar() {
    if (aberto) aberto.confirmado = false;
    tela.aplicar.textContent = ROTULO_DO_APLICAR;
    limparErro();
  }

  function limparErro() {
    tela.erro.textContent = '';
  }

  function fechar() {
    tela.dialogo.close();
    encerrar();
  }

  // Também no close, para qualquer outro fechamento: cancela as buscas pendentes e devolve o foco.
  function encerrar() {
    if (!aberto) return;
    const { retorno, temporizadores } = aberto;
    Object.values(temporizadores).forEach(clearTimeout);
    aberto = null;
    if (retorno?.isConnected) retorno.focus();
  }

  // ---------- Avisos da query ----------

  // Mudar o texto invalida a leitura (a diferença, o pedido de valor ou o erro eram de outra query) e descarta a
  // resposta que ainda não chegou.
  function aoEditarQuery() {
    if (aberto.lida) {
      aberto.lida = false;
      aberto.leitura++;
      limparDiferenca();
      tela.lerCampos.disabled = !ehLinguagemSql(aberto.linguagem);
      situacao('A query mudou depois da leitura: leia os campos de novo.');
    }
    conferirParametros();
  }

  function conferirParametros() {
    const ausentes = parametrosNaoDeclarados(aberto.dataset, tela.query.value);
    tela.avisos.replaceChildren(
      ...ausentes.map((nome) =>
        elemento('li', {
          texto: `${nome}: parâmetro não declarado no dataset (o JR não compila).`,
        }),
      ),
    );
    tela.avisos.hidden = !ausentes.length;
  }

  function situacao(texto, estado = '') {
    tela.situacao.textContent = texto;
    tela.situacao.dataset.estado = estado;
  }

  ligarEventos();
  return { abrir };

  function ligarEventos() {
    tela.query.addEventListener('input', aoEditarQuery);
    tela.lerCampos.addEventListener('click', lerCampos);
    // Enter no valor de um $P!{} lê os campos de novo.
    tela.valores.addEventListener('keydown', (evento) => {
      if (evento.key !== 'Enter' || evento.ctrlKey || evento.metaKey) return;
      evento.preventDefault();
      if (!tela.lerCampos.disabled) lerCampos();
    });
    tela.filtroDeTabela.addEventListener('input', () => agendar('tabelas', buscarTabelas));
    tela.filtroDeColuna.addEventListener('input', () => agendar('colunas', buscarColunas));
    tela.tabelas.addEventListener('change', () => agendar('colunas', buscarColunas));
    for (const [filtro, buscar] of [
      [tela.filtroDeTabela, buscarTabelas],
      [tela.filtroDeColuna, buscarColunas],
    ]) {
      filtro.addEventListener('keydown', (evento) => {
        if (evento.key !== 'Enter' || evento.ctrlKey || evento.metaKey) return;
        evento.preventDefault();
        buscar();
      });
    }
    for (const lista of [tela.parametros, tela.tabelas, tela.colunas]) {
      lista.addEventListener('dblclick', (evento) => {
        if (evento.target.tagName === 'OPTION') inserirDaLista(lista);
      });
      lista.addEventListener('keydown', (evento) => {
        if (evento.key !== 'Enter' || evento.ctrlKey || evento.metaKey) return;
        evento.preventDefault();
        inserirDaLista(lista);
      });
    }
    tela.diferenca.addEventListener('change', desconfirmar);
    tela.aplicar.addEventListener('click', aplicar);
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
  }
}

function textoDoItem(chave, item) {
  if (chave === 'novos')
    return [
      elemento('span', {
        texto: `${item.nome} · ${classeCurta(item.classe)}`,
        atributos: { title: item.classe },
      }),
    ];
  if (chave === 'tipoMudou') {
    return [
      elemento('span', {
        texto: `${item.nome}: ${classeCurta(item.de)} → ${classeCurta(item.para)}`,
        atributos: { title: `${item.de} → ${item.para}` },
      }),
      elemento('span', { classe: 'query-nota', texto: ` (${textoDosUsos(item.usos)})` }),
    ];
  }
  const usos = ` · ${textoDosUsos(item.usos)}`;
  return [
    elemento('span', { texto: `Excluir ${item.nome}` }),
    elemento('span', {
      classe: 'query-nota',
      texto: ` (não aparece nas colunas da query${usos})`,
    }),
  ];
}

function textoDosUsos(usos) {
  if (!usos) return 'sem uso';
  return `${usos} ${usos > 1 ? 'usos' : 'uso'}`;
}

// Ao servidor: o nome em maiúsculas, como o dicionário do Sankhya grava (o LIKE do Oracle diferencia).
function prefixoDe(filtro) {
  return filtro.value.trim().toUpperCase();
}

function contagem(quantas, truncado, singular, plural) {
  if (!quantas) return `Nenhuma ${singular} com esse início.`;
  if (truncado) return `As primeiras ${quantas} ${plural}: refine a busca.`;
  return `${quantas} ${quantas > 1 ? plural : singular}.`;
}

function rotuloComDescricao(nome, descricao) {
  return descricao ? `${nome} · ${descricao}` : nome;
}

// Sem resposta (rede, servidor-dev sem a ação) ou sessão expirada, o editor segue sem o servidor.
function motivoDoErro(erro) {
  if (!(erro instanceof ErroDoServidor)) return `servidor indisponível. ${A_MAO}`;
  return erro.message.includes('à mão') ? erro.message : `${erro.message} ${A_MAO}`;
}

function classeCurta(classe) {
  return classe.split('.').at(-1);
}

function nomeDoDataset(dataset) {
  return dataset === dataset.ownerDocument.documentElement
    ? 'Dataset principal'
    : `subDataset ${dataset.getAttribute('name')}`;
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

function grupoDaDiferenca(titulo, itens) {
  return elemento('fieldset', { classe: 'query-grupo' }, [
    elemento('legend', { texto: titulo }),
    ...itens,
  ]);
}

function lista(id, rotulo) {
  return elemento('select', {
    classe: 'query-lista',
    atributos: { id: PREFIXO_DO_ID + id, size: String(LINHAS_DAS_LISTAS), 'aria-label': rotulo },
  });
}

function filtro(id, rotulo) {
  return elemento('input', {
    classe: 'query-filtro',
    atributos: {
      id: PREFIXO_DO_ID + id,
      type: 'search',
      spellcheck: 'false',
      autocomplete: 'off',
      placeholder: rotulo,
      'aria-label': rotulo,
    },
  });
}

function criarTela() {
  const id = (nome) => PREFIXO_DO_ID + nome;
  const titulo = elemento('h2', {
    classe: 'dialogo-titulo',
    texto: 'Query do relatório',
    atributos: { id: id('titulo') },
  });
  const contexto = elemento('p', { classe: 'query-contexto' });
  const query = elemento('textarea', {
    classe: 'query-texto',
    atributos: {
      id: id('texto'),
      rows: String(LINHAS_DA_QUERY),
      spellcheck: 'false',
      'aria-describedby': `${id('situacao')} ${id('dica')}`,
    },
  });
  const avisos = elemento('ul', {
    classe: 'query-avisos',
    atributos: {
      id: id('avisos'),
      'aria-live': 'polite',
      'aria-label': 'Parâmetros não declarados',
    },
  });
  const lerCampos = elemento('button', {
    classe: 'botao',
    texto: 'Ler campos',
    atributos: { type: 'button', id: id('ler') },
  });
  const situacao = elemento('p', {
    classe: 'query-situacao',
    atributos: { id: id('situacao'), 'aria-live': 'polite' },
  });
  const valores = elemento('div', {
    classe: 'query-valores',
    atributos: { role: 'group', 'aria-label': 'Valores dos $P!{} para a leitura' },
  });
  const diferenca = elemento('div', {
    classe: 'query-diferenca',
    atributos: {
      id: id('diferenca'),
      role: 'region',
      'aria-label': 'Diferença entre campos e colunas',
    },
  });
  const parametros = lista('parametros', 'Parâmetros');
  const filtroDeTabela = filtro('filtro-tabela', 'Tabela (início do nome)');
  const tabelas = lista('tabelas', 'Tabelas');
  const filtroDeColuna = filtro('filtro-coluna', 'Coluna (início do nome)');
  const colunas = lista('colunas', 'Colunas');
  const situacaoDoDicionario = elemento('p', {
    classe: 'query-situacao',
    atributos: { 'aria-live': 'polite' },
  });
  const erro = elemento('p', { classe: 'query-erro', atributos: { role: 'alert' } });
  const aplicar = elemento('button', {
    classe: 'botao botao-primario',
    texto: ROTULO_DO_APLICAR,
    atributos: { type: 'button', id: id('aplicar') },
  });
  const cancelar = elemento('button', {
    classe: 'botao',
    texto: 'Cancelar',
    atributos: { type: 'button', id: id('cancelar') },
  });
  const dialogo = elemento(
    'dialog',
    { classe: 'dialogo dialogo-query', atributos: { 'aria-labelledby': titulo.id } },
    [
      titulo,
      contexto,
      elemento('div', { classe: 'query-corpo' }, [
        elemento(
          'div',
          { classe: 'query-edicao', atributos: { role: 'group', 'aria-label': 'Edição' } },
          [
            elemento('label', { texto: 'Query', atributos: { for: query.id } }),
            query,
            avisos,
            elemento('div', { classe: 'query-leitura' }, [lerCampos, situacao]),
            valores,
            diferenca,
          ],
        ),
        elemento(
          'div',
          {
            classe: 'query-insercao',
            atributos: { role: 'group', 'aria-label': 'Inserir na query' },
          },
          [
            elemento('label', { texto: 'Parâmetros', atributos: { for: parametros.id } }),
            parametros,
            elemento(
              'div',
              {
                classe: 'query-dicionario',
                atributos: { role: 'group', 'aria-labelledby': id('rotulo-dicionario') },
              },
              [
                elemento('span', {
                  classe: 'query-rotulo',
                  texto: 'Dicionário',
                  atributos: { id: id('rotulo-dicionario') },
                }),
                filtroDeTabela,
                tabelas,
                filtroDeColuna,
                colunas,
                situacaoDoDicionario,
              ],
            ),
          ],
        ),
      ]),
      elemento('p', { classe: 'query-dica', texto: DICA, atributos: { id: id('dica') } }),
      erro,
      elemento('div', { classe: 'dialogo-botoes' }, [cancelar, aplicar]),
    ],
  );
  return {
    dialogo,
    contexto,
    query,
    avisos,
    lerCampos,
    situacao,
    valores,
    diferenca,
    parametros,
    filtroDeTabela,
    tabelas,
    filtroDeColuna,
    colunas,
    situacaoDoDicionario,
    erro,
    aplicar,
    cancelar,
  };
}
