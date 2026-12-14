// Card 17 na interface real (chamado por navegador.mjs): editor da query com os dublês do servidor-dev (dicionário e
// metadados-query), inserção de parâmetros e nomes do dicionário, $P!{} que pede valor, diferença dos campos com a
// confirmação de campo em uso, um passo de desfazer, falhas do servidor (401, SQL Server, sem rede), linguagem que não
// é SQL, subDataset do contexto e XSS. O relatório com os campos lidos vai para `baixados` (sonda no navegador.test).

const NS = 'http://jasperreports.sourceforge.net/jasperreports';
const PAGINA = `pageWidth="595" pageHeight="842" columnWidth="555" leftMargin="20" rightMargin="20" topMargin="20" bottomMargin="20"`;

const RELATORIO = `<?xml version="1.0" encoding="UTF-8"?>
<jasperReport xmlns="${NS}" name="query17" language="java" ${PAGINA}>
	<subDataset name="DS">
		<queryString><![CDATA[SELECT 1 AS UM FROM DUAL]]></queryString>
		<field name="UM" class="java.math.BigDecimal"/>
	</subDataset>
	<parameter name="P_CODPARC" class="java.math.BigDecimal"/>
	<parameter name="ORDEM" class="java.lang.String"/>
	<queryString>
		<![CDATA[SELECT NUNOTA, DTNEG FROM TGFCAB]]>
	</queryString>
	<field name="nunota" class="java.lang.String"/>
	<field name="DTNEG" class="java.math.BigDecimal"/>
	<field name="TIPMOV" class="java.math.BigDecimal"/>
	<field name="NUMERO_NOTA" class="java.math.BigDecimal"/>
	<field name="SOBRA" class="java.lang.String"/>
	<detail>
		<band height="20">
			<textField>
				<reportElement x="100" y="0" width="100" height="20"/>
				<textFieldExpression class="java.lang.String"><![CDATA["" + $F{TIPMOV}]]></textFieldExpression>
			</textField>
			<textField>
				<reportElement x="0" y="0" width="100" height="20"/>
				<textFieldExpression class="java.math.BigDecimal"><![CDATA[$F{NUMERO_NOTA}]]></textFieldExpression>
			</textField>
		</band>
	</detail>
</jasperReport>
`;

const EM_HQL = `<jasperReport xmlns="${NS}" name="hql" ${PAGINA}><queryString language="hql"><![CDATA[from Nota]]></queryString><detail><band height="20"/></detail></jasperReport>`;

const QUERY_FINAL =
  "SELECT ']]>' AS FIM, NUNOTA, DTNEG, CODPARC, TIPMOV, VLRNOTA FROM TGFCAB WHERE CODPARC = $P{P_CODPARC} ORDER BY $P!{ORDEM}";

function tela() {
  const dialogo = document.querySelector('dialog.dialogo-query');
  const porId = (id) => document.getElementById(`irw-query-${id}`);
  return {
    dialogo,
    botao: [...document.querySelectorAll('.barra-ferramentas button')].find(
      (botao) => botao.textContent === 'Query',
    ),
    contexto: dialogo.querySelector('.query-contexto'),
    query: porId('texto'),
    ler: porId('ler'),
    situacao: porId('situacao'),
    avisos: porId('avisos'),
    diferenca: porId('diferenca'),
    parametros: porId('parametros'),
    filtroDeTabela: porId('filtro-tabela'),
    tabelas: porId('tabelas'),
    filtroDeColuna: porId('filtro-coluna'),
    colunas: porId('colunas'),
    dicionario: dialogo.querySelector('.query-insercao .query-situacao'),
    erro: dialogo.querySelector('.query-erro'),
    aplicar: porId('aplicar'),
    valores: () => [...dialogo.querySelectorAll('.query-valor input')],
    textos: (lista) => [...lista.options].map((opcao) => opcao.textContent),
    caixa: (texto) =>
      [...dialogo.querySelectorAll('.query-item')]
        .find((rotulo) => rotulo.textContent.includes(texto))
        ?.querySelector('input'),
    itens: () => [...dialogo.querySelectorAll('.query-item')].map((rotulo) => rotulo.textContent),
  };
}

function digitar(campo, valor) {
  campo.value = valor;
  campo.dispatchEvent(new Event('input', { bubbles: true }));
}

