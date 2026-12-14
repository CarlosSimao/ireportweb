// Card 15 na interface real (chamado por navegador.mjs), com o fetch das ações do index.jsp simulado: aba Preview com
// o formulário dos parâmetros e o PDF por blob:, subrelatório aberto enviado junto, erros de compilação na gaveta
// com o clique que seleciona o elemento, falhas do servidor (409) e o "Validar no servidor" do editor de expressões.

const NS = 'http://jasperreports.sourceforge.net/jasperreports';
const PAGINA = `pageWidth="595" pageHeight="842" columnWidth="555" leftMargin="20" rightMargin="20" topMargin="20" bottomMargin="20"`;

const PRINCIPAL = `<jasperReport xmlns="${NS}" name="principal15" language="java" ${PAGINA}>
<parameter name="PK_NUNOTA" class="java.math.BigDecimal" isForPrompting="false"/>
<parameter name="P_INICIO" class="java.sql.Timestamp"/>
<parameter name="SUBREPORT_DIR" class="java.lang.String" isForPrompting="false"/>
<field name="NOME" class="java.lang.String"/>
<detail><band height="60">
<textField><reportElement key="campoNome" x="0" y="0" width="200" height="20"/><textFieldExpression class="java.lang.String"><![CDATA[$F{NOME}.foo()]]></textFieldExpression></textField>
<subreport><reportElement key="Sub15" x="0" y="30" width="200" height="20"/><subreportExpression class="java.lang.String"><![CDATA[$P{SUBREPORT_DIR} + "Sub15.jasper"]]></subreportExpression></subreport>
</band></detail></jasperReport>`;

const SUB = `<jasperReport xmlns="${NS}" name="Sub15" language="java" ${PAGINA}><detail><band height="20"/></detail></jasperReport>`;

// PDF mínimo (uma página em branco): o Chrome o mostra no iframe.
const PDF_MINIMO = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj
trailer<</Root 1 0 R>>
%%EOF`;

function simularServidor(responder) {
  const original = window.fetch;
  const pedidos = [];
  window.fetch = async (url, opcoes) => {
    if (!String(url).includes('/index/index.jsp')) return original(url, opcoes);
    const pedido = {
      url: new URL(url),
      opcoes,
      corpo: opcoes.body ? new TextDecoder().decode(opcoes.body) : '',
    };
    pedidos.push(pedido);
    return responder(pedido);
  };
  return { pedidos, restaurar: () => (window.fetch = original) };
}

const json = (corpo, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });

function tela() {
  const app = document.querySelector('.app');
  const botaoDaBarra = (texto) =>
    [...app.querySelectorAll('.barra-ferramentas button')].find((b) =>
      b.textContent.includes(texto),
    );
  return {
    app,
    abaPreview: app.querySelector('#aba-preview'),
    painel: app.querySelector('#painel-preview'),
    compilar: botaoDaBarra('Compilar'),
    preview: botaoDaBarra('Preview'),
    gerar: app.querySelector('#painel-preview button[type="submit"]'),
    situacao: app.querySelector('.preview-situacao'),
    quadro: () => app.querySelector('.preview-pdf'),
    campo: (nome) => app.querySelector(`#irw-param-${nome}`),
    gaveta: app.querySelector('.gaveta-avisos'),
    situacaoDaGaveta: app.querySelector('.gaveta-situacao'),
    itens: () => [...app.querySelectorAll('.gaveta-item')],
    selecionados: () => [...app.querySelectorAll('.elemento.selecionado')],
    paleta: () => [...app.querySelectorAll('[data-painel="paleta"] button')],
  };
}

export async function testarCard15({ verificar, esperar, dispensarAvisos }) {
  const { documentos } = await import('/index/app/nucleo/documentos.js');
  for (const aberto of documentos.lista()) documentos.fechar(aberto.id);
  const t = tela();
  dispensarAvisos(t.app);
  const abrir = (nome, texto) => documentos.abrir({ nome, texto, origem: { tipo: 'local' } });
  abrir('Sub15.jrxml', SUB);
  const principal = abrir('principal15.jrxml', PRINCIPAL);
  const ferramentas = { verificar, esperar, t, documentos, principal };
  await testarAbaPreview(ferramentas);
  await testarCompilar(ferramentas);
  await testarFalhas(ferramentas);
  await testarValidarNoEditor(ferramentas);
  await testarSalvarDepoisDeCompilar(ferramentas);
  t.app.querySelector('#aba-designer').click();
  if (!t.gaveta.hidden) t.app.querySelector('.status-avisos').click();
  for (const aberto of documentos.lista()) documentos.fechar(aberto.id);
  verificar('card 15: fechado o documento, o iframe do PDF sai da página', !t.quadro());
  dispensarAvisos(t.app);
}

