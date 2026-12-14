// Card 11 na interface real (chamado por navegador.mjs): conversões da abertura com desfazer, contagem e gaveta de
// avisos, salvar por origem, validar-carga com as falhas do servidor, XML malformado na aba XML e rascunho no
// IndexedDB. Os arquivos baixados vão para `baixados` ({nome, texto}): o navegador.test.mjs os passa na sonda.

const NS = 'http://jasperreports.sourceforge.net/jasperreports';
const XSI = 'http://www.w3.org/2001/XMLSchema-instance';
const PAGINA = `pageWidth="595" pageHeight="842" columnWidth="555" leftMargin="20" rightMargin="20" topMargin="20" bottomMargin="20"`;

// Arquivo do Studio 6: uuid na raiz e no reportElement, textAdjust e paragraph (DESENHO.md 3, aceite 1 do card 11).
const STUDIO6 = `<?xml version="1.0" encoding="UTF-8"?>
<jasperReport xmlns="${NS}" xmlns:xsi="${XSI}" xsi:schemaLocation="${NS} http://jasperreports.sourceforge.net/xsd/jasperreport.xsd" name="studio6" ${PAGINA} uuid="5f1b6a2e-0d43-4c8e-9a51-3c2f7d9e1b10">
	<field name="NOME" class="java.lang.String"/>
	<detail>
		<band height="20" splitType="Stretch">
			<textField textAdjust="StretchHeight">
				<reportElement x="0" y="0" width="200" height="20" uuid="0a1b2c3d-0000-4000-8000-000000000001"/>
				<textElement>
					<paragraph lineSpacing="Double"/>
				</textElement>
				<textFieldExpression><![CDATA[$F{NOME}]]></textFieldExpression>
			</textField>
		</band>
	</detail>
</jasperReport>
`;

// Dois erros (class ausente em Java, elemento fora da banda) e um aviso (y negativo).
const COM_ERROS = `<jasperReport xmlns="${NS}" name="erros" language="java" ${PAGINA}>
<field name="VALOR" class="java.math.BigDecimal"/>
<detail><band height="40">
<textField><reportElement key="semClasse" x="0" y="0" width="100" height="20"/><textFieldExpression><![CDATA[$F{VALOR}]]></textFieldExpression></textField>
<staticText><reportElement key="fora" x="300" y="30" width="100" height="20"/><text><![CDATA[fora]]></text></staticText>
<staticText><reportElement key="acima" x="420" y="-5" width="50" height="10"/><text><![CDATA[y]]></text></staticText>
</band></detail></jasperReport>`;

const SEM_ERROS = `<jasperReport xmlns="${NS}" name="limpo" ${PAGINA}><title><band height="30"><staticText><reportElement x="0" y="0" width="100" height="20"/><text><![CDATA[ok]]></text></staticText></band></title></jasperReport>`;

// Tag errada na linha 4.
const QUEBRADO = `<?xml version="1.0" encoding="UTF-8"?>
<jasperReport xmlns="${NS}" name="quebrado" ${PAGINA}>
<title><band height="20">
</title>
</jasperReport>
`;

function tela() {
  const app = document.querySelector('.app');
  const botaoComTexto = (seletor, texto) =>
    [...app.querySelectorAll(seletor)].find((botao) => botao.textContent === texto);
  return {
    app,
    contagem: app.querySelector('.status-avisos'),
    gaveta: app.querySelector('.gaveta-avisos'),
    itens: () => [...app.querySelectorAll('.gaveta-item')],
    situacao: app.querySelector('.gaveta-situacao'),
    validar: botaoComTexto('.gaveta-barra button', 'Validar no servidor'),
    faixa: app.querySelector('.faixa-conversoes'),
    ver: botaoComTexto('.faixa-conversoes button', 'ver'),
    desfazer: botaoComTexto('.faixa-conversoes button', 'desfazer'),
    salvar: app.querySelector('button[aria-keyshortcuts="Control+S"]'),
    baixar: app.querySelector('button[aria-keyshortcuts="Control+Shift+S"]'),
    avisos: () => [...app.querySelectorAll('.aviso-texto')].map((aviso) => aviso.textContent),
    gravacao: app.querySelector('.barra-status [aria-live]'),
    abaDesigner: app.querySelector('#aba-designer'),
    abaXml: app.querySelector('#aba-xml'),
    campoXml: app.querySelector('.xml-texto'),
    erroXml: app.querySelector('.xml-erro'),
    aplicarXml: app.querySelector('#painel-xml .botao-primario'),
    selecionados: () => [...app.querySelectorAll('.elemento.selecionado')],
    abaAtual: () => app.querySelector('.abas-documento [aria-selected="true"]'),
  };
}

const selecionada = (aba) => aba.getAttribute('aria-selected') === 'true';
const linhaDoCursor = (campo) => campo.value.slice(0, campo.selectionStart).split('\n').length;

export async function testarCard11({
  verificar,
  esperar,
  tecla,
  clicar,
  dispensarAvisos,
  baixados,
}) {
  const { documentos } = await import('/index/app/nucleo/documentos.js');
  for (const aberto of documentos.lista()) documentos.fechar(aberto.id);
  const t = tela();
  dispensarAvisos(t.app);
  const ferramentas = { verificar, esperar, tecla, clicar, documentos, t, baixados };
  await testarConversoes(ferramentas);
  await testarContagemEGaveta(ferramentas);
  await testarSalvarLocal(ferramentas);
  await testarEdicaoNaoConfirmada(ferramentas);
  await testarSalvarDoSankhya(ferramentas);
  await testarValidarNoServidor(ferramentas);
  await testarMalformado(ferramentas);
  await testarRascunho(ferramentas);
  await testarMesmaChave(ferramentas);
  for (const aberto of documentos.lista()) documentos.fechar(aberto.id);
  if (!t.gaveta.hidden) t.contagem.click();
  dispensarAvisos(t.app);
}

