// Card 18 (DESENHO.md 2.2, 2.3, 2.5 e 2.6) na interface real: barra sem rolagem horizontal com o menu "Mais", lista
// de atalhos, estado vazio com Abrir, Abrir do Sankhya e Novo, Ctrl+O, Alt+1/2/3, F2 na árvore, rolagem por documento,
// rótulo do arrasto da paleta e o fluxo só com o teclado na largura de 1000 px (aceite do card).

const NS = 'http://jasperreports.sourceforge.net/jasperreports';
const RELATORIO = `<?xml version="1.0" encoding="UTF-8"?>
<jasperReport xmlns="${NS}" name="teclado" pageWidth="595" pageHeight="2000" columnWidth="555" leftMargin="20" rightMargin="20" topMargin="20" bottomMargin="20">
\t<parameter name="PCODIGO" class="java.lang.String"/>
\t<title>
\t\t<band height="400">
\t\t\t<staticText>
\t\t\t\t<reportElement x="10" y="10" width="100" height="20"/>
\t\t\t\t<text><![CDATA[Olá]]></text>
\t\t\t</staticText>
\t\t</band>
\t</title>
\t<detail>
\t\t<band height="900">
\t\t\t<staticText>
\t\t\t\t<reportElement x="10" y="800" width="100" height="20"/>
\t\t\t\t<text><![CDATA[Baixo]]></text>
\t\t\t</staticText>
\t\t</band>
\t</detail>
</jasperReport>
`;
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

// Chamadas ao click() de input[type=file] (o seletor do sistema não abre no teste).
async function capturarSeletor(acao) {
  const original = HTMLInputElement.prototype.click;
  const chamadas = [];
  HTMLInputElement.prototype.click = function () {
    if (this.type === 'file') chamadas.push(this);
    else original.call(this);
  };
  try {
    await acao();
  } finally {
    HTMLInputElement.prototype.click = original;
  }
  return chamadas;
}

async function capturarDownloads(acao) {
  const original = HTMLAnchorElement.prototype.click;
  const nomes = [];
  HTMLAnchorElement.prototype.click = function () {
    if (this.download) nomes.push(this.download);
    else original.call(this);
  };
  try {
    await acao();
  } finally {
    HTMLAnchorElement.prototype.click = original;
  }
  return nomes;
}

function abrir(documentos, nome = 'teclado.jrxml') {
  return documentos.abrir({ nome, texto: RELATORIO, origem: { tipo: 'local' } });
}

function tela(app) {
  const barra = app.querySelector('.barra-ferramentas');
  const mais = document.getElementById('barra-mais');
  return {
    barra,
    mais,
    botaoMais: barra.querySelector('[aria-controls="barra-mais"]'),
    naBarra: () =>
      // O primeiro .grupos é o da esquerda; o da direita (painéis, tema, atalhos) não transborda.
      [...barra.querySelector(':scope > .grupos').children].map((grupo) =>
        grupo.getAttribute('aria-label'),
      ),
    noMenu: () => [...mais.children].map((grupo) => grupo.getAttribute('aria-label')),
    semRolagem: () => barra.scrollWidth <= barra.clientWidth,
  };
}

export async function testarCard18(ferramentas) {
  const { documentos } = await import('/index/app/nucleo/documentos.js');
  for (const aberto of documentos.lista()) documentos.fechar(aberto.id);
  const app = document.querySelector('.app');
  const contexto = { ...ferramentas, documentos, app, t: tela(app) };
  try {
    await testarEstadoVazio(contexto);
    await testarBarra(contexto);
    await testarListaDeAtalhos(contexto);
    await testarTeclasGlobais(contexto);
    await testarF2NaArvore(contexto);
    await testarRolagemPorDocumento(contexto);
    await testarReguasNoTema(contexto);
    await testarGavetaEstreita(contexto);
    await testarSoComOTeclado(contexto);
  } finally {
    app.style.removeProperty('width');
    delete app.dataset.sobrepor;
    for (const aberto of documentos.lista()) documentos.fechar(aberto.id);
    ferramentas.dispensarAvisos(app);
  }
}