function marcar(caixa, valor) {
  caixa.checked = valor;
  caixa.dispatchEvent(new Event('change', { bubbles: true }));
}

// Troca o fetch das ações do index.jsp; o resto (esperas, amostras) passa pelo original.
function simularServidor(responder) {
  const original = window.fetch;
  window.fetch = (url, opcoes) =>
    String(url).includes('/index/index.jsp')
      ? responder(new URL(url), opcoes)
      : original(url, opcoes);
  return () => (window.fetch = original);
}

const json = (corpo, status = 200) => new Response(JSON.stringify(corpo), { status });

export async function testarCard17({
  verificar,
  esperar,
  tecla,
  dispensarAvisos,
  telaDoInspector,
  baixados,
}) {
  const { documentos } = await import('/index/app/nucleo/documentos.js');
  const { serializarJrxml, analisarJrxml } = await import('/index/app/nucleo/xml.js');
  for (const aberto of documentos.lista()) documentos.fechar(aberto.id);
  const t = tela();
  verificar('card 17: botão Query desabilitado sem documento', t.botao?.disabled === true);
  const documento = documentos.abrir({
    nome: 'query17.jrxml',
    texto: RELATORIO,
    origem: { tipo: 'local' },
  });
  dispensarAvisos(document.querySelector('.app'));
  const ferramentas = {
    verificar,
    esperar,
    tecla,
    t,
    documento,
    documentos,
    serializarJrxml,
    analisarJrxml,
  };
  await testarAberturaEInsercao(ferramentas);
  await testarLeituraEAplicacao(ferramentas, baixados);
  await testarCampoEmUso(ferramentas);
  await testarLeituraInvalidada(ferramentas);
  await testarRespostaVelhaDoDicionario(ferramentas);
  await testarFalhasDoServidor(ferramentas);
  await testarXss(ferramentas);
  await testarContextoELinguagem({ ...ferramentas, telaDoInspector });
  for (const aberto of documentos.lista()) documentos.fechar(aberto.id);
  dispensarAvisos(document.querySelector('.app'));
}

async function abrirDialogo({ t, esperar }) {
  t.botao.click();
  await esperar(() => t.dialogo.open && t.dicionario.textContent !== 'Buscando no dicionário…');
}

function cancelar(t) {
  t.dialogo.dispatchEvent(new Event('cancel', { cancelable: true }));
}

