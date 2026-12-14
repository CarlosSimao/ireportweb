// Painel de propriedades (card 10, DESENHO.md 2.2): grupos recolhíveis por tipo, editor por tipo (número, enumeração
// do esquema, cor, booleano, texto, expressão), valor herdado (estilo ou padrão do JR) distinto do explícito e
// "voltar ao padrão", que remove o atributo. Com seleção múltipla, só as propriedades comuns; valor divergente
// aparece como "—" e a edição grava em todos.
//
// Cada confirmação (Enter, sair do campo, escolher no select) é um passo de desfazer pelo editar do canvas; digitar
// não grava nada. Valor do arquivo entra só por value, textContent e setAttribute (DESENHO.md 1.2).

import { ehElemento, estaNoDocumento } from '../nucleo/dom.js';
import {
  PREDEFINICOES_DE_PAGINA,
  aplicarPredefinicaoDePagina,
  gravarPropriedade,
  lerPropriedade,
  opcoesDoDocumento,
  propriedadesComuns,
  transformarTexto,
  validarValor,
} from '../nucleo/propriedades-def.js';
import { botao, elemento } from './layout.js';

const DIVERGENTE = '—';
const PREFIXO_DO_ID = 'irw-prop-';
const GRUPOS_FECHADOS_NO_INICIO = ['Borda e recuo', 'Impressão', 'Avançado'];
const TIPOS_DE_LISTA = ['enumeracao', 'booleano', 'estilo', 'grupo', 'subdataset'];
const MODO_DE_ENTRADA = { inteiro: 'numeric', decimal: 'decimal' };
const LINHAS_DO_TEXTO = 3;
const COR_PADRAO_DO_SELETOR = '#000000';
const COR = /^#[0-9a-f]{6}$/i;
const SUFIXO_DO_RESTAURAR = /-restaurar$/;

function idDoCampo(propriedade) {
  return PREFIXO_DO_ID + propriedade.id.replace(/[^A-Za-z0-9_-]/g, '-');
}

// {valor, herdado, divergente, algumExplicito} da seleção: igual em todos, ou divergente.
function leituraComum(nos, propriedade) {
  const leituras = nos.map((no) => lerPropriedade(no, propriedade));
  const chave = (leitura) => JSON.stringify(leitura);
  const divergente = leituras.some((leitura) => chave(leitura) !== chave(leituras[0]));
  const algumExplicito = leituras.some(({ valor }) => valor !== null);
  const comum = divergente ? { valor: null, herdado: null } : leituras[0];
  return { ...comum, divergente, algumExplicito };
}

function mesmosNos(a, b) {
  return a.length === b.length && a.every((no, indice) => no === b[indice]);
}

function textoDoHerdado(herdado) {
  return herdado ? `${herdado.valor} (${herdado.origem})` : '';
}

