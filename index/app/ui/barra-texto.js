// Barra de texto (card 10, DESENHO.md 2.2): habilitada com texto fixo ou campo de texto na seleção, formata todos os
// textos selecionados num passo de desfazer: fonte, tamanho, negrito, itálico, sublinhado, alinhamentos e cores.
// Grava pelas mesmas propriedades do painel (propriedades-def.js), então vale o vocabulário do documento.
// Ctrl+B, Ctrl+I e Ctrl+U valem com o foco no canvas e texto selecionado.

import { FAMILIAS_DO_SERVIDOR } from '../nucleo/compatibilidade.js';
import { ehElemento } from '../nucleo/dom.js';
import {
  gravarPropriedade,
  lerPropriedade,
  propriedadePorId,
  validarValor,
  valorHerdado,
} from '../nucleo/propriedades-def.js';
import { ativarTabindexMovel, botao, elemento } from './layout.js';
import { registrarAtalho } from './teclado.js';

const FONTE = 'textElement/font@fontName';
const TAMANHO = 'textElement/font@size';
const COR_DO_TEXTO = 'reportElement@forecolor';
const COR_DE_FUNDO = 'reportElement@backcolor';
const MODO = 'reportElement@mode';
const MODO_OPACO = 'Opaque';
const DIVERGENTE = '—';
const COR_PADRAO_DO_SELETOR = '#000000';
const COR = /^#[0-9a-f]{6}$/i;
const ESTILOS = [
  { id: 'textElement/font@isBold', icone: 'B', titulo: 'Negrito (Ctrl+B)', atalho: 'Ctrl+B' },
  { id: 'textElement/font@isItalic', icone: 'I', titulo: 'Itálico (Ctrl+I)', atalho: 'Ctrl+I' },
  {
    id: 'textElement/font@isUnderline',
    icone: 'U',
    titulo: 'Sublinhado (Ctrl+U)',
    atalho: 'Ctrl+U',
  },
];
const ALINHAMENTOS = [
  { id: 'textElement@textAlignment', valor: 'Left', icone: '⯇', titulo: 'Alinhar à esquerda' },
  { id: 'textElement@textAlignment', valor: 'Center', icone: '≡', titulo: 'Centralizar' },
  { id: 'textElement@textAlignment', valor: 'Right', icone: '⯈', titulo: 'Alinhar à direita' },
  { id: 'textElement@textAlignment', valor: 'Justified', icone: '☰', titulo: 'Justificar' },
  { id: 'textElement@verticalAlignment', valor: 'Top', icone: '⊤', titulo: 'Alinhar no topo' },
  {
    id: 'textElement@verticalAlignment',
    valor: 'Middle',
    icone: '⊢',
    titulo: 'Centralizar na vertical',
  },
  { id: 'textElement@verticalAlignment', valor: 'Bottom', icone: '⊥', titulo: 'Alinhar na base' },
];

function ehTexto(no) {
  return ehElemento(no, 'staticText') || ehElemento(no, 'textField');
}

// Valor que vale no elemento: o explícito ou o herdado (estilo ou padrão do JR).
function efetivo(no, id) {
  const propriedade = propriedadePorId(no, id);
  if (!propriedade) return null;
  const { valor, herdado } = lerPropriedade(no, propriedade);
  return valor ?? herdado?.valor ?? null;
}

// O mesmo valor em todos, ou null se diverge.
function comum(nos, id) {
  const valores = new Set(nos.map((no) => efetivo(no, id)));
  return valores.size === 1 ? [...valores][0] : null;
}

// Nenhum texto da seleção tem valor explícito: o que aparece é herdado (estilo ou padrão do JR).
function soHerdado(nos, id) {
  return nos.every((no) => {
    const propriedade = propriedadePorId(no, id);
    return !propriedade || lerPropriedade(no, propriedade).valor === null;
  });
}

