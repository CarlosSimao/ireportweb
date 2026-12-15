// Esqueleto da tela (DESENHO.md 2.2): barra de ferramentas, barra de documentos, painéis laterais, centro e status.
// Cada módulo registra o próprio grupo de ferramentas por registrarGrupo e escreve na sua área.
// Texto vindo de arquivo ou servidor entra só por textContent/setAttribute (DESENHO.md 1.2).

import { lerPreferencia, gravarPreferencia } from './preferencias.js';
import { registrarAtalho } from './teclado.js';

const LARGURA_ESTREITA = 1100;
const TEMAS = ['claro', 'escuro'];
// Ordem dos grupos da esquerda na barra, que é também a prioridade (card 18): o que não cabe sai pelo fim, para o
// menu "Mais". Arquivo e desfazer/refazer ficam à vista até a menor largura; grupo sem lugar aqui vai para o fim.
const ORDEM_DA_BARRA = [
  'Arquivo',
  'Sankhya',
  'Novo',
  'Histórico',
  'Grade e snap',
  'Zoom',
  'Layout',
  'Servidor',
  'Query',
];

// Cria um elemento com classe, texto (sempre por textContent), atributos e filhos.
export function elemento(tag, { classe, texto, atributos } = {}, filhos = []) {
  const no = document.createElement(tag);
  if (classe) no.className = classe;
  if (texto !== undefined) no.textContent = texto;
  for (const [nome, valor] of Object.entries(atributos ?? {})) no.setAttribute(nome, valor);
  no.append(...filhos);
  return no;
}

export function botao({ rotulo, icone, titulo, aoClicar, classe = 'botao' }) {
  const filhos = [];
  if (icone)
    filhos.push(
      elemento('span', { classe: 'icone', texto: icone, atributos: { 'aria-hidden': 'true' } }),
    );
  if (rotulo) filhos.push(elemento('span', { texto: rotulo }));
  const atributos = { type: 'button' };
  if (titulo) atributos.title = titulo;
  if (titulo && !rotulo) atributos['aria-label'] = titulo;
  const no = elemento('button', { classe, atributos }, filhos);
  if (aoClicar) no.addEventListener('click', aoClicar);
  return no;
}

function painel(nome, titulo, textoVazio) {
  const corpo = elemento('div', { classe: 'painel-corpo' }, [
    elemento('p', { classe: 'vazio', texto: textoVazio }),
  ]);
  const secao = elemento(
    'section',
    { classe: 'painel', atributos: { 'data-painel': nome, 'aria-label': titulo } },
    [elemento('h2', { classe: 'painel-titulo', texto: titulo }), corpo],
  );
  return { secao, corpo };
}

// Abas centrais (DESENHO.md 2.6): tablist com tabindex móvel; setas, Home e End movem o foco e Enter ou Espaço
// ativam. Aba ainda sem conteúdo fica com aria-disabled (focável, mas não ativa).
// Na troca, o painel que sai recebe o evento cancelável "irw:sair" (preventDefault mantém a aba: é o que a aba XML
// faz com erro de XML) e o que entra recebe "irw:entrar".
const ABAS_CENTRAIS = [
  { nome: 'designer', rotulo: 'Designer', disponivel: true },
  { nome: 'xml', rotulo: 'XML', disponivel: true },
  { nome: 'preview', rotulo: 'Preview', disponivel: true },
];