async function testarEstadoVazio({ verificar, esperar, documentos, app }) {
  const botoes = () => [...app.querySelectorAll('.canvas-vazio button')];
  const botao = (texto) => botoes().find((b) => b.textContent === texto);
  verificar(
    'card 18: estado vazio com Abrir arquivo, Abrir do Sankhya e Novo (A4 retrato, A4 paisagem, subrelatório)',
    botoes()
      .map((b) => b.textContent)
      .join() === 'Abrir arquivo,Abrir do Sankhya,A4 retrato,A4 paisagem,Subrelatório' &&
      botao('Abrir arquivo').classList.contains('botao-primario') &&
      app.querySelector('.canvas-vazio [role="group"][aria-labelledby="canvas-vazio-novo"]'),
    botoes()
      .map((b) => b.textContent)
      .join(),
  );
  const seletores = await capturarSeletor(() => botao('Abrir arquivo').click());
  verificar('card 18: "Abrir arquivo" do estado vazio abre o seletor', seletores.length === 1);

  const dialogo = document.querySelector('dialog.dialogo-sankhya');
  botao('Abrir do Sankhya').click();
  await esperar(() => document.querySelectorAll('.sankhya-item').length > 0);
  verificar(
    'card 18: "Abrir do Sankhya" do estado vazio abre o diálogo dos relatórios',
    dialogo.open,
  );
  dialogo.close();

  botao('A4 paisagem').click();
  const novo = documentos.atual();
  verificar(
    'card 18: "A4 paisagem" do estado vazio abre um relatório local em paisagem',
    novo?.origem.tipo === 'local' &&
      novo.doc.documentElement.getAttribute('orientation') === 'Landscape' &&
      !app.querySelector('.canvas-vazio'),
    novo?.nome,
  );
  documentos.fechar(novo.id);
}

async function definirLargura({ esperar, app }, largura, condicao) {
  app.style.setProperty('width', `${largura}px`);
  return esperar(condicao, 4000);
}

async function testarBarra(contexto) {
  const { verificar, documentos, t } = contexto;
  const documento = abrir(documentos);
  const larga = await definirLargura(contexto, 1700, () => t.botaoMais.hidden);
  verificar(
    'card 18: barra larga (1700 px): todos os grupos à vista, na ordem de prioridade, e o ⋯ não aparece',
    larga &&
      t.semRolagem() &&
      t.naBarra().join() === ORDEM_DA_BARRA.join() &&
      !t.botaoMais.checkVisibility(),
    `${t.naBarra().join()} · ⋯ visível: ${t.botaoMais.checkVisibility()}`,
  );
  for (const largura of [1280, 1000, 800, 600]) {
    const coube = await definirLargura(
      contexto,
      largura,
      () => t.semRolagem() && !t.botaoMais.hidden,
    );
    const naBarra = t.naBarra();
    const esquerda = [...naBarra, ...t.noMenu()];
    verificar(
      `card 18: barra em ${largura} px sem rolagem horizontal; o que não cabe vai, pelo fim, para o "Mais"`,
      coube &&
        esquerda.join() === ORDEM_DA_BARRA.join() &&
        t.noMenu().length > 0 &&
        t.botaoMais.checkVisibility() &&
        naBarra[0] === 'Arquivo' &&
        (largura < 800 || naBarra.includes('Histórico')),
      `${t.barra.scrollWidth}/${t.barra.clientWidth} · ${naBarra} | ${t.noMenu()}`,
    );
  }
  await definirLargura(contexto, 1000, () => t.semRolagem() && !t.botaoMais.hidden);
  const paradas = () =>
    [...t.barra.querySelectorAll('button')].filter((b) => b.getAttribute('tabindex') === '0');
  verificar(
    'card 18: menu "Mais" fechado é inert e invisível, e a barra segue com uma só parada de Tab fora dele',
    t.mais.inert &&
      getComputedStyle(t.mais).visibility === 'hidden' &&
      t.botaoMais.getAttribute('aria-expanded') === 'false' &&
      paradas().length === 1 &&
      !paradas()[0].closest('[inert]'),
    paradas().map((b) => b.textContent),
  );
  t.botaoMais.focus();
  t.botaoMais.click();
  verificar(
    'card 18: ⋯ abre o menu com o foco no primeiro comando dele',
    !t.mais.inert &&
      t.botaoMais.getAttribute('aria-expanded') === 'true' &&
      t.mais.contains(document.activeElement),
    document.activeElement.outerHTML.slice(0, 80),
  );
  contexto.tecla(document.activeElement, 'Escape');
  verificar(
    'card 18: Esc fecha o menu "Mais" e devolve o foco ao ⋯',
    t.mais.inert && document.activeElement === t.botaoMais,
  );
  t.botaoMais.click();
  t.botaoMais.focus();
  contexto.tecla(t.botaoMais, 'Escape');
  verificar(
    'card 18: Esc com o foco no próprio ⋯ também fecha o menu (o foco fica no ⋯)',
    t.mais.inert &&
      t.botaoMais.getAttribute('aria-expanded') === 'false' &&
      document.activeElement === t.botaoMais,
  );
  // Comando do menu: fecha antes de agir, e o diálogo que ele abre devolve o foco ao ⋯.
  t.botaoMais.click();
  const query = [...t.mais.querySelectorAll('button')].find((b) => b.textContent === 'Query');
  query.click();
  const dialogoDaQuery = document.querySelector('dialog.dialogo-query');
  verificar(
    'card 18: comando do "Mais" (Query) fecha o menu e abre o diálogo',
    t.mais.inert && dialogoDaQuery?.open,
  );
  dialogoDaQuery?.close();
  verificar(
    'card 18: fechado o diálogo, o foco volta ao ⋯ (o comando ficou escondido no menu)',
    document.activeElement === t.botaoMais,
    document.activeElement.outerHTML.slice(0, 80),
  );
  // Clique fora fecha.
  t.botaoMais.click();
  contexto.ponteiro(document.body, 'pointerdown', { x: 1, y: 500 });
  verificar('card 18: clique fora fecha o menu "Mais"', t.mais.inert);
  documentos.fechar(documento.id);
}