// abrirEditorDeExpressao({nos, propriedade, valor}): o editor do card 14 (ui/expressao.js), que grava pelo editar do
// canvas; sem ele, o ƒx fica desabilitado.
export function criarPainelDePropriedades(
  hospedeiro,
  { editar: editarNoCanvas, selecionar, abrirEditorDeExpressao = null },
) {
  // {confirmar, alterado} de cada campo de texto: trocar a seleção confirma o digitado; redesenhar o mesmo nó o mantém.
  const confirmacoes = new WeakMap();
  const gruposAbertos = new Map();
  let nosMostrados = [];
  let desenhoAgendado = 0;
  let editando = false;

  // No Tab, o change chega com o foco já fora do campo (no body): sem esperar, o redesenho tiraria da página o
  // destino do Tab. Toda edição do painel passa por aqui e adia o redesenho que ela provoca.
  function editar(alterar) {
    editando = true;
    try {
      editarNoCanvas(alterar);
    } finally {
      editando = false;
    }
  }

  function mostrar(nos) {
    const novos = nos.filter(Boolean);
    if (!mesmosNos(novos, nosMostrados)) confirmacoes.get(document.activeElement)?.confirmar();
    nosMostrados = novos;
    // Com o foco no painel (Enter, Tab), o redesenho espera o foco chegar ao destino para devolvê-lo ao campo certo.
    if (editando || hospedeiro.contains(document.activeElement)) {
      if (!desenhoAgendado) desenhoAgendado = setTimeout(desenharDevolvendoOFoco);
      return;
    }
    desenhar();
  }

  function desenharDevolvendoOFoco() {
    desenhoAgendado = 0;
    const ativo = document.activeElement;
    const idComFoco = hospedeiro.contains(ativo) ? ativo.id : '';
    // Redesenho do mesmo nó (zoom, outra edição) com texto digitado e não confirmado: o texto passa para o campo novo.
    const digitado = confirmacoes.get(ativo)?.alterado() ? ativo.value : null;
    desenhar();
    if (!idComFoco) return;
    // O ↺ some quando o valor volta ao padrão: o foco fica no campo dele.
    const destino =
      document.getElementById(idComFoco) ??
      document.getElementById(idComFoco.replace(SUFIXO_DO_RESTAURAR, ''));
    destino?.focus();
    if (destino && digitado !== null) destino.value = digitado;
  }

  function desenhar() {
    clearTimeout(desenhoAgendado);
    desenhoAgendado = 0;
    hospedeiro.replaceChildren(...conteudo(nosMostrados));
  }

  function conteudo(nos) {
    if (!nos.length) {
      return [
        elemento('p', { classe: 'vazio', texto: 'Clique num elemento, numa banda ou na página.' }),
      ];
    }
    const titulo = nos.length > 1 ? `${nos.length} selecionados` : tituloDoNo(nos[0]);
    return [
      elemento('h3', { classe: 'prop-titulo', texto: titulo }),
      ...acoes(nos),
      ...grupos(nos, propriedadesComuns(nos)),
    ];
  }

  function acoes(nos) {
    const [no] = nos;
    if (nos.length !== 1) return [];
    const ehTextoFixo = ehElemento(no, 'staticText');
    if (!ehTextoFixo && !ehElemento(no, 'textField')) return [];
    const transformar = botao({
      rotulo: ehTextoFixo ? 'Transformar em campo de texto' : 'Transformar em texto fixo',
      classe: 'botao prop-acao',
      aoClicar: () => {
        let novo = null;
        editar(() => (novo = transformarTexto(no)));
        selecionar([novo]);
      },
    });
    transformar.id = `${PREFIXO_DO_ID}transformar`;
    return [transformar];
  }

  // O nome identifica a definição (parâmetro, estilo, grupo...) vinda do inspector, que não tem caixa no canvas.
  function tituloDoNo(no) {
    const nome = no.getAttribute('name');
    return nome ? `<${no.nodeName}> ${nome}` : `<${no.nodeName}>`;
  }

  function grupos(nos, propriedades) {
    const porGrupo = new Map();
    for (const propriedade of propriedades) {
      porGrupo.set(propriedade.grupo, [...(porGrupo.get(propriedade.grupo) ?? []), propriedade]);
    }
    return [...porGrupo].map(([nome, lista]) => {
      // Grupo único (só "Avançado", como nas definições) começa aberto: fechado, o painel pareceria vazio.
      const aberto =
        gruposAbertos.get(nome) ??
        (porGrupo.size === 1 || !GRUPOS_FECHADOS_NO_INICIO.includes(nome));
      const linhas = lista.map((propriedade) => linha(nos, propriedade));
      if (nome === 'Página' && nos.length === 1) linhas.unshift(linhaDaPredefinicao(nos[0]));
      const detalhes = elemento('details', { classe: 'prop-grupo' }, [
        elemento('summary', { texto: nome, atributos: { id: idDoCampo({ id: `grupo ${nome}` }) } }),
        ...linhas,
      ]);
      detalhes.open = aberto;
      detalhes.addEventListener('toggle', () => gruposAbertos.set(nome, detalhes.open));
      return detalhes;
    });
  }

  function linhaDaPredefinicao(raiz) {
    const id = `${PREFIXO_DO_ID}predefinicao`;
    const seletor = elemento('select', { atributos: { id } }, [
      elemento('option', { texto: 'Escolher…', atributos: { value: '' } }),
      ...PREDEFINICOES_DE_PAGINA.map(({ nome }) =>
        elemento('option', { texto: nome, atributos: { value: nome } }),
      ),
    ]);
    seletor.addEventListener('change', () => {
      const escolhida = PREDEFINICOES_DE_PAGINA.find(({ nome }) => nome === seletor.value);
      if (escolhida) editar(() => aplicarPredefinicaoDePagina(raiz, escolhida));
    });
    return elemento('div', { classe: 'prop-linha' }, [
      elemento('label', { texto: 'Predefinição', atributos: { for: id } }),
      seletor,
    ]);
  }

  function linha(nos, propriedade) {
    const leitura = leituraComum(nos, propriedade);
    const id = idDoCampo(propriedade);
    const erro = elemento('p', {
      classe: 'prop-erro',
      atributos: { id: `${id}-erro`, role: 'alert' },
    });
    const confirmar = (texto) => confirmarValor(nos, propriedade, texto, erro, id);
    const editor = editorDoTipo(nos[0], propriedade, leitura, id, confirmar);
    const estado = leitura.divergente
      ? 'divergente'
      : leitura.valor === null
        ? 'herdado'
        : 'explicito';
    const partes = [
      elemento('label', {
        texto: propriedade.rotulo,
        atributos: { for: id, title: propriedade.rotulo },
      }),
      editor,
      botaoDeRestaurar(propriedade, leitura, id, () => confirmar('')),
      erro,
    ];
    return elemento('div', { classe: 'prop-linha', atributos: { 'data-estado': estado } }, partes);
  }

  // ↺ só quando há o que remover: algum nó da seleção com valor explícito.
  function botaoDeRestaurar(propriedade, leitura, id, restaurar) {
    if (!leitura.algumExplicito || propriedade.obrigatorio) return elemento('span');
    const restaurarAoPadrao = botao({
      icone: '↺',
      titulo: `Voltar ${propriedade.rotulo} ao padrão (remove o valor)`,
      classe: 'botao prop-restaurar',
      aoClicar: restaurar,
    });
    restaurarAoPadrao.id = `${id}-restaurar`;
    return restaurarAoPadrao;
  }

  // Valida em cada nó (os limites de geometria e da banda dependem dele), compara com o que já está gravado e grava
  // num passo só, em todos os nós da seleção.
  function confirmarValor(nos, propriedade, texto, erro, id) {
    if (!nos.every(estaNoDocumento)) return;
    const resultados = nos.map((no) => validarValor(propriedade, texto, no));
    const falha = resultados.find((resultado) => resultado.erro);
    mostrarErro(erro, id, falha?.erro);
    if (falha) return;
    const { valor } = resultados[0];
    if (nos.every((no) => lerPropriedade(no, propriedade).valor === valor)) return;
    try {
      editar(() => nos.forEach((no) => gravarPropriedade(no, propriedade, valor)));
    } catch (erroAoGravar) {
      mostrarErro(erro, id, erroAoGravar.message);
    }
  }

  function mostrarErro(erro, id, mensagem) {
    erro.textContent = mensagem ?? '';
    const campo = document.getElementById(id);
    if (mensagem) campo?.setAttribute('aria-invalid', 'true');
    else campo?.removeAttribute('aria-invalid');
  }

  function editorDoTipo(no, propriedade, leitura, id, confirmar) {
    if (TIPOS_DE_LISTA.includes(propriedade.tipo)) {
      return listaDeOpcoes(no, propriedade, leitura, id, confirmar);
    }
    const campo = campoDeTexto(propriedade, leitura, id, confirmar);
    if (propriedade.tipo === 'cor') return comSeletorDeCor(campo, propriedade, leitura, confirmar);
    if (propriedade.tipo === 'expressao') return comBotaoDeExpressao(campo, propriedade);
    if (!propriedade.sugestoes) return campo;
    const sugestoes = elemento(
      'datalist',
      { atributos: { id: `${id}-sugestoes` } },
      propriedade.sugestoes.map((valor) => elemento('option', { atributos: { value: valor } })),
    );
    campo.setAttribute('list', sugestoes.id);
    return elemento('span', { classe: 'prop-editor' }, [campo, sugestoes]);
  }

  function listaDeOpcoes(no, propriedade, leitura, id, confirmar) {
    const valores = valoresDaLista(no, propriedade, leitura.valor);
    const textoDoPadrao = leitura.herdado ? textoDoHerdado(leitura.herdado) : '(não definido)';
    const opcoes = [
      elemento('option', { texto: textoDoPadrao, atributos: { value: '' } }),
      ...valores.map((valor) => elemento('option', { texto: valor, atributos: { value: valor } })),
    ];
    if (leitura.divergente) {
      opcoes.unshift(
        elemento('option', { texto: DIVERGENTE, atributos: { value: DIVERGENTE, disabled: '' } }),
      );
    }
    const seletor = elemento('select', { atributos: { id } }, opcoes);
    seletor.value = leitura.divergente ? DIVERGENTE : (leitura.valor ?? '');
    seletor.addEventListener('change', () => confirmar(seletor.value));
    return seletor;
  }

  // Valor gravado que não está na lista (estilo inexistente, enumeração fora do esquema) continua visível. Os grupos
  // são os do dataset do nó (card 13).
  function valoresDaLista(no, propriedade, atual) {
    const valores = ['estilo', 'grupo', 'subdataset'].includes(propriedade.tipo)
      ? opcoesDoDocumento(no, propriedade.tipo)
      : propriedade.valores;
    return atual === null || valores.includes(atual) ? valores : [atual, ...valores];
  }

  function campoDeTexto(propriedade, leitura, id, confirmar) {
    const longo = propriedade.tipo === 'textoLongo';
    const campo = elemento(longo ? 'textarea' : 'input', {
      classe: 'prop-campo',
      atributos: { id, 'aria-describedby': `${id}-erro`, spellcheck: 'false' },
    });
    if (longo) campo.rows = LINHAS_DO_TEXTO;
    else campo.type = 'text';
    if (MODO_DE_ENTRADA[propriedade.tipo]) campo.inputMode = MODO_DE_ENTRADA[propriedade.tipo];
    const original = leitura.valor ?? '';
    campo.value = original;
    campo.placeholder = leitura.divergente ? DIVERGENTE : textoDoHerdado(leitura.herdado);
    const alterado = () => campo.value !== original;
    const confirmarSeAlterado = () => {
      if (alterado()) confirmar(campo.value);
    };
    confirmacoes.set(campo, { confirmar: confirmarSeAlterado, alterado });
    campo.addEventListener('change', confirmarSeAlterado);
    campo.addEventListener('keydown', (evento) => tratarTecla(evento, campo, original, alterado));
    return campo;
  }

  // Esc desfaz a digitação; Ctrl+Enter confirma o texto longo. Com texto digitado, Ctrl+Z/Y ficam com o campo,
  // e não com o desfazer do documento.
  function tratarTecla(evento, campo, original, alterado) {
    const comCtrl = evento.ctrlKey || evento.metaKey;
    if (evento.key === 'Escape' && alterado()) {
      evento.preventDefault();
      campo.value = original;
    } else if (evento.key === 'Enter' && comCtrl && campo.tagName === 'TEXTAREA') {
      evento.preventDefault();
      confirmacoes.get(campo).confirmar();
    } else if (comCtrl && ['z', 'y'].includes(evento.key.toLowerCase()) && alterado()) {
      evento.stopPropagation();
    }
  }

  function comSeletorDeCor(campo, propriedade, leitura, confirmar) {
    const mostrada = leitura.valor ?? leitura.herdado?.valor ?? '';
    const seletor = elemento('input', {
      classe: 'prop-cor',
      atributos: { type: 'color', 'aria-label': `Escolher ${propriedade.rotulo}`, tabindex: '-1' },
    });
    seletor.value = COR.test(mostrada) ? mostrada.toLowerCase() : COR_PADRAO_DO_SELETOR;
    // "input" só acompanha o arrasto no seletor; o passo de desfazer sai no "change".
    seletor.addEventListener('change', () => confirmar(seletor.value));
    return elemento('span', { classe: 'prop-editor' }, [seletor, campo]);
  }

  // O ƒx abre o editor de expressão do card 14 (abrirEditorDeExpressao) com o texto do campo.
  function comBotaoDeExpressao(campo, propriedade) {
    const abrir = botao({
      icone: 'ƒx',
      titulo: abrirEditorDeExpressao
        ? `Editar ${propriedade.rotulo} no editor de expressão`
        : 'Editor de expressão: ainda não disponível (card 14)',
      classe: 'botao prop-fx',
      aoClicar: () =>
        abrirEditorDeExpressao({
          nos: nosMostrados,
          propriedade,
          valor: campo.value,
        }),
    });
    abrir.disabled = !abrirEditorDeExpressao;
    abrir.id = `${campo.id}-fx`;
    return elemento('span', { classe: 'prop-editor' }, [campo, abrir]);
  }

  return { mostrar };
}