function criarAbasCentrais(paineis) {
  const abas = ABAS_CENTRAIS.map(({ nome, rotulo, disponivel }) => {
    const aba = elemento('button', {
      classe: 'aba-central',
      texto: rotulo,
      atributos: { type: 'button', role: 'tab', id: `aba-${nome}`, 'aria-selected': 'false' },
    });
    if (paineis[nome]) aba.setAttribute('aria-controls', paineis[nome].id);
    if (!disponivel) {
      aba.setAttribute('aria-disabled', 'true');
      aba.title = 'Disponível numa próxima versão';
    }
    return aba;
  });
  const painelDe = (aba) => paineis[aba.id.replace('aba-', '')];
  const selecionada = () => abas.find((outra) => outra.getAttribute('aria-selected') === 'true');
  const ativar = (aba) => {
    if (aba.getAttribute('aria-disabled') === 'true') return;
    const anterior = selecionada();
    if (anterior === aba) return;
    const saida = new Event('irw:sair', { cancelable: true });
    if (anterior && painelDe(anterior)?.dispatchEvent(saida) === false) return;
    for (const outra of abas) {
      const selecionada = outra === aba;
      outra.setAttribute('aria-selected', String(selecionada));
      const painelDaAba = painelDe(outra);
      if (painelDaAba) painelDaAba.hidden = !selecionada;
    }
    painelDe(aba)?.dispatchEvent(new Event('irw:entrar'));
  };
  const focar = (aba) => {
    abas.forEach((outra) => (outra.tabIndex = outra === aba ? 0 : -1));
    aba.focus();
  };
  const lista = elemento(
    'div',
    { classe: 'abas-centrais', atributos: { role: 'tablist', 'aria-label': 'Visões' } },
    abas,
  );
  lista.addEventListener('click', (evento) => {
    const aba = evento.target.closest('[role="tab"]');
    if (aba) ativar(aba);
  });
  lista.addEventListener('keydown', (evento) => {
    const atual = abas.indexOf(document.activeElement);
    if (atual < 0) return;
    const destino = indiceDeDestino(evento.key, atual, abas.length);
    if (destino !== null) {
      evento.preventDefault();
      focar(abas[destino]);
    }
  });
  ativar(abas[0]);
  abas.forEach((aba, indice) => (aba.tabIndex = indice === 0 ? 0 : -1));
  // Alt+1, Alt+2 e Alt+3 (DESENHO.md 2.3, card 18). O foco que ficaria no painel escondido vai para a aba. Na aba já
  // à vista, o painel recebe "irw:repetir" (no Preview, gera o PDF). Fora de campos, como manda a 2.3: num campo, Alt
  // com o teclado numérico digita caracteres (Alt+0169).
  ABAS_CENTRAIS.forEach(({ nome }, indice) =>
    registrarAtalho(`Alt+${indice + 1}`, () => {
      const aba = abas.find((outra) => outra.id === `aba-${nome}`);
      if (aba === selecionada()) {
        painelDe(aba)?.dispatchEvent(new Event('irw:repetir'));
        return;
      }
      ativar(aba);
      const foco = document.activeElement;
      if (foco === document.body || foco.closest('[hidden]')) focar(selecionada());
    }),
  );
  return {
    lista,
    atual: () => selecionada().id.replace('aba-', ''),
    ativar: (nome) => ativar(abas.find((aba) => aba.id === `aba-${nome}`)),
    // Com motivo, a aba fica indisponível com ele no title; null a libera.
    bloquear(nome, motivo) {
      const aba = abas.find((outra) => outra.id === `aba-${nome}`);
      if (motivo) {
        aba.setAttribute('aria-disabled', 'true');
        aba.title = motivo;
      } else {
        aba.removeAttribute('aria-disabled');
        aba.removeAttribute('title');
      }
    },
  };
}

// Setas andam em círculo; Home e End vão às pontas. null para tecla que não navega.
export function indiceDeDestino(tecla, atual, total) {
  const destino = { ArrowRight: atual + 1, ArrowLeft: atual - 1, Home: 0, End: total - 1 }[tecla];
  return destino === undefined ? null : (destino + total) % total;
}

// Tabindex móvel (DESENHO.md 2.6): Tab entra na barra uma vez; setas, Home e End andam entre os botões.
// Se o botão com a parada de Tab sair ou ficar disabled, a parada passa para o primeiro botão ativo; sem isso a barra
// sumiria da ordem de Tab.
export function ativarTabindexMovel(barra) {
  // Botão escondido ("Mais" sem nada a mostrar) ou dentro do menu "Mais" fechado (inert) não entra nas setas.
  const botoesAtivos = () =>
    [...barra.querySelectorAll('button:not(:disabled)')].filter(
      (b) => !b.hidden && !b.closest('[inert]'),
    );
  const definirParada = (parada) =>
    barra.querySelectorAll('button').forEach((b) => (b.tabIndex = b === parada ? 0 : -1));
  const garantirParada = () => {
    const ativos = botoesAtivos();
    // Pelo atributo: a propriedade tabIndex de um button sem atributo já vale 0.
    if (!ativos.some((b) => b.getAttribute('tabindex') === '0')) definirParada(ativos[0]);
  };
  // Só botão leva a parada: focar um campo da barra (passo da grade, fonte) não pode tirar os botões do Tab.
  barra.addEventListener('focusin', (evento) => {
    if (evento.target.tagName === 'BUTTON') definirParada(evento.target);
  });
  barra.addEventListener('keydown', (evento) => {
    const lista = botoesAtivos();
    const atual = lista.indexOf(document.activeElement);
    const destino = atual < 0 ? null : indiceDeDestino(evento.key, atual, lista.length);
    if (destino === null) return;
    evento.preventDefault();
    lista[destino].focus();
  });
  new MutationObserver(garantirParada).observe(barra, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['disabled', 'hidden', 'inert'],
  });
}