async function testarListaDeAtalhos({ verificar, esperar, tecla, app }) {
  const dialogo = document.querySelector('dialog.dialogo-atalhos');
  const botaoAtalhos = app.querySelector('button[aria-keyshortcuts="?"]');
  botaoAtalhos.focus();
  botaoAtalhos.click();
  const tabelas = [...dialogo.querySelectorAll('table')];
  verificar(
    'card 18: botão ? abre a lista de atalhos (dialog modal rotulado, tabelas com legenda e cabeçalho de linha)',
    dialogo.open &&
      dialogo.matches(':modal') &&
      document.getElementById(dialogo.getAttribute('aria-labelledby'))?.textContent ===
        'Atalhos do teclado' &&
      tabelas.length >= 4 &&
      tabelas.every((tabela) => tabela.caption?.textContent) &&
      dialogo.querySelector('th[scope="row"]')?.textContent === 'Ctrl+O' &&
      document.activeElement.textContent === 'Fechar',
    document.activeElement.outerHTML.slice(0, 80),
  );
  dialogo.querySelector('button[value="fechar"]').click();
  await esperar(() => !dialogo.open);
  verificar(
    'card 18: Fechar devolve o foco a quem abriu a lista',
    !dialogo.open && document.activeElement === botaoAtalhos,
  );
  verificar(
    'card 18: a tecla ? abre a lista; num campo de texto, não',
    !tecla(app.querySelector('.campo-passo'), '?') &&
      !dialogo.open &&
      tecla(document.body, '?') &&
      dialogo.open,
  );
  dialogo.close();
}