async function testarAberturaEInsercao({ verificar, esperar, tecla, t }) {
  await abrirDialogo({ t, esperar });
  verificar(
    'card 17: Query abre o diálogo com a query do principal (sem a formatação do arquivo), o language e os parâmetros',
    !t.botao.disabled &&
      t.contexto.textContent === 'Dataset principal · linguagem SQL' &&
      t.query.value === 'SELECT NUNOTA, DTNEG FROM TGFCAB' &&
      t.textos(t.parametros).join('|') === 'P_CODPARC · BigDecimal|ORDEM · String' &&
      document.activeElement === t.query &&
      t.avisos.hidden,
    `${t.contexto.textContent} · ${JSON.stringify(t.query.value)} · ${t.textos(t.parametros)}`,
  );
  verificar(
    'card 17: o dicionário lista as tabelas do servidor ao abrir',
    t.textos(t.tabelas).join('|') ===
      'TGFCAB · Cabeçalho da Nota|TGFITE · Itens da Nota|TGFPAR · Parceiros|TGFPRO · Produtos' &&
      t.dicionario.textContent === '4 tabelas.',
    `${t.textos(t.tabelas)} · ${t.dicionario.textContent}`,
  );
  digitar(t.filtroDeTabela, 'tgfp');
  await esperar(() => t.tabelas.options.length === 2);
  const filtradas = t.textos(t.tabelas).map((texto) => texto.split(' ')[0]);
  digitar(t.filtroDeTabela, 'TGFC');
  await esperar(() => t.tabelas.options.length === 1);
  t.tabelas.selectedIndex = 0;
  t.tabelas.dispatchEvent(new Event('change', { bubbles: true }));
  await esperar(() => t.colunas.options.length === 5);
  const todas = t.colunas.options.length;
  digitar(t.filtroDeColuna, 'vlr');
  await esperar(() => t.colunas.options.length === 1);
  verificar(
    'card 17: busca por prefixo (em maiúsculas) nas tabelas e nas colunas da tabela escolhida',
    filtradas.join('|') === 'TGFPAR|TGFPRO' &&
      todas === 5 &&
      t.textos(t.colunas)[0] === 'VLRNOTA · Vlr. Nota' &&
      t.dicionario.textContent === 'TGFCAB: 1 coluna.',
    `${filtradas} · ${todas} · ${t.textos(t.colunas)} · ${t.dicionario.textContent}`,
  );
  // Cursor depois de "DTNEG": Enter na coluna e no parâmetro inserem no cursor.
  const posicao = t.query.value.indexOf(' FROM');
  t.query.setSelectionRange(posicao, posicao);
  digitarNoCursor(t.query, ', ');
  t.colunas.selectedIndex = 0;
  tecla(t.colunas, 'Enter');
  t.query.setSelectionRange(t.query.value.length, t.query.value.length);
  digitarNoCursor(t.query, ' WHERE CODPARC = ');
  t.parametros.selectedIndex = 0;
  t.parametros.options[0].dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
  verificar(
    'card 17: Enter na coluna e duplo clique no parâmetro inserem no cursor ($P{} do parâmetro)',
    t.query.value === 'SELECT NUNOTA, DTNEG, VLRNOTA FROM TGFCAB WHERE CODPARC = $P{P_CODPARC}' &&
      document.activeElement === t.query,
    t.query.value,
  );
  digitar(t.query, `${t.query.value} AND $P{NAO} = 1 AND $X{IN, CODTIPOPER, TOPS}`);
  verificar(
    'card 17: parâmetro não declarado ($P{} e $X{}) é avisado enquanto se digita',
    !t.avisos.hidden &&
      [...t.avisos.children].map((li) => li.textContent.split(':')[0]).join('|') === 'NAO|TOPS',
    t.avisos.textContent,
  );
  // Foco preso: Tab no último controle volta ao primeiro.
  t.aplicar.focus();
  tecla(t.aplicar, 'Tab');
  const voltou = document.activeElement === t.query;
  cancelar(t);
  verificar(
    'card 17: Tab preso no diálogo e Esc descarta a edição',
    voltou && !t.dialogo.open,
    document.activeElement?.outerHTML.slice(0, 80),
  );
}

function digitarNoCursor(campo, texto) {
  campo.setRangeText(texto, campo.selectionStart, campo.selectionEnd, 'end');
  campo.dispatchEvent(new Event('input', { bubbles: true }));
}

const nomesDosCampos = (doc, pai = doc.documentElement) =>
  [...pai.childNodes]
    .filter((no) => no.localName === 'field')
    .map((no) => `${no.getAttribute('name')}:${no.getAttribute('class').split('.').at(-1)}`)
    .join(' ');

async function lerCampos({ t, esperar }) {
  t.ler.click();
  await esperar(() => !t.ler.disabled);
}