// Barra sem rolagem horizontal (card 18): os grupos da esquerda que não cabem passam, pelo fim, para o menu "Mais" (⋯),
// e voltam quando há folga. Os nós são os mesmos (ouvintes, estado e atalhos intactos); fechado, o menu fica inert e
// invisível, mas com layout, para os grupos dele serem medidos. Esc fecha e devolve o foco ao ⋯; clicar num comando
// fecha antes de ele agir (o foco volta ao ⋯, que é o que um diálogo aberto pelo comando devolve no fim).
function criarTransbordo(barra, gruposDaEsquerda, espaco) {
  const grupos = [];
  let naBarra = 0;
  const painel = elemento('div', {
    classe: 'barra-mais',
    atributos: { id: 'barra-mais', role: 'group', 'aria-label': 'Mais ferramentas' },
  });
  const botaoMais = botao({ icone: '⋯', titulo: 'Mais ferramentas', aoClicar: () => alternar() });
  botaoMais.setAttribute('aria-controls', painel.id);
  botaoMais.setAttribute('aria-expanded', 'false');
  const recipiente = elemento('div', {}, [botaoMais, painel]);
  const aberto = () => botaoMais.getAttribute('aria-expanded') === 'true';

  function alternar(abrir = !aberto()) {
    botaoMais.setAttribute('aria-expanded', String(abrir));
    painel.inert = !abrir;
    if (abrir) painel.querySelector('button:not(:disabled), select, input')?.focus();
  }
  // devolverFoco: o foco que estava no menu (ou no ⋯) fica no ⋯; o clique fora não o puxa de volta.
  function fechar({ devolverFoco = true } = {}) {
    if (!aberto()) return;
    const focoNoMenu = recipiente.contains(document.activeElement);
    alternar(false);
    if (devolverFoco && focoNoMenu) botaoMais.focus();
  }

  // Leva os grupos até a posição k da lista: os k primeiros na barra, o resto no menu. Só move quem cruza a fronteira.
  function posicionar(k) {
    for (let i = naBarra - 1; i >= k; i--) painel.prepend(grupos[i]);
    for (let i = naBarra; i < k; i++) gruposDaEsquerda.append(grupos[i]);
    naBarra = k;
    botaoMais.hidden = k === grupos.length;
    if (botaoMais.hidden) fechar();
  }
  function reorganizar() {
    const focado = document.activeElement;
    // Cada grupo que volta ocupa a largura dele mais um gap da barra (base.css).
    const gap = parseFloat(getComputedStyle(barra).columnGap) || 0;
    let k = naBarra;
    while (k > 0 && barra.scrollWidth > barra.clientWidth) posicionar(--k);
    while (k < grupos.length) {
      const ultimo = k === grupos.length - 1;
      const folga = espaco.getBoundingClientRect().width + (ultimo ? botaoMais.offsetWidth : 0);
      if (grupos[k].getBoundingClientRect().width + gap > folga) break;
      posicionar(++k);
      // Medida otimista (subpixel, rótulo trocado): se passou da barra, volta e para; sem isso, oscilaria a cada quadro.
      if (barra.scrollWidth > barra.clientWidth) {
        posicionar(--k);
        break;
      }
    }
    // Mover um nó tira o foco dele: quem estava focado continua, se ficou à vista; senão, o foco vai ao ⋯.
    if (focado !== document.activeElement && barra.contains(focado))
      (focado.closest('[inert]') ? botaoMais : focado).focus();
    // As mudanças que este próprio arranjo fez no DOM não pedem outro arranjo.
    mutacoes.takeRecords();
  }
  let agendado = false;
  const agendar = () => {
    if (agendado) return;
    agendado = true;
    requestAnimationFrame(() => {
      agendado = false;
      reorganizar();
    });
  };
  new ResizeObserver(agendar).observe(barra);
  // Rótulo que muda ("Salvar no Sankhya") muda a largura do grupo.
  const mutacoes = new MutationObserver(agendar);
  mutacoes.observe(barra, {
    subtree: true,
    childList: true,
    characterData: true,
  });

  painel.inert = true;
  botaoMais.hidden = true;
  // No recipiente: Esc fecha também com o foco no próprio ⋯.
  recipiente.addEventListener('keydown', (evento) => {
    if (evento.key !== 'Escape' || evento.defaultPrevented || !aberto()) return;
    evento.preventDefault();
    fechar();
  });
  // Captura: fecha antes de o comando agir. Menus (▾) e alternâncias (Grade, Snap) deixam o menu aberto.
  painel.addEventListener(
    'click',
    (evento) => {
      const comando = evento.target.closest('button');
      if (
        comando &&
        !comando.hasAttribute('aria-haspopup') &&
        !comando.hasAttribute('aria-pressed')
      )
        fechar();
    },
    true,
  );
  // Clique fora fecha, menos nos menus abertos a partir dele (ficam no body); escolher um item deles fecha também.
  document.addEventListener('pointerdown', (evento) => {
    if (!recipiente.contains(evento.target) && !evento.target.closest?.('[role="menu"]'))
      fechar({ devolverFoco: false });
  });
  document.addEventListener('click', (evento) => {
    if (evento.target.closest?.('[role="menuitem"]') && !recipiente.contains(evento.target))
      fechar();
  });
  recipiente.addEventListener('focusout', (evento) => {
    const destino = evento.relatedTarget;
    if (destino && !recipiente.contains(destino) && !destino.closest('[role="menu"]'))
      fechar({ devolverFoco: false });
  });

  return {
    recipiente,
    adicionar(grupo, rotulo) {
      const ordem = (nome) =>
        ORDEM_DA_BARRA.includes(nome) ? ORDEM_DA_BARRA.indexOf(nome) : ORDEM_DA_BARRA.length;
      const indice = grupos.findIndex(
        (outro) => ordem(outro.getAttribute('aria-label')) > ordem(rotulo),
      );
      const posicao = indice < 0 ? grupos.length : indice;
      // Tudo volta à barra antes de inserir: a posição na lista é a posição no DOM.
      posicionar(grupos.length);
      grupos.splice(posicao, 0, grupo);
      if (posicao === grupos.length - 1) gruposDaEsquerda.append(grupo);
      else grupos[posicao + 1].before(grupo);
      posicionar(grupos.length);
      agendar();
    },
  };
}