// Abre pelo seletor do botão Abrir, como o usuário (abrirArquivos com aceitarMalformado). aberto(): condição de fim
// da espera (padrão: o arquivo virou o atual).
async function abrirPeloSeletor({ esperar, documentos }, nome, texto, aberto) {
  const entrada = [...document.querySelectorAll('input[type="file"]')].find((no) => no.multiple);
  const transferencia = new DataTransfer();
  transferencia.items.add(new File([texto], nome));
  entrada.files = transferencia.files;
  entrada.dispatchEvent(new Event('change'));
  await esperar(aberto ?? (() => documentos.atual()?.nome === nome));
  return documentos.lista().find((documento) => documento.nome === nome) ?? null;
}

// Executa a ação e devolve os downloads ({nome, texto}) feitos por <a download>, sem baixar de verdade.
async function capturarDownloads(acao) {
  const original = HTMLAnchorElement.prototype.click;
  const links = [];
  HTMLAnchorElement.prototype.click = function () {
    if (this.download) links.push({ nome: this.download, endereco: this.href });
    else original.call(this);
  };
  try {
    await acao();
  } finally {
    HTMLAnchorElement.prototype.click = original;
  }
  return Promise.all(
    links.map(async ({ nome, endereco }) => ({
      nome,
      texto: await (await fetch(endereco)).text(),
    })),
  );
}

function responderDownload(valor) {
  const dialogo = document.querySelector('dialog.dialogo-baixar');
  // Close atrasado de um fechamento anterior (o Chrome o entrega numa tarefa à parte, card 18): com o diálogo aberto,
  // não pode valer como Cancelar.
  if (dialogo?.open) dialogo.dispatchEvent(new Event('close'));
  dialogo?.querySelector(`button[value="${valor}"]`).click();
}

// Aceite 1: as conversões aparecem na faixa e na gaveta e podem ser desfeitas; aceite 2: o arquivo baixado vai à sonda.
async function testarConversoes({ verificar, esperar, documentos, t, baixados }) {
  const documento = await abrirPeloSeletor({ esperar, documentos }, 'studio6.jrxml', STUDIO6);
  const textoDoDoc = () => new XMLSerializer().serializeToString(documento.doc);
  verificar(
    'card 11: Studio 6 convertido na abertura (uuid, textAdjust e paragraph) e alterado',
    documento.conversoes.length === 4 &&
      !textoDoDoc().includes('uuid=') &&
      textoDoDoc().includes('isStretchWithOverflow="true"') &&
      textoDoDoc().includes('lineSpacing="Double"') &&
      !textoDoDoc().includes('<paragraph') &&
      documento.alterado,
    textoDoDoc(),
  );
  verificar(
    'revisão 11, item 5: faixa das conversões é região própria (não role=status com botões dentro)',
    t.faixa.getAttribute('role') === 'region' &&
      t.faixa.getAttribute('aria-label') === 'Ajustes da abertura',
  );
  verificar(
    'card 11: faixa "4 ajustes para o JR 4.0.0" com ver e desfazer',
    !t.faixa.hidden &&
      t.faixa.textContent.startsWith('4 ajustes para o JR 4.0.0') &&
      !t.desfazer.hidden,
    t.faixa.textContent,
  );
  t.ver.click();
  const conversoes = t.itens().filter((item) => item.dataset.severidade === 'ajuste');
  verificar(
    'card 11: "ver" abre a gaveta com as 4 conversões',
    !t.gaveta.hidden &&
      t.contagem.getAttribute('aria-expanded') === 'true' &&
      conversoes.length === 4 &&
      conversoes.some((item) => item.textContent.includes('textAdjust')),
    t
      .itens()
      .map((item) => item.textContent)
      .join(' | '),
  );
  t.desfazer.click();
  await esperar(() => t.faixa.hidden && t.itens().every((i) => i.dataset.severidade !== 'ajuste'));
  verificar(
    'card 11: desfazer volta ao arquivo lido (uuid de volta, sem alteração) e tira a faixa e as conversões',
    textoDoDoc().includes('uuid=') &&
      !documento.alterado &&
      t.faixa.hidden &&
      t.itens().every((item) => item.dataset.severidade !== 'ajuste') &&
      t.itens().some((item) => item.textContent.includes('uuid')),
  );
  documentos.refazer(documento.id);
  await esperar(() => !t.faixa.hidden);
  verificar(
    'card 11: refazer traz a faixa de volta, sem o desfazer (o passo já não é o da abertura)',
    !t.faixa.hidden && t.desfazer.hidden && documento.alterado,
  );
  const [baixado] = await capturarDownloads(() => t.baixar.click());
  verificar(
    'card 11: Baixar cópia (local) baixa o convertido e marca salvo',
    baixado?.nome === 'studio6.jrxml' &&
      !baixado.texto.includes('uuid') &&
      !documento.alterado &&
      t.gravacao.textContent === 'Sem alterações',
    baixado?.texto,
  );
  if (baixado) baixados.push(baixado);
  t.contagem.click();
}