async function testarLeituraEAplicacao(ferramentas, baixados) {
  const { verificar, esperar, tecla, t, documento, documentos, serializarJrxml, analisarJrxml } =
    ferramentas;
  const antes = serializarJrxml(documento.doc, '\n');
  await abrirDialogo(ferramentas);
  digitar(t.query, QUERY_FINAL);
  await lerCampos(ferramentas);
  const [valor] = t.valores();
  verificar(
    'card 17: $P!{} sem valor padrão pede o texto ao usuário, com o foco no campo',
    t.valores().length === 1 &&
      document.activeElement === valor &&
      t.situacao.textContent.includes('$P!{ORDEM}') &&
      t.diferenca.hidden,
    t.situacao.textContent,
  );
  valor.value = 'NUNOTA';
  // Enter no valor lê de novo (item 7 da revisão).
  tecla(valor, 'Enter');
  await esperar(() => !t.ler.disabled);
  verificar(
    'card 17: Ler campos mostra novos, só a class que o JR não lê (desmarcada se em uso) e fora da query, com os usos',
    t.itens().join('|') ===
      'CODPARC · BigDecimal|VLRNOTA · Double|' +
        'DTNEG: BigDecimal → Timestamp (sem uso)|TIPMOV: BigDecimal → String (1 uso)|' +
        'Excluir NUMERO_NOTA (não aparece nas colunas da query · 1 uso)|' +
        'Excluir SOBRA (não aparece nas colunas da query · sem uso)' &&
      t.caixa('CODPARC').checked &&
      t.caixa('DTNEG').checked &&
      !t.caixa('TIPMOV').checked &&
      !t.caixa('NUMERO_NOTA').checked &&
      !t.caixa('SOBRA').checked &&
      t.situacao.textContent === '5 colunas lidas: marque o que aplicar.',
    `${t.itens().join(' | ')} · ${t.situacao.textContent}`,
  );
  const grupoDoDicionario = t.dialogo.querySelector('.query-dicionario');
  verificar(
    'card 17: diferença é região rotulada, dicionário e valores são grupos rotulados',
    t.diferenca.getAttribute('role') === 'region' &&
      t.diferenca.getAttribute('aria-label') === 'Diferença entre campos e colunas' &&
      grupoDoDicionario.getAttribute('role') === 'group' &&
      document.getElementById(grupoDoDicionario.getAttribute('aria-labelledby'))?.textContent ===
        'Dicionário' &&
      t.dialogo.querySelector('.query-valores').getAttribute('role') === 'group' &&
      t.dialogo.querySelector('.query-insercao').getAttribute('aria-label') === 'Inserir na query',
  );
  digitar(t.query, `${QUERY_FINAL} `);
  const limpou = t.diferenca.hidden && t.situacao.textContent.startsWith('A query mudou');
  digitar(t.query, QUERY_FINAL);
  await lerCampos(ferramentas);
  verificar(
    'card 17: mudar a query descarta a leitura; a nova leitura usa o valor já digitado',
    limpou && t.valores().length === 1 && !t.diferenca.hidden,
    t.situacao.textContent,
  );
  // As colunas do dublê são fixas: desmarca um novo e exclui o campo sem uso.
  marcar(t.caixa('VLRNOTA'), false);
  marcar(t.caixa('SOBRA'), true);
  t.aplicar.click();
  const xml = serializarJrxml(documento.doc, '\n');
  verificar(
    'card 17: Aplicar grava a query (CDATA com ]]> dividido) e os campos escolhidos, sem pedir confirmação de campo sem uso',
    !t.dialogo.open &&
      nomesDosCampos(documento.doc) ===
        'nunota:String DTNEG:Timestamp TIPMOV:BigDecimal NUMERO_NOTA:BigDecimal CODPARC:BigDecimal' &&
      xml.includes("<![CDATA[SELECT ']]]]><![CDATA[>' AS FIM") &&
      xml.includes('ORDER BY $P!{ORDEM}]]>\n\t</queryString>') &&
      analisarJrxml(xml)
        .documentElement.getElementsByTagNameNS(NS, 'queryString')[1]
        .textContent.includes(QUERY_FINAL),
    `${nomesDosCampos(documento.doc)} · ${xml.slice(xml.indexOf('<queryString>'), xml.indexOf('</queryString>') + 15)}`,
  );
  baixados.push({ nome: 'card17-ler-campos.jrxml', texto: xml });
  documentos.desfazer(documento.id);
  verificar(
    'card 17: um desfazer volta a query e os campos',
    serializarJrxml(documento.doc, '\n') === antes,
  );
  documentos.refazer(documento.id);
}

async function testarCampoEmUso(ferramentas) {
  const { verificar, tecla, t, documento } = ferramentas;
  await abrirDialogo(ferramentas);
  await lerCampos(ferramentas);
  t.valores()[0].value = 'NUNOTA';
  await lerCampos(ferramentas);
  const soOEmUso = t.itens().join('|');
  marcar(t.caixa('NUMERO_NOTA'), true);
  marcar(t.caixa('TIPMOV'), true);
  t.aplicar.click();
  const pediu =
    t.dialogo.open &&
    t.erro.textContent.startsWith(
      'Em uso: NUMERO_NOTA (excluir, 1 uso), TIPMOV (trocar a class, 1 uso).',
    ) &&
    t.aplicar.textContent === 'Confirmar e aplicar';
  marcar(t.caixa('VLRNOTA'), false);
  const desfezPedido = t.aplicar.textContent === 'Aplicar' && t.erro.textContent === '';
  t.aplicar.click();
  tecla(t.dialogo, 'Enter', { ctrlKey: true });
  verificar(
    'card 17: campo em uso só é excluído ou muda de class com a confirmação (mudar a escolha pede de novo; Ctrl+Enter confirma)',
    soOEmUso ===
      'VLRNOTA · Double|TIPMOV: BigDecimal → String (1 uso)|Excluir NUMERO_NOTA (não aparece nas colunas da query · 1 uso)' &&
      pediu &&
      desfezPedido &&
      !t.dialogo.open &&
      nomesDosCampos(documento.doc) ===
        'nunota:String DTNEG:Timestamp TIPMOV:String CODPARC:BigDecimal',
    `${soOEmUso} · ${t.erro.textContent} · ${nomesDosCampos(documento.doc)}`,
  );
}