async function testarAbaPreview({ verificar, esperar, t }) {
  t.abaPreview.click();
  verificar(
    'card 15: aba Preview disponível, com o formulário dos parâmetros pedidos (isForPrompting e PK_)',
    t.abaPreview.getAttribute('aria-selected') === 'true' &&
      !t.painel.hidden &&
      Boolean(t.campo('PK_NUNOTA')) &&
      t.campo('P_INICIO')?.type === 'datetime-local' &&
      !t.campo('SUBREPORT_DIR') &&
      t.app.querySelector('.preview-nota').textContent.startsWith('Preview aproximado'),
  );
  verificar(
    'card 15: paleta indisponível com a aba Preview à vista',
    t.paleta().every((b) => b.disabled),
  );
  t.campo('PK_NUNOTA').value = '123';
  t.campo('PK_NUNOTA').dispatchEvent(new Event('input', { bubbles: true }));
  t.campo('P_INICIO').value = '2026-12-01T08:30';
  t.campo('P_INICIO').dispatchEvent(new Event('input', { bubbles: true }));
  const simulacao = simularServidor(
    () =>
      new Response(new TextEncoder().encode(PDF_MINIMO), {
        headers: { 'Content-Type': 'application/pdf', 'X-iReportWeb-Paginas': '2' },
      }),
  );
  try {
    t.gerar.click();
    await esperar(() => t.situacao.textContent.startsWith('PDF'));
  } finally {
    simulacao.restaurar();
  }
  const [pedido] = simulacao.pedidos;
  verificar(
    'card 15: Gerar PDF manda o principal e o subrelatório aberto, com os parâmetros digitados',
    pedido?.url.searchParams.get('acao') === 'preview' &&
      pedido.url.searchParams.get('param.PK_NUNOTA') === '123' &&
      pedido.url.searchParams.get('param.P_INICIO') === '2026-12-01T08:30' &&
      pedido.corpo.startsWith('principal15\n') &&
      pedido.corpo.includes('Sub15\n') &&
      pedido.opcoes.headers['X-iReportWeb'] === '1',
    pedido ? `${pedido.url.search} ${pedido.corpo.slice(0, 40)}` : 'sem pedido',
  );
  verificar(
    'card 15: o PDF aparece no iframe por blob:, sem janela nova',
    t.quadro()?.src.startsWith('blob:') && t.situacao.textContent === 'PDF com 2 página(s).',
    `${t.quadro()?.src} ${t.situacao.textContent}`,
  );
}

async function testarCompilar({ verificar, esperar, t }) {
  t.app.querySelector('#aba-designer').click();
  const simulacao = simularServidor(() =>
    json({
      sucesso: true,
      erros: [
        {
          arquivo: 'principal15',
          expressao: '$F{NOME}.foo()',
          linhaDaExpressao: null,
          colunaDaExpressao: null,
          mensagem: 'The method foo() is undefined for the type String',
        },
        { arquivo: 'Sub15', mensagem: 'erro <b>do sub</b>' },
      ],
    }),
  );
  try {
    t.compilar.click();
    await esperar(() => t.itens().some((item) => item.textContent.includes('foo()')));
  } finally {
    simulacao.restaurar();
  }
  const itens = t
    .itens()
    .filter((item) => item.querySelector('.gaveta-regra').textContent === 'compilar');
  verificar(
    'card 15: Compilar abre a gaveta com os erros do servidor (regra compilar) e o do sub com o nome do arquivo',
    !t.gaveta.hidden &&
      itens.length === 2 &&
      t.situacaoDaGaveta.textContent === 'Servidor: 2 erro(s) ao compilar.' &&
      itens.some((item) => item.textContent.includes('Sub15.jrxml: erro <b>do sub</b>')) &&
      !t.gaveta.querySelector('b'),
    t
      .itens()
      .map((item) => item.textContent)
      .join(' | '),
  );
  itens.find((item) => item.textContent.includes('foo()')).click();
  verificar(
    'card 15: o clique no erro de compilação seleciona o elemento da expressão no designer',
    t.selecionados().length === 1 && t.selecionados()[0].textContent.includes('$F{NOME}.foo()'),
    t
      .selecionados()
      .map((no) => no.textContent)
      .join(','),
  );
  const semErro = simularServidor(() => json({ sucesso: true, erros: [] }));
  try {
    t.compilar.click();
    await esperar(() => t.situacaoDaGaveta.textContent === 'Servidor: compilou sem erro.');
  } finally {
    semErro.restaurar();
  }
  verificar(
    'card 15: compilado sem erro, a gaveta mostra a situação e os erros antigos saem',
    !t.itens().some((item) => item.querySelector('.gaveta-regra').textContent === 'compilar'),
  );
}