async function testarContagemEGaveta({ verificar, esperar, documentos, t }) {
  const documento = documentos.abrir({
    nome: 'erros.jrxml',
    texto: COM_ERROS,
    origem: { tipo: 'local' },
  });
  await esperar(() => t.contagem.textContent === '✖ 2  ⚠ 1');
  verificar(
    'card 11: contagem na barra de status depois da espera (2 erros, 1 aviso)',
    t.contagem.textContent === '✖ 2  ⚠ 1' &&
      t.contagem.dataset.estado === 'erro' &&
      t.app.querySelector('.barra-status').firstElementChild === t.contagem,
    t.contagem.textContent,
  );
  const anuncio = t.app.querySelector('.barra-status .so-leitor[role="status"]');
  verificar(
    'revisão 11, item 5: contagem em palavras no rótulo do botão e numa região viva à parte',
    t.contagem.getAttribute('aria-label') === '2 erros, 1 aviso: abrir a lista de avisos' &&
      anuncio?.textContent === '2 erros, 1 aviso' &&
      !anuncio.closest('button') &&
      !t.contagem.querySelector('[role="status"], [aria-live]') &&
      t.contagem.firstElementChild.getAttribute('aria-hidden') === 'true',
    `${t.contagem.getAttribute('aria-label')} / ${anuncio?.textContent}`,
  );
  t.contagem.click();
  verificar(
    'revisão 11, item 5: na gaveta, severidade em texto para o leitor, sem aria-label em span',
    !t.gaveta.querySelector('span[aria-label]') &&
      t.itens()[0].querySelector('.gaveta-severidade').getAttribute('aria-hidden') === 'true' &&
      t.itens()[0].querySelector('.so-leitor').textContent === 'erro:',
  );
  const linhas = t.itens().map((item) => ({
    severidade: item.dataset.severidade,
    texto: item.textContent,
  }));
  verificar(
    'card 11: gaveta com severidade, regra, mensagem e elemento; class-ausente-java é erro',
    linhas.length === 3 &&
      linhas[0].severidade === 'erro' &&
      linhas[2].severidade === 'aviso' &&
      linhas.some(
        ({ severidade, texto }) => severidade === 'erro' && texto.includes('class-ausente-java'),
      ) &&
      linhas.some(
        ({ texto }) =>
          texto.includes('elemento-fora-da-banda') && texto.includes('staticText fora'),
      ),
    JSON.stringify(linhas),
  );
  t.abaXml.click();
  t.itens()
    .find((item) => item.textContent.includes('elemento-fora-da-banda'))
    .click();
  await esperar(() => t.selecionados().length === 1);
  verificar(
    'card 11: clique no aviso volta ao Designer e seleciona o elemento',
    selecionada(t.abaDesigner) &&
      t.selecionados().length === 1 &&
      t.selecionados()[0].getAttribute('aria-label').includes('x 300'),
    t.selecionados().map((no) => no.getAttribute('aria-label')),
  );
  t.itens()
    .find((item) => item.textContent.includes('class-ausente-java'))
    .click();
  verificar(
    'card 11: clique em outro aviso seleciona o text field',
    t.selecionados().length === 1 && t.selecionados()[0].getAttribute('aria-label').includes('x 0'),
  );
  const fora = [...documento.doc.getElementsByTagName('reportElement')].find(
    (no) => no.getAttribute('key') === 'fora',
  );
  const mudancasDoAnuncio = [];
  const observador = new MutationObserver((registros) => mudancasDoAnuncio.push(...registros));
  observador.observe(anuncio, { childList: true, characterData: true, subtree: true });
  for (const nome of ['r1', 'r2', 'r3']) {
    documentos.editar(documento.id, (doc) => doc.documentElement.setAttribute('name', nome));
  }
  await esperar(() => false, 400);
  const semMudancaNaContagem = mudancasDoAnuncio.length;
  documentos.editar(documento.id, () => fora.setAttribute('y', '0'));
  const logoDepois = t.contagem.textContent;
  await esperar(() => t.contagem.textContent === '✖ 1  ⚠ 1');
  await esperar(() => false, 64);
  observador.disconnect();
  verificar(
    'revisão 11, item 5: a região viva só muda quando a contagem muda (uma vez), não a cada edição',
    semMudancaNaContagem === 0 &&
      mudancasDoAnuncio.length === 1 &&
      anuncio.textContent === '1 erro, 1 aviso',
    `${semMudancaNaContagem} / ${mudancasDoAnuncio.length} / ${anuncio.textContent}`,
  );
  verificar(
    'card 11: regras rodam com espera depois da mudança (contagem igual na hora, nova depois)',
    logoDepois === '✖ 2  ⚠ 1' && t.contagem.textContent === '✖ 1  ⚠ 1' && t.itens().length === 2,
    `${logoDepois} → ${t.contagem.textContent}`,
  );
  t.contagem.click();
  verificar('card 11: clique na contagem fecha a gaveta', t.gaveta.hidden);
}

async function testarSalvarLocal({ verificar, esperar, tecla, documentos, t, baixados }) {
  const comErros = documentos.atual();
  documentos.editar(comErros.id, (doc) => doc.documentElement.setAttribute('name', 'erros2'));
  let baixou = await capturarDownloads(async () => {
    t.baixar.click();
    await esperar(() => document.querySelector('dialog.dialogo-baixar')?.open);
    responderDownload('cancelar');
  });
  const dialogo = document.querySelector('dialog.dialogo-baixar');
  verificar(
    'card 11: baixar com erro pede confirmação; Cancelar não baixa nem marca salvo',
    baixou.length === 0 &&
      !dialogo.open &&
      dialogo.textContent.includes('1 erro de compatibilidade') &&
      comErros.alterado,
    dialogo.textContent,
  );
  baixou = await capturarDownloads(async () => {
    tecla(document.body, 's', { ctrlKey: true });
    await esperar(() => document.querySelector('dialog.dialogo-baixar')?.open);
    responderDownload('baixar');
    await esperar(() => !comErros.alterado);
  });
  verificar(
    'card 11: Ctrl+S local com erro, "Baixar mesmo assim" baixa e marca salvo',
    baixou.length === 1 && baixou[0].texto.includes('name="erros2"') && !comErros.alterado,
  );

  const limpo = documentos.abrir({
    nome: 'limpo.jrxml',
    texto: SEM_ERROS,
    origem: { tipo: 'local' },
  });
  t.abaXml.click();
  t.campoXml.value = t.campoXml.value.replace('name="limpo"', 'name="limpo_xml"');
  t.campoXml.dispatchEvent(new Event('input'));
  let consumido = false;
  baixou = await capturarDownloads(() => {
    consumido = tecla(t.campoXml, 's', { ctrlKey: true });
  });
  verificar(
    'card 11: Ctrl+S no texto da aba XML aplica a pendência (irw:aplicar-pendencias) e baixa',
    consumido &&
      baixou.length === 1 &&
      baixou[0].texto.includes('name="limpo_xml"') &&
      !limpo.alterado &&
      limpo.doc.documentElement.getAttribute('name') === 'limpo_xml',
    JSON.stringify(baixou),
  );
  if (baixou[0]) baixados.push(baixou[0]);
  t.campoXml.value = t.campoXml.value.replace('<title>', '<title');
  t.campoXml.dispatchEvent(new Event('input'));
  baixou = await capturarDownloads(() => tecla(t.campoXml, 's', { ctrlKey: true }));
  verificar(
    'card 11: com XML pendente inválido, salvar não baixa e o erro fica na aba',
    baixou.length === 0 && t.erroXml.textContent.startsWith('Linha') && selecionada(t.abaXml),
    t.erroXml.textContent,
  );
  t.app.querySelector('#painel-xml button[title="Voltar ao XML do documento"]').click();
  t.abaDesigner.click();
  verificar(
    'card 11: Ctrl+Shift+S e Ctrl+S são consumidos mesmo sem documento (não abrem o "salvar página")',
    (() => {
      for (const aberto of documentos.lista()) documentos.fechar(aberto.id);
      return (
        tecla(document.body, 's', { ctrlKey: true }) &&
        tecla(document.body, 'S', { ctrlKey: true, shiftKey: true }) &&
        t.salvar.disabled &&
        t.baixar.disabled
      );
    })(),
  );
}