// Mudança que leva o elemento a valer "desejado": nada se já vale, remover se o herdado já dá o valor, senão gravar.
function mudancaPara(no, id, desejado) {
  const propriedade = propriedadePorId(no, id);
  if (!propriedade || efetivo(no, id) === desejado) return null;
  const herdado = valorHerdado(no, propriedade)?.valor ?? null;
  return { no, propriedade, valor: herdado === desejado ? null : desejado };
}

export function criarBarraDeTexto({ editar, escopo }) {
  let textos = [];
  const campoDaFonte = campo('Fonte', 'barra-texto-fonte');
  const listaDeFontes = elemento(
    'datalist',
    { atributos: { id: 'irw-barra-texto-fontes' } },
    [...FAMILIAS_DO_SERVIDOR].map((nome) => elemento('option', { atributos: { value: nome } })),
  );
  campoDaFonte.setAttribute('list', listaDeFontes.id);
  const campoDoTamanho = campo('Tamanho da fonte', 'barra-texto-tamanho');
  campoDoTamanho.inputMode = 'numeric';
  const botoesDeEstilo = ESTILOS.map((estilo) => ({
    ...estilo,
    no: botao({ icone: estilo.icone, titulo: estilo.titulo, aoClicar: () => alternar(estilo.id) }),
  }));
  const botoesDeAlinhamento = ALINHAMENTOS.map((alinhamento) => ({
    ...alinhamento,
    no: botao({
      icone: alinhamento.icone,
      titulo: alinhamento.titulo,
      aoClicar: () => gravarEmTodos((no) => mudancaPara(no, alinhamento.id, alinhamento.valor)),
    }),
  }));
  const corDoTexto = seletorDeCor('Cor do texto', (cor) => gravarTexto(COR_DO_TEXTO, cor));
  const corDeFundo = seletorDeCor('Cor de fundo', pintarFundo);

  // Sempre na tela, desabilitada sem texto: aparecer e sumir mudaria a altura do canvas no meio de um clique ou laço.
  // O fieldset desabilita todos os controles de uma vez. Toolbar com tabindex móvel, como a barra de ferramentas.
  const barra = elemento(
    'fieldset',
    {
      classe: 'barra-texto',
      atributos: { role: 'toolbar', 'aria-label': 'Formatação do texto', disabled: '' },
    },
    [
      grupo('Fonte', [campoDaFonte, listaDeFontes, campoDoTamanho]),
      grupo(
        'Estilo da fonte',
        botoesDeEstilo.map(({ no }) => no),
      ),
      grupo(
        'Alinhamento',
        botoesDeAlinhamento.map(({ no }) => no),
      ),
      grupo('Cores', [corDoTexto, corDeFundo]),
    ],
  );

  ativarTabindexMovel(barra);
  for (const campoDaBarra of [campoDaFonte, campoDoTamanho]) {
    campoDaBarra.addEventListener('input', () => campoDaBarra.setCustomValidity(''));
  }
  campoDaFonte.addEventListener('change', () =>
    gravarTexto(FONTE, campoDaFonte.value, campoDaFonte),
  );
  campoDoTamanho.addEventListener('change', () =>
    gravarTexto(TAMANHO, campoDoTamanho.value, campoDoTamanho),
  );
  for (const { id, atalho } of ESTILOS) {
    registrarAtalho(atalho, () => (textos.length ? alternar(id) : false), { escopo });
  }

  function alternar(id) {
    const ligado = textos.every((no) => efetivo(no, id) === 'true');
    gravarEmTodos((no) => mudancaPara(no, id, ligado ? 'false' : 'true'));
  }

  // Valor digitado (fonte, tamanho) ou escolhido (cor): validado como no painel. Vazio remove o atributo; valor
  // igual ao herdado também (mudancaPara), para não repetir no arquivo o que o estilo ou o padrão já dão.
  function gravarTexto(id, texto, campoDeOrigem = null) {
    const mudancas = [];
    for (const no of textos) {
      const propriedade = propriedadePorId(no, id);
      if (!propriedade) continue;
      const { valor, erro } = validarValor(propriedade, texto, no);
      campoDeOrigem?.setCustomValidity(erro ?? '');
      if (erro) {
        campoDeOrigem?.reportValidity();
        return;
      }
      mudancas.push(valor === null ? remocao(no, propriedade) : mudancaPara(no, id, valor));
    }
    gravar(mudancas.filter(Boolean));
  }

  function remocao(no, propriedade) {
    return lerPropriedade(no, propriedade).valor === null ? null : { no, propriedade, valor: null };
  }

  // Fundo sem modo opaco não aparece no relatório: a cor de fundo grava também mode="Opaque".
  function pintarFundo(cor) {
    const valor = cor.toUpperCase();
    gravar(
      textos.flatMap((no) =>
        [mudancaPara(no, COR_DE_FUNDO, valor), mudancaPara(no, MODO, MODO_OPACO)].filter(Boolean),
      ),
    );
  }

  function gravarEmTodos(mudancaDe) {
    gravar(textos.map(mudancaDe).filter(Boolean));
  }

  function gravar(mudancas) {
    if (!mudancas.length) return;
    editar(() =>
      mudancas.forEach(({ no, propriedade, valor }) => gravarPropriedade(no, propriedade, valor)),
    );
  }

  function mostrar(nos) {
    textos = nos.filter(ehTexto);
    barra.disabled = !textos.length;
    if (!textos.length) return;
    mostrarNoCampo(campoDaFonte, comum(textos, FONTE), soHerdado(textos, FONTE));
    mostrarNoCampo(campoDoTamanho, comum(textos, TAMANHO), soHerdado(textos, TAMANHO));
    for (const { id, no } of botoesDeEstilo) {
      no.setAttribute('aria-pressed', String(comum(textos, id) === 'true'));
    }
    for (const { id, valor, no } of botoesDeAlinhamento) {
      no.setAttribute('aria-pressed', String(comum(textos, id) === valor));
    }
    mostrarCor(corDoTexto, comum(textos, COR_DO_TEXTO), soHerdado(textos, COR_DO_TEXTO));
    mostrarCor(corDeFundo, comum(textos, COR_DE_FUNDO), soHerdado(textos, COR_DE_FUNDO));
  }

  return { elemento: barra, mostrar };
}