async function testarFalhas({ verificar, esperar, t }) {
  t.abaPreview.click();
  const simulacao = simularServidor(() =>
    json(
      { sucesso: false, erro: 'Preview anterior ainda em execução. Aguarde ele terminar.' },
      409,
    ),
  );
  try {
    t.gerar.click();
    await esperar(() => t.situacao.dataset.estado === 'erro');
  } finally {
    simulacao.restaurar();
  }
  verificar(
    'card 15: 409 mostra a mensagem do servidor na aba e libera o botão',
    t.situacao.textContent === 'Preview anterior ainda em execução. Aguarde ele terminar.' &&
      !t.gerar.disabled,
    t.situacao.textContent,
  );
}

async function testarValidarNoEditor({ verificar, esperar, principal }) {
  const { criarEditorDeExpressao } = await import('/index/app/ui/expressao.js');
  const { propriedadePorId } = await import('/index/app/nucleo/propriedades-def.js');
  const { serializarJrxml } = await import('/index/app/nucleo/xml.js');
  let enviado = '';
  const editor = criarEditorDeExpressao({
    editar: () => {},
    compilarNoServidor: async (doc) => {
      enviado = serializarJrxml(doc);
      return [
        {
          expressao: '$F{NOME}.bar()',
          mensagem: 'The method bar() is undefined',
          linhaDaExpressao: 1,
          colunaDaExpressao: 10,
        },
        { expressao: 'outra', mensagem: 'outro erro' },
      ];
    },
  });
  const dialogo = [...document.querySelectorAll('.dialogo-expressao')].at(-1);
  const no = principal.doc.getElementsByTagName('textField')[0];
  const antes = serializarJrxml(principal.doc);
  editor.abrir({
    nos: [no],
    propriedade: propriedadePorId(no, 'textFieldExpression'),
    valor: '$F{NOME}.foo()',
  });
  dialogo.querySelector('#irw-expr-texto').value = '$F{NOME}.bar()';
  dialogo.querySelector('#irw-expr-validar').click();
  const lista = dialogo.querySelector('.expr-servidor');
  await esperar(() => lista.textContent.includes('bar()'));
  verificar(
    'card 14+15: Validar no servidor compila a cópia com a expressão do diálogo, sem gravar no documento',
    enviado.includes('$F{NOME}.bar()') && serializarJrxml(principal.doc) === antes,
  );
  verificar(
    'card 14+15: lista os erros desta expressão com a posição e conta os outros',
    lista.children.length === 2 &&
      lista.children[0].textContent ===
        'Servidor: The method bar() is undefined (linha 1, coluna 10)' &&
      lista.children[1].textContent.startsWith('O documento tem mais 1 erro(s)'),
    lista.textContent,
  );
  dialogo.querySelector('#irw-expr-cancelar').click();
  dialogo.remove();
}

// Integração 15 × 16: compilar sem erro já confere o Salvar no Sankhya (sem outra validar-carga); depois de editar, a
// conferência volta a chamar a validar-carga. O envio relê o relatório no dublê do Sankhya (#142 não existe lá).
async function testarSalvarDepoisDeCompilar({ verificar, esperar, t, documentos }) {
  const avisos = () =>
    [...t.app.querySelectorAll('.aviso-texto')].map((aviso) => aviso.textContent);
  const recusouNoSankhya = () => avisos().some((aviso) => aviso.includes('#142 não aparece'));
  const salvar = t.app.querySelector('button[aria-keyshortcuts="Control+S"]');
  const documento = documentos.abrir({
    nome: 'sk15.jrxml',
    texto: `<jasperReport xmlns="${NS}" name="sk15" language="java" ${PAGINA}><detail><band height="20"/></detail></jasperReport>`,
    origem: { tipo: 'sankhya', nurfe: 142, sequencia: 1, dhalter: null, base64: '' },
  });
  const simulacao = simularServidor(({ url }) =>
    json(
      url.searchParams.get('acao') === 'validar-carga'
        ? { sucesso: true, valido: true }
        : { sucesso: true, erros: [] },
    ),
  );
  const acoes = () => simulacao.pedidos.map(({ url }) => url.searchParams.get('acao'));
  try {
    t.compilar.click();
    await esperar(() => t.situacaoDaGaveta.textContent === 'Servidor: compilou sem erro.');
    t.app.querySelector('.avisos').replaceChildren();
    salvar.click();
    await esperar(recusouNoSankhya);
    verificar(
      'integração 15×16: depois de compilar sem erro, Salvar no Sankhya segue para o envio sem outra validar-carga',
      acoes().join(',') === 'compilar',
      acoes().join(','),
    );
    documentos.editar(documento.id, (doc) => doc.documentElement.setAttribute('name', 'sk15b'));
    t.app.querySelector('.avisos').replaceChildren();
    salvar.click();
    await esperar(recusouNoSankhya);
    verificar(
      'integração 15×16: com edição depois do compilar, Salvar no Sankhya volta a chamar a validar-carga',
      acoes().join(',') === 'compilar,validar-carga',
      acoes().join(','),
    );
  } finally {
    simulacao.restaurar();
    t.app.querySelector('.avisos').replaceChildren();
    documentos.fechar(documento.id);
  }
}