async function testarSalvarDoSankhya({ verificar, esperar, tecla, documentos, t }) {
  const origem = { tipo: 'sankhya', nurfe: 142, sequencia: 1, nome: 'erros.jrxml' };
  const documento = documentos.abrir({ nome: 'erros.jrxml', texto: COM_ERROS, origem });
  documentos.editar(documento.id, (doc) => doc.documentElement.setAttribute('name', 'sk'));
  verificar(
    'card 11: origem Sankhya: o botão vira "Salvar no Sankhya"',
    t.salvar.textContent === 'Salvar no Sankhya',
  );
  let baixou = await capturarDownloads(async () => {
    tecla(document.body, 's', { ctrlKey: true });
    await esperar(() => t.avisos().some((aviso) => aviso.includes('Envio ao Sankhya recusado')));
  });
  verificar(
    'card 11: Salvar no Sankhya com erro do cliente é recusado (sem baixar), com a gaveta aberta',
    baixou.length === 0 &&
      !t.gaveta.hidden &&
      t.avisos().some((aviso) => aviso.includes('corrija os erros')) &&
      documento.alterado,
    t.avisos().join(' | '),
  );
  baixou = await capturarDownloads(async () => {
    tecla(document.body, 'S', { ctrlKey: true, shiftKey: true });
    await esperar(() => document.querySelector('dialog.dialogo-baixar')?.open);
    responderDownload('baixar');
    await esperar(() => false, 64);
  });
  verificar(
    'card 11: Baixar cópia de documento do Sankhya baixa e continua alterado (o Sankhya não mudou)',
    baixou.length === 1 && baixou[0].texto.includes('name="sk"') && documento.alterado,
  );
  documentos.fechar(documento.id);
  t.app.querySelector('.avisos').replaceChildren();
  documentos.abrir({
    nome: 'limpo.jrxml',
    texto: SEM_ERROS,
    origem: { ...origem, nome: 'limpo.jrxml' },
  });
  baixou = await capturarDownloads(async () => {
    t.salvar.click();
    await esperar(() => t.avisos().some((aviso) => aviso.includes('#142 não aparece')));
  });
  // Card 16: o envio relê o relatório no Sankhya (dublê do servidor-dev, sem o #142 na lista) antes de qualquer gravação.
  verificar(
    'card 11: sem erro, Salvar no Sankhya passa pela validar-carga e chama o envio do card 16',
    baixou.length === 0 &&
      t.avisos().some((aviso) => aviso.includes('O relatório #142 não aparece para você')) &&
      t.situacao.textContent.startsWith('Servidor: o JR 4.0.0 carregou'),
    `${t.avisos().join(' | ')} / ${t.situacao.textContent}`,
  );
  t.app.querySelector('.avisos').replaceChildren();
}

// Troca o fetch das ações do index.jsp; o resto (esperas, amostras) passa pelo original.
function simularServidor(responder) {
  const original = window.fetch;
  const pedidos = [];
  window.fetch = (url, opcoes) => {
    if (!String(url).includes('/index/index.jsp')) return original(url, opcoes);
    pedidos.push({ url: new URL(url), opcoes });
    return responder();
  };
  return { pedidos, restaurar: () => (window.fetch = original) };
}

const json = (corpo, status = 200) => new Response(JSON.stringify(corpo), { status });

async function validarCom({ esperar, t }, responder) {
  const simulacao = simularServidor(responder);
  try {
    t.validar.click();
    await esperar(() => !t.situacao.textContent.startsWith('Validando'));
  } finally {
    simulacao.restaurar();
  }
  return simulacao.pedidos;
}

async function testarValidarNoServidor(ferramentas) {
  const { verificar, esperar, documentos, t } = ferramentas;
  const chamadas = [];
  window.alert = (valor) => chamadas.push(valor);
  const documento = documentos.atual();
  if (t.gaveta.hidden) t.contagem.click();
  const pedidos = await validarCom(ferramentas, () =>
    json({
      sucesso: true,
      valido: false,
      erros: [{ linha: 3, coluna: 5, mensagem: '<img src=x onerror=alert(9)> cvc-complex-type' }],
    }),
  );
  const [pedido] = pedidos;
  const erroDoServidor = t.itens().find((item) => item.textContent.includes('validar-carga'));
  verificar(
    'card 11: Validar no servidor manda o documento à validar-carga com o cabeçalho e mostra o erro com linha',
    pedido?.url.searchParams.get('acao') === 'validar-carga' &&
      pedido.url.searchParams.get('nome') === 'limpo.jrxml' &&
      pedido.opcoes.method === 'POST' &&
      pedido.opcoes.headers['X-iReportWeb'] === '1' &&
      erroDoServidor?.textContent.includes('Linha 3, coluna 5: <img src=x onerror=alert(9)>') &&
      t.contagem.textContent === '✖ 1  ⚠ 0' &&
      t.situacao.textContent === 'Servidor: 1 erro(s) ao carregar.' &&
      !t.gaveta.querySelector('img') &&
      chamadas.length === 0,
    `${t.situacao.textContent} / ${t.contagem.textContent}`,
  );
  erroDoServidor.click();
  verificar(
    'card 11: clique no erro do servidor abre a aba XML com o cursor na linha',
    selecionada(t.abaXml) && linhaDoCursor(t.campoXml) === 3,
    linhaDoCursor(t.campoXml),
  );
  t.abaDesigner.click();
  documentos.editar(documento.id, (doc) => doc.documentElement.setAttribute('name', 'mudou'));
  await esperar(() => t.contagem.textContent === '✖ 0  ⚠ 0');
  verificar(
    'card 11: depois de editar, o resultado do servidor fica desatualizado e sai da contagem',
    t.contagem.textContent === '✖ 0  ⚠ 0' && t.situacao.textContent.includes('mudou depois'),
    t.situacao.textContent,
  );

  const falhas = {
    401: () => json({ sucesso: false, erro: 'x' }, 401),
    403: () => json({ sucesso: false, erro: 'x' }, 403),
    rede: () => Promise.reject(new TypeError('Failed to fetch')),
    404: () => new Response('<html><body>Not Found</body></html>', { status: 404 }),
    login: () => new Response('<html><body><form>Entrar</form></body></html>', { status: 200 }),
    tempo: () => Promise.reject(new DOMException('signal timed out', 'TimeoutError')),
    500: () => json({ sucesso: false, erro: 'Falha no servidor (código 1a2b3c4d)' }, 500),
  };
  const mensagens = {};
  for (const [nome, responder] of Object.entries(falhas)) {
    await validarCom(ferramentas, responder);
    mensagens[nome] = t.situacao.textContent;
  }
  verificar(
    'revisão 11, item 4: página de login (HTML com 200) é sessão ausente',
    mensagens.login === mensagens[401],
    mensagens.login,
  );
  verificar(
    'revisão 11, item 3: estouro do prazo da chamada tem mensagem própria',
    mensagens.tempo === 'Falha na validação no servidor: O servidor não respondeu em 30 s.',
    mensagens.tempo,
  );
  verificar(
    'card 11: 401, 403, sem servidor (rede e 404) e erro do servidor com mensagem clara',
    mensagens[401].includes('Sessão do Sankhya expirada') &&
      mensagens[403].includes('HTTP 403') &&
      mensagens.rede.includes('Servidor do iReportWeb indisponível') &&
      mensagens[404] === mensagens.rede &&
      mensagens[500] === 'Falha na validação no servidor: Falha no servidor (código 1a2b3c4d)',
    JSON.stringify(mensagens),
  );

  await testarValidacaoEmVoo(ferramentas, documento);
  await testarValidarComPendenciaDoXml(ferramentas, documento);
  documentos.fechar(documento.id);
}