async function testarFalhasDoServidor(ferramentas) {
  const { verificar, t, documento } = ferramentas;
  const respostas = {
    401: () =>
      json(
        { sucesso: false, erro: 'Sessão do Sankhya expirada ou ausente: faça login de novo.' },
        401,
      ),
    sqlserver: () =>
      json({
        sucesso: false,
        erro: 'No SQL Server a leitura dos campos pela query está desligada até ser validada nesse banco. Crie os campos à mão.',
      }),
    rede: () => Promise.reject(new TypeError('Failed to fetch')),
  };
  const mensagens = {};
  for (const [caso, responder] of Object.entries(respostas)) {
    const restaurar = simularServidor(responder);
    try {
      await abrirDialogo(ferramentas);
      await lerCampos(ferramentas);
      mensagens[caso] = [
        t.situacao.textContent,
        t.dicionario.textContent,
        t.tabelas.options.length,
      ];
      if (caso === 'rede') digitar(t.query, 'SELECT NUNOTA FROM TGFCAB');
      if (caso === 'rede') t.aplicar.click();
      else cancelar(t);
    } finally {
      restaurar();
    }
  }
  verificar(
    'card 17: 401, SQL Server e sem servidor dão mensagem clara (criar à mão) e o editor continua gravando a query',
    mensagens[401][0] ===
      'Não foi possível ler os campos: Sessão do Sankhya expirada ou ausente: faça login de novo. Crie os campos à mão pelo inspector.' &&
      mensagens.sqlserver[0] ===
        'Não foi possível ler os campos: No SQL Server a leitura dos campos pela query está desligada até ser validada nesse banco. Crie os campos à mão.' &&
      mensagens.rede[0] ===
        'Não foi possível ler os campos: servidor indisponível. Crie os campos à mão pelo inspector.' &&
      mensagens.rede[1].startsWith('Dicionário indisponível: servidor indisponível.') &&
      mensagens.rede[2] === 0 &&
      !t.dialogo.open &&
      documento.doc.getElementsByTagNameNS(NS, 'queryString')[1].textContent.trim() ===
        'SELECT NUNOTA FROM TGFCAB',
    JSON.stringify(mensagens),
  );
}

// Item 6 da revisão: editar a query com o pedido de valor na tela ou com a leitura em andamento atualiza a situação e
// descarta a resposta que chega depois.
async function testarLeituraInvalidada(ferramentas) {
  const { verificar, esperar, t } = ferramentas;
  await abrirDialogo(ferramentas);
  await lerCampos(ferramentas);
  const pedia = t.situacao.textContent.includes('$P!{ORDEM}');
  digitar(t.query, `${t.query.value} `);
  const depoisDoPedido = t.situacao.textContent;
  let liberar;
  const restaurar = simularServidor((url) =>
    url.searchParams.get('acao') === 'metadados-query'
      ? new Promise(
          (resolver) =>
            (liberar = () =>
              resolver(
                json({ sucesso: true, campos: [{ nome: 'X', classe: 'java.lang.String' }] }),
              )),
        )
      : json({ sucesso: true, tabelas: [], truncado: false }),
  );
  try {
    t.valores()[0].value = 'NUNOTA';
    t.ler.click();
    const emAndamento = t.situacao.textContent === 'Lendo os campos no servidor…' && t.ler.disabled;
    digitar(t.query, `${t.query.value} `);
    const depoisDaEdicao = [t.situacao.textContent, t.ler.disabled];
    liberar();
    await esperar(() => false, 100);
    verificar(
      'card 17: editar invalida a leitura (pedido de valor ou em andamento): situação nova, botão livre, resposta velha descartada',
      pedia &&
        depoisDoPedido === 'A query mudou depois da leitura: leia os campos de novo.' &&
        emAndamento &&
        depoisDaEdicao[0] === 'A query mudou depois da leitura: leia os campos de novo.' &&
        depoisDaEdicao[1] === false &&
        t.diferenca.hidden &&
        t.situacao.textContent === 'A query mudou depois da leitura: leia os campos de novo.',
      `${depoisDoPedido} · ${depoisDaEdicao} · ${t.situacao.textContent}`,
    );
  } finally {
    restaurar();
  }
  cancelar(t);
}