async function testarTeclasGlobais({ verificar, esperar, tecla, documentos, app }) {
  let consumido = false;
  const seletores = await capturarSeletor(() => {
    consumido = tecla(document.body, 'o', { ctrlKey: true });
  });
  verificar(
    'card 18: Ctrl+O abre o seletor de arquivo (e não o do navegador)',
    consumido && seletores.length === 1,
  );
  const documento = abrir(documentos);
  const selecionada = () => document.querySelector('.abas-centrais [aria-selected="true"]').id;
  tecla(document.body, '2', { altKey: true });
  const naXml = selecionada();
  tecla(document.body, '3', { altKey: true });
  const noPreview = selecionada();
  tecla(document.body, '1', { altKey: true });
  verificar(
    'card 18: Alt+2, Alt+3 e Alt+1 trocam para XML, Preview e Designer',
    naXml === 'aba-xml' && noPreview === 'aba-preview' && selecionada() === 'aba-designer',
    `${naXml} ${noPreview} ${selecionada()}`,
  );
  // Num campo, Alt+dígito fica com o campo (Alt+teclado numérico digita caracteres), como manda a 2.3.
  const campo = app.querySelector('.campo-passo');
  verificar(
    'card 18: Alt+2 num campo de texto não troca a aba nem consome a tecla',
    !tecla(campo, '2', { altKey: true }) && selecionada() === 'aba-designer',
  );
  // Alt+3 com o Preview já à vista gera o PDF, como o botão.
  const original = window.fetch;
  const pedidos = [];
  window.fetch = (endereco, ...resto) => {
    if (String(endereco).includes('acao=preview')) pedidos.push(String(endereco));
    return original(endereco, ...resto);
  };
  try {
    tecla(document.body, '3', { altKey: true });
    const aoMostrar = pedidos.length;
    tecla(document.body, '3', { altKey: true });
    await esperar(() => pedidos.length > 0);
    verificar(
      'card 18: Alt+3 mostra o Preview; com ele já à vista, gera o PDF',
      aoMostrar === 0 && pedidos.length === 1,
      `${aoMostrar} ${pedidos.length}`,
    );
    await esperar(() => !app.querySelector('#painel-preview button[type="submit"]').disabled);
  } finally {
    window.fetch = original;
  }
  tecla(document.body, '1', { altKey: true });
  documentos.fechar(documento.id);
}

async function testarF2NaArvore({ verificar, esperar, tecla, documentos, telaDoInspector }) {
  const documento = abrir(documentos);
  const t = telaDoInspector();
  const categoria = t.item('Parâmetros');
  categoria.focus();
  tecla(categoria, 'ArrowRight');
  const parametro = t.item('PCODIGO');
  parametro?.focus();
  tecla(parametro, ' ');
  tecla(t.item('PCODIGO'), 'F2');
  const dialogo = document.querySelector('dialog.dialogo-dados');
  await esperar(() => dialogo?.open);
  verificar(
    'card 18: F2 no parâmetro da árvore abre o Renomear',
    dialogo?.open && dialogo.textContent.includes('PCODIGO'),
    dialogo?.textContent.slice(0, 120),
  );
  dialogo?.close();
  documentos.fechar(documento.id);
}

async function testarRolagemPorDocumento({ verificar, esperar, tecla, documentos, app }) {
  const area = app.querySelector('.canvas-rolagem');
  const primeiro = abrir(documentos, 'rolagem-1.jrxml');
  area.scrollTop = 300;
  const rolado = area.scrollTop;
  const segundo = abrir(documentos, 'rolagem-2.jrxml');
  const noSegundo = area.scrollTop;
  documentos.ativar(primeiro.id);
  await esperar(() => area.scrollTop === rolado);
  verificar(
    'card 18: cada documento guarda a rolagem do canvas (o novo começa no topo; o de antes volta onde estava)',
    rolado > 0 && noSegundo === 0 && area.scrollTop === rolado,
    `${rolado} ${noSegundo} ${area.scrollTop}`,
  );
  // Pela aba XML: rolar A, Alt+2, trocar para B e voltar para A (na aba XML), Alt+1: A volta onde estava.
  tecla(document.body, '2', { altKey: true });
  documentos.ativar(segundo.id);
  documentos.ativar(primeiro.id);
  tecla(document.body, '1', { altKey: true });
  await esperar(() => area.scrollTop === rolado);
  verificar(
    'card 18: rolar A → Alt+2 → B → A → Alt+1: A volta com a rolagem de antes',
    area.scrollTop === rolado,
    `${rolado} ${area.scrollTop}`,
  );
  documentos.fechar(segundo.id);
  documentos.fechar(primeiro.id);
}

// Deixa passar alguns quadros (o evento scroll sai num deles). Só requestAnimationFrame não anda no tempo virtual do
// Chrome headless; a espera por tempo com idas ao servidor, sim.
const ESPERA_DE_QUADROS_MS = 100;
const quadros = (esperar) => esperar(() => false, ESPERA_DE_QUADROS_MS);

// Item 4 da revisão: trocar o tema redesenha as réguas com as cores novas.
async function testarReguasNoTema({ verificar, esperar, documentos, app }) {
  const documento = abrir(documentos);
  await quadros(esperar);
  const regua = app.querySelector('.regua-horizontal');
  const pixels = () => {
    const { data } = regua.getContext('2d').getImageData(0, 0, regua.width, regua.height);
    return data.reduce((soma, valor) => soma + valor, 0);
  };
  const antes = pixels();
  const tema = app.querySelector('button[title^="Alternar tema"]');
  tema.click();
  await esperar(() => pixels() !== antes);
  const depois = pixels();
  tema.click();
  await esperar(() => pixels() === antes);
  verificar(
    'card 18: trocar o tema redesenha as réguas (outras cores), e voltar devolve as de antes',
    antes > 0 && depois !== antes && pixels() === antes,
    `${antes} ${depois} ${pixels()}`,
  );
  documentos.fechar(documento.id);
}