// Uma chamada por documento: botão desabilitado, a mesma promessa para o Salvar no Sankhya e resposta descartada se
// o documento mudou durante ela.
async function testarValidacaoEmVoo({ verificar, esperar, tecla, documentos, t }, documento) {
  const respostas = [];
  const simulacao = simularServidor(() => new Promise((resolver) => respostas.push(resolver)));
  try {
    t.validar.click();
    t.validar.click();
    const desabilitado = t.validar.disabled;
    documentos.editar(documento.id, (doc) => doc.documentElement.setAttribute('name', 'durante'));
    const editouDurante = documento.doc.documentElement.getAttribute('name') === 'durante';
    respostas[0](
      json({ sucesso: true, valido: false, erros: [{ linha: 2, coluna: 1, mensagem: 'velho' }] }),
    );
    await esperar(() => !t.validar.disabled);
    verificar(
      'revisão 11, item 3: uma chamada em voo por documento (botão desabilitado) e resposta de versão antiga descartada',
      desabilitado &&
        simulacao.pedidos.length === 1 &&
        editouDurante &&
        t.situacao.textContent.includes('a resposta do servidor foi descartada') &&
        !t.itens().some((item) => item.textContent.includes('velho')) &&
        !t.validar.disabled,
      `${simulacao.pedidos.length} / ${t.situacao.textContent}`,
    );
    t.app.querySelector('.avisos').replaceChildren();
    t.validar.click();
    tecla(document.body, 's', { ctrlKey: true });
    await esperar(() => false, 64);
    const pedidosDuranteOEnvio = simulacao.pedidos.length;
    respostas[1](json({ sucesso: true, valido: true }));
    // O envio do card 16 relê o relatório no dublê, que não lista o #142: o aviso prova que a conferência resolveu.
    await esperar(() => t.avisos().some((aviso) => aviso.includes('#142 não aparece')));
    verificar(
      'revisão 11, item 3: Salvar no Sankhya durante a validação usa a mesma chamada e resolve',
      pedidosDuranteOEnvio === 2 && t.avisos().some((aviso) => aviso.includes('#142 não aparece')),
      `${pedidosDuranteOEnvio} / ${t.avisos().join(' | ')}`,
    );
  } finally {
    simulacao.restaurar();
  }
  t.app.querySelector('.avisos').replaceChildren();
}

async function testarValidarComPendenciaDoXml({ verificar, esperar, t }, documento) {
  t.abaXml.click();
  t.campoXml.value = t.campoXml.value.replace(/name="[^"]*"/, 'name="pelo_xml"');
  t.campoXml.dispatchEvent(new Event('input'));
  const pedidos = await validarCom({ esperar, t }, () => json({ sucesso: true, valido: true }));
  const enviado = pedidos[0] && new TextDecoder().decode(pedidos[0].opcoes.body);
  verificar(
    'revisão 11, item 6: Validar no servidor aplica antes a pendência da aba XML',
    enviado?.includes('name="pelo_xml"') &&
      documento.doc.documentElement.getAttribute('name') === 'pelo_xml' &&
      t.situacao.textContent.startsWith('Servidor: o JR 4.0.0 carregou'),
    t.situacao.textContent,
  );
  t.abaDesigner.click();
}