export function criarLayout(raiz) {
  const gruposDaEsquerda = elemento('div', { classe: 'grupos' });
  const gruposDaDireita = elemento('div', { classe: 'grupos' });
  const marca = elemento('span', { classe: 'marca' }, [
    'iReport',
    elemento('span', { texto: 'Web' }),
  ]);
  const espaco = elemento('span', { classe: 'espaco' });
  const barraDeFerramentas = elemento(
    'header',
    { classe: 'barra-ferramentas', atributos: { role: 'toolbar', 'aria-label': 'Ferramentas' } },
    [marca, gruposDaEsquerda, espaco],
  );
  const transbordo = criarTransbordo(barraDeFerramentas, gruposDaEsquerda, espaco);
  barraDeFerramentas.append(transbordo.recipiente, gruposDaDireita);
  ativarTabindexMovel(barraDeFerramentas);

  const barraDeDocumentos = elemento('div', {
    classe: 'barra-documentos',
    atributos: { 'aria-label': 'Documentos' },
  });
  const avisoDeAreaPequena = elemento('div', {
    classe: 'aviso-area-pequena',
    texto: 'Área pequena para edição; recolha o menu do Sankhya.',
    atributos: { role: 'status' },
  });

  const paleta = painel('paleta', 'Paleta', 'Elementos para arrastar: numa próxima versão.');
  const inspector = painel('inspector', 'Inspector', '');
  const propriedades = painel('propriedades', 'Propriedades', '');
  const lateralEsquerda = elemento('aside', { classe: 'lateral lateral-esquerda' }, [
    paleta.secao,
    inspector.secao,
  ]);
  const lateralDireita = elemento('aside', { classe: 'lateral lateral-direita' }, [
    propriedades.secao,
  ]);

  const avisos = elemento('div', { classe: 'avisos', atributos: { role: 'alert' } });
  const conteudoCentral = elemento('div', {
    classe: 'conteudo-central',
    atributos: { role: 'tabpanel', id: 'painel-designer', 'aria-labelledby': 'aba-designer' },
  });
  const conteudoXml = elemento('div', {
    classe: 'conteudo-central',
    atributos: { role: 'tabpanel', id: 'painel-xml', 'aria-labelledby': 'aba-xml' },
  });
  const conteudoPreview = elemento('div', {
    classe: 'conteudo-central',
    atributos: { role: 'tabpanel', id: 'painel-preview', 'aria-labelledby': 'aba-preview' },
  });
  const abasCentrais = criarAbasCentrais({
    designer: conteudoCentral,
    xml: conteudoXml,
    preview: conteudoPreview,
  });
  const centro = elemento('section', { classe: 'centro' }, [
    abasCentrais.lista,
    avisoDeAreaPequena,
    avisos,
    conteudoCentral,
    conteudoXml,
    conteudoPreview,
  ]);
  const areaDeTrabalho = elemento('main', { classe: 'area-de-trabalho' }, [
    lateralEsquerda,
    centro,
    lateralDireita,
  ]);

  const camposDeStatus = {};
  const barraDeStatus = elemento(
    'footer',
    { classe: 'barra-status' },
    ['versao', 'geometria', 'selecao', 'gravacao'].map(
      (chave) => (camposDeStatus[chave] = elemento('span')),
    ),
  );
  camposDeStatus.gravacao.setAttribute('aria-live', 'polite');

  const app = elemento('div', { classe: 'app' }, [
    barraDeFerramentas,
    barraDeDocumentos,
    areaDeTrabalho,
    barraDeStatus,
  ]);
  raiz.append(app);

  const layout = {
    areas: {
      documentos: barraDeDocumentos,
      paleta: paleta.corpo,
      inspector: inspector.corpo,
      propriedades: propriedades.corpo,
      canvas: conteudoCentral,
      xml: conteudoXml,
      // Aba Preview (card 15): formulário dos parâmetros e o PDF.
      preview: conteudoPreview,
      // Área central inteira (abas Designer/XML e painéis): tabpanel das abas de documento (card 12).
      centro,
      // Barra de status: a contagem de avisos (card 11) entra no começo dela.
      status: barraDeStatus,
    },
    // Aba central à vista ('designer', 'xml') e troca por código (abas de documento, card 12). A troca não acontece se
    // a aba estiver indisponível ou o painel que sai recusar (aba XML com erro), como no clique.
    abaCentral: abasCentrais.atual,
    mostrarAbaCentral: abasCentrais.ativar,
    // Designer indisponível com o XML malformado (card 11): bloquearAbaCentral('designer', motivo); null libera.
    bloquearAbaCentral: abasCentrais.bloquear,
    // lado 'esquerda' ou 'direita' da barra.
    registrarGrupo(rotulo, itens, lado = 'esquerda') {
      const grupo = elemento(
        'div',
        { classe: 'grupo-de-ferramentas', atributos: { role: 'group', 'aria-label': rotulo } },
        itens,
      );
      if (lado === 'direita') gruposDaDireita.append(grupo);
      else transbordo.adicionar(grupo, rotulo);
    },
    status(chave, texto, estado) {
      const campo = camposDeStatus[chave];
      campo.textContent = texto ?? '';
      if (estado) campo.dataset.estado = estado;
      else delete campo.dataset.estado;
    },
    avisar(mensagem, tipo = 'aviso') {
      const fechar = botao({ icone: '×', titulo: 'Dispensar aviso' });
      const aviso = elemento('div', { classe: 'aviso', atributos: { 'data-tipo': tipo } }, [
        elemento('span', { classe: 'aviso-texto', texto: mensagem }),
        fechar,
      ]);
      fechar.addEventListener('click', () => aviso.remove());
      // O aviso pertence ao documento atual no momento em que surge; fechar o documento o descarta.
      const idDoDocumento = layout.idDoDocumentoAtual?.();
      if (idDoDocumento) aviso.dataset.documento = idDoDocumento;
      avisos.append(aviso);
    },
    limparAvisos: () => avisos.replaceChildren(),
    descartarAvisosDe(idDoDocumento) {
      for (const aviso of avisos.querySelectorAll('.aviso')) {
        if (aviso.dataset.documento === idDoDocumento) aviso.remove();
      }
    },
  };

  // Abre a lateral (ou a gaveta, em tela estreita) para quem precisa focar um campo dela.
  layout.abrirPainel = registrarAlternanciaDosPaineis(layout, app);
  registrarTema(layout);
  return layout;
}