// Item 5 da revisão: em tela estreita, Esc fecha a gaveta lateral e devolve o foco ao botão dela.
async function testarGavetaEstreita({ verificar, tecla, documentos, app }) {
  if (!matchMedia('(max-width: 1100px)').matches) {
    verificar('card 18: gaveta estreita (a janela do teste tem até 1100 px)', false, innerWidth);
    return;
  }
  const documento = abrir(documentos);
  delete app.dataset.sobrepor;
  const botao = app.querySelector('button[title="Paleta e inspector"]');
  botao.click();
  const lateral = app.querySelector('.lateral-esquerda');
  const item = lateral.querySelector('.paleta-item');
  item.focus();
  const aberta = getComputedStyle(lateral).display !== 'none' && document.activeElement === item;
  tecla(item, 'Escape');
  verificar(
    'card 18: tela estreita: Esc na gaveta da paleta e do inspector fecha e devolve o foco ao ◧',
    aberta &&
      app.dataset.sobrepor === '' &&
      getComputedStyle(lateral).display === 'none' &&
      document.activeElement === botao &&
      botao.getAttribute('aria-pressed') === 'false',
    `${aberta} ${app.dataset.sobrepor} ${document.activeElement.outerHTML.slice(0, 60)}`,
  );
  documentos.fechar(documento.id);
}

// Aceite do card 18: abrir, selecionar pelo inspector, mover com setas, editar propriedade e salvar, só com o
// teclado, na largura de 1000 px. O arquivo vem pelo seletor do sistema (Ctrl+O, conferido acima).
async function testarSoComOTeclado(contexto) {
  const { verificar, tecla, documentos, telaDoInspector, app, t } = contexto;
  await definirLargura(contexto, 1000, () => t.semRolagem());
  const documento = abrir(documentos);
  const arvore = telaDoInspector();
  const texto = documento.doc.getElementsByTagName('staticText')[0];
  const reportElement = texto.getElementsByTagName('reportElement')[0];
  let foco = arvore.linhas()[0];
  foco.focus();
  for (let passo = 0; passo < 30 && !arvore.rotuloDoFoco()?.includes('Olá'); passo++) {
    tecla(document.activeElement, 'ArrowDown');
    foco = document.activeElement;
  }
  const selecionou = app.querySelector('.selecionado');
  verificar(
    'card 18 (aceite, 1000 px): seta na árvore chega ao elemento e o seleciona no canvas',
    arvore.rotuloDoFoco()?.includes('Olá') && selecionou,
    arvore.rotuloDoFoco(),
  );
  const canvas = app.querySelector('.canvas-rolagem');
  canvas.focus();
  tecla(canvas, 'ArrowRight');
  tecla(canvas, 'ArrowDown', { shiftKey: true });
  verificar(
    'card 18 (aceite): setas movem o elemento (1 pt; Shift, um passo da grade)',
    reportElement.getAttribute('x') === '11' && reportElement.getAttribute('y') === '20',
    `${reportElement.getAttribute('x')} ${reportElement.getAttribute('y')}`,
  );
  delete app.dataset.sobrepor;
  const largura = document.getElementById('irw-prop-reportElement-width');
  largura.focus();
  largura.value = '150';
  largura.dispatchEvent(new Event('change', { bubbles: true }));
  verificar(
    'card 18 (aceite): propriedade editada pelo campo rotulado',
    reportElement.getAttribute('width') === '150' && largura.labels.length > 0,
    reportElement.getAttribute('width'),
  );
  const baixados = await capturarDownloads(() =>
    tecla(document.activeElement, 's', { ctrlKey: true }),
  );
  verificar(
    'card 18 (aceite): Ctrl+S baixa o documento local e marca salvo',
    baixados.join() === 'teclado.jrxml' && !documento.alterado,
    baixados.join(),
  );
  documentos.fechar(documento.id);
}