async function testarMalformado({ verificar, esperar, documentos, t }) {
  const ferramentas = { esperar, documentos };
  const antes = documentos.lista().length;
  await abrirPeloSeletor(ferramentas, 'outro.jrxml', '<outro/>', () =>
    t.avisos().some((aviso) => aviso.startsWith('outro.jrxml:')),
  );
  verificar(
    'card 11: raiz errada continua recusada na abertura (nada é aberto)',
    documentos.lista().length === antes &&
      t.avisos().some((aviso) => aviso.startsWith('outro.jrxml:')),
    t.avisos().join(' | '),
  );
  const documento = await abrirPeloSeletor(ferramentas, 'quebrado.jrxml', QUEBRADO);
  await esperar(() => t.contagem.textContent === '✖ 1  ⚠ 0');
  verificar(
    'card 11: XML malformado abre direto na aba XML, com erro, cursor na linha e Designer desabilitado',
    documento?.malformado &&
      selecionada(t.abaXml) &&
      t.abaDesigner.getAttribute('aria-disabled') === 'true' &&
      t.erroXml.textContent.startsWith('Linha 4') &&
      linhaDoCursor(t.campoXml) === 4 &&
      t.campoXml.value === QUEBRADO &&
      t.contagem.textContent === '✖ 1  ⚠ 0',
    `${t.erroXml.textContent} / ${linhaDoCursor(t.campoXml)} / ${t.contagem.textContent}`,
  );
  t.abaDesigner.click();
  const baixou = await capturarDownloads(() => t.baixar.click());
  verificar(
    'card 11: com XML malformado, Designer não abre e nada é baixado',
    selecionada(t.abaXml) &&
      baixou.length === 0 &&
      t.avisos().some((aviso) => aviso.includes('XML está malformado')),
  );
  t.campoXml.value = QUEBRADO.replace('<band height="20">', '<band height="20"/>');
  t.campoXml.dispatchEvent(new Event('input'));
  t.aplicarXml.click();
  verificar(
    'card 11: Aplicar o XML corrigido cria o Document, libera o Designer e marca alterado',
    !documento.malformado &&
      documento.doc?.documentElement.localName === 'jasperReport' &&
      documento.alterado &&
      !t.abaDesigner.hasAttribute('aria-disabled') &&
      t.erroXml.textContent === '',
    t.erroXml.textContent,
  );
  t.abaDesigner.click();
  verificar(
    'card 11: depois de corrigido, o Designer mostra o relatório',
    selecionada(t.abaDesigner) && t.app.querySelector('.canvas-rolagem .banda'),
  );
  documentos.fechar(documento.id);
  const deNovo = await abrirPeloSeletor(ferramentas, 'quebrado.jrxml', QUEBRADO);
  t.abaAtual().querySelector('.aba-documento-fechar').click();
  await esperar(() => !documentos.lista().includes(deNovo));
  verificar(
    'card 11: malformado sem edição fecha sem perguntar e o Designer volta a valer',
    !documentos.lista().includes(deNovo) &&
      !document.querySelector('dialog.dialogo').open &&
      !t.abaDesigner.hasAttribute('aria-disabled'),
  );
  t.app.querySelector('.avisos').replaceChildren();
}

// Enquanto o IndexedDB responde, o relógio virtual do headless (--virtual-time-budget) salta até o próximo
// temporizador pendente (o revokeObjectURL de 10 s de cada download) e o orçamento acaba no meio. Um fetch pendente
// pausa o relógio: um atrás do outro, sem intervalo ocioso entre eles, até a promessa terminar. Assim a espera não
// gasta tempo virtual, nem com a máquina carregada.
const LIMITE_DE_PAUSAS = 400;
const TENTATIVAS_DE_LEITURA = 200;

async function comRelogioCurto(promessa) {
  let pronta = false;
  const marcar = () => (pronta = true);
  promessa.then(marcar, marcar);
  for (let pausa = 0; !pronta && pausa < LIMITE_DE_PAUSAS; pausa++) {
    await fetch('/testes/navegador.html', { cache: 'no-store' });
  }
  return promessa;
}

function lerRascunhos() {
  return new Promise((resolver, rejeitar) => {
    const pedido = indexedDB.open('ireportweb');
    pedido.onerror = () => rejeitar(pedido.error);
    pedido.onsuccess = () => {
      const base = pedido.result;
      const leitura = base.transaction('rascunhos', 'readonly').objectStore('rascunhos').getAll();
      leitura.onsuccess = () => {
        base.close();
        resolver(leitura.result);
      };
      leitura.onerror = () => rejeitar(leitura.error);
    };
  });
}

// As gravações do editor não dependem de temporizador (pagehide, salvar e fechar disparam na hora): a espera é só
// pelo IndexedDB, com pausas de rede entre as leituras.
async function esperarRascunhos(_esperar, condicao) {
  for (let tentativa = 0; tentativa < TENTATIVAS_DE_LEITURA; tentativa++) {
    if (condicao(await comRelogioCurto(lerRascunhos()))) return true;
    await comRelogioCurto(new Promise((resolver) => setTimeout(resolver, 0)));
  }
  return false;
}

const DIA_MS = 24 * 60 * 60 * 1000;
// O servidor-dev responde a sessão com codUsu 0: as chaves desta sessão começam com "u0:".
const CHAVE = (nome) => `u0:local:${nome}`;

function semearRascunhos(registros) {
  return new Promise((resolver, rejeitar) => {
    const pedido = indexedDB.open('ireportweb');
    pedido.onerror = () => rejeitar(pedido.error);
    pedido.onsuccess = () => {
      const base = pedido.result;
      const escrita = base.transaction('rascunhos', 'readwrite');
      registros.forEach((registro) => escrita.objectStore('rascunhos').put(registro));
      escrita.oncomplete = () => {
        base.close();
        resolver();
      };
      escrita.onabort = () => rejeitar(escrita.error);
    };
  });
}

const semeado = (chave, nome, texto, gravadoEm) => ({
  chave,
  nome,
  origem: { tipo: 'local' },
  texto,
  gravadoEm,
});

const temRascunho = (chave) => (registros) => registros.some((r) => r.chave === chave);
const semRascunho = (chave) => (registros) => !registros.some((r) => r.chave === chave);

async function recarregarEmQuadro(esperar) {
  const quadro = document.createElement('iframe');
  quadro.src = '/testes/quadro-card11.html';
  quadro.style.setProperty('width', '1200px');
  quadro.style.setProperty('height', '700px');
  document.body.append(quadro);
  const item = () =>
    [...(quadro.contentDocument?.querySelectorAll('.rascunho-item') ?? [])].find((no) =>
      no.textContent.includes('rascunho.jrxml'),
    );
  await esperar(() => item(), 8000);
  const ofertas = () =>
    [...quadro.contentDocument.querySelectorAll('.rascunho-item')].map((no) => no.textContent);
  const botaoDaOferta = (nome, rotulo) =>
    [
      ...([...quadro.contentDocument.querySelectorAll('.rascunho-item')]
        .find((no) => no.textContent.includes(nome))
        ?.querySelectorAll('button') ?? []),
    ].find((botao) => botao.textContent === rotulo);
  return { quadro, item, ofertas, botaoDaOferta };
}