function campo(rotulo, classe) {
  return elemento('input', {
    classe: `prop-campo ${classe}`,
    atributos: { type: 'text', 'aria-label': rotulo, title: rotulo, spellcheck: 'false' },
  });
}

function grupo(rotulo, itens) {
  return elemento(
    'div',
    { classe: 'barra-texto-grupo', atributos: { role: 'group', 'aria-label': rotulo } },
    itens,
  );
}

function seletorDeCor(rotulo, aoEscolher) {
  const seletor = elemento('input', {
    classe: 'barra-texto-cor',
    atributos: { type: 'color', 'aria-label': rotulo, title: rotulo },
  });
  seletor.addEventListener('change', () => aoEscolher(seletor.value));
  return seletor;
}

// Herdado fica no placeholder (em itálico), como no painel; o valor do campo é só o explícito.
function mostrarNoCampo(campoDaBarra, valor, herdado) {
  if (document.activeElement === campoDaBarra) return;
  campoDaBarra.setCustomValidity('');
  campoDaBarra.value = valor === null || herdado ? '' : valor;
  campoDaBarra.placeholder = valor === null ? DIVERGENTE : herdado ? `${valor} (herdado)` : '';
}

function mostrarCor(seletor, valor, herdado) {
  seletor.value = valor && COR.test(valor) ? valor.toLowerCase() : COR_PADRAO_DO_SELETOR;
  seletor.toggleAttribute('data-herdado', herdado);
  seletor.title = `${seletor.getAttribute('aria-label')}${herdado ? ' (herdado)' : ''}`;
}