// Item 8 da revisão: um contador só para as buscas do dicionário; a resposta velha de colunas não preenche a lista
// depois de uma busca de tabelas mais nova.
async function testarRespostaVelhaDoDicionario(ferramentas) {
  const { verificar, esperar, tecla, t } = ferramentas;
  await abrirDialogo(ferramentas);
  const original = window.fetch;
  let liberarColunas;
  const restaurar = simularServidor((url, opcoes) => {
    if (url.searchParams.has('tabela')) {
      return new Promise((resolver) => (liberarColunas = () => resolver(original(url, opcoes))));
    }
    return original(url, opcoes);
  });
  try {
    t.tabelas.selectedIndex = 0;
    t.tabelas.dispatchEvent(new Event('change', { bubbles: true }));
    await esperar(() => Boolean(liberarColunas));
    digitar(t.filtroDeTabela, 'TGFP');
    tecla(t.filtroDeTabela, 'Enter');
    await esperar(() => t.tabelas.options.length === 2);
    liberarColunas();
    await esperar(() => t.colunas.options.length > 0, 300);
    verificar(
      'card 17: resposta velha de colunas é descartada depois de nova busca de tabelas',
      t.tabelas.options.length === 2 &&
        t.colunas.options.length === 0 &&
        t.dicionario.textContent === '2 tabelas.',
      `${t.textos(t.tabelas)} · ${t.textos(t.colunas)} · ${t.dicionario.textContent}`,
    );
  } finally {
    restaurar();
  }
  cancelar(t);
}

async function testarXss(ferramentas) {
  const { verificar, t } = ferramentas;
  const carga = '<img src=x onerror="window.__xssQuery=1">';
  const restaurar = simularServidor((url) =>
    url.searchParams.get('acao') === 'dicionario'
      ? json({
          sucesso: true,
          tabelas: [{ nome: carga, descricao: '<b>negrito</b>' }],
          truncado: false,
        })
      : json({ sucesso: true, campos: [{ nome: carga, classe: 'java.lang.String', tipo: 'X' }] }),
  );
  try {
    await abrirDialogo(ferramentas);
    await lerCampos(ferramentas);
    verificar(
      'card 17: nome e descrição do dicionário e coluna da query com HTML ficam texto',
      t.textos(t.tabelas)[0] === `${carga} · <b>negrito</b>` &&
        t.dialogo.querySelector('.query-ignorada')?.textContent.startsWith(carga) &&
        !t.dialogo.querySelector('img, b') &&
        window.__xssQuery === undefined,
      t.dialogo.querySelector('.query-diferenca').textContent,
    );
    cancelar(t);
  } finally {
    restaurar();
  }
}

async function testarContextoELinguagem({ verificar, esperar, t, documentos, telaDoInspector }) {
  const inspector = telaDoInspector();
  inspector.clicar(inspector.item('subDatasets'));
  inspector.clicar(inspector.item('DS'));
  await abrirDialogo({ t, esperar });
  const noSub = [t.contexto.textContent, t.query.value, t.textos(t.parametros).length];
  cancelar(t);
  documentos.abrir({ nome: 'hql.jrxml', texto: EM_HQL, origem: { tipo: 'local' } });
  await abrirDialogo({ t, esperar });
  verificar(
    'card 17: subDataset selecionado abre a query dele; query que não é SQL desabilita Ler campos com o motivo',
    noSub.join('|') === 'subDataset DS · linguagem SQL|SELECT 1 AS UM FROM DUAL|0' &&
      t.contexto.textContent === 'Dataset principal · linguagem hql' &&
      t.ler.disabled &&
      t.situacao.textContent.startsWith('Ler campos só lê query SQL; esta é hql.'),
    `${noSub} · ${t.situacao.textContent}`,
  );
  cancelar(t);
}