async function testarRascunho({ verificar, esperar, tecla, documentos, t }) {
  const agora = Date.now();
  await comRelogioCurto(
    semearRascunhos([
      semeado(CHAVE('pendente.jrxml'), 'pendente.jrxml', 'ANTIGO', agora),
      semeado(CHAVE('velho.jrxml'), 'velho.jrxml', 'VELHO', agora - 8 * DIA_MS),
      semeado('u9:local:alheio.jrxml', 'alheio.jrxml', 'ALHEIO', agora),
    ]),
  );
  const soConvertido = documentos.abrir({
    nome: 'conv.jrxml',
    texto: STUDIO6,
    origem: { tipo: 'local' },
  });
  const documento = documentos.abrir({
    nome: 'rascunho.jrxml',
    texto: SEM_ERROS,
    origem: { tipo: 'local' },
  });
  documentos.editar(documento.id, (doc) => doc.documentElement.setAttribute('name', 'editado'));
  dispatchEvent(new PageTransitionEvent('pagehide'));
  const gravou = await esperarRascunhos(esperar, temRascunho(CHAVE('rascunho.jrxml')));
  const registro = (await comRelogioCurto(lerRascunhos())).find(
    (r) => r.chave === CHAVE('rascunho.jrxml'),
  );
  verificar(
    'revisão 11, item 1: documento só com as conversões da abertura não grava rascunho',
    soConvertido.alterado &&
      !(await comRelogioCurto(lerRascunhos())).some((r) => r.chave === CHAVE('conv.jrxml')),
  );
  documentos.fechar(soConvertido.id);
  const valoresDoStorage = Object.keys(localStorage).map((chave) => localStorage.getItem(chave));
  verificar(
    'card 11: rascunho no IndexedDB (ireportweb/rascunhos) com o conteúdo editado, nada em localStorage',
    gravou &&
      registro.texto.includes('name="editado"') &&
      registro.origem.tipo === 'local' &&
      valoresDoStorage.every(
        (valor) => !valor.includes('jasperReport') && !valor.includes('editado'),
      ),
    JSON.stringify(Object.keys(localStorage)),
  );
  const saida = new Event('beforeunload', { cancelable: true });
  dispatchEvent(saida);
  verificar(
    'card 11: beforeunload pede confirmação com documento alterado',
    saida.defaultPrevented,
  );

  const { quadro, item, ofertas, botaoDaOferta } = await recarregarEmQuadro(esperar);
  const oferta = item();
  const naBase = await comRelogioCurto(lerRascunhos());
  verificar(
    'revisão 11, item 6: rascunho com mais de 7 dias é apagado e o de outro usuário não é oferecido',
    ofertas().some((texto) => texto.includes('pendente.jrxml')) &&
      !ofertas().some((texto) => texto.includes('velho.jrxml') || texto.includes('alheio.jrxml')) &&
      !naBase.some((r) => r.chave === CHAVE('velho.jrxml')) &&
      naBase.some((r) => r.chave === 'u9:local:alheio.jrxml'),
    ofertas().join(' | '),
  );
  await testarChavePendente({ verificar, esperar }, quadro, botaoDaOferta);
  verificar(
    'card 11: o rascunho sobrevive a recarregar o editor (outro carregamento oferece "Recuperar rascunho")',
    oferta?.textContent.includes('Rascunho não salvo de rascunho.jrxml (local)'),
    oferta?.textContent,
  );
  [...(oferta?.querySelectorAll('button') ?? [])]
    .find((botao) => botao.textContent === 'Recuperar rascunho')
    ?.click();
  const abaRecuperada = () =>
    quadro.contentDocument.querySelector('.abas-documento [role="tab"][aria-selected="true"]');
  await esperar(() => abaRecuperada());
  verificar(
    'card 11: Recuperar abre o documento alterado, com o conteúdo do rascunho',
    abaRecuperada()?.getAttribute('aria-label')?.includes('alterado') &&
      abaRecuperada().textContent.startsWith('rascunho.jrxml') &&
      quadro.contentDocument
        .querySelector('[data-painel="inspector"]')
        .textContent.includes('editado'),
    abaRecuperada()?.getAttribute('aria-label'),
  );
  quadro.remove();

  await capturarDownloads(() => tecla(document.body, 's', { ctrlKey: true }));
  verificar(
    'card 11: salvar apaga o rascunho do documento',
    await esperarRascunhos(esperar, semRascunho(CHAVE('rascunho.jrxml'))),
  );
  const fechado = documentos.abrir({
    nome: 'fechado.jrxml',
    texto: SEM_ERROS,
    origem: { tipo: 'local' },
  });
  documentos.editar(fechado.id, (doc) => doc.documentElement.setAttribute('name', 'f'));
  dispatchEvent(new PageTransitionEvent('pagehide'));
  const antesDeFechar = await esperarRascunhos(esperar, temRascunho(CHAVE('fechado.jrxml')));
  documentos.fechar(fechado.id);
  verificar(
    'card 11: fechar apaga o rascunho do documento',
    antesDeFechar && (await esperarRascunhos(esperar, semRascunho(CHAVE('fechado.jrxml')))),
  );

  const gravarOriginal = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = () => {
    throw new DOMException('cota', 'QuotaExceededError');
  };
  try {
    documentos.editar(documento.id, (doc) => doc.documentElement.setAttribute('name', 'cheio'));
    dispatchEvent(new PageTransitionEvent('pagehide'));
    await esperar(() => t.avisos().some((aviso) => aviso.includes('cota do navegador')));
    verificar(
      'card 11: cota cheia no IndexedDB vira aviso na tela',
      t.avisos().some((aviso) => aviso.includes('Sem espaço para o rascunho automático')),
      t.avisos().join(' | '),
    );
  } finally {
    IDBObjectStore.prototype.put = gravarOriginal;
  }
  documentos.fechar(documento.id);
  const semNada = new Event('beforeunload', { cancelable: true });
  dispatchEvent(semNada);
  verificar('card 11: sem alteração, beforeunload não pergunta', !semNada.defaultPrevented);
}