// Tela larga: o painel recolhe e a escolha fica salva. Tela estreita (menu do Sankhya aberto): os painéis ficam
// escondidos e o botão abre um deles por cima do canvas, sem mexer na preferência da tela larga.
function registrarAlternanciaDosPaineis(layout, app) {
  const consultaEstreita = matchMedia(`(max-width: ${LARGURA_ESTREITA}px)`);
  // Desde os cards 8 e 9 (paleta e inspector), a lateral esquerda abre por padrão e guarda a escolha, como a direita.
  const lados = [
    { lado: 'esquerda', rotulo: 'Paleta e inspector', icone: '◧' },
    { lado: 'direita', rotulo: 'Propriedades', icone: '◨' },
  ];
  const visivel = (lado) =>
    consultaEstreita.matches ? app.dataset.sobrepor === lado : app.dataset[lado] !== 'recolhida';
  const atualizarBotoes = () =>
    lados.forEach(({ lado, controle }) =>
      controle.setAttribute('aria-pressed', String(visivel(lado))),
    );
  const alternar = (item) => {
    if (consultaEstreita.matches) {
      app.dataset.sobrepor = app.dataset.sobrepor === item.lado ? '' : item.lado;
    } else {
      const recolher = app.dataset[item.lado] !== 'recolhida';
      app.dataset[item.lado] = recolher ? 'recolhida' : 'aberta';
      gravarPreferencia(`painel-${item.lado}`, recolher ? 'recolhido' : 'aberto');
    }
    atualizarBotoes();
  };
  for (const item of lados) {
    const recolhido = lerPreferencia(`painel-${item.lado}`) === 'recolhido';
    app.dataset[item.lado] = recolhido ? 'recolhida' : 'aberta';
    item.controle = botao({
      icone: item.icone,
      titulo: item.rotulo,
      aoClicar: () => alternar(item),
    });
  }
  consultaEstreita.addEventListener('change', () => {
    app.dataset.sobrepor = '';
    atualizarBotoes();
  });
  // Gaveta por cima do canvas (tela estreita): Esc fecha e devolve o foco ao botão dela (card 18). Quem já tratou o Esc
  // (campo desfazendo a digitação, gesto da paleta) tem prioridade.
  for (const item of lados) {
    app.querySelector(`.lateral-${item.lado}`).addEventListener('keydown', (evento) => {
      if (evento.key !== 'Escape' || evento.defaultPrevented) return;
      if (!consultaEstreita.matches || app.dataset.sobrepor !== item.lado) return;
      evento.preventDefault();
      alternar(item);
      item.controle.focus();
    });
  }
  atualizarBotoes();
  layout.registrarGrupo(
    'Painéis',
    lados.map(({ controle }) => controle),
    'direita',
  );
  return (lado) => {
    const item = lados.find((candidato) => candidato.lado === lado);
    if (!visivel(lado)) alternar(item);
  };
}

function registrarTema(layout) {
  const raiz = document.documentElement;
  const alternar = botao({
    icone: '◐',
    titulo: 'Alternar tema claro/escuro',
    aoClicar: () => {
      const novo = TEMAS.find((tema) => tema !== raiz.dataset.theme);
      raiz.dataset.theme = novo;
      gravarPreferencia('tema', novo);
    },
  });
  layout.registrarGrupo('Tema', [alternar], 'direita');
}