// Item 1: no quadro (outra sessão), a chave oferecida e sem resposta não é gravada nem apagada; o sentinela, aberto
// depois, marca o fim da fila de gravação do quadro.
async function testarChavePendente({ verificar, esperar }, quadro, botaoDaOferta) {
  const noQuadro = quadro.contentWindow.documentos;
  const pendente = noQuadro.abrir({
    nome: 'pendente.jrxml',
    texto: SEM_ERROS,
    origem: { tipo: 'local' },
  });
  noQuadro.editar(pendente.id, (doc) => doc.documentElement.setAttribute('name', 'novo'));
  const sentinela = noQuadro.abrir({
    nome: 'sentinela.jrxml',
    texto: SEM_ERROS,
    origem: { tipo: 'local' },
  });
  noQuadro.editar(sentinela.id, (doc) => doc.documentElement.setAttribute('name', 's'));
  quadro.contentWindow.dispatchEvent(new quadro.contentWindow.PageTransitionEvent('pagehide'));
  await esperarRascunhos(esperar, temRascunho(CHAVE('sentinela.jrxml')));
  noQuadro.fechar(pendente.id);
  noQuadro.fechar(sentinela.id);
  await esperarRascunhos(esperar, semRascunho(CHAVE('sentinela.jrxml')));
  const registro = (await comRelogioCurto(lerRascunhos())).find(
    (r) => r.chave === CHAVE('pendente.jrxml'),
  );
  verificar(
    'revisão 11, item 1: com o rascunho na faixa sem resposta, outra sessão não grava nem apaga a chave dele',
    registro?.texto === 'ANTIGO',
    registro?.texto,
  );
  botaoDaOferta('pendente.jrxml', 'Descartar')?.click();
  verificar(
    'revisão 11, item 1: Descartar apaga o rascunho oferecido',
    await esperarRascunhos(esperar, semRascunho(CHAVE('pendente.jrxml'))),
  );
}

// Item 1: dois documentos na mesma chave: o segundo não grava nem apaga o rascunho do primeiro (o dono).
async function testarMesmaChave({ verificar, esperar, documentos }) {
  const abrirEditado = (nome, nomeDaRaiz) => {
    const documento = documentos.abrir({ nome, texto: SEM_ERROS, origem: { tipo: 'local' } });
    documentos.editar(documento.id, (doc) => doc.documentElement.setAttribute('name', nomeDaRaiz));
    return documento;
  };
  const textoDoDup = async () =>
    (await comRelogioCurto(lerRascunhos())).find((r) => r.chave === CHAVE('dup.jrxml'))?.texto ??
    '';
  const primeiro = abrirEditado('dup.jrxml', 'dupA');
  dispatchEvent(new PageTransitionEvent('pagehide'));
  await esperarRascunhos(esperar, temRascunho(CHAVE('dup.jrxml')));
  const segundo = abrirEditado('dup.jrxml', 'dupB');
  const sentinela = abrirEditado('sentinela2.jrxml', 's2');
  dispatchEvent(new PageTransitionEvent('pagehide'));
  await esperarRascunhos(esperar, temRascunho(CHAVE('sentinela2.jrxml')));
  documentos.fechar(segundo.id);
  documentos.fechar(sentinela.id);
  await esperarRascunhos(esperar, semRascunho(CHAVE('sentinela2.jrxml')));
  verificar(
    'revisão 11, item 1: outro documento com a mesma chave não sobrescreve nem apaga o rascunho do dono',
    (await textoDoDup()).includes('name="dupA"'),
    await textoDoDup(),
  );
  documentos.fechar(primeiro.id);
  verificar(
    'revisão 11, item 1: fechar o dono apaga o rascunho dele',
    await esperarRascunhos(esperar, semRascunho(CHAVE('dup.jrxml'))),
  );
}

// Item 2: Ctrl+S com o campo do painel ou a edição no lugar ainda abertos grava o valor novo, e não o velho.
async function testarEdicaoNaoConfirmada({ verificar, esperar, tecla, clicar, documentos, t }) {
  const documento = documentos.abrir({
    nome: 'campo.jrxml',
    texto: SEM_ERROS,
    origem: { tipo: 'local' },
  });
  t.abaDesigner.click();
  const caixa = () => t.app.querySelector('.canvas-rolagem .elemento');
  clicar(caixa());
  await esperar(() => t.selecionados().length === 1);
  const rotulo = [...t.app.querySelectorAll('[data-painel="propriedades"] label')].find(
    (no) => no.textContent.trim() === 'X',
  );
  const campo = document.getElementById(rotulo?.htmlFor);
  // Na janela estreita do headless o painel fica escondido até ser aberto (botão ◨), como para o usuário.
  const botaoDoPainel = t.app.querySelector('button[title="Propriedades"]');
  const abriuOPainel = !campo.checkVisibility();
  if (abriuOPainel) botaoDoPainel.click();
  campo.focus();
  campo.select();
  document.execCommand('insertText', false, '77');
  let baixou = await capturarDownloads(() => tecla(campo, 's', { ctrlKey: true }));
  const elementoDoDoc = () => documento.doc.getElementsByTagName('reportElement')[0];
  verificar(
    'revisão 11, item 2: Ctrl+S com o campo X editado e não confirmado grava o valor novo e marca salvo',
    baixou.length === 1 &&
      baixou[0].texto.includes('x="77"') &&
      elementoDoDoc().getAttribute('x') === '77' &&
      !documento.alterado,
    `${elementoDoDoc().getAttribute('x')} / ${documento.alterado} / ${campo.value}`,
  );
  clicar(caixa());
  await esperar(() => t.selecionados().length === 1);
  tecla(t.app.querySelector('.canvas-rolagem'), 'Enter');
  const editor = t.app.querySelector('.edicao-no-lugar');
  editor?.select();
  document.execCommand('insertText', false, 'texto novo');
  baixou = await capturarDownloads(() => tecla(editor, 's', { ctrlKey: true }));
  verificar(
    'revisão 11, item 2: Ctrl+S com a edição no lugar aberta grava o texto novo e marca salvo',
    baixou.length === 1 &&
      baixou[0].texto.includes('texto novo') &&
      !documento.alterado &&
      !t.app.querySelector('.edicao-no-lugar'),
    `${baixou.length} / ${documento.alterado}`,
  );
  if (abriuOPainel) botaoDoPainel.click();
  documentos.fechar(documento.id);
}
