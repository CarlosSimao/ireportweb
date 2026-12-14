// Testes que só valem no navegador: round-trip das amostras com o DOMParser/XMLSerializer do Chrome (o card 1 provou
// no @xmldom/xmldom) e XSS armazenado na interface real. O resultado vai para <pre id="resultado-dos-testes"> em JSON.
// As amostras chegam pela query (?amostras=a.jrxml,b.jrxml), lidas da pasta pelo navegador.test.mjs.

import {
  analisarJrxml,
  decodificarJrxml,
  finalDeLinhaDe,
  serializarJrxml,
} from '/index/app/nucleo/xml.js';
import {
  conversoesParaJr400,
  verificarCompatibilidade,
} from '/index/app/nucleo/compatibilidade.js';
import { diferencasCanonicas } from '/testes/comparar-xml.mjs';
import { testarCard11 } from '/testes/navegador-card11.mjs';
import { testarCard17 } from '/testes/navegador-card17.mjs';
import { testarCard16 } from '/testes/navegador-card16.mjs';
import { testarCard15 } from '/testes/navegador-card15.mjs';
import { testarCard18 } from '/testes/navegador-card18.mjs';
import { testarCard19 } from '/testes/navegador-card19.mjs';

// Mesma lista do xml.test.mjs: a etiqueta_produto (um atributo por linha) e referencias.jrxml ficam só com a equivalência.
const SEM_IDENTIDADE_TEXTUAL = ['etiqueta_produto.jrxml', 'referencias.jrxml'];
const DOCTYPE_DA_ETIQUETA =
  '<!DOCTYPE jasperReport PUBLIC "//JasperReports//DTD Report Design//EN" "http://jasperreports.sourceforge.net/dtds/jasperreport.dtd">';
const NS = 'http://jasperreports.sourceforge.net/jasperreports';
// O nome do campo (alert(2)) saiu do painel com o card 10 (o painel simples do card 2 listava as definições da raiz);
// volta a aparecer com o inspector (card 9). Ele continua no xss.jrxml para o teste de que nada executa.
const PAYLOADS_DO_XSS = [
  '<script>alert(3)</script>',
  '<img src=x onerror="alert(4)">',
  '<img src=x onerror=alert(1)>',
];

const resultados = [];
// Arquivos baixados pela interface ({nome, texto}), publicados para o navegador.test.mjs passar na sonda (card 11).
const baixados = [];
// Progresso publicado a cada verificação: se o orçamento de tempo virtual do Chrome acabar antes do fim, o
// navegador.test.mjs ainda diz onde a suíte parou e o que já tinha falhado (card 18).
const progresso = document.createElement('pre');
progresso.id = 'progresso-dos-testes';
progresso.hidden = true;
document.body.append(progresso);
function verificar(nome, condicao, detalhe = '') {
  resultados.push({ nome, ok: Boolean(condicao), detalhe: condicao ? '' : String(detalhe) });
  progresso.textContent = JSON.stringify({
    total: resultados.length,
    ultima: nome,
    falhas: resultados.filter(({ ok }) => !ok).map(({ nome: falhou }) => falhou),
  });
}

async function textoDaAmostra(nome) {
  const resposta = await fetch(`/testes/amostras/${nome}`);
  return decodificarJrxml(await resposta.arrayBuffer());
}

function idaEVolta(texto) {
  const doc = analisarJrxml(texto);
  const saida = serializarJrxml(doc, finalDeLinhaDe(texto));
  return { doc, saida, reaberto: analisarJrxml(saida) };
}

async function testarAmostras(nomes) {
  for (const nome of nomes) {
    const texto = await textoDaAmostra(nome);
    const { doc, saida, reaberto } = idaEVolta(texto);
    const diferencas = diferencasCanonicas(doc, reaberto);
    verificar(`equivalência canônica: ${nome}`, diferencas.length === 0, diferencas.join('; '));
    // Card 3: as regras leem atributos e namespaces pelo DOM do Chrome (xmlns e xsi não contam como atributo).
    const erros = verificarCompatibilidade(doc).filter((o) => o.severidade === 'erro');
    verificar(
      `sem conversão nem erro de compatibilidade: ${nome}`,
      !conversoesParaJr400(doc).length && !erros.length,
      erros.map((o) => o.mensagem).join('; '),
    );
    if (SEM_IDENTIDADE_TEXTUAL.includes(nome)) continue;
    verificar(`identidade textual: ${nome}`, saida === texto, primeiraDiferenca(saida, texto));
  }
}

function primeiraDiferenca(a, b) {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return `posição ${i}: ${JSON.stringify(a.slice(i - 40, i + 40))} × ${JSON.stringify(b.slice(i - 40, i + 40))}`;
}

async function testarCasosDeBorda() {
  const cdataVazio = `<jasperReport xmlns="${NS}" name="r"><title><band height="1"><staticText><reportElement x="0" y="0" width="1" height="1"/><text><![CDATA[]]></text></staticText></band></title></jasperReport>`;
  verificar(
    'CDATA vazio é mantido',
    idaEVolta(cdataVazio).saida.includes('<text><![CDATA[]]></text>'),
  );

  for (const final of ['\n', '\r\n']) {
    const texto = await textoDaAmostra('referencias.jrxml');
    const saida = serializarJrxml(analisarJrxml(texto), final);
    verificar(
      `\\n, \\t e \\r em atributo saem como referência (final ${JSON.stringify(final)})`,
      saida.includes('Linha 1&#10;Linha 2&#9;tab&#13;fim&#10;callouts'),
      saida.slice(0, 600),
    );
    verificar(
      `&#13; em texto volta como &#13; (final ${JSON.stringify(final)})`,
      saida.includes('Antes&#13;'),
    );
    verificar(
      `nenhum \\r cru fora das quebras (final ${JSON.stringify(final)})`,
      !saida.replaceAll(final, '\n').includes('\r'),
    );
    const reaberto = analisarJrxml(saida);
    const callouts = Array.from(reaberto.documentElement.childNodes).find(
      (no) => no.nodeType === 1 && no.getAttribute('name') === 'ireport.callouts',
    );
    verificar(
      `valor do atributo com referências sobrevive (final ${JSON.stringify(final)})`,
      callouts.getAttribute('value') ===
        '##Thu Dec 11 23:00:00 BRT 2026\ncallouts.1.text=Linha 1\nLinha 2\ttab\rfim\ncallouts.1.bounds=10,10,150,50',
      JSON.stringify(callouts.getAttribute('value')),
    );
  }

  const { saida, reaberto } = idaEVolta(await textoDaAmostra('etiqueta_produto.jrxml'));
  verificar(
    'DOCTYPE da etiqueta é gravado igual',
    saida.split('\n')[2] === DOCTYPE_DA_ETIQUETA,
    saida.split('\n')[2],
  );
  verificar(
    'publicId do DOCTYPE',
    reaberto.doctype?.publicId === '//JasperReports//DTD Report Design//EN',
    reaberto.doctype?.publicId,
  );
  verificar(
    'systemId do DOCTYPE',
    reaberto.doctype?.systemId === 'http://jasperreports.sourceforge.net/dtds/jasperreport.dtd',
    reaberto.doctype?.systemId,
  );
  verificar(
    'documento com DTD continua sem namespace',
    reaberto.documentElement.namespaceURI === null,
  );
}

// Abre xss.jrxml na interface real, seleciona tudo e confere que o payload aparece como texto e nada executa.
async function testarXss() {
  const chamadas = [];
  window.alert = (valor) => chamadas.push(valor);
  await import('/index/app/principal.js');
  const { documentos } = await import('/index/app/nucleo/documentos.js');
  documentos.abrir({
    nome: 'xss.jrxml',
    texto: await textoDaAmostra('xss.jrxml'),
    origem: { tipo: 'local' },
  });
  const app = document.querySelector('.app');
  const painel = document.querySelector('[data-painel="propriedades"] .painel-corpo');
  const textosVistos = [];
  for (const alvo of [...app.querySelectorAll('.elemento, .banda'), app.querySelector('.folha')]) {
    clicar(alvo);
    await new Promise((resolver) => setTimeout(resolver, 0));
    const valores = [...painel.querySelectorAll('input, textarea')].map((campo) => campo.value);
    textosVistos.push(painel.textContent, ...valores);
  }
  await new Promise((resolver) => setTimeout(resolver, 300));
  const canvas = app.querySelector('.canvas-rolagem').textContent;
  const tudo = canvas + textosVistos.join('\n');
  verificar('XSS: nenhum alert executado', chamadas.length === 0, JSON.stringify(chamadas));
  verificar(
    'XSS: nenhum script, img ou iframe criado na interface',
    !app.querySelector('script, img, iframe, object, embed'),
  );
  verificar(
    'XSS: nenhum atributo on* na interface',
    ![...app.querySelectorAll('*')].some((no) =>
      [...no.attributes].some((atributo) => /^on/i.test(atributo.name)),
    ),
  );
  for (const payload of PAYLOADS_DO_XSS)
    verificar(`XSS: exibido como texto: ${payload}`, tudo.includes(payload));
  verificar(
    'XSS: textField mostra a expressão como texto',
    canvas.includes('"</textFieldExpression><script>alert(5)</script>"'),
  );
}

// Pointer Events sintéticos: o canvas seleciona no pointerdown/pointerup (o ponteiro não fica ativo, então o gesto
// segue pelos ouvintes da window, sem setPointerCapture).
function ponteiro(alvo, tipo, { x, y }, opcoes = {}) {
  alvo.dispatchEvent(
    new PointerEvent(tipo, {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      isPrimary: true,
      button: 0,
      buttons: tipo === 'pointerup' ? 0 : 1,
      clientX: x,
      clientY: y,
      ...opcoes,
    }),
  );
}

function centro(no) {
  const caixa = no.getBoundingClientRect();
  return { x: caixa.left + caixa.width / 2, y: caixa.top + caixa.height / 2 };
}

function clicar(alvo, opcoes = {}) {
  const ponto = centro(alvo);
  ponteiro(alvo, 'pointerdown', ponto, opcoes);
  ponteiro(alvo, 'pointerup', ponto, opcoes);
}

// Arrasta de "de" por (dx, dy) pixels de tela, em dois passos; soltar: false deixa o gesto aberto. Movimento e
// soltura vão para a window, como chegariam com a captura do ponteiro: o alvo (uma alça) é redesenhado no meio.
// noMovimento: modificadores só depois do pointerdown (Alt no pointerdown é Alt+clique, que pega o frame).
function arrastar(alvo, de, dx, dy, opcoes = {}, { soltar = true, noMovimento = {} } = {}) {
  const movimento = { ...opcoes, ...noMovimento };
  ponteiro(alvo, 'pointerdown', de, opcoes);
  ponteiro(window, 'pointermove', { x: de.x + dx / 2, y: de.y + dy / 2 }, movimento);
  ponteiro(window, 'pointermove', { x: de.x + dx, y: de.y + dy }, movimento);
  if (soltar) ponteiro(window, 'pointerup', { x: de.x + dx, y: de.y + dy }, movimento);
}

function tecla(alvo, key, opcoes = {}) {
  const evento = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...opcoes });
  alvo.dispatchEvent(evento);
  return evento.defaultPrevented;
}

function sobrepoe(a, b) {
  return a.top < b.bottom && b.top < a.bottom && a.left < b.right && b.left < a.right;
}

// Bandas seguidas mais baixas que o rótulo, uma de altura 0, e um textField com fonte, cor e expressão em 2 linhas.
const BANDAS_BAIXAS = `<jasperReport xmlns="${NS}" name="r" columnWidth="555">
<title><band height="5"><textField><reportElement x="0" y="0" width="80" height="5" forecolor="#ff0000"/><textElement><font fontName="Arial" size="14"/></textElement><textFieldExpression><![CDATA[$F{A} +
 "uma expressão bem comprida que não cabe na caixa"]]></textFieldExpression></textField></band></title>
<pageHeader><band height="0"/></pageHeader>
<columnHeader><band height="5"/></columnHeader>
<detail><band height="3"/></detail>
</jasperReport>`;

// Itens de acessibilidade e de desenho da revisão do card 2, na interface real (depois do testarXss).
async function testarInterface() {
  const { documentos } = await import('/index/app/nucleo/documentos.js');
  documentos.abrir({ nome: 'bandas.jrxml', texto: BANDAS_BAIXAS, origem: { tipo: 'local' } });
  const app = document.querySelector('.app');
  const canvas = app.querySelector('.canvas-rolagem');

  const rotulos = [...app.querySelectorAll('.divisor-rotulo')].map((r) =>
    r.getBoundingClientRect(),
  );
  verificar(
    'divisores: um rótulo por banda, inclusive a de altura 0',
    rotulos.length === 4,
    rotulos.length,
  );
  verificar(
    'divisores: rótulos de bandas baixas não se sobrepõem',
    rotulos.every((r, i) => rotulos.slice(i + 1).every((outro) => !sobrepoe(r, outro))),
  );
  const camada = getComputedStyle(app.querySelector('.divisores'));
  const linha = getComputedStyle(app.querySelector('.divisor-linha'));
  verificar(
    'divisores: acima dos elementos e com linha sólida',
    Number(camada.zIndex) > 1 && linha.borderTopStyle === 'solid',
    `${camada.zIndex} ${linha.borderTopStyle}`,
  );

  const campo = app.querySelector('.elemento-textField');
  const estilo = getComputedStyle(campo.querySelector('.texto'));
  verificar(
    'textField: fonte, tamanho e cor do elemento',
    /Arial/.test(estilo.fontFamily) &&
      estilo.fontSize === '14px' &&
      estilo.color === 'rgb(255, 0, 0)',
    `${estilo.fontFamily} ${estilo.fontSize} ${estilo.color}`,
  );
  verificar(
    'textField: expressão numa linha só, com reticências',
    estilo.whiteSpace === 'pre' &&
      estilo.textOverflow === 'ellipsis' &&
      !campo.textContent.includes('\n'),
  );
  verificar(
    'textField: expressão marcada por fundo',
    getComputedStyle(campo).backgroundImage !== 'none',
  );

  canvas.focus();
  verificar(
    'teclado: Tab no canvas seleciona o primeiro elemento',
    tecla(canvas, 'Tab') &&
      campo.classList.contains('selecionado') &&
      canvas.getAttribute('aria-activedescendant') === campo.id,
  );
  verificar('teclado: Tab depois do último elemento deixa o foco sair', !tecla(canvas, 'Tab'));
  verificar(
    'teclado: Esc limpa a seleção',
    tecla(canvas, 'Escape') && !app.querySelector('.selecionado'),
  );

  const barra = app.querySelector('[role="toolbar"]');
  const parada = barra.querySelector('button[tabindex="0"]');
  parada.disabled = true;
  await new Promise((resolver) => setTimeout(resolver, 0));
  const novaParada = barra.querySelector('button[tabindex="0"]:not(:disabled)');
  verificar(
    'barra: parada de Tab passa para outro botão quando a atual fica disabled',
    Boolean(novaParada) && novaParada !== parada,
  );
  parada.disabled = false;

  const abas = [...app.querySelectorAll('.abas-centrais [role="tab"]')];
  const painel = document.getElementById(abas[0].getAttribute('aria-controls'));
  verificar(
    'abas: Designer controla um tabpanel',
    painel?.getAttribute('role') === 'tabpanel' &&
      painel.getAttribute('aria-labelledby') === abas[0].id,
  );
  abas[0].focus();
  tecla(abas[0], 'ArrowRight');
  verificar('abas: seta move o foco para a próxima aba', document.activeElement === abas[1]);
  tecla(abas[1], 'End');
  verificar('abas: End vai para a última', document.activeElement === abas.at(-1));
  tecla(abas.at(-1), 'Home');
  verificar('abas: Home volta para a primeira', document.activeElement === abas[0]);
  // Desde o card 15 a aba Preview existe: ativa e mostra o próprio painel.
  abas[2].click();
  verificar(
    'abas: Preview ativa o painel dela',
    abas[2].getAttribute('aria-selected') === 'true' &&
      !document.getElementById(abas[2].getAttribute('aria-controls')).hidden,
  );
  abas[0].click();

  // Cards 8 e 9: com a paleta e o inspector, a lateral esquerda começa aberta e guarda a escolha, como a direita.
  verificar('lateral esquerda começa aberta', app.dataset.esquerda === 'aberta');
  verificar(
    'nenhuma preferência gravada para a lateral esquerda antes de mexer nela',
    localStorage.getItem('ireportweb:painel-esquerda') === null,
  );
}

const XML_SIMPLES = `<?xml version="1.0" encoding="UTF-8"?>
<jasperReport xmlns="${NS}" name="r" columnWidth="555">
	<title>
		<band height="40">
			<staticText>
				<reportElement x="0" y="0" width="100" height="20"/>
				<text><![CDATA[Antes]]></text>
			</staticText>
		</band>
	</title>
</jasperReport>
`;

const MENSAGEM_DE_ESTRUTURA = 'A aba XML não muda o nome nem o namespace (xmlns) da raiz';

function digitar(campo, texto) {
  campo.value = texto;
  campo.dispatchEvent(new Event('input', { bubbles: true }));
}

function linhaDoCursor(campo) {
  return campo.value.slice(0, campo.selectionStart).split('\n').length;
}

// Aba XML (card 5): entrar serializa, sair aplica, erro não troca o documento, desfazer e XSS.
async function testarAbaXml() {
  const { documentos } = await import('/index/app/nucleo/documentos.js');
  const documento = documentos.abrir({
    nome: 'xml.jrxml',
    texto: XML_SIMPLES,
    origem: { tipo: 'local' },
  });
  const app = document.querySelector('.app');
  const [designer, xml] = app.querySelectorAll('.abas-centrais [role="tab"]');
  const painel = document.getElementById('painel-xml');
  const campo = painel.querySelector('textarea');
  const [aplicar, descartar] = painel.querySelectorAll('.xml-barra button');
  const erro = painel.querySelector('.xml-erro');
  const busca = painel.querySelector('.xml-busca');
  const textoDoDocumento = () => serializarJrxml(documento.doc);
  const selecionada = (aba) => aba.getAttribute('aria-selected') === 'true';
  const eventos = [];
  documentos.aoMudar(({ tipo }) => eventos.push(tipo));

  xml.click();
  verificar(
    'aba XML: entrar mostra o documento serializado no lugar do Designer',
    selecionada(xml) &&
      !painel.hidden &&
      document.getElementById('painel-designer').hidden &&
      campo.value === textoDoDocumento(),
  );
  verificar(
    'aba XML: um número por linha (o texto curto cabe inteiro na vista)',
    painel.querySelector('.xml-numeros').textContent.split('\n').length ===
      campo.value.split('\n').length,
  );
  verificar('aba XML: Aplicar desabilitado sem alteração', aplicar.disabled);
  designer.click();
  verificar(
    'aceite 1: sair sem mudança não cria passo de desfazer',
    selecionada(designer) && !documento.historico.podeDesfazer() && eventos.length === 0,
    eventos,
  );

  xml.click();
  digitar(campo, campo.value.replace('Antes', 'Depois').replace('x="0"', 'x="25"'));
  verificar('aba XML: alteração pendente habilita Aplicar', !aplicar.disabled);
  designer.click();
  const reportElement = documento.doc.getElementsByTagName('reportElement')[0];
  verificar(
    'sair da aba com alteração aplica num passo, e o Designer reflete',
    selecionada(designer) &&
      reportElement.getAttribute('x') === '25' &&
      app.querySelector('.canvas-rolagem .elemento-staticText').textContent === 'Depois' &&
      eventos.join() === 'editar' &&
      documento.alterado,
    `${eventos} ${reportElement.getAttribute('x')}`,
  );

  xml.click();
  digitar(campo, campo.value.replace('Depois', 'Aplicado'));
  aplicar.click();
  verificar(
    'Aplicar troca o documento e continua na aba XML',
    selecionada(xml) &&
      textoDoDocumento().includes('Aplicado') &&
      campo.value === textoDoDocumento(),
  );
  documentos.desfazer(documento.id);
  verificar(
    'aceite 3: desfazer depois de Aplicar volta ao estado anterior, e o texto acompanha',
    textoDoDocumento().includes('Depois') &&
      !textoDoDocumento().includes('Aplicado') &&
      campo.value === textoDoDocumento(),
  );

  const valido = textoDoDocumento();
  eventos.length = 0;
  digitar(campo, valido.replace('</band>', '</bnd>'));
  designer.click();
  verificar(
    'aceite 2: XML inválido não substitui o documento e prende na aba XML',
    selecionada(xml) && textoDoDocumento() === valido && eventos.length === 0,
    eventos,
  );
  verificar(
    'erro de XML com linha e coluna, sem o texto fixo do Chrome',
    /^Linha 9, coluna \d+: XML inválido: /.test(erro.textContent) &&
      !erro.textContent.includes('This page contains'),
    erro.textContent,
  );
  verificar(
    'erro de XML: cursor na linha do erro',
    document.activeElement === campo && linhaDoCursor(campo) === 9,
    linhaDoCursor(campo),
  );
  aplicar.click();
  verificar(
    'aceite 2: Aplicar com XML inválido também não muda nada',
    textoDoDocumento() === valido && eventos.length === 0,
  );

  const outro = documentos.abrir({
    nome: 'outro.jrxml',
    texto: XML_SIMPLES,
    origem: { tipo: 'local' },
  });
  verificar(
    'trocar de documento com XML inválido pendente volta ao documento editado',
    documentos.atual() === documento && campo.value.includes('</bnd>') && selecionada(xml),
  );
  documentos.fechar(outro.id);
  descartar.click();
  verificar(
    'Descartar volta ao XML do documento e limpa o erro',
    campo.value === valido && aplicar.disabled && erro.textContent === '',
  );

  digitar(campo, valido.replace('<jasperReport', '<!-- novo -->\n<jasperReport'));
  aplicar.click();
  verificar(
    'mudança fora da raiz é recusada',
    textoDoDocumento() === valido && erro.textContent.startsWith(MENSAGEM_DE_ESTRUTURA),
    erro.textContent,
  );
  descartar.click();

  digitar(campo, valido.replace(` xmlns="${NS}"`, ''));
  aplicar.click();
  verificar(
    'raiz sem xmlns: mensagem da aba, e não a da abertura (JRXML 7)',
    textoDoDocumento() === valido &&
      erro.textContent.startsWith(MENSAGEM_DE_ESTRUTURA) &&
      !erro.textContent.includes('JRXML 6'),
    erro.textContent,
  );
  descartar.click();

  campo.focus();
  campo.setSelectionRange(0, 0);
  verificar(
    'Tab insere tabulação no texto',
    tecla(campo, 'Tab') && campo.value.startsWith('\t<?xml') && !aplicar.disabled,
  );
  tecla(campo, 'Escape');
  verificar('Esc e depois Tab deixa o foco sair do texto', !tecla(campo, 'Tab'));
  descartar.click();

  busca.value = 'staticText';
  tecla(busca, 'Enter');
  const primeira = campo.selectionStart;
  verificar(
    'localizar seleciona a ocorrência',
    campo.value.slice(campo.selectionStart, campo.selectionEnd) === 'staticText',
  );
  tecla(campo, 'F3');
  verificar('F3 vai para a próxima ocorrência', campo.selectionStart > primeira);
  const segunda = campo.selectionStart;
  tecla(busca, 'F3', { shiftKey: true });
  verificar('Shift+F3 no campo de busca volta à anterior', campo.selectionStart === primeira);
  verificar(
    'F3 fora da aba XML não é interceptado',
    !tecla(document.body, 'F3') && campo.selectionStart === primeira && segunda > primeira,
  );
  campo.focus();
  verificar(
    'Ctrl+F com Caps Lock (key "F") leva ao campo de busca',
    tecla(campo, 'F', { ctrlKey: true }) && document.activeElement === busca,
  );

  const chamadas = [];
  window.alert = (valor) => chamadas.push(valor);
  const xss = documentos.lista().find(({ nome }) => nome === 'xss.jrxml');
  documentos.ativar(xss.id);
  verificar(
    'XSS na aba XML: o código-fonte com os payloads fica no texto do textarea',
    campo.value === serializarJrxml(xss.doc) &&
      campo.value.includes('<script>alert(3)</script><img src=x onerror="alert(4)">') &&
      campo.value.includes('&lt;img src=x onerror=alert(1)&gt;'),
  );
  digitar(
    campo,
    campo.value.replace(/xmlns="[^"]*"/, 'xmlns="&lt;img src=x onerror=alert(9)&gt;"'),
  );
  aplicar.click();
  await new Promise((resolver) => setTimeout(resolver, 300));
  verificar(
    'XSS na aba XML: mensagem de erro com payload exibida como texto',
    erro.textContent.includes('<img src=x onerror=alert(9)>') &&
      !app.querySelector('script, img, iframe, object, embed') &&
      chamadas.length === 0,
    erro.textContent,
  );
  descartar.click();
  designer.click();
}

// Elementos da aba XML e da barra, para os testes abaixo.
function telaDaAbaXml() {
  const app = document.querySelector('.app');
  const painel = document.getElementById('painel-xml');
  const [designer, xml] = app.querySelectorAll('.abas-centrais [role="tab"]');
  const [aplicar, descartar] = painel.querySelectorAll('.xml-barra button');
  return {
    app,
    designer,
    xml,
    aplicar,
    descartar,
    campo: painel.querySelector('textarea'),
    erro: painel.querySelector('.xml-erro'),
    situacao: painel.querySelector('.xml-situacao'),
    baixar: app.querySelector('button[title="Baixar o .jrxml do documento atual"]'),
    // A faixa de abas é refeita a cada mudança: a aba atual e o × dela são buscados na hora.
    abaAtual: () => app.querySelector('.abas-documento [aria-selected="true"]'),
    fecharAtual: () =>
      app.querySelector('.abas-documento [aria-selected="true"] .aba-documento-fechar').click(),
    gravacao: app.querySelector('.barra-status [aria-live]'),
  };
}

// Responde ao diálogo de fechar das abas de documento ('fechar' ou 'cancelar'). A resposta sai no submit; a espera
// é só pela continuação (microtarefas) que fecha o documento.
async function responderAoFechar(valor) {
  const dialogo = document.querySelector('dialog[aria-labelledby="fechar-titulo"]');
  if (!dialogo.open) return; // sem diálogo, a verificação seguinte acusa
  // Close atrasado de um fechamento anterior (o Chrome o entrega numa tarefa à parte, card 18): com o diálogo aberto,
  // não pode valer como Cancelar.
  dialogo.dispatchEvent(new Event('close'));
  dialogo.querySelector(`button[value="${valor}"]`).click();
  await Promise.resolve();
}

// Clica em Baixar e devolve o texto baixado (null se nada foi baixado), sem gerar download de verdade.
async function baixarCapturando(botaoBaixar) {
  const clicarOriginal = HTMLAnchorElement.prototype.click;
  let endereco = null;
  HTMLAnchorElement.prototype.click = function () {
    endereco = this.href;
  };
  try {
    botaoBaixar.click();
  } finally {
    HTMLAnchorElement.prototype.click = clicarOriginal;
  }
  return endereco ? (await fetch(endereco)).text() : null;
}

function registrarEventos(documentos) {
  const eventos = [];
  const cancelar = documentos.aoMudar(({ tipo }) => eventos.push(tipo));
  return { eventos, cancelar };
}

// Revisão do card 5: baixar e fechar com pendência, mudança por fora, mudança só de forma e falha no editar.
async function testarPendenciasDaAbaXml() {
  const { documentos } = await import('/index/app/nucleo/documentos.js');
  const tela = telaDaAbaXml();
  const { designer, xml, aplicar, descartar, campo, erro, situacao } = tela;
  const documento = documentos.abrir({
    nome: 'pendencia.jrxml',
    texto: XML_SIMPLES,
    origem: { tipo: 'local' },
  });
  const textoDoDocumento = () => serializarJrxml(documento.doc);
  const original = textoDoDocumento();
  const { eventos, cancelar } = registrarEventos(documentos);

  xml.click();
  digitar(
    campo,
    original.replace(
      'x="0" y="0" width="100" height="20"/>',
      'x="0"  y="0" width="100" height="20" ></reportElement>',
    ),
  );
  designer.click();
  verificar(
    'mudança só de forma não cria passo nem marca alterado',
    tela.designer.getAttribute('aria-selected') === 'true' &&
      eventos.length === 0 &&
      !documento.alterado &&
      !documento.historico.podeDesfazer(),
    eventos,
  );

  xml.click();
  digitar(campo, original.replace('Antes', 'Pendente'));
  verificar(
    'pendência conta como alterado (● na aba e status)',
    tela.abaAtual().querySelector('.aba-documento-alterado').textContent === '●' &&
      tela.gravacao.textContent === 'Alterado' &&
      !documento.alterado,
    `${tela.abaAtual().textContent} | ${tela.gravacao.textContent}`,
  );
  const baixado = await baixarCapturando(tela.baixar);
  verificar(
    'Baixar com XML pendente aplica antes e baixa o texto aplicado',
    baixado?.includes('Pendente') && textoDoDocumento().includes('Pendente') && aplicar.disabled,
    baixado,
  );

  const valido = textoDoDocumento();
  digitar(campo, valido.replace('</band>', '</bnd>'));
  eventos.length = 0;
  verificar(
    'Baixar com XML inválido não baixa nem muda o documento',
    (await baixarCapturando(tela.baixar)) === null &&
      textoDoDocumento() === valido &&
      eventos.length === 0 &&
      /^Linha 9/.test(erro.textContent),
    erro.textContent,
  );
  tela.fecharAtual();
  verificar(
    'Fechar com XML inválido pendente não fecha nem pede confirmação',
    documentos.lista().includes(documento) &&
      campo.value.includes('</bnd>') &&
      !document.querySelector('dialog[aria-labelledby="fechar-titulo"]').open,
  );

  digitar(campo, valido.replace('Pendente', 'Meu texto'));
  documentos.editar(documento.id, (doc) =>
    doc.getElementsByTagName('band')[0].setAttribute('height', '41'),
  );
  verificar(
    'documento mudou por fora com pendência: o texto fica e o aviso aparece',
    campo.value.includes('Meu texto') &&
      campo.value.includes('height="40"') &&
      situacao.textContent.includes('Aplicar sobrescreve'),
    situacao.textContent,
  );
  descartar.click();
  verificar(
    'Descartar depois da mudança por fora traz o documento atual',
    campo.value === textoDoDocumento() &&
      campo.value.includes('height="41"') &&
      !situacao.textContent,
  );

  digitar(campo, textoDoDocumento().replace('Pendente', 'Falha'));
  const editarOriginal = documentos.editar;
  documentos.editar = () => {
    throw new Error('falha simulada no editar');
  };
  try {
    aplicar.click();
  } finally {
    documentos.editar = editarOriginal;
  }
  verificar(
    'falha no editar mostra o erro e mantém o texto',
    erro.textContent === 'falha simulada no editar' &&
      campo.value.includes('Falha') &&
      !aplicar.disabled,
    erro.textContent,
  );

  tela.fecharAtual();
  verificar(
    'Fechar com XML válido pendente aplica antes e pede confirmação (agora alterado)',
    document.querySelector('dialog[aria-labelledby="fechar-titulo"]').open &&
      documentos.lista().includes(documento) &&
      textoDoDocumento().includes('Falha'),
  );
  await responderAoFechar('fechar');
  verificar('confirmar fecha o documento', !documentos.lista().includes(documento));
  cancelar();
  designer.click();
}

// Sintético com o que as amostras não têm: ISO-8859-1 com acento, CRLF, CDATA com "]]>" e referências em atributo.
const SINTETICO_LATIN1 = [
  '<?xml version="1.0" encoding="ISO-8859-1"?>',
  `<jasperReport xmlns="${NS}" name="sintetico" columnWidth="555">`,
  '\t<property name="p" value="a&#10;b&#13;c&#9;d"/>',
  '\t<title>',
  '\t\t<band height="20">',
  '\t\t\t<staticText>',
  '\t\t\t\t<reportElement x="0" y="0" width="100" height="20"/>',
  '\t\t\t\t<text><![CDATA[ação ]]]]><![CDATA[> fim]]></text>',
  '\t\t\t</staticText>',
  '\t\t</band>',
  '\t</title>',
  '</jasperReport>',
  '',
].join('\r\n');

const NOME_DA_RAIZ = /(<jasperReport\b[^>]*?\sname=")([^"]*)"/;

// Entrar e sair sem editar não gera evento; mudar só o name da raiz muda só ele, no texto e nos bytes baixados.
async function idaEVoltaNaAba(nome, texto) {
  const { documentos } = await import('/index/app/nucleo/documentos.js');
  const { designer, xml, aplicar, campo } = telaDaAbaXml();
  const documento = documentos.abrir({ nome, texto, origem: { tipo: 'local' } });
  const antes = serializarJrxml(documento.doc, documento.finalDeLinha);
  const { eventos, cancelar } = registrarEventos(documentos);
  xml.click();
  designer.click();
  verificar(
    `aba XML: entrar e sair sem editar não gera evento (${nome})`,
    eventos.length === 0,
    eventos,
  );
  xml.click();
  digitar(campo, campo.value.replace(NOME_DA_RAIZ, '$1$2_editado"'));
  aplicar.click();
  const esperado = antes.replace(NOME_DA_RAIZ, '$1$2_editado"');
  const depois = serializarJrxml(documento.doc, documento.finalDeLinha);
  verificar(
    `aba XML: edição mínima muda só o editado (${nome})`,
    depois === esperado && eventos.join() === 'editar',
    primeiraDiferenca(depois, esperado),
  );
  if (!SEM_IDENTIDADE_TEXTUAL.includes(nome) && !nome.startsWith('sintético')) {
    const editadoNoArquivo = texto.replace(NOME_DA_RAIZ, '$1$2_editado"');
    verificar(
      `aba XML: gravação idêntica ao arquivo editado (${nome})`,
      depois === editadoNoArquivo,
    );
  }
  cancelar();
  designer.click();
  documentos.fechar(documento.id);
}

async function testarAmostrasNaAbaXml(nomes) {
  for (const nome of nomes) await idaEVoltaNaAba(nome, await textoDaAmostra(nome));
  const bytes = Uint8Array.from(SINTETICO_LATIN1, (caractere) => caractere.charCodeAt(0));
  await idaEVoltaNaAba('sintético ISO-8859-1', decodificarJrxml(bytes));
}

const LINHAS_DO_GRANDE = 5000;
const LINHAS_POR_ELEMENTO = 5;

function jrxmlGrande() {
  const elemento = (indice) =>
    [
      '\t\t\t<staticText>',
      `\t\t\t\t<reportElement x="${indice % 500}" y="0" width="10" height="10"/>`,
      '\t\t\t\t<textElement/>',
      `\t\t\t\t<text><![CDATA[Texto ${indice}]]></text>`,
      '\t\t\t</staticText>\n',
    ].join('\n');
  const total = Math.ceil(LINHAS_DO_GRANDE / LINHAS_POR_ELEMENTO);
  const corpo = Array.from({ length: total }, (_, indice) => elemento(indice)).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<jasperReport xmlns="${NS}" name="grande" columnWidth="555">\n\t<detail>\n\t\t<band height="10">\n${corpo}\t\t</band>\n\t</detail>\n</jasperReport>\n`;
}

// Item 7 da revisão: números de linha num JRXML de ~5.000 linhas. O tempo não dá para medir aqui (o Chrome roda com
// --virtual-time-budget, e performance.now() não anda); a medida fica no registro do card, no DESENHO.
async function testarJrxmlGrandeNaAbaXml() {
  const { documentos } = await import('/index/app/nucleo/documentos.js');
  const { designer, xml, aplicar, campo } = telaDaAbaXml();
  const numeros = document.querySelector('#painel-xml .xml-numeros');
  const documento = documentos.abrir({
    nome: 'grande.jrxml',
    texto: jrxmlGrande(),
    origem: { tipo: 'local' },
  });
  const numerosVistos = () => numeros.textContent.split('\n').map(Number);
  xml.click();
  const linhas = campo.value.split('\n').length;
  verificar(
    `JRXML de ${linhas} linhas: só os números à vista, a partir do 1`,
    linhas >= LINHAS_DO_GRANDE && numerosVistos()[0] === 1 && numerosVistos().length < 200,
    numerosVistos().length,
  );
  digitar(campo, campo.value.replace('Texto 1]]>', 'Texto um]]>\n'));
  campo.scrollTop = campo.scrollHeight;
  campo.dispatchEvent(new Event('scroll'));
  verificar(
    'JRXML grande: rolando até o fim, o último número é o da última linha (também depois de digitar)',
    numerosVistos().at(-1) === linhas + 1 &&
      numerosVistos().every(
        (numero, indice, lista) => indice === 0 || numero === lista[indice - 1] + 1,
      ),
    numerosVistos().slice(-3),
  );
  aplicar.click();
  verificar(
    'JRXML grande: Aplicar troca o documento',
    serializarJrxml(documento.doc).includes('Texto um'),
  );
  designer.click();
  documentos.fechar(documento.id);
}

// Um elemento chamado parsererror é conteúdo do arquivo, e não erro do DOMParser.
function testarParsererrorNoArquivo() {
  const texto = `<jasperReport xmlns="${NS}" name="r"><parsererror/><title><band height="1"/></title></jasperReport>`;
  let aberto = false;
  try {
    aberto = Boolean(analisarJrxml(texto));
  } catch {
    aberto = false;
  }
  verificar('elemento parsererror num JRXML válido não é tratado como erro', aberto);
}

// title em y 30 e detail em y 130 na página; a banda começa em x 20. Ordem dos elementos (e dos reportElement):
// 0 texto, 1 retângulo (em elementGroup), 2 frame, 3 campo no frame, 4 frame interno, 5 linha, 6 texto do detail.
const GEOMETRIA = `<jasperReport xmlns="${NS}" name="geo" pageWidth="595" leftMargin="20" rightMargin="20" topMargin="30">
	<title>
		<band height="100">
			<staticText>
				<reportElement x="10" y="5" width="100" height="20"/>
				<text><![CDATA[a]]></text>
			</staticText>
			<elementGroup>
				<rectangle>
					<reportElement x="200" y="40" width="50" height="30"/>
				</rectangle>
			</elementGroup>
			<frame>
				<reportElement x="300" y="10" width="200" height="80"/>
				<textField>
					<reportElement x="5" y="6" width="50" height="10"/>
					<textFieldExpression><![CDATA["a"]]></textFieldExpression>
				</textField>
				<frame>
					<reportElement x="100" y="20" width="60" height="40"/>
					<line>
						<reportElement x="1" y="2" width="30" height="0"/>
					</line>
				</frame>
			</frame>
		</band>
	</title>
	<detail>
		<band height="50">
			<staticText>
				<reportElement x="0" y="0" width="40" height="10"/>
				<text><![CDATA[b]]></text>
			</staticText>
		</band>
	</detail>
</jasperReport>
`;

// Card 4 na interface real: gestos, teclado, histórico, banda e zoom. Conferido pelo DOM do JRXML.
async function testarGeometria() {
  const { documentos } = await import('/index/app/nucleo/documentos.js');
  const { serializarJrxml } = await import('/index/app/nucleo/xml.js');
  const { registrarAtalho } = await import('/index/app/ui/teclado.js');
  const documento = documentos.abrir({
    nome: 'geo.jrxml',
    texto: GEOMETRIA,
    origem: { tipo: 'local' },
  });
  const app = document.querySelector('.app');
  const canvas = app.querySelector('.canvas-rolagem');
  const caixa = (indice) => app.querySelectorAll('.elemento')[indice];
  const geo = (indice) => {
    const re = documento.doc.getElementsByTagName('reportElement')[indice];
    return ['x', 'y', 'width', 'height'].map((nome) => Number(re.getAttribute(nome)));
  };
  const xml = () => serializarJrxml(documento.doc, '\n');
  const selecionados = () => app.querySelectorAll('.elemento.selecionado').length;
  const banda = (indice) => documento.doc.getElementsByTagName('band')[indice];
  canvas.focus();

  const antes = xml();
  arrastar(caixa(0), centro(caixa(0)), 88, 0);
  verificar(
    'arrasto com snap: a direita encosta no retângulo (x 10 + 88 → 100)',
    geo(0)[0] === 100,
    geo(0),
  );
  const linhasMudadas = antes.split('\n').filter((linha, i) => linha !== xml().split('\n')[i]);
  verificar(
    'aceite 1: o arrasto muda só o x no XML',
    linhasMudadas.length === 1 &&
      linhasMudadas[0].includes('x="10"') &&
      xml().includes('<reportElement x="100" y="5" width="100" height="20"/>'),
    linhasMudadas.join(' | '),
  );
  documentos.desfazer(documento.id);
  arrastar(caixa(0), centro(caixa(0)), 88, 0, { altKey: true });
  verificar('aceite 4: com Alt o snap desliga (x 10 + 88 = 98)', geo(0)[0] === 98, geo(0));
  verificar(
    'arrasto selecionou o elemento',
    selecionados() === 1 && caixa(0).classList.contains('selecionado'),
  );

  // Dois pointermove no caminho: se cada um gravasse, um desfazer pararia no meio (113, 11).
  arrastar(caixa(0), centro(caixa(0)), 30, 12, { altKey: true });
  verificar('arrasto gravou o fim do gesto', geo(0)[0] === 128 && geo(0)[1] === 17, geo(0));
  clicar(caixa(6));
  tecla(canvas, 'z', { ctrlKey: true });
  verificar(
    'aceite 2: um Ctrl+Z desfaz o arrasto inteiro (um passo) e restaura a seleção daquele momento',
    geo(0)[0] === 98 &&
      geo(0)[1] === 5 &&
      caixa(0).classList.contains('selecionado') &&
      selecionados() === 1,
    geo(0),
  );
  tecla(canvas, 'y', { ctrlKey: true });
  verificar('Ctrl+Y refaz', geo(0)[0] === 128 && geo(0)[1] === 17, geo(0));

  const xmlAntesDoEsc = xml();
  arrastar(caixa(0), centro(caixa(0)), 40, 40, { altKey: true }, { soltar: false });
  tecla(canvas, 'Escape');
  ponteiro(window, 'pointerup', centro(caixa(0)));
  verificar(
    'Esc cancela o arrasto em andamento sem gravar e sem limpar a seleção',
    xml() === xmlAntesDoEsc && caixa(0).classList.contains('selecionado'),
  );

  clicar(caixa(0));
  const alca = app.querySelector('.alca-se');
  arrastar(alca, centro(alca), 10, 5, { altKey: true });
  verificar(
    'alça sudeste redimensiona (largura e altura)',
    geo(0)[2] === 110 && geo(0)[3] === 25,
    geo(0),
  );
  verificar('8 alças na seleção', app.querySelectorAll('.alca').length === 8);
  const alcaOeste = app.querySelector('.alca-w');
  arrastar(alcaOeste, centro(alcaOeste), -8, 0, { altKey: true });
  verificar(
    'alça oeste mexe x e largura, direita parada',
    geo(0)[0] === 120 && geo(0)[2] === 118,
    geo(0),
  );

  arrastar(caixa(3), centro(caixa(3)), 4, 2, {}, { noMovimento: { altKey: true } });
  verificar(
    'aceite 3: dentro do frame o x/y gravado é relativo ao frame',
    geo(3)[0] === 9 && geo(3)[1] === 8,
    geo(3),
  );
  clicar(caixa(3), { altKey: true });
  verificar(
    'Alt+clique num filho de frame seleciona o frame',
    caixa(2).classList.contains('selecionado') && selecionados() === 1,
  );

  clicar(caixa(0));
  clicar(caixa(1), { ctrlKey: true });
  verificar('Ctrl+clique soma à seleção', selecionados() === 2);
  clicar(caixa(1), { shiftKey: true });
  verificar('Shift+clique tira da seleção', selecionados() === 1);

  const faixaDoTitulo = app.querySelectorAll('.banda')[0].getBoundingClientRect();
  const inicioDoLaco = { x: faixaDoTitulo.left + 2, y: faixaDoTitulo.top + 30 };
  arrastar(app.querySelectorAll('.banda')[0], inicioDoLaco, 260, 50);
  verificar(
    'laço seleciona só quem está inteiro dentro (retângulo sim, texto movido não)',
    selecionados() === 1 && caixa(1).classList.contains('selecionado'),
    selecionados(),
  );
  arrastar(
    app.querySelectorAll('.banda')[0],
    { x: faixaDoTitulo.left + 2, y: faixaDoTitulo.top + 1 },
    260,
    75,
  );
  verificar('laço maior pega os dois', selecionados() === 2);
  const doisAntes = [geo(0), geo(1)];
  arrastar(caixa(1), centro(caixa(1)), 10, 0, { altKey: true });
  verificar(
    'mover com seleção múltipla desloca todos',
    geo(0)[0] === doisAntes[0][0] + 10 && geo(1)[0] === doisAntes[1][0] + 10,
  );

  clicar(caixa(6));
  const g = geo(6);
  tecla(canvas, 'ArrowRight');
  tecla(canvas, 'ArrowDown', { shiftKey: true });
  tecla(canvas, 'ArrowRight', { ctrlKey: true });
  tecla(canvas, 'ArrowDown', { ctrlKey: true, shiftKey: true });
  verificar(
    'setas movem 1, Shift+setas o passo (10), Ctrl+setas redimensionam',
    geo(6).join() === [g[0] + 1, g[1] + 10, g[2] + 1, g[3] + 10].join(),
    geo(6),
  );
  const campoPasso = app.querySelector('.campo-passo');
  campoPasso.focus();
  tecla(campoPasso, 'ArrowRight');
  verificar('seta num campo da barra não move o elemento', geo(6)[0] === g[0] + 1);
  canvas.focus();
  const totalAntes = documento.doc.getElementsByTagName('reportElement').length;
  tecla(canvas, 'Delete');
  verificar(
    'Delete exclui o selecionado',
    documento.doc.getElementsByTagName('reportElement').length === totalAntes - 1,
  );
  tecla(canvas, 'z', { ctrlKey: true });
  verificar(
    'desfazer a exclusão volta o elemento e a seleção',
    documento.doc.getElementsByTagName('reportElement').length === totalAntes &&
      selecionados() === 1,
  );
  tecla(canvas, 'a', { ctrlKey: true });
  verificar('Ctrl+A seleciona tudo da banda do foco', selecionados() === 1);
  clicar(caixa(0));
  tecla(canvas, 'a', { ctrlKey: true });
  verificar('Ctrl+A no title pega os 3 elementos da banda', selecionados() === 3, selecionados());

  const alcaDoTitulo = app.querySelectorAll('.divisor-alca')[0];
  arrastar(alcaDoTitulo, centro(alcaDoTitulo), 0, -80);
  const minimoDoTitulo = banda(0).getAttribute('height');
  verificar(
    'aceite 5: arrastar o divisor para cima para no elemento mais baixo (90)',
    minimoDoTitulo === '90',
    minimoDoTitulo,
  );
  const alcaDoTitulo2 = app.querySelectorAll('.divisor-alca')[0];
  arrastar(alcaDoTitulo2, centro(alcaDoTitulo2), 0, 25);
  verificar(
    'arrastar o divisor para baixo aumenta a banda',
    banda(0).getAttribute('height') === '115',
    banda(0).getAttribute('height'),
  );
  const alcaDoDetalhe = app.querySelectorAll('.divisor-alca')[1];
  alcaDoDetalhe.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
  verificar(
    'duplo clique no divisor ajusta a banda ao conteúdo',
    banda(1).getAttribute('height') === '30',
    banda(1).getAttribute('height'),
  );

  tecla(canvas, '+', { ctrlKey: true });
  const folha = app.querySelector('.folha');
  verificar(
    'Ctrl++ aumenta o zoom para 125%',
    app.querySelector('.seletor-de-zoom').value === '1.25' && folha.style.zoom === '1.25',
  );
  const xAntes = geo(0)[0];
  arrastar(caixa(0), centro(caixa(0)), 25, 0, { altKey: true });
  verificar('com zoom, 25 px de tela = 20 pt', geo(0)[0] === xAntes + 20, geo(0)[0] - xAntes);
  tecla(canvas, '0', { ctrlKey: true });
  verificar('Ctrl+0 volta a 100%', app.querySelector('.folha').style.zoom === '1');
  verificar(
    'réguas visíveis com documento',
    getComputedStyle(app.querySelector('.regua-horizontal')).display === 'block',
  );

  let recusou = false;
  try {
    registrarAtalho('Ctrl+W', () => {});
  } catch {
    recusou = true;
  }
  verificar('registro de atalhos recusa Ctrl+W (lista de exclusões)', recusou);
}

function abrirGeometria(documentos, nome) {
  const documento = documentos.abrir({ nome, texto: GEOMETRIA, origem: { tipo: 'local' } });
  const app = document.querySelector('.app');
  return {
    documento,
    app,
    canvas: app.querySelector('.canvas-rolagem'),
    caixa: (indice) => app.querySelectorAll('.elemento')[indice],
    geo: (indice) => {
      const re = documento.doc.getElementsByTagName('reportElement')[indice];
      return ['x', 'y', 'width', 'height'].map((nome) => Number(re.getAttribute(nome)));
    },
    selecionados: () => app.querySelectorAll('.elemento.selecionado').length,
  };
}

// Itens da revisão do card 4: Ctrl+A sem seleção, cancelamento do gesto, gesto com rolagem e zoom bloqueado, limites
// do contentor, redução sem aumento, altura máxima da banda e seta segurada num passo só.
async function testarRevisaoDoCard4() {
  const { documentos } = await import('/index/app/nucleo/documentos.js');
  const { serializarJrxml } = await import('/index/app/nucleo/xml.js');
  const { documento, app, canvas, caixa, geo, selecionados } = abrirGeometria(
    documentos,
    'revisao.jrxml',
  );
  const xml = () => serializarJrxml(documento.doc, '\n');
  canvas.focus();

  let erros = 0;
  const contarErro = () => erros++;
  window.addEventListener('error', contarErro);
  tecla(canvas, 'a', { ctrlKey: true });
  window.removeEventListener('error', contarErro);
  verificar('Ctrl+A sem seleção não lança erro', erros === 0 && selecionados() === 0, erros);

  const xmlInicial = xml();
  const de = centro(caixa(0));
  ponteiro(caixa(0), 'pointerdown', de);
  ponteiro(window, 'pointermove', { x: de.x + 20, y: de.y }, { altKey: true });
  ponteiro(window, 'pointermove', { x: de.x + 40, y: de.y }, { buttons: 0 });
  ponteiro(window, 'pointerup', { x: de.x + 40, y: de.y }, { buttons: 0 });
  verificar('pointermove com o botão solto cancela o gesto sem gravar', xml() === xmlInicial);
  arrastar(caixa(0), centro(caixa(0)), 30, 0, { altKey: true }, { soltar: false });
  window.dispatchEvent(new Event('blur'));
  ponteiro(window, 'pointerup', centro(caixa(0)));
  verificar('a janela perder o foco cancela o gesto', xml() === xmlInicial);
  arrastar(caixa(0), centro(caixa(0)), 30, 0, { altKey: true }, { soltar: false });
  canvas.dispatchEvent(new PointerEvent('lostpointercapture', { pointerId: 1 }));
  ponteiro(window, 'pointerup', centro(caixa(0)));
  verificar('perder a captura do ponteiro cancela o gesto', xml() === xmlInicial);

  for (let passo = 0; passo < 5; passo++) tecla(canvas, '+', { ctrlKey: true });
  verificar('zoom em 400%', app.querySelector('.folha').style.zoom === '4');
  caixa(6).scrollIntoView({ block: 'center', inline: 'center' });
  const inicio = centro(caixa(6));
  ponteiro(caixa(6), 'pointerdown', inicio, { altKey: true });
  ponteiro(window, 'pointermove', { x: inicio.x + 20, y: inicio.y }, { altKey: true });
  tecla(canvas, '-', { ctrlKey: true });
  canvas.dispatchEvent(
    new WheelEvent('wheel', { ctrlKey: true, deltaY: 100, bubbles: true, cancelable: true }),
  );
  verificar(
    'zoom (Ctrl+- e Ctrl+roda) bloqueado durante o gesto',
    app.querySelector('.folha').style.zoom === '4',
  );
  const antes = canvas.scrollLeft;
  canvas.scrollLeft += 40;
  const rolou = canvas.scrollLeft - antes;
  ponteiro(window, 'pointermove', { x: inicio.x + 20, y: inicio.y }, { altKey: true });
  ponteiro(window, 'pointerup', { x: inicio.x + 20, y: inicio.y }, { altKey: true });
  verificar(
    'rolar no meio do arrasto: o deslocamento é o da página (20 px + rolagem, a 400%)',
    rolou > 0 && geo(6)[0] === Math.round((20 + rolou) / 4),
    `rolou ${rolou}, x ${geo(6)[0]}`,
  );
  tecla(canvas, '0', { ctrlKey: true });

  clicar(caixa(0));
  arrastar(caixa(0), centro(caixa(0)), -500, -500, { altKey: true });
  verificar(
    'mover não sai pela esquerda nem por cima da banda',
    geo(0)[0] === 0 && geo(0)[1] === 0,
    geo(0),
  );
  arrastar(caixa(0), centro(caixa(0)), 2000, 2000, { altKey: true });
  verificar(
    'mover não sai pela direita nem por baixo (banda 555 × 100)',
    geo(0)[0] + geo(0)[2] === 555 && geo(0)[1] + geo(0)[3] === 100,
    geo(0),
  );
  arrastar(caixa(3), centro(caixa(3)), 2000, 0, {}, { noMovimento: { altKey: true } });
  verificar(
    'filho de frame não sai do frame (200 de largura)',
    geo(3)[0] + geo(3)[2] === 200,
    geo(3),
  );
  clicar(caixa(6));
  const alca = app.querySelector('.alca-se');
  arrastar(alca, centro(alca), 3000, 3000, { altKey: true });
  verificar(
    'alça não passa da borda da banda (detail 555 × 50)',
    geo(6)[0] + geo(6)[2] === 555 && geo(6)[1] + geo(6)[3] === 50,
    geo(6),
  );
  clicar(caixa(0));
  const naBorda = xml();
  tecla(canvas, 'ArrowRight');
  verificar('seta na borda do contentor não mexe nem grava', xml() === naBorda);

  clicar(caixa(5));
  const comLinha = xml();
  tecla(canvas, 'ArrowUp', { ctrlKey: true });
  verificar(
    'Ctrl+↑ numa linha de altura 0 não aumenta a altura',
    xml() === comLinha && geo(5)[3] === 0,
  );

  const alcaDoTitulo = app.querySelectorAll('.divisor-alca')[0];
  arrastar(alcaDoTitulo, centro(alcaDoTitulo), 0, 2000, {}, { soltar: false });
  await esperar(() => app.querySelector('.dica-do-gesto'));
  const dica = app.querySelector('.dica-do-gesto')?.textContent ?? '';
  ponteiro(window, 'pointerup', centro(alcaDoTitulo));
  const titulo = documento.doc.getElementsByTagName('band')[0];
  verificar(
    'divisor para na altura máxima do JR (842 − 30 − 30 = 782) e a dica mostra o limite',
    titulo.getAttribute('height') === '782' &&
      dica.includes('máximo 782') &&
      dica.includes('limite'),
    `${titulo.getAttribute('height')} · ${dica}`,
  );

  clicar(caixa(6));
  const x0 = geo(6)[0];
  const largura = geo(6)[2];
  clicar(caixa(6));
  arrastar(app.querySelector('.alca-e'), centro(app.querySelector('.alca-e')), -300, 0, {
    altKey: true,
  });
  const xBase = geo(6)[0];
  tecla(canvas, 'ArrowRight');
  for (let i = 0; i < 5; i++) tecla(canvas, 'ArrowRight', { repeat: true });
  const gravadoNoMeio = geo(6)[0];
  const naTela = parseFloat(caixa(6).style.left);
  document.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight', bubbles: true }));
  verificar(
    'seta segurada: só o HTML anda durante a repetição e grava ao soltar a tecla',
    gravadoNoMeio === xBase + 1 && naTela === xBase + 6 && geo(6)[0] === xBase + 6,
    `${gravadoNoMeio} ${naTela} ${geo(6)[0]}`,
  );
  tecla(canvas, 'z', { ctrlKey: true });
  const depoisDeUm = geo(6)[0];
  tecla(canvas, 'z', { ctrlKey: true });
  verificar(
    'seta segurada: dois passos de desfazer (o toque e a repetição)',
    depoisDeUm === xBase + 1 && geo(6)[0] === xBase,
    `${depoisDeUm} ${geo(6)[0]} (x0 ${x0}, largura ${largura})`,
  );
}

// Integração dos cards 4 e 5: a aba XML mostra o arrasto, os atalhos do designer não agem com ele fora de vista e o
// desfazer do designer volta o Aplicar da aba XML.
async function testarDesignerComAbaXml() {
  const { documentos } = await import('/index/app/nucleo/documentos.js');
  const { documento, canvas, caixa, geo, selecionados } = abrirGeometria(
    documentos,
    'integracao.jrxml',
  );
  const tela = telaDaAbaXml();
  const quantidade = () => documento.doc.getElementsByTagName('reportElement').length;
  canvas.focus();
  const xOriginal = geo(0)[0];
  arrastar(caixa(0), centro(caixa(0)), 88, 0);
  const xArrastado = geo(0)[0];
  tela.xml.click();
  verificar(
    'integração: a aba XML mostra o arrasto',
    xArrastado !== xOriginal && tela.campo.value.includes(`x="${xArrastado}"`),
    xArrastado,
  );

  const elementosAntes = quantidade();
  document.activeElement.blur();
  tecla(document.body, 'Delete');
  verificar(
    'integração: Delete com a aba XML à vista não apaga o selecionado no designer',
    selecionados() > 0 && quantidade() === elementosAntes,
    `${selecionados()} ${quantidade()}`,
  );

  digitar(tela.campo, tela.campo.value.replace(`x="${xArrastado}"`, 'x="200"'));
  tela.designer.click();
  verificar('integração: sair da aba XML aplica o texto', geo(0)[0] === 200, geo(0));
  canvas.focus();
  tecla(canvas, 'z', { ctrlKey: true });
  const depoisDoPrimeiro = geo(0)[0];
  tecla(canvas, 'z', { ctrlKey: true });
  verificar(
    'integração: desfazer volta o Aplicar e depois o arrasto',
    depoisDoPrimeiro === xArrastado && geo(0)[0] === xOriginal,
    `${depoisDoPrimeiro} ${geo(0)[0]}`,
  );
}

// Evento copy, cut ou paste com DataTransfer próprio (o Chrome não dá acesso à área de transferência real aqui).
function eventoDeAreaDeTransferencia(alvo, tipo, texto = null) {
  const dados = new DataTransfer();
  if (texto !== null) dados.setData('text/plain', texto);
  const evento = new ClipboardEvent(tipo, {
    clipboardData: dados,
    bubbles: true,
    cancelable: true,
  });
  alvo.dispatchEvent(evento);
  return { texto: dados.getData('text/plain'), cancelado: evento.defaultPrevented };
}

const COM_DTD_PARA_COLAR = `<?xml version="1.0" encoding="UTF-8"?>
${DOCTYPE_DA_ETIQUETA}
<jasperReport name="dtd" pageWidth="595" leftMargin="20" rightMargin="20" topMargin="30">
	<detail>
		<band height="60"/>
	</detail>
</jasperReport>
`;

// O quadro do gesto sai por requestAnimationFrame, que no Chrome com --virtual-time-budget às vezes atrasa: espera a
// condição em passos de setTimeout (tempo virtual), até o limite. Devolve se ela valeu. O setTimeout sozinho avança só
// o tempo virtual, e o quadro pode não sair nos 2 s virtuais; o fetch de cada passo pausa o tempo virtual enquanto a
// rede responde, o que deixa o tempo real (e os quadros de tela) correr.
async function esperar(condicao, limiteMs = 2000) {
  const passoMs = 16;
  for (let espera = 0; espera < limiteMs; espera += passoMs) {
    if (condicao()) return true;
    await new Promise((resolver) => setTimeout(resolver, passoMs));
    await fetch('/testes/navegador.html', { cache: 'no-store' });
  }
  return Boolean(condicao());
}

// Card 7 na interface real: área de transferência, menus de layout, ordem z, arrasto entre bandas e frames. Cada
// comando é conferido como um passo: um desfazer volta exatamente ao XML de antes.
async function testarCard7() {
  const { documentos } = await import('/index/app/nucleo/documentos.js');
  const { serializarJrxml } = await import('/index/app/nucleo/xml.js');
  const { documento, app, canvas, caixa, geo, selecionados } = abrirGeometria(
    documentos,
    'card7.jrxml',
  );
  const xml = () => serializarJrxml(documento.doc, '\n');
  const quantidade = () => documento.doc.getElementsByTagName('reportElement').length;
  const rotuloDaBanda = (indice) => app.querySelectorAll('.divisor-rotulo')[indice];
  const ultimoAviso = () => [...app.querySelectorAll('.aviso-texto')].at(-1)?.textContent ?? '';
  const umPasso = (nome, antes) => {
    const depois = xml();
    documentos.desfazer(documento.id);
    verificar(`${nome}: um passo de desfazer`, xml() === antes && depois !== antes);
    documentos.refazer(documento.id);
  };
  canvas.focus();

  clicar(caixa(0));
  const copia = eventoDeAreaDeTransferencia(canvas, 'copy');
  verificar(
    'Ctrl+C: o fragmento XML vai em text/plain',
    copia.cancelado && /^<staticText xmlns="[^"]+">[\s\S]*<!\[CDATA\[a\]\]>/.test(copia.texto),
    copia.texto,
  );
  clicar(rotuloDaBanda(1));
  let antes = xml();
  eventoDeAreaDeTransferencia(canvas, 'paste', copia.texto);
  const colado = documento.doc.getElementsByTagName('band')[1].lastElementChild;
  verificar(
    'Ctrl+V na banda selecionada: entra no fim dela, com o y ajustado à banda e selecionado',
    quantidade() === 8 &&
      colado.localName === 'staticText' &&
      colado.firstElementChild.getAttribute('y') === '5' &&
      selecionados() === 1 &&
      caixa(7).classList.contains('selecionado'),
    xml(),
  );
  umPasso('colar', antes);

  clicar(rotuloDaBanda(1));
  antes = xml();
  const avisos = app.querySelectorAll('.aviso').length;
  eventoDeAreaDeTransferencia(canvas, 'paste', 'só texto <img src=x onerror="alert(9)">');
  verificar(
    'colar texto que não é JRXML: nada muda e o aviso é texto puro',
    xml() === antes &&
      app.querySelectorAll('.aviso').length === avisos + 1 &&
      ultimoAviso().startsWith('Nada colado: o texto não é JRXML') &&
      !app.querySelector('.avisos img'),
    ultimoAviso(),
  );
  const doStudio =
    '<staticText><reportElement x="0" y="0" width="60" height="12" uuid="0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0"/>' +
    '<text><![CDATA[<img src=x onerror=alert(8)>]]></text></staticText>';
  eventoDeAreaDeTransferencia(canvas, 'paste', doStudio);
  verificar(
    'aceites 3 e 4: colado de fora passa pelas conversões (sem uuid), com aviso, e o texto aparece como texto',
    !xml().includes('uuid') &&
      ultimoAviso().startsWith('Colado com ajustes para o JR 4.0.0: uuid removido') &&
      app.querySelector('.folha').textContent.includes('<img src=x onerror=alert(8)>') &&
      !app.querySelector('.folha img'),
    ultimoAviso(),
  );
  documentos.desfazer(documento.id);

  const passo = Number(app.querySelector('.campo-passo').value);
  clicar(caixa(7));
  antes = xml();
  verificar('Ctrl+D é consumido', tecla(canvas, 'd', { ctrlKey: true }));
  verificar(
    'Ctrl+D duplica um passo da grade para baixo e para a direita, e a cópia fica selecionada',
    quantidade() === 9 &&
      geo(8)[0] === 10 + passo &&
      geo(8)[1] === 5 + passo &&
      caixa(8).classList.contains('selecionado'),
    geo(8),
  );
  umPasso('duplicar', antes);

  clicar(caixa(8));
  antes = xml();
  const recorte = eventoDeAreaDeTransferencia(canvas, 'cut');
  verificar(
    'Ctrl+X copia e tira o elemento',
    recorte.cancelado &&
      recorte.texto.includes(`<reportElement x="${10 + passo}" y="${5 + passo}"`) &&
      quantidade() === 8,
  );
  umPasso('recortar', antes);
  documentos.desfazer(documento.id);
  documentos.desfazer(documento.id);

  clicar(caixa(0));
  antes = xml();
  verificar('Ctrl+Shift+] é consumido', tecla(canvas, '}', { ctrlKey: true, shiftKey: true }));
  const titulo = documento.doc.getElementsByTagName('band')[0];
  verificar(
    'trazer para frente: o elemento vai para o fim da banda (por cima)',
    titulo.lastElementChild.localName === 'staticText' &&
      caixa(5).classList.contains('selecionado'),
  );
  umPasso('trazer para frente', antes);
  clicar(caixa(5));
  const depoisDaFrente = xml();
  tecla(canvas, '}', { ctrlKey: true, shiftKey: true });
  verificar('trazer para frente de novo não grava nada', xml() === depoisDaFrente);
  tecla(canvas, '{', { ctrlKey: true, shiftKey: true });
  verificar(
    'enviar para trás volta ao começo',
    titulo.firstElementChild.localName === 'staticText',
  );
  documentos.desfazer(documento.id);
  documentos.desfazer(documento.id);

  const menu = (rotulo) =>
    [...app.querySelectorAll('.barra-ferramentas button')].find((b) =>
      b.textContent.startsWith(rotulo),
    );
  const itemDoMenu = (rotulo) =>
    [...document.querySelectorAll('.menu-de-layout:popover-open .menu-item')].find(
      (item) => item.textContent === rotulo,
    );
  clicar(caixa(0));
  menu('Alinhar').click();
  verificar(
    'menu Alinhar: com um elemento, só os itens da banda ficam ativos',
    itemDoMenu('À esquerda').disabled && !itemDoMenu('À base da banda').disabled,
  );
  itemDoMenu('À base da banda').click();
  verificar(
    'alinhar à base da banda: y = 100 − 20, e o foco volta ao canvas',
    geo(0)[1] === 80 &&
      document.activeElement === canvas &&
      !document.querySelector(':popover-open'),
    geo(0),
  );
  documentos.desfazer(documento.id);
  clicar(caixa(0));
  clicar(caixa(1), { shiftKey: true });
  antes = xml();
  menu('Alinhar').click();
  itemDoMenu('À esquerda').click();
  verificar(
    'alinhar à esquerda pelo principal (o último clicado)',
    geo(0)[0] === 200 && geo(1)[0] === 200,
  );
  umPasso('alinhar', antes);
  documentos.desfazer(documento.id);
  clicar(caixa(1));
  clicar(caixa(0), { shiftKey: true });
  menu('Tamanho').click();
  itemDoMenu('Mesmo tamanho').click();
  verificar('mesmo tamanho do principal', geo(1)[2] === 100 && geo(1)[3] === 20, geo(1));
  documentos.desfazer(documento.id);
  clicar(caixa(0));
  clicar(caixa(1), { shiftKey: true });
  clicar(caixa(2), { shiftKey: true });
  menu('Distribuir').click();
  itemDoMenu('Na horizontal').click();
  verificar('distribuir na horizontal: vãos iguais (x 180)', geo(1)[0] === 180, geo(1));
  documentos.desfazer(documento.id);

  // Arrasto entre contentores (DESENHO.md 2.3): o ponteiro sobre outra banda ou frame troca o contentor.
  canvas.focus();
  const escala = app.querySelector('.folha').getBoundingClientRect().width / 595;
  antes = xml();
  const inicio = centro(caixa(0));
  arrastar(caixa(0), inicio, 0, 100 * escala, { altKey: true }, { soltar: false });
  await esperar(() => app.querySelector('.destino-do-arrasto'));
  verificar(
    'arrasto sobre outra banda marca o destino',
    Boolean(app.querySelector('.destino-do-arrasto')),
  );
  ponteiro(window, 'pointerup', { x: inicio.x, y: inicio.y + 100 * escala }, { altKey: true });
  const detalhe = documento.doc.getElementsByTagName('band')[1];
  verificar(
    'soltar na banda de baixo troca o contentor e grava o y relativo a ela',
    detalhe.lastElementChild.localName === 'staticText' &&
      detalhe.lastElementChild.firstElementChild.getAttribute('y') === '5' &&
      caixa(7).classList.contains('selecionado'),
    xml(),
  );
  umPasso('mover para outra banda', antes);
  documentos.desfazer(documento.id);
  antes = xml();
  // Texto (x 10, y 5) para dentro do frame (x 300, y 10): 300 pt para a direita.
  arrastar(caixa(0), centro(caixa(0)), 300 * escala, 30 * escala, { altKey: true });
  const frame = documento.doc.getElementsByTagName('frame')[0];
  verificar(
    'soltar sobre um frame põe o elemento dentro dele, com x/y relativo ao frame',
    frame.lastElementChild.localName === 'staticText' &&
      frame.lastElementChild.firstElementChild.getAttribute('x') === '10' &&
      frame.lastElementChild.firstElementChild.getAttribute('y') === '25',
    xml(),
  );
  documentos.desfazer(documento.id);
  verificar('desfazer volta ao contentor de origem', xml() === antes);
  // O frame (80 de altura) não cabe no detail (50): fica no title.
  arrastar(caixa(2), centro(caixa(2)), 0, 80 * escala, { altKey: true }, { soltar: false });
  verificar(
    'o frame segue o ponteiro sobre a banda de baixo',
    await esperar(() => caixa(2).style.getPropertyValue('top') !== '10px'),
  );
  verificar(
    'destino onde o grupo não cabe não é marcado',
    !app.querySelector('.destino-do-arrasto'),
  );
  tecla(canvas, 'Escape');
  ponteiro(window, 'pointerup', centro(caixa(2)));

  const tela = telaDaAbaXml();
  clicar(caixa(0));
  tela.xml.click();
  antes = xml();
  eventoDeAreaDeTransferencia(document.body, 'paste', copia.texto);
  document.activeElement.blur();
  tecla(document.body, '}', { ctrlKey: true, shiftKey: true });
  verificar('com a aba XML à vista, colar e ordem z não agem no designer', xml() === antes);
  tela.designer.click();

  // Colar entre documentos: do arquivo com namespace para um com DTD, sem xmlns.
  const comDtd = documentos.abrir({
    nome: 'dtd.jrxml',
    texto: COM_DTD_PARA_COLAR,
    origem: { tipo: 'local' },
  });
  canvas.focus();
  clicar(rotuloDaBanda(0));
  eventoDeAreaDeTransferencia(canvas, 'paste', copia.texto);
  const saidaDtd = serializarJrxml(comDtd.doc, '\n');
  verificar(
    'aceite 2: colar em outro documento adota o namespace dele (DTD, sem xmlns)',
    saidaDtd.includes('<band height="60">\n\t\t\t<staticText>') && !saidaDtd.includes('xmlns'),
    saidaDtd,
  );
  documentos.fechar(comDtd.id);
  documentos.fechar(documento.id);
}

// Elementos de outro relatório: estilo, grupos e campos que o GEOMETRIA não tem (mesmo caso do geometria.test.mjs).
const COM_REFERENCIAS = `<textField evaluationTime="Group" evaluationGroup="Pedido">
	<reportElement style="X" x="0" y="0" width="80" height="12" printWhenGroupChanges="Pedido"/>
	<textFieldExpression><![CDATA["Pág. " + $F{NUNOTA}]]></textFieldExpression>
</textField>`;
const COM_TABELA = `<componentElement>
	<reportElement x="0" y="0" width="200" height="40"/>
	<jr:table><datasetRun subDataset="Itens"/><jr:column width="200"/></jr:table>
</componentElement>`;
const BANDA_IMEDIATA = `<jasperReport xmlns="${NS}" name="imediata" pageWidth="595" pageHeight="842" leftMargin="20" rightMargin="20" topMargin="30" bottomMargin="30">
	<detail>
		<band height="1000" splitType="Immediate">
			<staticText>
				<reportElement x="0" y="0" width="100" height="10"/>
				<text><![CDATA[topo]]></text>
			</staticText>
			<staticText>
				<reportElement x="0" y="900" width="100" height="20"/>
				<text><![CDATA[fundo]]></text>
			</staticText>
		</band>
	</detail>
</jasperReport>
`;

// Revisão do card 7: seta segurada antes dos comandos, referências do colado, limite das bandas Immediate, seleção
// depois de Ctrl+Z/Ctrl+Y pelo teclado, DOCTYPE no colado, linha de altura 0 no arrasto e Ctrl+] sem Shift.
async function testarRevisaoDoCard7() {
  const { documentos } = await import('/index/app/nucleo/documentos.js');
  const { serializarJrxml } = await import('/index/app/nucleo/xml.js');
  const { documento, app, canvas, caixa, geo, selecionados } = abrirGeometria(
    documentos,
    'revisao7.jrxml',
  );
  const xml = () => serializarJrxml(documento.doc, '\n');
  const quantidade = () => documento.doc.getElementsByTagName('reportElement').length;
  const avisos = () => [...app.querySelectorAll('.aviso-texto')].map((aviso) => aviso.textContent);
  const rotuloDaBanda = (indice) => app.querySelectorAll('.divisor-rotulo')[indice];
  const passo = Number(app.querySelector('.campo-passo').value);
  canvas.focus();

  clicar(caixa(0));
  tecla(canvas, 'ArrowRight');
  tecla(canvas, 'ArrowRight', { repeat: true });
  const recorte = eventoDeAreaDeTransferencia(canvas, 'cut');
  verificar(
    'seta segurada e Ctrl+X: recorta na posição da tela (x 12)',
    recorte.texto.includes('<reportElement x="12" y="5"') && quantidade() === 6,
    recorte.texto,
  );
  tecla(canvas, 'z', { ctrlKey: true });
  verificar(
    'Ctrl+Z pelo teclado depois de recortar: o elemento volta na posição da seta e selecionado',
    geo(0)[0] === 12 && caixa(0).classList.contains('selecionado') && selecionados() === 1,
    geo(0),
  );
  tecla(canvas, 'y', { ctrlKey: true });
  verificar('Ctrl+Y refaz o recorte sem seleção', quantidade() === 6 && selecionados() === 0);
  tecla(canvas, 'z', { ctrlKey: true });

  clicar(caixa(0));
  tecla(canvas, 'ArrowDown');
  tecla(canvas, 'ArrowDown', { repeat: true });
  tecla(canvas, 'd', { ctrlKey: true });
  verificar(
    'seta segurada e Ctrl+D: o original fica na posição da tela e a cópia parte dela',
    geo(0)[1] === 7 && geo(6)[0] === 12 + passo && geo(6)[1] === 7 + passo,
    `${geo(0)} ${geo(6)}`,
  );
  tecla(canvas, 'z', { ctrlKey: true });
  verificar(
    'Ctrl+Z depois de duplicar: sem a cópia e com o original selecionado',
    quantidade() === 7 && caixa(0).classList.contains('selecionado') && selecionados() === 1,
  );
  tecla(canvas, 'y', { ctrlKey: true });
  verificar(
    'Ctrl+Y depois de duplicar: a cópia volta selecionada',
    quantidade() === 8 && caixa(6).classList.contains('selecionado') && selecionados() === 1,
  );
  tecla(canvas, 'z', { ctrlKey: true });

  clicar(rotuloDaBanda(1));
  eventoDeAreaDeTransferencia(canvas, 'paste', COM_REFERENCIAS);
  const [ajustes, ausentes] = avisos().slice(-2);
  verificar(
    'colar de outro relatório: estilo e grupo ausentes saem com aviso, e o campo ausente é avisado',
    ajustes.includes('style="X" removido de textField') &&
      ajustes.includes('evaluationGroup="Pedido" removido') &&
      ajustes.includes('printWhenGroupChanges="Pedido" removido') &&
      ausentes === 'O relatório não declara $F{NUNOTA}: a compilação falha até que existam.' &&
      !/style="X"|Pedido/.test(xml()),
    `${ajustes} | ${ausentes}`,
  );
  verificar('o colado fica selecionado', caixa(7).classList.contains('selecionado'));
  tecla(canvas, 'z', { ctrlKey: true });
  verificar(
    'Ctrl+Z depois de colar: a banda de destino volta a ser a seleção',
    quantidade() === 7 &&
      app.querySelectorAll('.banda.selecionado').length === 1 &&
      selecionados() === 0,
  );
  tecla(canvas, 'y', { ctrlKey: true });
  verificar(
    'Ctrl+Y depois de colar: o colado volta selecionado',
    quantidade() === 8 && caixa(7).classList.contains('selecionado'),
  );
  tecla(canvas, 'z', { ctrlKey: true });

  let antes = xml();
  clicar(rotuloDaBanda(1));
  eventoDeAreaDeTransferencia(canvas, 'paste', COM_TABELA);
  verificar(
    'colar tabela com subDataset que o destino não tem: recusa com aviso',
    xml() === antes && avisos().at(-1).startsWith('Nada colado. O subDataset "Itens"'),
    avisos().at(-1),
  );
  for (const texto of [
    '<!DOCTYPE x [<!ENTITY e "a">]><line><reportElement x="0" y="0" width="9" height="0"/></line>',
    '<staticText><reportElement x="0" y="0" width="9" height="9"/><text>&xxe;</text></staticText>',
  ]) {
    eventoDeAreaDeTransferencia(canvas, 'paste', texto);
    verificar(
      `colar com DOCTYPE ou entidade: nada colado (${texto.slice(0, 20)})`,
      xml() === antes && avisos().at(-1).startsWith('Nada colado: o texto não é JRXML'),
      avisos().at(-1),
    );
  }

  verificar('Ctrl+] sem Shift não é atalho', !tecla(canvas, ']', { ctrlKey: true }));
  verificar('Ctrl+[ sem Shift não é atalho', !tecla(canvas, '[', { ctrlKey: true }));

  // Arrasto entre bandas: depois de Ctrl+Z, o elemento volta selecionado no title; Ctrl+Y, no detail.
  const escala = app.querySelector('.folha').getBoundingClientRect().width / 595;
  arrastar(caixa(0), centro(caixa(0)), 0, 100 * escala, { altKey: true });
  tecla(canvas, 'z', { ctrlKey: true });
  const titulo = documento.doc.getElementsByTagName('band')[0];
  verificar(
    'Ctrl+Z depois de mover de banda: volta ao title, selecionado',
    titulo.firstElementChild.localName === 'staticText' &&
      caixa(0).classList.contains('selecionado') &&
      selecionados() === 1,
  );
  tecla(canvas, 'y', { ctrlKey: true });
  verificar(
    'Ctrl+Y depois de mover de banda: de novo no detail, selecionado',
    documento.doc.getElementsByTagName('band')[1].lastElementChild.localName === 'staticText' &&
      caixa(6).classList.contains('selecionado'),
  );
  tecla(canvas, 'z', { ctrlKey: true });

  // Linha de altura 0 (no frame interno, y 62 na página) para o fundo do detail (130 a 180): para em 49, e não 50.
  const linha = caixa(5);
  const origem = centro(linha);
  // Alt só no movimento: no pointerdown sobre filho de frame, ele pegaria o frame.
  arrastar(linha, origem, 0, 117.5 * escala, {}, { soltar: false, noMovimento: { altKey: true } });
  const moveu = await esperar(() => linha.style.getPropertyValue('top') !== '2px');
  verificar(
    'arrasto da linha de altura 0 para outra banda: no gesto, ela para 1 pt antes do fundo',
    moveu && linha.style.getPropertyValue('top') === '119px',
    linha.style.getPropertyValue('top'),
  );
  ponteiro(window, 'pointerup', { x: origem.x, y: origem.y + 117.5 * escala }, { altKey: true });
  const detalhe = documento.doc.getElementsByTagName('band')[1];
  verificar(
    'a linha gravada no detail fica em y 49',
    detalhe.lastElementChild.localName === 'line' &&
      detalhe.lastElementChild.firstElementChild.getAttribute('y') === '49',
    xml(),
  );
  documentos.fechar(documento.id);

  const imediata = documentos.abrir({
    nome: 'imediata.jrxml',
    texto: BANDA_IMEDIATA,
    origem: { tipo: 'local' },
  });
  const textoDe = () => serializarJrxml(imediata.doc, '\n');
  canvas.focus();
  clicar(caixa(0));
  antes = textoDe();
  tecla(canvas, 'Delete');
  verificar(
    'Delete do elemento que segura a quebra da banda Immediate: recusado com aviso, seleção mantida',
    textoDe() === antes &&
      avisos().at(-1).startsWith('Nada mudou: a banda detail (altura 1000)') &&
      caixa(0).classList.contains('selecionado'),
    avisos().at(-1),
  );
  eventoDeAreaDeTransferencia(canvas, 'cut');
  verificar('Ctrl+X do mesmo elemento: recusado', textoDe() === antes);
  const menu = [...app.querySelectorAll('.barra-ferramentas button')].find((b) =>
    b.textContent.startsWith('Alinhar'),
  );
  menu.click();
  [...document.querySelectorAll('.menu-de-layout:popover-open .menu-item')]
    .find((item) => item.textContent === 'À base da banda')
    .click();
  verificar('alinhar o mesmo elemento à base da banda: recusado', textoDe() === antes);
  clicar(caixa(1));
  tecla(canvas, 'Delete');
  verificar('Delete do outro elemento, que não segura a quebra: grava', textoDe() !== antes);
  documentos.fechar(imediata.id);
}

// Os avisos dos testes anteriores se acumulam e encolhem a área do canvas até tirar as bandas da tela.
function dispensarAvisos(app) {
  app.querySelectorAll('.aviso button').forEach((fechar) => fechar.click());
}

// Card 8: paleta (Enter, arrastar e desenhar), padrões no DOM do Chrome e menu "Novo".
async function testarPaleta() {
  const { documentos } = await import('/index/app/nucleo/documentos.js');
  const { serializarJrxml } = await import('/index/app/nucleo/xml.js');
  const { documento, app, canvas } = abrirGeometria(documentos, 'paleta.jrxml');
  dispensarAvisos(app);
  const quantidade = () => documento.doc.getElementsByTagName('reportElement').length;
  const geoDe = (re) => ['x', 'y', 'width', 'height'].map((nome) => Number(re.getAttribute(nome)));
  const item = (tipo) => app.querySelector(`.paleta-item[data-tipo="${tipo}"]`);
  const itens = [...app.querySelectorAll('.paleta-item')];
  const lista = app.querySelector('.paleta-lista');
  // Ponto de tela de uma posição em pt dentro da banda (vale com qualquer zoom).
  const pontoNaBanda = (indice, x, y) => {
    const caixa = app.querySelectorAll('.banda')[indice].getBoundingClientRect();
    const escala = caixa.width / 555;
    return { x: caixa.left + (x + 0.2) * escala, y: caixa.top + (y + 0.2) * escala };
  };
  const ultimoDoTipo = (tipo) =>
    [...documento.doc.getElementsByTagName(tipo)].at(-1).getElementsByTagName('reportElement')[0];
  // Só o novo selecionado: o rótulo da caixa traz o tipo e a posição.
  const novoSelecionado = (tipo, x, y) => {
    const selecionados = app.querySelectorAll('.elemento.selecionado');
    const rotulo = selecionados[0]?.getAttribute('aria-label') ?? '';
    return (
      selecionados.length === 1 && rotulo.startsWith(tipo) && rotulo.endsWith(`x ${x}, y ${y}`)
    );
  };
  const estreita = matchMedia('(max-width: 1100px)').matches;
  const botaoDaLateral = app.querySelector('[title="Paleta e inspector"]');
  // Zoom 100% e rolagem no início: os pontos de tela abaixo precisam estar à vista.
  canvas.focus();
  tecla(canvas, '0', { ctrlKey: true });
  canvas.scrollTop = 0;
  canvas.scrollLeft = 0;
  // Tela estreita (Chrome headless): a lateral só aparece por cima do canvas, pelo botão da barra.
  verificar('tela estreita no Chrome headless (lateral por cima do canvas)', estreita);
  botaoDaLateral.click();

  verificar(
    'paleta: os 13 elementos (os 9 do iReport, 3 gráficos e o código de barras) numa barra vertical com uma parada de Tab',
    itens.length === 13 &&
      lista.getAttribute('role') === 'toolbar' &&
      itens.filter((b) => b.tabIndex === 0).length === 1,
    itens.map((b) => b.dataset.tipo).join(),
  );
  itens[0].focus();
  tecla(itens[0], 'ArrowDown');
  verificar('paleta: seta para baixo vai ao próximo item', document.activeElement === itens[1]);
  tecla(itens[1], 'End');
  verificar('paleta: End vai ao último item', document.activeElement === itens.at(-1));

  const antesDoEnter = quantidade();
  canvas.focus();
  tecla(canvas, 'Escape');
  item('staticText').focus();
  tecla(item('staticText'), 'Enter');
  verificar(
    'paleta: Enter sem banda nem frame selecionado não cria e avisa',
    quantidade() === antesDoEnter && app.querySelector('.avisos').textContent.includes('Selecione'),
  );
  clicar(app.querySelectorAll('.divisor-rotulo')[1]);
  item('staticText').focus();
  const enterTratado = tecla(item('staticText'), 'Enter');
  const criadoPeloEnter = ultimoDoTipo('staticText');
  verificar(
    'paleta: Enter insere no contentor selecionado (detail), fora do canto ocupado (0,0 → 10,10), e seleciona o novo',
    enterTratado &&
      quantidade() === antesDoEnter + 1 &&
      criadoPeloEnter.parentNode.parentNode.parentNode.localName === 'detail' &&
      geoDe(criadoPeloEnter).join() === '10,10,100,20' &&
      novoSelecionado('staticText', 10, 10),
    geoDe(criadoPeloEnter),
  );
  tecla(item('staticText'), 'Enter');
  verificar(
    'paleta: Enter seguido não empilha (20,20)',
    geoDe(ultimoDoTipo('staticText')).join() === '20,20,100,20' &&
      novoSelecionado('staticText', 20, 20),
    geoDe(ultimoDoTipo('staticText')),
  );
  documentos.desfazer(documento.id);
  documentos.desfazer(documento.id);
  verificar('paleta: cada criação é um passo de desfazer', quantidade() === antesDoEnter);

  // Revisão, item 1: soltar onde o designer não está à vista (a lateral por cima do canvas) não cria nada.
  const lateral = app.querySelector('.lateral-esquerda').getBoundingClientRect();
  const bandaDoTitulo = app.querySelectorAll('.banda')[0].getBoundingClientRect();
  const sobreALateral = { x: lateral.right - 4, y: bandaDoTitulo.top + 10 };
  const deTexto = centro(item('staticText'));
  const antesDaLateral = quantidade();
  arrastar(
    item('staticText'),
    deTexto,
    sobreALateral.x - deTexto.x,
    sobreALateral.y - deTexto.y,
    {},
    { soltar: false },
  );
  verificar(
    'soltar sobre a lateral aberta por cima do canvas: o ponto cai na banda pela conta da folha',
    sobreALateral.x > bandaDoTitulo.left && sobreALateral.x < bandaDoTitulo.right,
    `${sobreALateral.x} ${bandaDoTitulo.left}`,
  );
  verificar(
    'soltar sobre a lateral: o rótulo do arrasto marca "fora"',
    document.querySelector('.paleta-fantasma')?.hasAttribute('data-fora'),
  );
  ponteiro(window, 'pointerup', sobreALateral);
  verificar('soltar sobre a lateral não cria nada', quantidade() === antesDaLateral);
  botaoDaLateral.click();

  const destino = pontoNaBanda(0, 20, 50);
  const deItem = centro(item('ellipse'));
  ponteiro(item('ellipse'), 'pointerdown', deItem);
  ponteiro(window, 'pointermove', { x: deItem.x + 30, y: deItem.y });
  ponteiro(window, 'pointermove', destino);
  const fantasma = document.querySelector('.paleta-fantasma');
  verificar(
    'arrasto da paleta: rótulo segue o ponteiro',
    fantasma && !fantasma.hasAttribute('data-fora'),
  );
  const realcado = app.querySelectorAll('.destino-da-paleta');
  verificar(
    'card 18: o rótulo do arrasto mostra o tamanho e o destino, e o contentor de destino fica realçado',
    /^Elipse · 100×50 pt em band · /.test(fantasma?.textContent) &&
      realcado.length === 1 &&
      realcado[0].classList.contains('banda'),
    fantasma?.textContent,
  );
  ponteiro(window, 'pointerup', destino);
  verificar('card 18: soltar tira o realce do destino', !app.querySelector('.destino-da-paleta'));
  const solto = ultimoDoTipo('ellipse');
  verificar(
    'arrasto da paleta: solto na banda, cria no ponto (x 20, y 50) e seleciona',
    solto.parentNode.localName === 'ellipse' &&
      geoDe(solto).join() === '20,50,100,50' &&
      novoSelecionado('ellipse', 20, 50) &&
      !document.querySelector('.paleta-fantasma'),
    geoDe(solto),
  );
  verificar(
    'arrasto da paleta: não liga o modo de desenho',
    item('ellipse').getAttribute('aria-pressed') === 'false',
  );

  const noFrame = centro(app.querySelector('.elemento-frame'));
  const antesDoFrame = quantidade();
  arrastar(
    item('textField'),
    centro(item('textField')),
    noFrame.x - centro(item('textField')).x,
    noFrame.y - centro(item('textField')).y,
  );
  const noFrameCriado = [...documento.doc.getElementsByTagName('textField')].at(-1);
  verificar(
    'arrasto da paleta: solto sobre o frame, entra no frame com class String',
    quantidade() === antesDoFrame + 1 &&
      noFrameCriado.parentNode.localName === 'frame' &&
      noFrameCriado.getElementsByTagName('textFieldExpression')[0].getAttribute('class') ===
        'java.lang.String',
  );

  const antesDeFora = quantidade();
  const deImagem = centro(item('image'));
  arrastar(item('image'), deImagem, 0, 40);
  verificar('arrasto da paleta: solto fora das bandas não cria nada', quantidade() === antesDeFora);

  // Folha rolada para baixo da régua (400%): o ponto da régua cai na banda pela conta da folha, mas não está à vista.
  for (let passo = 0; passo < 5; passo++) tecla(canvas, '+', { ctrlKey: true });
  canvas.scrollTop = 200;
  const regua = app.querySelector('.regua-horizontal').getBoundingClientRect();
  const naRegua = { x: regua.left + regua.width / 2, y: regua.top + regua.height / 2 };
  const bandaSobARegua = [...app.querySelectorAll('.banda')].some((banda) => {
    const caixa = banda.getBoundingClientRect();
    return (
      naRegua.y > caixa.top &&
      naRegua.y < caixa.bottom &&
      naRegua.x > caixa.left &&
      naRegua.x < caixa.right
    );
  });
  const antesDaRegua = quantidade();
  arrastar(
    item('line'),
    centro(item('line')),
    naRegua.x - centro(item('line')).x,
    naRegua.y - centro(item('line')).y,
    {},
    { soltar: false },
  );
  const marcadoNaRegua = document.querySelector('.paleta-fantasma')?.hasAttribute('data-fora');
  ponteiro(window, 'pointerup', naRegua);
  verificar(
    'soltar sobre a régua, com a folha rolada por baixo dela, não cria nada e o rótulo marca "fora"',
    bandaSobARegua && marcadoNaRegua && quantidade() === antesDaRegua,
    `${bandaSobARegua} ${marcadoNaRegua} ${quantidade() - antesDaRegua}`,
  );
  tecla(canvas, '0', { ctrlKey: true });
  canvas.scrollTop = 0;

  // O click que segue um arrasto é ignorado até a próxima tarefa.
  await new Promise((resolver) => setTimeout(resolver, 0));
  item('rectangle').click();
  verificar(
    'desenhar: clique no item liga o modo (aria-pressed e cursor de mira)',
    item('rectangle').getAttribute('aria-pressed') === 'true' &&
      app.querySelector('.paleta-desenhando') !== null,
  );
  tecla(document.body, 'Escape');
  verificar(
    'desenhar: Esc desliga o modo',
    item('rectangle').getAttribute('aria-pressed') === 'false',
  );
  item('rectangle').click();
  const selecionadoAntes = app.querySelector('.elemento.selecionado');
  const inicio = pontoNaBanda(0, 20, 30);
  const fim = pontoNaBanda(0, 140, 90);
  ponteiro(canvas, 'pointerdown', inicio);
  ponteiro(window, 'pointermove', { x: (inicio.x + fim.x) / 2, y: (inicio.y + fim.y) / 2 });
  ponteiro(window, 'pointermove', fim);
  verificar('desenhar: retângulo de prévia na tela', document.querySelector('.paleta-retangulo'));
  verificar(
    'desenhar: o pointerdown não chega ao canvas (nem seleção nem laço)',
    app.querySelector('.elemento.selecionado') === selecionadoAntes && !app.querySelector('.laco'),
  );
  ponteiro(window, 'pointerup', fim);
  const desenhado = ultimoDoTipo('rectangle');
  verificar(
    'desenhar: cria com a caixa desenhada (x 20, y 30, 120 × 60) e desliga o modo',
    desenhado.parentNode.localName === 'rectangle' &&
      geoDe(desenhado).join() === '20,30,120,60' &&
      item('rectangle').getAttribute('aria-pressed') === 'false' &&
      !app.querySelector('.paleta-desenhando') &&
      novoSelecionado('rectangle', 20, 30),
    geoDe(desenhado),
  );

  // Revisão, item 2: no meio do desenho, Delete e Ctrl+Z não agem; o desenho termina normalmente.
  await new Promise((resolver) => setTimeout(resolver, 0));
  item('ellipse').click();
  const comElipses = quantidade();
  ponteiro(canvas, 'pointerdown', pontoNaBanda(0, 150, 10));
  ponteiro(window, 'pointermove', pontoNaBanda(0, 190, 40));
  const deleteBarrado = tecla(canvas, 'Delete');
  const depoisDoDelete = quantidade();
  const desfazerBarrado = tecla(canvas, 'z', { ctrlKey: true });
  verificar(
    'gesto da paleta: Delete e Ctrl+Z no meio do desenho são barrados e nada muda',
    deleteBarrado &&
      desfazerBarrado &&
      depoisDoDelete === comElipses &&
      quantidade() === comElipses,
    `${deleteBarrado} ${desfazerBarrado} ${depoisDoDelete - comElipses} ${quantidade() - comElipses}`,
  );
  ponteiro(window, 'pointerup', pontoNaBanda(0, 190, 40));
  verificar(
    'gesto da paleta: depois das teclas, soltar cria a elipse desenhada',
    quantidade() === comElipses + 1 && geoDe(ultimoDoTipo('ellipse')).join() === '150,10,40,30',
    geoDe(ultimoDoTipo('ellipse')),
  );

  // Contentor que saiu do documento no meio do gesto (desfazer por fora): nada é criado e o gesto termina.
  item('rectangle').click();
  ponteiro(canvas, 'pointerdown', pontoNaBanda(0, 20, 30));
  ponteiro(window, 'pointermove', pontoNaBanda(0, 60, 60));
  documentos.desfazer(documento.id);
  const semElipse = quantidade();
  // Exceção num ouvinte não sai do dispatchEvent: vai para o evento "error" da window.
  let erroNoSoltar = null;
  const guardarErro = (evento) => (erroNoSoltar = evento.error ?? evento.message);
  window.addEventListener('error', guardarErro);
  ponteiro(window, 'pointerup', pontoNaBanda(0, 60, 60));
  window.removeEventListener('error', guardarErro);
  verificar(
    'gesto da paleta: contentor fora do documento não cria e o gesto acaba',
    !erroNoSoltar &&
      quantidade() === semElipse &&
      !document.querySelector('.paleta-retangulo') &&
      // Com o gesto aberto, a captura da paleta barraria qualquer tecla (Alt+seta é reservada: ninguém mais trata).
      !tecla(canvas, 'ArrowLeft', { ctrlKey: true, altKey: true }),
    String(erroNoSoltar),
  );
  documentos.refazer(documento.id);

  // Revisão, item 5: linha desenhada da esquerda-baixo para a direita-cima.
  await new Promise((resolver) => setTimeout(resolver, 0));
  item('line').click();
  ponteiro(canvas, 'pointerdown', pontoNaBanda(0, 20, 90));
  ponteiro(window, 'pointermove', pontoNaBanda(0, 120, 40));
  ponteiro(window, 'pointerup', pontoNaBanda(0, 120, 40));
  const linha = ultimoDoTipo('line');
  verificar(
    'desenhar linha subindo: direction="BottomUp" e caixa 20,40 100 × 50',
    linha.parentNode.getAttribute('direction') === 'BottomUp' &&
      geoDe(linha).join() === '20,40,100,50',
    `${linha.parentNode.getAttribute('direction')} ${geoDe(linha)}`,
  );

  const abas = [...app.querySelectorAll('.abas-centrais [role="tab"]')];
  // Revisão, item 3: o modo de desenho cai quando a paleta fica indisponível.
  item('rectangle').click();
  abas[1].click();
  verificar(
    'modo de desenho desligado com a aba XML à vista',
    item('rectangle').getAttribute('aria-pressed') === 'false' &&
      !app.querySelector('.paleta-desenhando'),
  );
  verificar(
    'paleta: desabilitada com a aba XML à vista',
    itens.every((b) => b.disabled),
  );
  abas[0].click();
  verificar(
    'paleta: volta com o designer',
    itens.every((b) => !b.disabled),
  );

  // Padrões no DOM do Chrome: namespace certo (sem xmlns extra) e nenhuma ocorrência nova de compatibilidade.
  const { verificarCompatibilidade } = await import('/index/app/nucleo/compatibilidade.js');
  const { criar, ELEMENTOS_DA_PALETA } = await import('/index/app/nucleo/fabrica.js');
  const { analisarJrxml } = await import('/index/app/nucleo/xml.js');
  for (const amostra of ['pedido_venda.jrxml', 'etiqueta_produto.jrxml']) {
    const doc = analisarJrxml(await textoDaAmostra(amostra));
    const regras = (d) =>
      verificarCompatibilidade(d)
        .map((o) => o.regra)
        .sort()
        .join();
    const antes = regras(doc);
    const banda = [...doc.getElementsByTagName('band')].find(
      (b) => Number(b.getAttribute('height')) >= 100,
    );
    // Com DTD, o código de barras (componentElement) é recusado (card 19).
    const comDtd = !doc.documentElement.namespaceURI;
    for (const { tipo, tag } of ELEMENTOS_DA_PALETA) {
      if (!(comDtd && tag === 'componentElement')) criar(banda, tipo, { x: 10, y: 5 });
    }
    const saida = serializarJrxml(doc, '\n');
    verificar(
      `fábrica no Chrome: ${amostra} sem xmlns a mais e sem regra nova`,
      (saida.match(/xmlns=/g)?.length ?? 0) === (amostra.startsWith('etiqueta') ? 0 : 1) &&
        regras(analisarJrxml(saida)) === antes,
      regras(analisarJrxml(saida)),
    );
  }

  const novo = app.querySelector('[aria-controls="menu-novo"]');
  const menu = document.getElementById('menu-novo');
  novo.click();
  const opcoes = [...menu.querySelectorAll('[role="menuitem"]')];
  verificar(
    'Novo: abre o menu com o foco no primeiro item',
    !menu.hidden &&
      novo.getAttribute('aria-expanded') === 'true' &&
      document.activeElement === opcoes[0],
  );
  tecla(opcoes[0], 'Escape');
  verificar('Novo: Esc fecha e devolve o foco', menu.hidden && document.activeElement === novo);
  novo.click();
  tecla(opcoes[0], 'ArrowDown');
  document.activeElement.click();
  const atual = documentos.atual();
  verificar(
    'Novo: A4 paisagem abre um documento novo, sem alteração, desenhado no canvas',
    menu.hidden &&
      atual.nome === 'relatorio.jrxml' &&
      atual.doc.documentElement.getAttribute('pageWidth') === '842' &&
      !atual.alterado &&
      app.querySelectorAll('.banda').length === 8,
  );
}

// Card 9: Report Inspector. Relatório com definições, subDataset, grupo sem rodapé, frame, elemento desconhecido e
// seções ausentes.
const INSPECTOR = `<?xml version="1.0" encoding="UTF-8"?>
<jasperReport xmlns="${NS}" name="inspecao" columnWidth="555">
	<style name="Base"/>
	<subDataset name="DS">
		<field name="DSF" class="java.lang.String"/>
	</subDataset>
	<parameter name="PA" class="java.lang.String"/>
	<parameter name="PB" class="java.lang.String"/>
	<field name="CAMPO" class="java.lang.String"/>
	<variable name="TOTAL" class="java.lang.Integer"/>
	<group name="G1">
		<groupExpression><![CDATA[1]]></groupExpression>
		<groupHeader>
			<band height="20"/>
		</groupHeader>
	</group>
	<group name="G2">
		<groupExpression><![CDATA[2]]></groupExpression>
		<groupHeader>
			<band height="5"/>
		</groupHeader>
		<groupFooter>
			<band height="6"/>
		</groupFooter>
	</group>
	<title>
		<band height="100">
			<staticText>
				<reportElement x="0" y="0" width="100" height="20"/>
				<text><![CDATA[Primeiro]]></text>
			</staticText>
			<textField>
				<reportElement x="0" y="30" width="100" height="20"/>
				<textFieldExpression><![CDATA[$F{CAMPO}]]></textFieldExpression>
			</textField>
			<frame>
				<reportElement x="200" y="0" width="200" height="80"/>
				<staticText>
					<reportElement x="10" y="10" width="50" height="20"/>
					<text><![CDATA[Dentro]]></text>
				</staticText>
			</frame>
			<crosstab>
				<reportElement x="0" y="60" width="100" height="30"/>
			</crosstab>
		</band>
	</title>
	<detail>
		<band height="20"/>
		<band height="25"/>
	</detail>
	<summary>
		<band height="10"/>
	</summary>
</jasperReport>`;
const ORDEM_DO_INSPECTOR = [
  'Estilos',
  'Parâmetros',
  'Campos',
  'Variáveis',
  'Grupos',
  'subDatasets',
  'title',
  'pageHeader',
  'columnHeader',
  'groupHeader G1',
  'groupHeader G2',
  'detail 1',
  'detail 2',
  'groupFooter G2',
  'groupFooter G1',
  'columnFooter',
  'pageFooter',
  'lastPageFooter',
  'summary',
  'background',
  'noData',
];

function telaDoInspector() {
  const app = document.querySelector('.app');
  // Em tela estreita (headless 800x600) a lateral só aparece por cima do canvas; sem ela, o foco não entra na árvore.
  app.dataset.sobrepor = 'esquerda';
  const arvore = app.querySelector('[role="tree"]');
  const linhas = () => [...arvore.querySelectorAll('[role="treeitem"]')];
  const rotuloDe = (li) => li.querySelector(':scope > .arvore-linha .arvore-rotulo').textContent;
  return {
    app,
    arvore,
    linhas,
    rotuloDe,
    item: (texto) => linhas().find((li) => rotuloDe(li) === texto),
    topo: () => [...linhas()[0].querySelector(':scope > ul').children].map(rotuloDe),
    selecionadosNaArvore: () =>
      linhas()
        .filter((li) => li.getAttribute('aria-selected') === 'true')
        .map(rotuloDe),
    clicar: (li, opcoes = {}) =>
      li
        .querySelector(':scope > .arvore-linha .arvore-rotulo')
        .dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...opcoes })),
    foco: () => document.activeElement,
    rotuloDoFoco: () =>
      document.activeElement.getAttribute('role') === 'treeitem'
        ? rotuloDe(document.activeElement)
        : null,
  };
}

function nomesNaBanda(banda) {
  return [...banda.childNodes].filter((no) => no.nodeType === 1).map((no) => no.localName);
}

async function testarInspector() {
  const { documentos } = await import('/index/app/nucleo/documentos.js');
  const { serializarJrxml } = await import('/index/app/nucleo/xml.js');
  const documento = documentos.abrir({
    nome: 'inspector.jrxml',
    texto: INSPECTOR,
    origem: { tipo: 'local' },
  });
  const t = telaDoInspector();
  const { app, arvore } = t;
  const raizDoDoc = () => documento.doc.documentElement;
  const titulo = () => raizDoDoc().getElementsByTagName('title')[0].getElementsByTagName('band')[0];
  const xml = () => serializarJrxml(documento.doc, '\n');
  const canvas = app.querySelector('.canvas-rolagem');

  verificar(
    'inspector: role tree, itens treeitem, relatório aberto e uma parada de Tab',
    arvore?.getAttribute('aria-multiselectable') === 'true' &&
      t.linhas()[0].getAttribute('aria-expanded') === 'true' &&
      arvore.querySelectorAll('[role="treeitem"][tabindex="0"]').length === 1 &&
      t
        .linhas()
        .every(
          (li) =>
            li.parentNode.getAttribute('role') === 'tree' ||
            li.parentNode.getAttribute('role') === 'group',
        ),
  );
  verificar(
    'inspector: nós na ordem do iReport (rodapés dos grupos em ordem inversa)',
    JSON.stringify(t.topo()) === JSON.stringify(ORDEM_DO_INSPECTOR),
    JSON.stringify(t.topo()),
  );
  verificar(
    'inspector: seção ausente com Adicionar e elemento desconhecido como nó genérico',
    t.item('pageHeader').classList.contains('arvore-ausente') &&
      t.item('pageHeader').querySelector('.arvore-adicionar') &&
      t.item('crosstab')?.classList.contains('arvore-elemento'),
  );

  t.clicar(t.item('Primeiro'));
  const caixaPrimeiro = app.querySelector('.elemento-staticText');
  verificar(
    'inspector → canvas: clicar no item seleciona o elemento',
    caixaPrimeiro.classList.contains('selecionado') &&
      t.selecionadosNaArvore().join() === 'Primeiro',
  );
  t.clicar(t.item('$F{CAMPO}'), { ctrlKey: true });
  verificar(
    'inspector: Ctrl+clique soma à seleção (canvas e árvore)',
    app.querySelectorAll('.elemento.selecionado').length === 2 &&
      t.selecionadosNaArvore().length === 2,
    t.selecionadosNaArvore(),
  );
  t.clicar(t.item('Primeiro'), { shiftKey: true });
  verificar(
    'inspector: Shift+clique alterna como no canvas (tira o item da seleção)',
    t.selecionadosNaArvore().join() === '$F{CAMPO}' &&
      app.querySelectorAll('.elemento.selecionado').length === 1,
    t.selecionadosNaArvore(),
  );
  verificar(
    'inspector: frame começa recolhido',
    t.item('frame').getAttribute('aria-expanded') === 'false' && !t.item('Dentro'),
  );
  clicar(app.querySelector('.elemento-frame .elemento-staticText'));
  verificar(
    'canvas → inspector: clicar no filho do frame abre o frame e marca o item',
    t.item('frame').getAttribute('aria-expanded') === 'true' &&
      t.selecionadosNaArvore().join() === 'Dentro',
    t.selecionadosNaArvore(),
  );
  clicar(app.querySelector('.divisor-rotulo'));
  verificar(
    'canvas → inspector: clicar na banda marca a banda',
    t.selecionadosNaArvore().join() === 'title',
    t.selecionadosNaArvore(),
  );

  t.clicar(t.item('Parâmetros'));
  t.clicar(t.item('PA'));
  const painel = app.querySelector('[data-painel="propriedades"] .painel-corpo').textContent;
  verificar(
    'inspector: parâmetro selecionado vai para o painel, sem caixa no canvas',
    painel.includes('<parameter>') &&
      painel.includes('PA') &&
      !app.querySelector('.selecionado') &&
      t.selecionadosNaArvore().join() === 'PA',
  );

  // Teclado de tree.
  const raiz = t.linhas()[0];
  raiz.focus();
  tecla(raiz, 'ArrowDown');
  verificar(
    'teclado: seta para baixo vai ao próximo item',
    t.rotuloDoFoco() === 'Estilos',
    t.rotuloDoFoco(),
  );
  tecla(t.foco(), 'ArrowRight');
  verificar(
    'teclado: seta para a direita abre o item',
    t.item('Estilos').getAttribute('aria-expanded') === 'true' && t.rotuloDoFoco() === 'Estilos',
  );
  tecla(t.foco(), 'ArrowRight');
  verificar(
    'teclado: seta para a direita no item aberto vai ao primeiro filho e seleciona',
    t.rotuloDoFoco() === 'Base' && t.selecionadosNaArvore().join() === 'Base',
  );
  tecla(t.foco(), 'ArrowLeft');
  verificar('teclado: seta para a esquerda vai ao pai', t.rotuloDoFoco() === 'Estilos');
  tecla(t.foco(), 'ArrowLeft');
  verificar(
    'teclado: seta para a esquerda fecha o item aberto',
    t.item('Estilos').getAttribute('aria-expanded') === 'false' && t.rotuloDoFoco() === 'Estilos',
  );
  tecla(t.foco(), 'End');
  verificar(
    'teclado: End vai ao último item visível',
    t.rotuloDoFoco() === 'noData',
    t.rotuloDoFoco(),
  );
  tecla(t.foco(), 'Home');
  verificar('teclado: Home vai ao relatório', t.foco() === t.linhas()[0]);
  tecla(t.foco(), 'd');
  verificar(
    'teclado: tipo-para-buscar vai ao primeiro "d" visível e seleciona',
    t.rotuloDoFoco() === 'Dentro' && t.selecionadosNaArvore().join() === 'Dentro',
    t.rotuloDoFoco(),
  );
  tecla(t.foco(), 'd');
  verificar(
    'teclado: a mesma letra de novo vai ao próximo',
    t.rotuloDoFoco() === 'detail 1',
    t.rotuloDoFoco(),
  );
  await new Promise((resolver) => setTimeout(resolver, 800)); // pausa: a busca recomeça
  tecla(t.foco(), 'g');
  tecla(t.foco(), 'r');
  tecla(t.foco(), 'o');
  tecla(t.foco(), 'u');
  tecla(t.foco(), 'p');
  tecla(t.foco(), 'f');
  verificar(
    'teclado: letras seguidas formam o prefixo',
    t.rotuloDoFoco() === 'groupFooter G2',
    t.rotuloDoFoco(),
  );
  tecla(t.foco(), 'ArrowUp', { ctrlKey: true });
  verificar(
    'teclado: Ctrl+seta só move o foco',
    t.rotuloDoFoco() === 'detail 2' && t.selecionadosNaArvore().join() === 'groupFooter G2',
  );
  tecla(t.foco(), 'Enter');
  verificar(
    'teclado: Enter seleciona o item do foco',
    t.selecionadosNaArvore().join() === 'detail 2',
  );
  verificar(
    'teclado: uma parada de Tab, no item do foco, e Tab sai da árvore',
    arvore.querySelectorAll('[tabindex="0"]').length === 1 &&
      t.foco().tabIndex === 0 &&
      !tecla(t.foco(), 'Tab'),
  );
  t.clicar(t.item('Primeiro'));
  t.item('Primeiro').focus();
  tecla(t.foco(), 'ArrowDown', { ctrlKey: true });
  tecla(t.foco(), ' ', { ctrlKey: true });
  const comEspaco = t.selecionadosNaArvore().join();
  tecla(t.foco(), 'Enter', { ctrlKey: true });
  verificar(
    'teclado: Ctrl+Espaço soma o item do foco e Ctrl+Enter tira',
    comEspaco === 'Primeiro,$F{CAMPO}' && t.selecionadosNaArvore().join() === 'Primeiro',
    `${comEspaco} · ${t.selecionadosNaArvore()}`,
  );
  const elementosAntes = titulo().getElementsByTagName('reportElement').length;
  tecla(t.foco(), 'Delete');
  verificar(
    'teclado: Delete no item do foco fora da seleção não exclui nada',
    t.rotuloDoFoco() === '$F{CAMPO}' &&
      titulo().getElementsByTagName('reportElement').length === elementosAntes,
  );

  // Menu de contexto, Subir e Descer.
  t.clicar(t.item('Primeiro'));
  t.item('Primeiro').focus();
  const antes = xml();
  tecla(t.foco(), 'F10', { shiftKey: true });
  let menu = document.querySelector('.menu-contexto[role="menu"]');
  const acao = (rotulo) =>
    [...menu.querySelectorAll('[role="menuitem"]')].find((b) => b.textContent === rotulo);
  verificar(
    'menu: Shift+F10 abre o menu com Novo, Renomear, Excluir, Subir e Descer e foca o primeiro ativo',
    menu &&
      [...menu.children].map((b) => b.textContent).join() ===
        'Novo,Renomear,Excluir,Subir,Descer' &&
      acao('Subir').getAttribute('aria-disabled') === 'true' &&
      !acao('Descer').hasAttribute('aria-disabled') &&
      document.activeElement === acao('Excluir'),
  );
  tecla(document.activeElement, 'ArrowDown');
  const focoNoDesabilitado = document.activeElement === acao('Subir');
  acao('Novo').click();
  verificar(
    'menu: desabilitados com aria-disabled ficam focáveis, mostram o motivo e não agem',
    focoNoDesabilitado &&
      !acao('Subir').disabled &&
      acao('Novo').title ===
        'Novo e Renomear valem para estilos, parâmetros, campos, variáveis e grupos' &&
      document.querySelector('.menu-contexto[role="menu"]') === menu,
  );
  tecla(document.activeElement, 'ArrowDown');
  verificar('menu: seta continua até o próximo', document.activeElement === acao('Descer'));
  acao('Descer').click();
  const depois = xml();
  verificar(
    'Descer: muda só a ordem dos irmãos',
    nomesNaBanda(titulo()).join() === 'textField,staticText,frame,crosstab' &&
      antes !== depois &&
      antes.split('\n').sort().join('\n') === depois.split('\n').sort().join('\n'),
    nomesNaBanda(titulo()),
  );
  verificar(
    'Descer: menu fecha, o foco segue o item e a seleção fica',
    !document.querySelector('.menu-contexto[role="menu"]') &&
      t.rotuloDoFoco() === 'Primeiro' &&
      t.selecionadosNaArvore().join() === 'Primeiro',
    t.rotuloDoFoco(),
  );
  // Rolagem fora do topo, com o item selecionado à vista (o inspector rola até a seleção restaurada).
  arvore.closest('.painel-corpo').scrollTop = 30;
  t.item('Primeiro').firstChild.scrollIntoView({ block: 'nearest' });
  const rolagem = arvore.closest('.painel-corpo').scrollTop;
  tecla(t.foco(), 'z', { ctrlKey: true });
  verificar(
    'desfazer: volta a ordem num passo e mantém expansão (Parâmetros, frame), rolagem e seleção',
    xml() === antes &&
      t.item('Parâmetros').getAttribute('aria-expanded') === 'true' &&
      t.item('frame').getAttribute('aria-expanded') === 'true' &&
      arvore.closest('.painel-corpo').scrollTop === rolagem &&
      t.selecionadosNaArvore().join() === 'Primeiro' &&
      t.rotuloDoFoco() === 'Primeiro',
    `${t.item('Parâmetros').getAttribute('aria-expanded')} ${arvore.closest('.painel-corpo').scrollTop}/${rolagem} ${t.selecionadosNaArvore()} ${t.rotuloDoFoco()}`,
  );
  tecla(t.foco(), 'ContextMenu');
  menu = document.querySelector('.menu-contexto[role="menu"]');
  tecla(document.activeElement, 'Escape');
  verificar(
    'menu: Esc fecha e devolve o foco ao item',
    !document.querySelector('.menu-contexto[role="menu"]') && t.rotuloDoFoco() === 'Primeiro',
  );
  t.item('PB').dispatchEvent(
    new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 50, clientY: 50 }),
  );
  menu = document.querySelector('.menu-contexto[role="menu"]');
  verificar(
    'menu: clique direito seleciona o item; parâmetro sobe e tem Novo, Renomear e Excluir (card 13)',
    t.selecionadosNaArvore().join() === 'PB' &&
      !acao('Subir').hasAttribute('aria-disabled') &&
      acao('Descer').getAttribute('aria-disabled') === 'true' &&
      ['Novo', 'Renomear', 'Excluir'].every(
        (rotulo) => !acao(rotulo).hasAttribute('aria-disabled'),
      ),
  );
  acao('Subir').click();
  verificar(
    'Subir: parâmetro troca com o vizinho',
    [...raizDoDoc().getElementsByTagName('parameter')].map((p) => p.getAttribute('name')).join() ===
      'PB,PA',
  );
  tecla(t.foco(), 'z', { ctrlKey: true });

  // Adicionar seção ausente: pelo botão e por Enter no item.
  t.item('columnHeader').querySelector('.arvore-adicionar').click();
  verificar(
    'Adicionar pelo botão: cria a seção',
    t.item('columnHeader').classList.contains('arvore-banda') &&
      raizDoDoc().getElementsByTagName('columnHeader').length === 1,
  );
  tecla(t.foco(), 'z', { ctrlKey: true });
  t.item('pageHeader').focus();
  tecla(t.foco(), 'Enter');
  const filhosDaRaiz = [...raizDoDoc().childNodes]
    .filter((no) => no.nodeType === 1)
    .map((no) => no.localName);
  const banda = raizDoDoc().getElementsByTagName('pageHeader')[0]?.getElementsByTagName('band')[0];
  verificar(
    'Adicionar por Enter: cria a banda na posição do esquema e a seleciona',
    filhosDaRaiz.indexOf('pageHeader') === filhosDaRaiz.indexOf('title') + 1 &&
      banda?.getAttribute('height') === '50' &&
      t.item('pageHeader').classList.contains('arvore-banda') &&
      t.selecionadosNaArvore().join() === 'pageHeader',
    filhosDaRaiz,
  );
  tecla(t.foco(), 'z', { ctrlKey: true });
  verificar(
    'Adicionar: desfazer volta a seção ausente',
    t.item('pageHeader').classList.contains('arvore-ausente') && xml() === antes,
  );

  // Delete na árvore.
  t.clicar(t.item('crosstab'));
  t.item('crosstab').focus();
  tecla(t.foco(), 'Delete');
  verificar(
    'Delete na árvore exclui o elemento',
    !t.item('crosstab') && !raizDoDoc().getElementsByTagName('crosstab').length,
  );
  // Revisão: depois do Delete na árvore, a próxima seleção pelo canvas não puxa o foco de volta para a árvore.
  await new Promise((resolver) => setTimeout(resolver, 0));
  canvas.focus();
  tecla(canvas, 'Tab');
  verificar(
    'Delete na árvore e depois Tab no canvas: o foco continua no canvas',
    document.activeElement === canvas && app.querySelector('.elemento.selecionado'),
  );
  tecla(canvas, 'z', { ctrlKey: true });

  // Arrastar campo para uma banda: o evento leva o campo e o alvo do card 4, e o card 13 cria o text field.
  t.clicar(t.item('Campos'));
  const campo = t.item('CAMPO');
  const transferencia = new DataTransfer();
  campo.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: transferencia }));
  const caixaDaBanda = app.querySelectorAll('.banda')[0].getBoundingClientRect();
  const ponto = { clientX: caixaDaBanda.right - 3, clientY: caixaDaBanda.bottom - 3 };
  let recebido = null;
  document.addEventListener('irw:soltar-do-inspector', (evento) => (recebido = evento.detail), {
    once: true,
  });
  const sobre = new DragEvent('dragover', {
    bubbles: true,
    cancelable: true,
    dataTransfer: transferencia,
    ...ponto,
  });
  canvas.dispatchEvent(sobre);
  canvas.dispatchEvent(
    new DragEvent('drop', {
      bubbles: true,
      cancelable: true,
      dataTransfer: transferencia,
      ...ponto,
    }),
  );
  verificar(
    'arrastar campo para a banda: dragover aceita e o drop avisa com o campo e o contentor',
    campo.draggable &&
      sobre.defaultPrevented &&
      recebido?.no === raizDoDoc().getElementsByTagName('field')[1] &&
      recebido.contentor === titulo() &&
      Number.isInteger(recebido.x),
    JSON.stringify(recebido && { x: recebido.x, y: recebido.y }),
  );
  const criado = [...titulo().getElementsByTagName('textField')].at(-1);
  verificar(
    'arrastar campo para a banda: cria o text field do campo, selecionado (card 13)',
    criado?.getElementsByTagName('textFieldExpression')[0].textContent === '$F{CAMPO}' &&
      t.selecionadosNaArvore().join() === '$F{CAMPO}' &&
      titulo().getElementsByTagName('textField').length === 2,
  );
  tecla(canvas, 'z', { ctrlKey: true });
  delete app.dataset.sobrepor;
}

// Arquivo com DTD (sem namespace): mesma árvore, seções ausentes da etiqueta e Adicionar sem namespace.
async function testarInspectorComDtd() {
  const { documentos } = await import('/index/app/nucleo/documentos.js');
  const documento = documentos.abrir({
    nome: 'etiqueta_produto.jrxml',
    texto: await textoDaAmostra('etiqueta_produto.jrxml'),
    origem: { tipo: 'local' },
  });
  const t = telaDoInspector();
  const topo = t.topo();
  verificar(
    'DTD: árvore da etiqueta com as bandas e as seções ausentes',
    topo.slice(-9).join() ===
      'title,pageHeader,columnHeader,detail,columnFooter,pageFooter,lastPageFooter,summary,background,noData'
        .split(',')
        .slice(-9)
        .join() && t.item('lastPageFooter').classList.contains('arvore-ausente'),
    JSON.stringify(topo),
  );
  t.item('lastPageFooter').focus();
  tecla(t.foco(), 'Enter');
  const secao = documento.doc.documentElement.getElementsByTagName('lastPageFooter')[0];
  verificar(
    'DTD: Adicionar cria a seção sem namespace, depois do pageFooter',
    secao?.namespaceURI === null &&
      secao.getElementsByTagName('band')[0]?.namespaceURI === null &&
      secao.previousSibling.previousSibling.localName === 'pageFooter',
  );
  delete t.app.dataset.sobrepor;
}

async function testarXssNoInspector() {
  const { documentos } = await import('/index/app/nucleo/documentos.js');
  documentos.abrir({
    nome: 'xss.jrxml',
    texto: await textoDaAmostra('xss.jrxml'),
    origem: { tipo: 'local' },
  });
  const t = telaDoInspector();
  for (const rotulo of ['Estilos', 'Campos']) t.clicar(t.item(rotulo));
  const texto =
    t.arvore.textContent +
    t
      .linhas()
      .map((li) => li.title)
      .join('\n');
  verificar(
    'XSS no inspector: nomes e textos do arquivo aparecem como texto',
    PAYLOADS_DO_XSS.every((payload) => texto.includes(payload)) &&
      !t.arvore.querySelector('script, img, iframe'),
  );
  delete t.app.dataset.sobrepor;
}

// 1.000 elementos numa banda (DESENHO.md 1.3): abrir e uma edição gravada com a árvore aberta na banda. Medido no
// Chrome: abrir 75 ms e editar 55 ms (registro do card 9); o limite fica perto disso.
const LIMITE_DE_DESEMPENHO_MS = 150;
async function testarDesempenhoDoInspector() {
  const { documentos } = await import('/index/app/nucleo/documentos.js');
  const elementos = Array.from(
    { length: 1000 },
    (_, i) =>
      `<staticText><reportElement x="${(i % 10) * 50}" y="${Math.floor(i / 10) * 7}" width="40" height="6"/><text><![CDATA[t${i}]]></text></staticText>`,
  ).join('\n');
  const texto = `<jasperReport xmlns="${NS}" name="mil" columnWidth="555"><title><band height="720">${elementos}</band></title></jasperReport>`;
  const inicio = performance.now();
  const documento = documentos.abrir({ nome: 'mil.jrxml', texto, origem: { tipo: 'local' } });
  const abrir = performance.now() - inicio;
  const t = telaDoInspector();
  const ultimo = t.item('t999');
  t.clicar(ultimo);
  const inicioDaEdicao = performance.now();
  tecla(t.item('t999'), 'F10', { shiftKey: true });
  [...document.querySelectorAll('.menu-contexto [role="menuitem"]')]
    .find((b) => b.textContent === 'Subir')
    .click();
  const editar = performance.now() - inicioDaEdicao;
  verificar(
    `desempenho com 1.000 elementos: abrir ${abrir.toFixed(0)} ms, Subir ${editar.toFixed(0)} ms (limite 150)`,
    // 1.000 elementos, relatório, banda e as categorias (Grupos aparece sempre desde o card 13).
    t.linhas().length === 1016 &&
      abrir < LIMITE_DE_DESEMPENHO_MS &&
      editar < LIMITE_DE_DESEMPENHO_MS &&
      documento.doc.getElementsByTagName('staticText')[998].textContent === 't999',
    `${t.linhas().length} itens`,
  );
  delete t.app.dataset.sobrepor;
}

// Card 10: painel de propriedades, barra de texto e edição no lugar, na interface real.
const PROPRIEDADES = `<jasperReport xmlns="${NS}" name="prop" columnWidth="555">
	<style name="base" fontSize="9"/>
	<title>
		<band height="80">
			<staticText>
				<reportElement x="10" y="5" width="100" height="20"/>
				<textElement>
					<font isBold="true"/>
				</textElement>
				<text><![CDATA[Um]]></text>
			</staticText>
			<staticText>
				<reportElement x="10" y="30" width="100" height="20" style="base"/>
				<text><![CDATA[Dois]]></text>
			</staticText>
			<textField>
				<reportElement x="200" y="5" width="100" height="20"/>
				<textFieldExpression class="java.lang.String"><![CDATA[$P{X}]]></textFieldExpression>
			</textField>
		</band>
	</title>
</jasperReport>`;

// Uma volta de tarefa (o foco e os ouvintes adiados do painel).
const proximaTarefa = () => new Promise((resolver) => setTimeout(resolver, 0));

function confirmarCampo(campo, valor) {
  campo.value = valor;
  campo.dispatchEvent(new Event('change', { bubbles: true }));
}

async function testarPropriedades() {
  const { documentos } = await import('/index/app/nucleo/documentos.js');
  const { serializarJrxml } = await import('/index/app/nucleo/xml.js');
  const { definicao } = await import('/index/app/nucleo/esquema.js');
  const documento = documentos.abrir({
    nome: 'prop.jrxml',
    texto: PROPRIEDADES,
    origem: { tipo: 'local' },
  });
  const app = document.querySelector('.app');
  const canvas = app.querySelector('.canvas-rolagem');
  const painel = app.querySelector('[data-painel="propriedades"] .painel-corpo');
  const barra = app.querySelector('.barra-texto');
  const caixa = (indice) => app.querySelectorAll('.elemento')[indice];
  const campo = (id) => document.getElementById(`irw-prop-${id}`);
  const xml = () => serializarJrxml(documento.doc, '\n');
  const textos = () => documento.doc.getElementsByTagName('staticText');
  const desfazer = async () => {
    canvas.focus();
    tecla(canvas, 'z', { ctrlKey: true });
    await proximaTarefa();
  };
  canvas.focus();
  clicar(caixa(0));
  await proximaTarefa();
  verificar(
    'propriedades: título com a tag do selecionado',
    painel.querySelector('.prop-titulo')?.textContent === '<staticText>',
  );
  verificar(
    'propriedades: todo campo tem <label for> real',
    [...painel.querySelectorAll('input:not([type=color]), select, textarea')].every((c) =>
      painel.querySelector(`label[for="${c.id}"]`),
    ),
  );
  const tamanho = campo('textElement-font-size');
  verificar(
    'propriedades: valor padrão aparece distinto do explícito',
    tamanho.value === '' &&
      tamanho.placeholder === '10 (padrão)' &&
      tamanho.closest('.prop-linha').dataset.estado === 'herdado' &&
      campo('textElement-font-isBold').closest('.prop-linha').dataset.estado === 'explicito',
    `${tamanho.value}|${tamanho.placeholder}`,
  );
  const modo = campo('reportElement-mode');
  verificar(
    'propriedades: enumeração vem do esquema',
    JSON.stringify([...modo.options].slice(1).map((o) => o.value)) ===
      JSON.stringify(
        definicao(documento.doc.getElementsByTagName('reportElement')[0]).atributos.mode.valores,
      ),
  );

  const antes = xml();
  tamanho.value = '1';
  tamanho.dispatchEvent(new Event('input', { bubbles: true }));
  tamanho.value = '14';
  tamanho.dispatchEvent(new Event('input', { bubbles: true }));
  verificar(
    'propriedades: digitar não grava nem cria passo',
    xml() === antes && !documento.historico.podeDesfazer(),
  );
  tamanho.dispatchEvent(new Event('change', { bubbles: true }));
  await proximaTarefa();
  const depois = xml();
  verificar(
    'propriedades: confirmar grava só o atributo, num passo',
    depois.includes('<font size="14" isBold="true"/>') &&
      depois.split('\n').filter((linha, i) => linha !== antes.split('\n')[i]).length === 1,
  );
  await desfazer();
  verificar('propriedades: um desfazer volta ao original', xml() === antes);

  confirmarCampo(campo('textElement-font-size'), '10.5');
  await proximaTarefa();
  verificar(
    'propriedades: número inválido não grava e mostra o erro',
    xml() === antes &&
      /inteiro/.test(document.getElementById('irw-prop-textElement-font-size-erro').textContent),
  );

  document.getElementById('irw-prop-textElement-font-isBold-restaurar').click();
  await proximaTarefa();
  verificar(
    'propriedades: ↺ remove o atributo',
    xml().includes('<font/>') && !xml().includes('isBold'),
  );
  confirmarCampo(campo('box-leftPen-lineColor'), '#00ff00');
  await proximaTarefa();
  verificar(
    'propriedades: borda por lado grava só a caneta do lado',
    /<box><leftPen lineColor="#00FF00"\/><\/box>/.test(xml()),
  );

  clicar(caixa(1), { shiftKey: true });
  await proximaTarefa();
  const y = campo('reportElement-y');
  verificar(
    'seleção múltipla: só as comuns e "—" no valor divergente',
    painel.querySelector('.prop-titulo').textContent === '2 selecionados' &&
      y.value === '' &&
      y.placeholder === '—' &&
      campo('reportElement-x').value === '10',
  );
  const passoAntes = xml();
  confirmarCampo(campo('textElement-font-size'), '11');
  await proximaTarefa();
  verificar(
    'seleção múltipla: grava em todos num passo',
    [...textos()].every((no) => no.getElementsByTagName('font')[0]?.getAttribute('size') === '11'),
  );
  await desfazer();
  verificar('seleção múltipla: um desfazer volta os dois', xml() === passoAntes);

  clicar(caixa(1));
  await proximaTarefa();
  verificar(
    'propriedades: herdado do estilo mostra a origem',
    campo('textElement-font-size').placeholder === '9 (estilo base)',
    campo('textElement-font-size').placeholder,
  );
  verificar('barra de texto: habilitada com texto selecionado', !barra.disabled);
  canvas.focus();
  tecla(canvas, 'b', { ctrlKey: true });
  await proximaTarefa();
  verificar(
    'barra de texto: Ctrl+B grava isBold e marca o botão',
    /<font isBold="true"\/>\s*<\/textElement>\s*<text><!\[CDATA\[Dois/.test(xml()) &&
      barra.querySelector('[title^="Negrito"]').getAttribute('aria-pressed') === 'true',
  );
  barra.querySelector('[title="Centralizar"]').click();
  await proximaTarefa();
  verificar(
    'barra de texto: alinhamento',
    /<textElement textAlignment="Center">\s*<font isBold="true"\/>\s*<\/textElement>\s*<text><!\[CDATA\[Dois/.test(
      xml(),
    ),
  );

  canvas.focus();
  verificar(
    'edição no lugar: Enter abre o editor no texto fixo',
    tecla(canvas, 'Enter') && document.activeElement.classList.contains('edicao-no-lugar'),
  );
  const editor = document.activeElement;
  editor.value = 'Dois <b>&</b>';
  tecla(editor, 'Enter');
  await proximaTarefa();
  verificar(
    'edição no lugar: Enter grava o texto num passo e devolve o foco ao canvas',
    xml().includes('<text><![CDATA[Dois <b>&</b>]]></text>') && document.activeElement === canvas,
  );
  tecla(canvas, 'F2');
  document.activeElement.value = 'descartado';
  tecla(document.activeElement, 'Escape');
  await proximaTarefa();
  verificar(
    'edição no lugar: Esc cancela',
    !xml().includes('descartado') && app.querySelectorAll('.edicao-no-lugar').length === 0,
  );

  clicar(caixa(2));
  await proximaTarefa();
  canvas.focus();
  tecla(canvas, 'F2');
  await proximaTarefa();
  // Card 14: o F2 no campo de texto abre o editor de expressão, e não mais o campo Expressão do painel.
  const editorDeExpressao = document.querySelector('.dialogo-expressao');
  verificar(
    'edição no lugar: F2 no campo de texto abre o editor de expressão com a expressão dele',
    editorDeExpressao.open &&
      document.activeElement?.id === 'irw-expr-texto' &&
      document.activeElement.value === '$P{X}',
  );
  document.getElementById('irw-expr-cancelar').click();
  verificar(
    'editor de expressão: Cancelar fecha e devolve o foco ao canvas',
    !editorDeExpressao.open && document.activeElement === canvas,
  );

  document.getElementById('irw-prop-transformar').click();
  await proximaTarefa();
  verificar(
    'transformar: campo de texto vira texto fixo e continua selecionado',
    documento.doc.getElementsByTagName('textField').length === 0 &&
      painel.querySelector('.prop-titulo').textContent === '<staticText>' &&
      xml().includes('<text><![CDATA[$P{X}]]></text>'),
  );

  clicar(app.querySelector('.divisor-rotulo'));
  await proximaTarefa();
  verificar(
    'barra de texto: fica desabilitada sem texto selecionado',
    barra.disabled && !barra.hidden,
  );
  verificar('banda com namespace tem splitType', Boolean(campo('-splitType')));
  const comDtd = documentos.abrir({
    nome: 'prop-dtd.jrxml',
    texto: PROPRIEDADES.replace(` xmlns="${NS}"`, '').replace(
      '<jasperReport',
      `${DOCTYPE_DA_ETIQUETA}\n<jasperReport`,
    ),
    origem: { tipo: 'local' },
  });
  clicar(app.querySelector('.divisor-rotulo'));
  await proximaTarefa();
  verificar(
    'banda com DTD não oferece splitType',
    comDtd.doc && !campo('-splitType') && Boolean(campo('-height')),
  );
}

// Revisão do card 10: limites do card 4 no painel, editor no lugar e campo do painel durante redesenho (Ctrl+roda),
// clique fora com o editor aberto, ↺ só com valor explícito, barra de texto como toolbar e com o herdado.
const REVISAO_DO_CARD_10 = `<jasperReport xmlns="${NS}" name="rev10" columnWidth="555" pageHeight="842" topMargin="30" bottomMargin="30">
	<style name="base" fontSize="9"/>
	<title>
		<band height="60">
			<staticText>
				<reportElement x="10" y="5" width="100" height="20"/>
				<text><![CDATA[Um]]></text>
			</staticText>
			<staticText>
				<reportElement x="10" y="30" width="100" height="20" style="base"/>
				<text><![CDATA[Dois]]></text>
			</staticText>
		</band>
	</title>
</jasperReport>`;

function rodaComCtrl(alvo) {
  const { x, y } = centro(alvo);
  alvo.dispatchEvent(
    new WheelEvent('wheel', {
      deltaY: -100,
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
      clientX: x,
      clientY: y,
    }),
  );
}

async function testarRevisaoDoCard10() {
  const { documentos } = await import('/index/app/nucleo/documentos.js');
  const { serializarJrxml } = await import('/index/app/nucleo/xml.js');
  const documento = documentos.abrir({
    nome: 'rev10.jrxml',
    texto: REVISAO_DO_CARD_10,
    origem: { tipo: 'local' },
  });
  const app = document.querySelector('.app');
  const canvas = app.querySelector('.canvas-rolagem');
  const painel = app.querySelector('[data-painel="propriedades"] .painel-corpo');
  const barra = app.querySelector('.barra-texto');
  const caixa = (indice) => app.querySelectorAll('.elemento')[indice];
  const campo = (id) => document.getElementById(`irw-prop-${id}`);
  const erro = (id) => document.getElementById(`irw-prop-${id}-erro`).textContent;
  const xml = () => serializarJrxml(documento.doc, '\n');
  const voltarZoom = () => tecla(canvas, '0', { ctrlKey: true });
  canvas.focus();

  clicar(caixa(0));
  await proximaTarefa();
  const antes = xml();
  confirmarCampo(campo('reportElement-x'), '500');
  await proximaTarefa();
  verificar(
    'limites no painel: x preso à banda (largura útil 555 − 100), com erro na linha e aria-invalid',
    xml() === antes &&
      /máximo é 455/.test(erro('reportElement-x')) &&
      campo('reportElement-x').getAttribute('aria-invalid') === 'true',
    erro('reportElement-x'),
  );
  confirmarCampo(campo('reportElement-width'), '546');
  await proximaTarefa();
  verificar(
    'limites no painel: largura presa à banda',
    xml() === antes && /máximo é 545/.test(erro('reportElement-width')),
  );
  confirmarCampo(campo('reportElement-x'), '455');
  await proximaTarefa();
  verificar(
    'limites no painel: no limite grava e o erro some',
    xml().includes('<reportElement x="455" y="5"') &&
      !campo('reportElement-x').hasAttribute('aria-invalid'),
  );

  clicar(app.querySelector('.divisor-rotulo'));
  await proximaTarefa();
  const antesDaBanda = xml();
  confirmarCampo(campo('-height'), '10');
  await proximaTarefa();
  verificar(
    'limites no painel: banda não fica menor que o conteúdo',
    xml() === antesDaBanda && /mínimo é 50/.test(erro('-height')),
    erro('-height'),
  );
  confirmarCampo(campo('-height'), '783');
  await proximaTarefa();
  verificar(
    'limites no painel: banda não passa do máximo do JR 4.0.0 (alturaMaximaDaBanda)',
    xml() === antesDaBanda && /máximo é 782/.test(erro('-height')),
    erro('-height'),
  );

  clicar(caixa(0));
  clicar(caixa(1), { shiftKey: true });
  await proximaTarefa();
  verificar(
    '↺ só com valor explícito em algum nó da seleção',
    !document.getElementById('irw-prop-textElement-font-size-restaurar') &&
      Boolean(document.getElementById('irw-prop-reportElement-style-restaurar')),
  );
  verificar(
    'seletor de cor com o rótulo da propriedade',
    painel.querySelector('.prop-cor')?.getAttribute('aria-label') === 'Escolher Cor da frente',
  );

  clicar(caixa(1));
  await proximaTarefa();
  const tamanho = barra.querySelector('.barra-texto-tamanho');
  verificar(
    'barra de texto: herdado aparece como herdado',
    tamanho.value === '' && tamanho.placeholder === '9 (herdado)',
    tamanho.placeholder,
  );
  const semFonte = xml();
  confirmarCampo(tamanho, '9');
  await proximaTarefa();
  verificar('barra de texto: valor igual ao herdado não é gravado', xml() === semFonte);
  confirmarCampo(tamanho, '12');
  await proximaTarefa();
  const comTamanho = xml();
  confirmarCampo(tamanho, '9');
  await proximaTarefa();
  verificar(
    'barra de texto: voltar ao valor do estilo remove o atributo',
    comTamanho.includes('<font size="12"/>') && !xml().includes('size="'),
  );
  confirmarCampo(tamanho, '0');
  const invalido = !tamanho.validity.valid;
  tamanho.value = '11';
  tamanho.dispatchEvent(new Event('input', { bubbles: true }));
  verificar('barra de texto: erro de validade some ao digitar', invalido && tamanho.validity.valid);
  verificar(
    'barra de texto: toolbar com tabindex móvel',
    barra.getAttribute('role') === 'toolbar' &&
      barra.querySelectorAll('button[tabindex="0"]').length === 1 &&
      barra.querySelectorAll('button[tabindex="-1"]').length ===
        barra.querySelectorAll('button').length - 1,
  );

  canvas.focus();
  tecla(canvas, 'Enter');
  const editor = document.activeElement;
  editor.value = 'Dois com zoom';
  const passos = xml();
  rodaComCtrl(editor);
  await proximaTarefa();
  verificar(
    'edição no lugar: Ctrl+roda no meio da edição confirma antes de redesenhar',
    xml().includes('<text><![CDATA[Dois com zoom]]></text>') &&
      !app.querySelector('.edicao-no-lugar') &&
      caixa(1).textContent.includes('Dois com zoom'),
    caixa(1).textContent,
  );
  tecla(canvas, 'z', { ctrlKey: true });
  await proximaTarefa();
  verificar('edição no lugar: a confirmação pelo zoom é um passo só', xml() === passos);
  voltarZoom();

  clicar(caixa(1));
  await proximaTarefa();
  // Na janela estreita do headless, as propriedades ficam na gaveta: abre pelo botão do painel.
  const botaoDoPainel = app.querySelector('button[title="Propriedades"]');
  const abriuAGaveta = matchMedia('(max-width: 1100px)').matches;
  if (abriuAGaveta) botaoDoPainel.click();
  const y = campo('reportElement-y');
  y.focus();
  y.value = '31';
  y.dispatchEvent(new Event('input', { bubbles: true }));
  const semY = xml();
  rodaComCtrl(canvas);
  await proximaTarefa();
  await proximaTarefa();
  verificar(
    'painel: redesenho do mesmo nó (Ctrl+roda) mantém o texto digitado sem gravar',
    xml() === semY &&
      campo('reportElement-y').value === '31' &&
      document.activeElement === campo('reportElement-y'),
    `${campo('reportElement-y').value} ${document.activeElement?.id}`,
  );
  campo('reportElement-y').value = '30';
  if (abriuAGaveta) botaoDoPainel.click();
  canvas.focus();
  voltarZoom();

  clicar(caixa(1));
  await proximaTarefa();
  canvas.focus();
  tecla(canvas, 'Enter');
  document.activeElement.value = 'Dois clicado';
  const alvo = caixa(0);
  const ponto = centro(alvo);
  ponteiro(alvo, 'pointerdown', ponto);
  ponteiro(window, 'pointerup', ponto);
  await proximaTarefa();
  verificar(
    'edição no lugar: clique em outro elemento confirma antes e seleciona o clicado',
    xml().includes('<text><![CDATA[Dois clicado]]></text>') &&
      caixa(0).classList.contains('selecionado') &&
      !caixa(1).classList.contains('selecionado'),
  );
  // Confirmado antes do clique, o passo guarda a seleção de quando se editava: desfazer volta ao texto editado.
  canvas.focus();
  tecla(canvas, 'z', { ctrlKey: true });
  await proximaTarefa();
  verificar(
    'edição no lugar: o passo do clique fora guarda a seleção da edição',
    caixa(1).classList.contains('selecionado') && !caixa(0).classList.contains('selecionado'),
  );
}

// Integração dos cards 8, 9 e 10: definição escolhida no inspector aparece e é editada no painel; elemento criado pela
// paleta aparece marcado no inspector e no painel; desfazer volta tudo.
async function testarIntegracaoDosCards8a10() {
  const { documentos } = await import('/index/app/nucleo/documentos.js');
  const { serializarJrxml } = await import('/index/app/nucleo/xml.js');
  const documento = documentos.abrir({
    nome: 'integracao.jrxml',
    texto: INSPECTOR,
    origem: { tipo: 'local' },
  });
  const t = telaDoInspector();
  const { app } = t;
  dispensarAvisos(app);
  const xml = () => serializarJrxml(documento.doc, '\n');
  const original = xml();
  const corpo = app.querySelector('[data-painel="propriedades"] .painel-corpo');
  const tituloDoPainel = () => corpo.querySelector('.prop-titulo')?.textContent;

  t.clicar(t.item('Estilos'));
  t.clicar(t.item('Base'));
  const tamanho = document.getElementById('irw-prop--fontSize');
  verificar(
    'integração: estilo do inspector no painel, com o grupo Estilo aberto e sem o name',
    tituloDoPainel() === '<style> Base' &&
      tamanho?.closest('details').open &&
      !document.getElementById('irw-prop--name'),
    tituloDoPainel(),
  );
  confirmarCampo(tamanho, '14');
  const estilo = documento.doc.getElementsByTagName('style')[0];
  verificar(
    'integração: editar o estilo no painel grava no documento e mantém a seleção no inspector',
    estilo.getAttribute('fontSize') === '14' && t.selecionadosNaArvore().join() === 'Base',
    t.selecionadosNaArvore(),
  );

  t.clicar(t.item('Grupos'));
  t.clicar(t.item('G1'));
  verificar('integração: grupo do inspector no painel', tituloDoPainel() === '<group> G1');

  clicar(app.querySelector('.divisor-rotulo'));
  const linhasAntes = t.linhas().length;
  const textoFixo = app.querySelector('.paleta-item[data-tipo="staticText"]');
  tecla(textoFixo, 'Enter');
  // Primeiro, Dentro (no frame) e o novo.
  const novo = documento.doc.getElementsByTagName('title')[0].getElementsByTagName('staticText');
  verificar(
    'integração: texto criado pela paleta aparece no inspector, marcado, e no painel',
    novo.length === 3 &&
      t.linhas().length === linhasAntes + 1 &&
      t.selecionadosNaArvore().length === 1 &&
      t.selecionadosNaArvore()[0] !== 'title' &&
      tituloDoPainel() === '<staticText>',
    `${t.selecionadosNaArvore()} · ${tituloDoPainel()}`,
  );
  documentos.desfazer(documento.id);
  documentos.desfazer(documento.id);
  verificar('integração: desfazer volta a criação e a edição do estilo', xml() === original);
  documentos.fechar(documento.id);
  delete app.dataset.sobrepor;
}

// Card 13: cadastro de dados pelo menu do inspector (Novo, Renomear e Excluir), editores das definições no painel e
// o campo de texto criado ao soltar do inspector. Cada ação confirmada é um passo de desfazer.
const DADOS = `<jasperReport xmlns="${NS}" name="dados" columnWidth="555">
	<style name="Base"/>
	<subDataset name="DS">
		<field name="DSF" class="java.lang.String"/>
	</subDataset>
	<parameter name="P" class="java.lang.String"/>
	<field name="CAMPO" class="java.math.BigDecimal"/>
	<field name="LIVRE" class="java.lang.String"/>
	<variable name="TOTAL" class="java.math.BigDecimal" calculation="Sum">
		<variableExpression><![CDATA[$F{CAMPO}]]></variableExpression>
	</variable>
	<columnHeader>
		<band height="20"/>
	</columnHeader>
	<detail>
		<band height="60">
			<textField>
				<reportElement style="Base" x="0" y="0" width="100" height="20"/>
				<textFieldExpression class="java.math.BigDecimal"><![CDATA[$F{CAMPO}]]></textFieldExpression>
			</textField>
			<staticText>
				<reportElement x="200" y="0" width="100" height="20"/>
				<text><![CDATA[$F{CAMPO}]]></text>
			</staticText>
		</band>
	</detail>
</jasperReport>`;

function telaDosDados(t) {
  const menuDe = (rotulo) => {
    t.item(rotulo).dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 40 }),
    );
    return document.querySelector('.menu-contexto[role="menu"]');
  };
  const acaoDe = (menu, rotulo) =>
    [...menu.querySelectorAll('[role="menuitem"]')].find((b) => b.textContent === rotulo);
  const dialogo = () => document.querySelector('dialog.dialogo-dados');
  return {
    menuDe,
    acaoDe,
    dialogo,
    executar: (item, rotulo) => acaoDe(menuDe(item), rotulo).click(),
    entradas: () => [...dialogo().querySelectorAll('input')],
    erro: () => dialogo()?.querySelector('.dados-erro').textContent ?? '',
    enviar: () => dialogo().querySelector('button[type="submit"]').click(),
    botao: (texto) =>
      [...dialogo().querySelectorAll('button')].find((b) => b.textContent === texto),
  };
}

async function testarCadastroDeDados() {
  const { documentos } = await import('/index/app/nucleo/documentos.js');
  const { serializarJrxml } = await import('/index/app/nucleo/xml.js');
  const documento = documentos.abrir({
    nome: 'dados.jrxml',
    texto: DADOS,
    origem: { tipo: 'local' },
  });
  const t = telaDoInspector();
  const d = telaDosDados(t);
  const { app } = t;
  dispensarAvisos(app);
  const raiz = () => documento.doc.documentElement;
  const xml = () => serializarJrxml(documento.doc, '\n');
  const original = xml();
  const nomes = (tag) =>
    [...raiz().childNodes]
      .filter((no) => no.localName === tag)
      .map((no) => no.getAttribute('name'));
  const desfazer = () => documentos.desfazer(documento.id);

  // Categorias começam recolhidas: abre as que os passos usam.
  for (const rotulo of ['Estilos', 'Parâmetros', 'Campos']) t.clicar(t.item(rotulo));
  let menu = d.menuDe('Grupos');
  verificar(
    'card 13: Grupos aparece sem grupo; na categoria, Novo ativo e Renomear e Excluir desabilitados',
    !d.acaoDe(menu, 'Novo').hasAttribute('aria-disabled') &&
      d.acaoDe(menu, 'Renomear').getAttribute('aria-disabled') === 'true' &&
      d.acaoDe(menu, 'Excluir').getAttribute('aria-disabled') === 'true',
  );
  tecla(document.activeElement, 'Escape');

  // Novo campo: nome sugerido, recusas com o motivo e um passo de desfazer.
  d.executar('Campos', 'Novo');
  const [nome, classe] = d.entradas();
  verificar(
    'Novo campo: diálogo modal com o nome sugerido em foco e a classe',
    d.dialogo()?.open &&
      document.activeElement === nome &&
      nome.value === 'campo1' &&
      classe.value === 'java.lang.String',
  );
  for (const [valor, motivo] of [
    ['LIVRE', /Já existe campo/],
    ['1x', /identificador Java/],
  ]) {
    digitar(nome, valor);
    d.enviar();
    verificar(
      `Novo campo: "${valor}" recusado com o motivo, sem fechar nem gravar`,
      motivo.test(d.erro()) &&
        nome.getAttribute('aria-invalid') === 'true' &&
        d.dialogo() &&
        xml() === original,
      d.erro(),
    );
  }
  digitar(nome, 'NOVO');
  verificar(
    'Novo campo: digitar limpa a recusa',
    d.erro() === '' && !nome.hasAttribute('aria-invalid'),
  );
  digitar(classe, 'java.lang.Integer');
  d.enviar();
  await proximaTarefa();
  verificar(
    'Novo campo: cria na ordem do esquema, seleciona e devolve o foco à árvore',
    !d.dialogo() &&
      nomes('field').join() === 'CAMPO,LIVRE,NOVO' &&
      raiz().getElementsByTagName('field')[3].getAttribute('class') === 'java.lang.Integer' &&
      t.selecionadosNaArvore().join() === 'NOVO' &&
      t.rotuloDoFoco() === 'NOVO',
    `${nomes('field')} · ${t.selecionadosNaArvore()} · ${t.rotuloDoFoco()}`,
  );
  desfazer();
  verificar('Novo campo: um desfazer volta o documento', xml() === original);

  d.executar('Variáveis', 'Novo');
  digitar(d.entradas()[0], 'PAGE_NUMBER');
  d.enviar();
  const recusaEmbutida = d.erro();
  d.dialogo().dispatchEvent(new Event('cancel', { cancelable: true }));
  verificar(
    'Nova variável: nome embutido recusado; Esc cancela sem gravar',
    /embutida/.test(recusaEmbutida) && !d.dialogo() && xml() === original,
    recusaEmbutida,
  );

  // Novo grupo pela categoria: cabeçalho e rodapé, com as bandas na árvore.
  d.executar('Grupos', 'Novo');
  d.enviar();
  const grupo = raiz().getElementsByTagName('group')[0];
  verificar(
    'Novo grupo: cria groupHeader e groupFooter com banda (splitType no XSD) e aparece nas bandas',
    grupo?.getAttribute('name') === 'grupo1' &&
      [...grupo.getElementsByTagName('band')].every(
        (banda) =>
          banda.getAttribute('height') === '50' && banda.getAttribute('splitType') === 'Stretch',
      ) &&
      t.item('groupHeader grupo1') &&
      t.item('groupFooter grupo1'),
  );
  desfazer();

  // Parâmetros padrão do Sankhya: PDIR_MODELO num clique; P_ preenche e completa com descrição e tabela.
  d.executar('P', 'Novo');
  d.botao('PDIR_MODELO').click();
  const pdir = raiz().getElementsByTagName('parameter')[1];
  verificar(
    'Parâmetro Sankhya: PDIR_MODELO com um clique (String, isForPrompting="false")',
    !d.dialogo() &&
      pdir?.getAttribute('name') === 'PDIR_MODELO' &&
      pdir.getAttribute('class') === 'java.lang.String' &&
      pdir.getAttribute('isForPrompting') === 'false',
  );
  d.executar('P', 'Novo');
  const desabilitado = d.botao('PDIR_MODELO').disabled;
  d.botao('P_<FILTRO>').click();
  const [nomeDoParametro, classeDoParametro, pedir, descricao, tabela] = d.entradas();
  const preenchido =
    nomeDoParametro.value === 'P_' &&
    classeDoParametro.value === 'java.math.BigDecimal' &&
    pedir.checked;
  digitar(nomeDoParametro, 'P_CODPARC');
  digitar(descricao, 'Parceiro');
  digitar(tabela, 'TGFPAR');
  d.enviar();
  verificar(
    'Parâmetro Sankhya: PDIR_MODELO já declarado fica desabilitado; P_ grava descrição e nomeTabela',
    desabilitado &&
      preenchido &&
      xml().includes(
        '\t<parameter name="P_CODPARC" class="java.math.BigDecimal">\n\t\t<property name="nomeTabela" value="TGFPAR"/>\n\t\t<parameterDescription><![CDATA[Parceiro]]></parameterDescription>\n\t</parameter>',
      ),
  );
  desfazer();
  desfazer();
  verificar('Parâmetro Sankhya: dois desfazer voltam o documento', xml() === original);

  // Renomear: oferece atualizar os usos; texto fixo não muda; um passo.
  d.executar('CAMPO', 'Renomear');
  const marcar = d.entradas()[1];
  const oferta = d.dialogo().textContent;
  digitar(d.entradas()[0], 'LIVRE');
  d.enviar();
  const recusaDuplicada = d.erro();
  digitar(d.entradas()[0], 'VALOR');
  d.enviar();
  verificar(
    'Renomear: oferece atualizar os 2 usos, recusa duplicata e troca as expressões, não o texto fixo',
    /Atualizar 2 usos/.test(oferta) &&
      marcar.checked &&
      /Já existe campo/.test(recusaDuplicada) &&
      nomes('field').join() === 'VALOR,LIVRE' &&
      raiz().getElementsByTagName('textFieldExpression')[0].textContent === '$F{VALOR}' &&
      raiz().getElementsByTagName('variableExpression')[0].textContent === '$F{VALOR}' &&
      raiz().getElementsByTagName('text')[0].textContent === '$F{CAMPO}' &&
      t.item('VALOR'),
    `${oferta} · ${recusaDuplicada}`,
  );
  desfazer();
  verificar('Renomear: um desfazer volta nome e expressões', xml() === original);
  d.executar('CAMPO', 'Renomear');
  d.entradas()[1].checked = false;
  digitar(d.entradas()[0], 'SO_NOME');
  d.enviar();
  verificar(
    'Renomear sem atualizar: muda só o nome',
    nomes('field')[0] === 'SO_NOME' &&
      raiz().getElementsByTagName('textFieldExpression')[0].textContent === '$F{CAMPO}',
  );
  desfazer();

  // Excluir: sem uso, direto (Delete na árvore); com uso, avisa quantos e confirma.
  t.clicar(t.item('LIVRE'));
  t.item('LIVRE').focus();
  tecla(t.foco(), 'Delete');
  verificar(
    'Excluir sem uso: Delete na árvore exclui direto, num passo',
    !d.dialogo() && nomes('field').join() === 'CAMPO' && !t.item('LIVRE'),
  );
  desfazer();
  d.executar('CAMPO', 'Excluir');
  const aviso = d.dialogo()?.textContent ?? '';
  const focoNoCancelar = document.activeElement === d.botao('Cancelar');
  d.botao('Cancelar').click();
  const manteve = nomes('field').join() === 'CAMPO,LIVRE';
  d.executar('CAMPO', 'Excluir');
  d.botao('Excluir mesmo assim').click();
  verificar(
    'Excluir com uso: avisa os 2 usos com o foco em Cancelar; Cancelar mantém; confirmar exclui',
    /CAMPO tem 2 usos/.test(aviso) &&
      focoNoCancelar &&
      manteve &&
      nomes('field').join() === 'LIVRE',
    aviso,
  );
  desfazer();
  verificar('Excluir: um desfazer volta o campo', xml() === original);

  // Estilo condicional e renomear estilo.
  d.executar('Base', 'Novo estilo condicional');
  const corpo = app.querySelector('[data-painel="propriedades"] .painel-corpo');
  verificar(
    'Novo estilo condicional: aparece sob o estilo, selecionado, com a condição no painel',
    raiz().getElementsByTagName('conditionalStyle').length === 1 &&
      t.selecionadosNaArvore().join() === 'se Boolean.TRUE' &&
      corpo.querySelector('.prop-titulo')?.textContent === '<conditionalStyle>' &&
      document.getElementById('irw-prop-conditionExpression')?.value === 'Boolean.TRUE' &&
      document.getElementById('irw-prop-style-forecolor'),
  );
  desfazer();
  d.executar('Base', 'Renomear');
  digitar(d.entradas()[0], 'Destaque');
  d.enviar();
  verificar(
    'Renomear estilo: atualiza o style do elemento',
    raiz().getElementsByTagName('reportElement')[0].getAttribute('style') === 'Destaque',
  );
  desfazer();

  // Editores próprios do parâmetro no painel.
  t.clicar(t.item('P'));
  const campoDaClasse = document.getElementById('irw-prop--class');
  confirmarCampo(campoDaClasse, 'java..x');
  await proximaTarefa();
  const recusouClasse =
    document.getElementById('irw-prop--class').getAttribute('aria-invalid') === 'true';
  confirmarCampo(document.getElementById('irw-prop--class'), 'java.math.BigDecimal');
  await proximaTarefa();
  verificar(
    'painel do parâmetro: classe validada, pedir ao usuário e valor padrão; sem o name',
    recusouClasse &&
      raiz().getElementsByTagName('parameter')[0].getAttribute('class') ===
        'java.math.BigDecimal' &&
      document.getElementById('irw-prop--isForPrompting')?.tagName === 'SELECT' &&
      document.getElementById('irw-prop-defaultValueExpression') &&
      !document.getElementById('irw-prop--name'),
  );
  desfazer();

  // Soltar o campo do inspector no detail: text field com a class do campo e o rótulo no columnHeader.
  const canvas = app.querySelector('.canvas-rolagem');
  const detalhe = raiz().getElementsByTagName('detail')[0].getElementsByTagName('band')[0];
  // Bandas na ordem do canvas: columnHeader e detail.
  const caixaDaBanda = app.querySelectorAll('.banda')[1].getBoundingClientRect();
  const transferencia = new DataTransfer();
  t.item('CAMPO').dispatchEvent(
    new DragEvent('dragstart', { bubbles: true, dataTransfer: transferencia }),
  );
  const ponto = { clientX: caixaDaBanda.left + 330, clientY: caixaDaBanda.top + 30 };
  canvas.dispatchEvent(
    new DragEvent('dragover', {
      bubbles: true,
      cancelable: true,
      dataTransfer: transferencia,
      ...ponto,
    }),
  );
  canvas.dispatchEvent(
    new DragEvent('drop', {
      bubbles: true,
      cancelable: true,
      dataTransfer: transferencia,
      ...ponto,
    }),
  );
  const campos = detalhe.getElementsByTagName('textField');
  const novo = campos[campos.length - 1];
  const rotulo = raiz()
    .getElementsByTagName('columnHeader')[0]
    .getElementsByTagName('staticText')[0];
  const x = (no) => no?.getElementsByTagName('reportElement')[0].getAttribute('x');
  verificar(
    'soltar campo no detail: text field com expressão e class do campo, e o rótulo no columnHeader',
    campos.length === 2 &&
      novo.getElementsByTagName('textFieldExpression')[0].textContent === '$F{CAMPO}' &&
      novo.getElementsByTagName('textFieldExpression')[0].getAttribute('class') ===
        'java.math.BigDecimal' &&
      rotulo?.textContent.trim() === 'CAMPO' &&
      x(rotulo) === x(novo) &&
      t.selecionadosNaArvore().join() === '$F{CAMPO}',
    `${campos.length} ${x(rotulo)}/${x(novo)} ${t.selecionadosNaArvore()}`,
  );
  desfazer();
  verificar('soltar: um desfazer tira o campo e o rótulo', xml() === original);
  // Campo do subDataset numa banda do relatório: recusado com aviso, sem gravar.
  dispensarAvisos(app);
  const campoDoSubDataset = raiz().getElementsByTagName('field')[0];
  document.dispatchEvent(
    new CustomEvent('irw:soltar-do-inspector', {
      detail: {
        no: campoDoSubDataset,
        // O desfazer troca a raiz: a banda é lida de novo.
        contentor: raiz().getElementsByTagName('detail')[0].getElementsByTagName('band')[0],
        x: 0,
        y: 30,
      },
    }),
  );
  const avisoDoSubDataset =
    [...app.querySelectorAll('.aviso-texto')].map((aviso) => aviso.textContent).at(-1) ?? '';
  verificar(
    'soltar campo de subDataset numa banda: recusado com aviso, nada gravado',
    xml() === original && avisoDoSubDataset.startsWith('DSF é do subDataset DS'),
    avisoDoSubDataset,
  );
  dispensarAvisos(app);
  documentos.fechar(documento.id);

  // DTD: grupo novo sem namespace e sem splitType.
  const etiqueta = documentos.abrir({
    nome: 'etiqueta_produto.jrxml',
    texto: await textoDaAmostra('etiqueta_produto.jrxml'),
    origem: { tipo: 'local' },
  });
  telaDoInspector();
  d.executar('Grupos', 'Novo');
  d.enviar();
  const grupoDtd = etiqueta.doc.getElementsByTagName('group')[0];
  verificar(
    'DTD: Novo grupo sem namespace e sem splitType nas bandas',
    grupoDtd?.namespaceURI === null &&
      [...grupoDtd.getElementsByTagName('band')].every(
        (banda) => banda.namespaceURI === null && !banda.hasAttribute('splitType'),
      ),
  );
  documentos.fechar(etiqueta.id);
  delete app.dataset.sobrepor;
}

// Card 12: abas de documento, estado por documento, fechar com confirmação e navegação ao subrelatório.
function telaDasAbas() {
  const app = document.querySelector('.app');
  const itens = () => [...app.querySelectorAll('.abas-documento [role="tab"]')];
  const nomeDaAba = (aba) => aba.querySelector('.aba-documento-nome').textContent;
  const aba = (nome) => itens().find((item) => nomeDaAba(item).startsWith(nome));
  return {
    app,
    canvas: app.querySelector('.canvas-rolagem'),
    centro: app.querySelector('.centro'),
    itens,
    aba,
    rotulos: () => itens().map(nomeDaAba).join('|'),
    marcada: (nome) => aba(nome).querySelector('.aba-documento-alterado').textContent === '●',
    fechar: (nome) => aba(nome).querySelector('.aba-documento-fechar').click(),
    dialogo: document.querySelector('dialog[aria-labelledby="fechar-titulo"]'),
    botaoSub: [...app.querySelectorAll('.barra-documentos .botao-navegacao')][0],
    botaoPai: [...app.querySelectorAll('.barra-documentos .botao-navegacao')][1],
    avisos: () => [...app.querySelectorAll('.aviso-texto')].map((aviso) => aviso.textContent),
    limparAvisos: () => app.querySelector('.avisos').replaceChildren(),
    selecionados: () => app.querySelectorAll('.elemento.selecionado'),
  };
}

// Com a captura do ponteiro do arrasto, o dblclick real chega com alvo no próprio canvas, no ponto do clique.
function duploClique(alvo) {
  alvo.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  clicar(alvo);
  const { x, y } = centro(alvo);
  alvo.closest('.canvas-rolagem').dispatchEvent(
    new MouseEvent('dblclick', {
      bubbles: true,
      cancelable: true,
      detail: 2,
      clientX: x,
      clientY: y,
    }),
  );
}

// Intercepta o click do seletor de arquivo e entrega o arquivo pelo change, como o navegador faria.
function escolherArquivoAoAbrir(nome, texto) {
  const clicarOriginal = HTMLInputElement.prototype.click;
  const chamadas = [];
  HTMLInputElement.prototype.click = function () {
    if (this.type !== 'file') return clicarOriginal.call(this);
    chamadas.push(this.accept);
    if (nome === null) return undefined;
    const transferencia = new DataTransfer();
    transferencia.items.add(new File([texto], nome));
    this.files = transferencia.files;
    this.dispatchEvent(new Event('change'));
    return undefined;
  };
  return {
    chamadas,
    restaurar: () => (HTMLInputElement.prototype.click = clicarOriginal),
  };
}

// Duplo clique no subreport com o seletor de arquivo respondendo nomeEscolhido (null: cancela) e espera a condição.
async function abrirSubComEscolha(subreport, nomeEscolhido, texto, condicao = () => true) {
  const escolha = escolherArquivoAoAbrir(nomeEscolhido, texto);
  try {
    duploClique(subreport);
    await esperar(condicao);
  } finally {
    escolha.restaurar();
  }
  return escolha.chamadas;
}

function jrxmlComSubreport(expressao, chave) {
  const atributoKey = chave ? ` key="${chave}"` : '';
  return `<jasperReport xmlns="${NS}" name="r"><detail><band height="30"><subreport><reportElement${atributoKey} x="0" y="0" width="100" height="20"/><subreportExpression><![CDATA[${expressao}]]></subreportExpression></subreport></band></detail></jasperReport>`;
}

async function testarFaixaEPainel(tela, documentos, capa, itens) {
  verificar(
    'abas: uma aba por documento, com nome e origem; a atual selecionada',
    tela.rotulos() === 'pedido_venda.jrxml · local|Itens.jrxml · Sankhya #142' &&
      tela.aba('Itens').getAttribute('aria-selected') === 'true' &&
      tela.aba('Itens').tabIndex === 0 &&
      tela.aba('pedido').tabIndex === -1,
    tela.rotulos(),
  );
  const lista = tela.app.querySelector('.abas-documento');
  const fechar = tela.aba('Itens').querySelector('.aba-documento-fechar');
  verificar(
    'a11y: no tablist só há tabs; o × é span aria-hidden dentro da aba, com aria-keyshortcuts Delete',
    [...lista.children].every((filho) => filho.getAttribute('role') === 'tab') &&
      fechar.tagName === 'SPAN' &&
      fechar.getAttribute('aria-hidden') === 'true' &&
      tela.itens().every((aba) => aba.getAttribute('aria-keyshortcuts') === 'Delete') &&
      !lista.querySelector('button button, [role="tab"] button'),
  );
  verificar(
    'a11y: as abas controlam o centro, que é o tabpanel rotulado pela aba atual',
    tela.itens().every((aba) => aba.getAttribute('aria-controls') === tela.centro.id) &&
      tela.centro.id === 'painel-documento' &&
      tela.centro.getAttribute('role') === 'tabpanel' &&
      tela.centro.getAttribute('aria-labelledby') === tela.aba('Itens').id,
    `${tela.centro.id} ${tela.centro.getAttribute('aria-labelledby')}`,
  );
  tela.aba('pedido').click();
  verificar(
    'abas: clicar ativa o documento e o canvas mostra os subreports da capa',
    documentos.atual() === capa &&
      tela.app.querySelectorAll('.elemento-subreport').length === 2 &&
      tela.centro.getAttribute('aria-labelledby') === tela.aba('pedido').id,
  );
  return itens;
}

async function testarEstadoPorDocumento(tela, documentos, capa, itens) {
  const [primeiroSub] = tela.app.querySelectorAll('.elemento-subreport');
  clicar(primeiroSub);
  const textoDaCapaAntes = serializarJrxml(capa.doc);
  tela.aba('Itens').click();
  tela.canvas.focus();
  clicar(tela.app.querySelector('.elemento'));
  tecla(tela.canvas, 'ArrowRight');
  document.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight', bubbles: true }));
  verificar(
    'abas: editar um documento marca só a aba dele com ●',
    itens.alterado &&
      !capa.alterado &&
      tela.marcada('Itens') &&
      tela.aba('Itens').getAttribute('aria-label').endsWith(', alterado') &&
      !tela.marcada('pedido'),
    tela.rotulos(),
  );
  tecla(tela.canvas, 'z', { ctrlKey: true });
  verificar(
    'aceite 1: desfazer numa aba não afeta a outra',
    !itens.alterado &&
      serializarJrxml(capa.doc) === textoDaCapaAntes &&
      !capa.historico.podeDesfazer(),
  );
  tela.aba('pedido').click();
  verificar(
    'abas: voltar à capa restaura a seleção dela (o subreport)',
    tela.selecionados().length === 1 &&
      tela.selecionados()[0].classList.contains('elemento-subreport'),
    tela.selecionados().length,
  );
  verificar(
    'abas: com um subreport selecionado o botão Subrelatório fica ativo e diz o arquivo',
    !tela.botaoSub.disabled && tela.botaoSub.title.startsWith('Abrir Itens.jrxml'),
    tela.botaoSub.title,
  );
  tela.app.querySelector('#aba-xml').click();
  tela.aba('Itens').click();
  const centralDosItens = tela.app.querySelector('#aba-designer').getAttribute('aria-selected');
  tela.aba('pedido').click();
  verificar(
    'abas: a aba central (Designer/XML) é de cada documento',
    centralDosItens === 'true' &&
      tela.app.querySelector('#aba-xml').getAttribute('aria-selected') === 'true' &&
      document
        .getElementById('painel-xml')
        .querySelector('textarea')
        .value.includes('name="pedido_venda"'),
  );
  tela.app.querySelector('#aba-designer').click();
}

function testarTecladoDaFaixa(tela, documentos, capa, itens) {
  document.activeElement.blur();
  verificar(
    'abas: Alt+PageDown vai ao próximo e Alt+PageUp volta',
    tecla(document.body, 'PageDown', { altKey: true }) &&
      documentos.atual() === itens &&
      tecla(document.body, 'PageUp', { altKey: true }) &&
      documentos.atual() === capa,
  );
  tela.aba('pedido').focus();
  tecla(document.activeElement, 'ArrowRight');
  const depoisDaSeta = document.activeElement.textContent;
  tecla(document.activeElement, 'Home');
  const depoisDoHome = document.activeElement.textContent;
  tecla(document.activeElement, 'End');
  const enterConsumido = tecla(document.activeElement, 'Enter');
  verificar(
    'abas: setas, Home e End movem o foco na faixa e a tecla Enter ativa',
    depoisDaSeta.startsWith('Itens') &&
      depoisDoHome.startsWith('pedido') &&
      enterConsumido &&
      documentos.atual() === itens &&
      document.activeElement === tela.aba('Itens'),
    [depoisDaSeta, depoisDoHome, documentos.atual()?.nome].join(' | '),
  );
}

async function testarFecharComPendencia(tela, documentos, capa, itens) {
  const campo = document.getElementById('painel-xml').querySelector('textarea');
  tela.app.querySelector('#aba-xml').click();
  digitar(campo, campo.value.replace('name="Itens"', 'name="ItensPendente"'));
  verificar('abas: XML pendente põe ● na aba', tela.marcada('Itens'));
  // O clique de mouse no × não põe o foco na faixa: o foco de antes fica fora dela.
  document.activeElement.blur();
  tela.fechar('Itens');
  verificar(
    'fechar com XML pendente aplica antes e pede confirmação',
    tela.dialogo.open &&
      tela.dialogo.textContent.includes('"Itens.jrxml" tem alterações não salvas') &&
      itens.doc.documentElement.getAttribute('name') === 'ItensPendente',
  );
  const nomeComDialogo = itens.doc.documentElement.getAttribute('name');
  verificar(
    'com o diálogo modal aberto, Alt+PageDown e Ctrl+Z não agem por trás',
    !tecla(document.body, 'PageDown', { altKey: true }) &&
      !tecla(document.body, 'z', { ctrlKey: true }) &&
      documentos.atual() === itens &&
      itens.doc.documentElement.getAttribute('name') === nomeComDialogo,
  );
  tela.dialogo.requestClose();
  await esperar(() => !tela.dialogo.open);
  verificar(
    'Esc (pedido de fechar do diálogo) cancela e o foco volta à aba atual',
    documentos.lista().includes(itens) &&
      !tela.dialogo.open &&
      document.activeElement === tela.aba('Itens'),
    document.activeElement?.outerHTML.slice(0, 80),
  );
  tela.fechar('Itens');
  await responderAoFechar('cancelar');
  verificar('Cancelar não fecha', documentos.lista().includes(itens) && !tela.dialogo.open);
  document.activeElement.blur();
  tela.fechar('Itens');
  await responderAoFechar('fechar');
  await esperar(() => !documentos.lista().includes(itens));
  verificar(
    'confirmar fecha; a capa volta com a aba central dela (Designer) e o foco fica na aba atual',
    !documentos.lista().includes(itens) &&
      documentos.atual() === capa &&
      tela.app.querySelector('#aba-designer').getAttribute('aria-selected') === 'true' &&
      document.activeElement === tela.aba('pedido'),
    document.activeElement?.outerHTML.slice(0, 80),
  );
}

async function testarNavegacaoAoSub(tela, documentos, capa, textoDosItens) {
  const subreports = () => tela.app.querySelectorAll('.elemento-subreport');
  const chamadas = await abrirSubComEscolha(subreports()[0], 'Itens.jrxml', textoDosItens, () =>
    documentos.buscarPeloNome('Itens.jrxml'),
  );
  const sub = documentos.atual();
  verificar(
    'aceite 2: pedido_venda abre Itens pelo subreport (seletor de arquivo, aba irmã)',
    chamadas.join() === '.jrxml' &&
      sub?.nome === 'Itens.jrxml' &&
      tela.itens().length === 2 &&
      tela.aba('Itens').getAttribute('aria-selected') === 'true',
    `${chamadas} ${sub?.nome}`,
  );
  verificar(
    'subrelatório: o botão Relatório pai aparece e volta à capa com o subreport selecionado',
    !tela.botaoPai.hidden &&
      tela.botaoPai.title === 'Voltar a pedido_venda.jrxml' &&
      (tela.botaoPai.click(), documentos.atual() === capa) &&
      tela.selecionados()[0]?.classList.contains('elemento-subreport') &&
      tela.botaoPai.hidden,
  );
  const semSeletor = await abrirSubComEscolha(subreports()[0], null);
  verificar(
    'subrelatório: já aberto, o duplo clique só ativa a aba (sem seletor)',
    documentos.atual() === sub && semSeletor.length === 0 && tela.itens().length === 2,
  );
  tela.botaoPai.click();
  return sub;
}

async function testarEscolhasDoSub(tela, documentos, capa, sub, textoDosItens) {
  const itensMat = () => tela.app.querySelectorAll('.elemento-subreport')[1];
  tela.limparAvisos();
  const cancelado = await abrirSubComEscolha(itensMat(), null);
  verificar(
    'subrelatório: aviso quando o sub não está aberto e o seletor é pedido',
    cancelado.length === 1 &&
      tela.avisos().some((aviso) => aviso.startsWith('Itens_mat.jrxml não está aberto')) &&
      documentos.atual() === capa,
    tela.avisos().join(' | '),
  );

  await abrirSubComEscolha(itensMat(), 'pedido_venda.jrxml', '', () => tela.avisos().length > 1);
  verificar(
    'subrelatório: escolher o próprio pai avisa e não o liga a si mesmo',
    documentos.atual() === capa &&
      tela.botaoPai.hidden &&
      tela.avisos().at(-1) === 'O subreport aponta para o próprio documento (pedido_venda.jrxml).',
    tela.avisos().join(' | '),
  );

  tela.limparAvisos();
  await abrirSubComEscolha(itensMat(), 'Itens.jrxml', '', () => documentos.atual() === sub);
  verificar(
    'subrelatório: escolher um já aberto com outro nome ativa e avisa "Ativado"',
    documentos.atual() === sub &&
      tela.itens().length === 2 &&
      tela.avisos().includes('Ativado Itens.jrxml, mas o subreport aponta para Itens_mat.jrxml.'),
    tela.avisos().join(' | '),
  );
  tela.botaoPai.click();

  tela.limparAvisos();
  await abrirSubComEscolha(itensMat(), 'Itens_mat_v2.jrxml', textoDosItens, () =>
    documentos.buscarPeloNome('Itens_mat_v2.jrxml'),
  );
  const v2 = documentos.buscarPeloNome('Itens_mat_v2.jrxml');
  verificar(
    'subrelatório: arquivo com outro nome abre e avisa "Aberto"',
    documentos.atual() === v2 &&
      !tela.botaoPai.hidden &&
      tela
        .avisos()
        .includes('Aberto Itens_mat_v2.jrxml, mas o subreport aponta para Itens_mat.jrxml.'),
    tela.avisos().join(' | '),
  );
  documentos.fechar(v2.id);
}

async function testarSubSemNomeConfiavel(tela, documentos) {
  const casos = [
    ['si-mesmo', jrxmlComSubreport('"Auto.jasper"'), 'Auto.jrxml'],
    ['sem key', jrxmlComSubreport('$P{SUB_REPORT_X}'), 'SemKey.jrxml'],
    ['key automático', jrxmlComSubreport('$P{SUB_REPORT_X}', 'subreport-1'), 'Automatico.jrxml'],
    ['pelo key', jrxmlComSubreport('$P{SUB_REPORT_Itens}', 'Itens'), 'PeloKey.jrxml'],
  ];
  const avisosDe = {};
  for (const [caso, texto, nome] of casos) {
    const documento = documentos.abrir({ nome, texto, origem: { tipo: 'local' } });
    tela.limparAvisos();
    avisosDe[caso] = {
      chamadas: await abrirSubComEscolha(tela.app.querySelector('.elemento-subreport'), null),
      avisos: tela.avisos().join(' | '),
      atual: documentos.atual()?.nome,
    };
    documentos.fechar(documento.id);
  }
  verificar(
    'subrelatório: expressão apontando para o próprio documento avisa, sem seletor',
    avisosDe['si-mesmo'].avisos === 'O subreport aponta para o próprio documento (Auto.jrxml).' &&
      avisosDe['si-mesmo'].chamadas.length === 0,
    JSON.stringify(avisosDe['si-mesmo']),
  );
  verificar(
    'subrelatório: expressão não literal sem key (ou com key automático) avisa, sem seletor',
    ['sem key', 'key automático'].every(
      (caso) =>
        avisosDe[caso].avisos.startsWith('Não dá para saber o arquivo deste subrelatório') &&
        avisosDe[caso].chamadas.length === 0,
    ),
    JSON.stringify(avisosDe),
  );
  verificar(
    'subrelatório: nome vindo do key ativa e avisa que pode estar errado',
    avisosDe['pelo key'].atual === 'Itens.jrxml' &&
      avisosDe['pelo key'].avisos.includes('veio do key do elemento') &&
      avisosDe['pelo key'].avisos.includes('pode estar errado'),
    JSON.stringify(avisosDe['pelo key']),
  );
}

async function testarAbasDeDocumento() {
  const { documentos } = await import('/index/app/nucleo/documentos.js');
  const tela = telaDasAbas();
  tela.app.querySelector('#aba-designer').click();
  // Integração com os cards 7 a 10: os testes anteriores deixam muitas abas abertas.
  const fimDaFaixa = () =>
    tela.app.querySelector('.barra-documentos').getBoundingClientRect().right;
  verificar(
    'abas: muitas abas rolam só na faixa, sem alargar a tela além da janela',
    tela.itens().length > 5 &&
      fimDaFaixa() <= innerWidth &&
      document.scrollingElement.scrollLeft === 0,
    `${tela.itens().length} ${fimDaFaixa()} ${innerWidth}`,
  );
  for (const aberto of documentos.lista()) documentos.fechar(aberto.id);
  verificar(
    'abas: sem documento a faixa fica vazia e o centro deixa de ser tabpanel',
    tela.itens().length === 0 && !tela.centro.hasAttribute('role'),
  );

  const textoDosItens = await textoDaAmostra('Itens.jrxml');
  const capa = documentos.abrir({
    nome: 'pedido_venda.jrxml',
    texto: await textoDaAmostra('pedido_venda.jrxml'),
    origem: { tipo: 'local' },
  });
  const itens = documentos.abrir({
    nome: 'Itens.jrxml',
    texto: textoDosItens,
    origem: { tipo: 'sankhya', nurfe: 142, sequencia: 2, nome: 'Itens.jrxml' },
  });
  await testarFaixaEPainel(tela, documentos, capa, itens);
  await testarEstadoPorDocumento(tela, documentos, capa, itens);
  testarTecladoDaFaixa(tela, documentos, capa, itens);
  await testarFecharComPendencia(tela, documentos, capa, itens);
  const sub = await testarNavegacaoAoSub(tela, documentos, capa, textoDosItens);
  await testarEscolhasDoSub(tela, documentos, capa, sub, textoDosItens);
  await testarSubSemNomeConfiavel(tela, documentos);

  tela.aba('Itens').focus();
  const deleteConsumido = tecla(document.activeElement, 'Delete');
  await esperar(() => !documentos.lista().includes(sub));
  verificar(
    'Delete na aba fecha (sem alteração, sem perguntar) e o foco vai à aba atual',
    deleteConsumido &&
      !tela.dialogo.open &&
      documentos.lista().length === 1 &&
      document.activeElement === tela.aba('pedido'),
  );

  const chamadas = [];
  window.alert = (valor) => chamadas.push(valor);
  const xss = documentos.abrir({
    nome: '<img src=x onerror=alert(7)>.jrxml',
    texto: jrxmlComSubreport('$P{X} + "<img src=x onerror=alert(8)>"'),
    origem: { tipo: 'local' },
  });
  duploClique(tela.app.querySelector('.elemento-subreport'));
  verificar(
    'XSS: nome do arquivo na aba e expressão no aviso aparecem como texto',
    tela.aba('<img').textContent.startsWith('<img src=x onerror=alert(7)>.jrxml') &&
      tela.avisos().some((aviso) => aviso.includes('<img src=x onerror=alert(8)>')) &&
      !document.querySelector('.barra-documentos img, .avisos img') &&
      chamadas.length === 0,
    tela.avisos().join(' | '),
  );
  documentos.fechar(xss.id);
  for (const aberto of documentos.lista()) documentos.fechar(aberto.id);
  tela.limparAvisos();
}

// Card 14: editor de expressões na interface real (ƒx do painel, F2 do canvas, inserção, verificação leve, class,
// Ctrl+Enter num passo, Esc e Cancelar sem gravar, seleção múltipla, presets de impressão, foco preso e XSS).
const EXPRESSOES = `<jasperReport xmlns="${NS}" name="expr" columnWidth="555" language="java">
	<parameter name="P_TITULO" class="java.lang.String"/>
	<field name="VLRNOTA" class="java.math.BigDecimal"/>
	<field name="NOME" class="java.lang.String"/>
	<field name="&lt;img src=x onerror=alert(10)&gt;" class="java.lang.String"/>
	<title>
		<band height="60">
			<textField>
				<reportElement x="10" y="5" width="150" height="20"/>
				<textFieldExpression class="java.lang.String"><![CDATA[$F{NOME}]]></textFieldExpression>
			</textField>
			<textField>
				<reportElement x="200" y="5" width="150" height="20"/>
				<textFieldExpression><![CDATA[$P{P_TITULO}]]></textFieldExpression>
			</textField>
		</band>
	</title>
</jasperReport>`;

function escolherNaLista(lista, texto) {
  const opcao = [...lista.options].find((candidata) => candidata.textContent.startsWith(texto));
  if (opcao) opcao.selected = true;
  return opcao;
}

async function testarEditorDeExpressao() {
  const { documentos } = await import('/index/app/nucleo/documentos.js');
  const { serializarJrxml } = await import('/index/app/nucleo/xml.js');
  const chamadas = [];
  window.alert = (valor) => chamadas.push(valor);
  const documento = documentos.abrir({
    nome: 'expr.jrxml',
    texto: EXPRESSOES,
    origem: { tipo: 'local' },
  });
  const app = document.querySelector('.app');
  dispensarAvisos(app);
  const canvas = app.querySelector('.canvas-rolagem');
  const caixa = (indice) => app.querySelectorAll('.elemento')[indice];
  const xml = () => serializarJrxml(documento.doc, '\n');
  const dialogo = document.querySelector('.dialogo-expressao');
  const campo = document.getElementById('irw-expr-texto');
  const lista = document.getElementById('irw-expr-lista');
  const classe = document.getElementById('irw-expr-classe');
  const aplicar = document.getElementById('irw-expr-aplicar');
  const avisos = () =>
    [...document.getElementById('irw-expr-avisos').children].map((li) => li.textContent);
  const fx = (id) => document.getElementById(`irw-prop-${id}-fx`);
  const digitarExpressao = (texto) => {
    campo.value = texto;
    campo.dispatchEvent(new Event('input', { bubbles: true }));
  };
  // Na janela estreita do headless, o painel é uma gaveta: aberta, o ƒx pode ter o foco, como no clique real.
  const botaoDoPainel = app.querySelector('button[title="Propriedades"]');
  const abrirPeloFx = (id) => {
    if (matchMedia('(max-width: 1100px)').matches && app.dataset.sobrepor !== 'direita')
      botaoDoPainel.click();
    fx(id).focus();
    fx(id).click();
  };
  const desfazer = async () => {
    canvas.focus();
    tecla(canvas, 'z', { ctrlKey: true });
    await proximaTarefa();
  };

  canvas.focus();
  clicar(caixa(0));
  await proximaTarefa();
  const original = xml();
  verificar(
    'editor de expressão: o ƒx do painel fica habilitado',
    fx('textFieldExpression')?.disabled === false,
  );
  abrirPeloFx('textFieldExpression');
  const grupos = [...lista.querySelectorAll('optgroup')].map((grupo) => grupo.label);
  verificar(
    'editor de expressão: o ƒx abre o diálogo modal com a expressão, o dataset e a class',
    dialogo.open &&
      dialogo.matches(':modal') &&
      document.getElementById('irw-expr-titulo').textContent === 'Expressão: Expressão' &&
      document.activeElement === campo &&
      campo.value === '$F{NOME}' &&
      classe.value === 'java.lang.String' &&
      dialogo.querySelector('.expr-contexto').textContent ===
        'dataset principal · Java (nível 1.5)',
    `${campo.value} | ${classe.value}`,
  );
  verificar(
    'editor de expressão: lista com campos, variáveis, parâmetros (com tipo) e trechos, sem os presets de impressão',
    JSON.stringify(grupos) === JSON.stringify(['Campos', 'Variáveis', 'Parâmetros', 'Trechos']) &&
      Boolean(escolherNaLista(lista, 'VLRNOTA · BigDecimal')) &&
      Boolean(escolherNaLista(lista, 'REPORT_COUNT · Integer')) &&
      Boolean(escolherNaLista(lista, 'P_TITULO · String')),
    grupos.join(),
  );
  verificar(
    'editor de expressão: nome de campo com HTML aparece como texto na lista',
    Boolean(escolherNaLista(lista, '<img src=x onerror=alert(10)>')) &&
      !dialogo.querySelector('img') &&
      chamadas.length === 0,
  );
  verificar(
    'editor de expressão: sem aviso na expressão do arquivo',
    avisos().join() === 'Nenhum problema encontrado.',
  );

  campo.setSelectionRange(campo.value.length, campo.value.length);
  escolherNaLista(lista, 'VLRNOTA');
  lista.focus();
  tecla(lista, 'Enter');
  verificar(
    'editor de expressão: Enter na lista insere a referência no cursor e volta à expressão',
    campo.value === '$F{NOME}$F{VLRNOTA}' &&
      campo.selectionStart === campo.value.length &&
      document.activeElement === campo,
    campo.value,
  );
  campo.setSelectionRange(0, 0);
  escolherNaLista(lista, 'P_TITULO').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
  verificar(
    'editor de expressão: duplo clique insere no cursor',
    campo.value === '$P{P_TITULO}$F{NOME}$F{VLRNOTA}' &&
      campo.selectionStart === '$P{P_TITULO}'.length,
    campo.value,
  );
  digitarExpressao('$F{VLRNOTA}');
  campo.setSelectionRange(0, campo.value.length);
  escolherNaLista(lista, 'Número 1.234,56');
  tecla(lista, 'Enter');
  const formatoDoNumero =
    'new java.text.DecimalFormat("#,##0.00", new java.text.DecimalFormatSymbols(new java.util.Locale("pt", "BR"))).format(';
  verificar(
    'editor de expressão: o trecho envolve a seleção e o cursor vai para o fim dele',
    campo.value === `${formatoDoNumero}$F{VLRNOTA})` && campo.selectionStart === campo.value.length,
    campo.value,
  );
  digitarExpressao('');
  escolherNaLista(lista, 'Texto sem nulo');
  tecla(lista, 'Enter');
  verificar(
    'editor de expressão: sem seleção, o cursor fica no lugar do argumento do trecho',
    campo.value === '( == null ? "" : .toString())' && campo.selectionStart === 1,
    campo.value,
  );

  digitarExpressao('new java.util.ArrayList<>().size() + (() -> 1)');
  verificar(
    'editor de expressão: diamond e lambda marcados enquanto se digita, sem bloquear o Aplicar',
    avisos().some((aviso) => aviso.includes('diamond <>')) &&
      avisos().some((aviso) => aviso.includes('lambda ->')) &&
      !document.getElementById('irw-expr-aplicar').disabled,
    avisos().join(' | '),
  );
  digitarExpressao('($F{X} + "<img src=x onerror=alert(11)>"');
  verificar(
    'editor de expressão: parêntese aberto e referência inexistente, mostrados como texto',
    JSON.stringify(avisos()) ===
      JSON.stringify(['"(" sem ")".', '$F{X} não existe no dataset principal.']) &&
      !dialogo.querySelector('img') &&
      chamadas.length === 0,
    avisos().join(' | '),
  );
  digitarExpressao('$F{VLRNOTA}');
  verificar(
    'editor de expressão: referência sozinha com class diferente do tipo é avisada',
    avisos()[0] === '$F{VLRNOTA} é java.math.BigDecimal, mas a class escolhida é java.lang.String.',
    avisos().join(' | '),
  );
  classe.value = 'java.math.BigDecimal';
  classe.dispatchEvent(new Event('change', { bubbles: true }));
  verificar(
    'editor de expressão: escolher a class certa tira o aviso',
    avisos().join() === 'Nenhum problema encontrado.',
  );

  verificar('editor de expressão: nada é gravado antes de aplicar', xml() === original);
  tecla(campo, 'Enter', { ctrlKey: true });
  await proximaTarefa();
  verificar(
    'editor de expressão: Ctrl+Enter aplica expressão e class num passo e devolve o foco ao ƒx',
    !dialogo.open &&
      xml().includes(
        '<textFieldExpression class="java.math.BigDecimal"><![CDATA[$F{VLRNOTA}]]></textFieldExpression>',
      ) &&
      document.activeElement === fx('textFieldExpression') &&
      document.getElementById('irw-prop-textFieldExpression').value === '$F{VLRNOTA}',
    document.activeElement?.id,
  );
  await desfazer();
  verificar('editor de expressão: um desfazer volta ao XML de antes', xml() === original);

  abrirPeloFx('textFieldExpression');
  digitarExpressao('"descartado pelo Esc"');
  dialogo.requestClose();
  await proximaTarefa();
  verificar(
    'editor de expressão: Esc cancela sem gravar e devolve o foco',
    !dialogo.open && xml() === original && document.activeElement === fx('textFieldExpression'),
  );
  abrirPeloFx('textFieldExpression');
  digitarExpressao('"descartado pelo Cancelar"');
  document.getElementById('irw-expr-cancelar').click();
  verificar('editor de expressão: Cancelar não grava', !dialogo.open && xml() === original);

  abrirPeloFx('textFieldExpression');
  digitarExpressao('');
  classe.value = 'java.math.BigDecimal';
  classe.dispatchEvent(new Event('change', { bubbles: true }));
  aplicar.click();
  await proximaTarefa();
  verificar(
    'editor de expressão: texto apagado com a class trocada remove a expressão, sem nó vazio só com a class',
    !dialogo.open &&
      documento.doc.getElementsByTagName('textField')[0].getElementsByTagName('textFieldExpression')
        .length === 0,
    xml(),
  );
  await desfazer();
  verificar('editor de expressão: e um desfazer a devolve', xml() === original);

  abrirPeloFx('textFieldExpression');
  aplicar.focus();
  tecla(aplicar, 'Tab');
  const depoisDoUltimo = document.activeElement;
  tecla(campo, 'Tab', { shiftKey: true });
  verificar(
    'editor de expressão: Tab no último volta ao primeiro e Shift+Tab no primeiro vai ao último',
    depoisDoUltimo === campo && document.activeElement === aplicar,
  );
  verificar(
    'editor de expressão: com o diálogo aberto, Ctrl+Z não age no documento',
    !tecla(document.body, 'z', { ctrlKey: true }) && xml() === original,
  );
  document.getElementById('irw-expr-cancelar').click();

  canvas.focus();
  clicar(caixa(1), { shiftKey: true });
  await proximaTarefa();
  abrirPeloFx('textFieldExpression');
  verificar(
    'editor de expressão: seleção múltipla com valores diferentes abre vazio e com a class "—"',
    document.getElementById('irw-expr-titulo').textContent ===
      'Expressão: Expressão (2 elementos)' &&
      campo.value === '' &&
      classe.value === '—',
    `${campo.value} | ${classe.value}`,
  );
  digitarExpressao('$F{VLRNOTA}');
  verificar(
    'editor de expressão: com a class divergente, a referência sozinha não é comparada com a class padrão',
    avisos().join() === 'Nenhum problema encontrado.',
    avisos().join(' | '),
  );
  digitarExpressao('$F{NOME}');
  aplicar.click();
  await proximaTarefa();
  const expressoes = () =>
    [...documento.doc.getElementsByTagName('textFieldExpression')].map(
      (no) => `${no.getAttribute('class')}:${no.textContent}`,
    );
  verificar(
    'editor de expressão: seleção múltipla grava a mesma expressão em todos e deixa a class de cada um',
    JSON.stringify(expressoes()) === JSON.stringify(['java.lang.String:$F{NOME}', 'null:$F{NOME}']),
    expressoes().join(' | '),
  );
  await desfazer();
  verificar('editor de expressão: um desfazer volta os dois', xml() === original);

  clicar(caixa(1));
  await proximaTarefa();
  canvas.focus();
  tecla(canvas, 'Enter');
  verificar(
    'editor de expressão: Enter no campo de texto do canvas abre o editor dele',
    dialogo.open && campo.value === '$P{P_TITULO}',
  );
  document.getElementById('irw-expr-cancelar').click();

  clicar(app.querySelector('.divisor-rotulo'));
  await proximaTarefa();
  abrirPeloFx('printWhenExpression');
  verificar(
    'editor de expressão: no "Imprimir quando" há os presets e não há class',
    [...lista.querySelectorAll('optgroup')].some((grupo) => grupo.label === 'Imprimir quando') &&
      document.querySelector('.expr-classe').hidden,
  );
  escolherNaLista(lista, 'Zebra: linhas pares');
  tecla(lista, 'Enter');
  aplicar.click();
  await proximaTarefa();
  verificar(
    'editor de expressão: preset de zebra gravado na banda',
    xml().includes(
      '<printWhenExpression><![CDATA[Boolean.valueOf($V{REPORT_COUNT}.intValue() % 2 == 0)]]></printWhenExpression>',
    ),
  );
  if (app.dataset.sobrepor === 'direita') botaoDoPainel.click();
  await testarValidacaoEFechamentoDoEditor(documento, xml);
  documentos.fechar(documento.id);
}

const PRAZO_DO_CLOSE_MS = 10000;

// Uma segunda instância do editor, com um editar que conta as chamadas: erro de validarValor (propriedade obrigatória,
// como as do card 13 podem ser) e fechamento por outro caminho que não Aplicar, Cancelar ou Esc (o evento close).
async function testarValidacaoEFechamentoDoEditor(documento, xml) {
  const { criarEditorDeExpressao } = await import('/index/app/ui/expressao.js');
  const { propriedadePorId } = await import('/index/app/nucleo/propriedades-def.js');
  let edicoes = 0;
  const editor = criarEditorDeExpressao({
    editar: (alterar) => {
      edicoes++;
      alterar();
    },
  });
  const dialogo = [...document.querySelectorAll('.dialogo-expressao')].at(-1);
  const no = documento.doc.getElementsByTagName('textField')[0];
  const obrigatoria = { ...propriedadePorId(no, 'textFieldExpression'), obrigatorio: true };
  const retorno = document.createElement('button');
  retorno.id = 'irw-teste-retorno';
  document.body.append(retorno);
  retorno.focus();
  const antes = xml();
  editor.abrir({ nos: [no], propriedade: obrigatoria, valor: '$F{NOME}' });
  dialogo.querySelector('#irw-expr-texto').value = '';
  dialogo.querySelector('#irw-expr-aplicar').click();
  verificar(
    'editor de expressão: erro da validação aparece no diálogo, que fica aberto e não grava',
    dialogo.open &&
      dialogo.querySelector('.expr-erro').textContent === 'Obrigatório no JR 4.0.0.' &&
      edicoes === 0 &&
      xml() === antes,
    dialogo.querySelector('.expr-erro').textContent,
  );
  // Quem abriu saiu da página (como o ƒx num redesenho do painel): o foco vai ao elemento novo de mesmo id.
  retorno.remove();
  const novo = retorno.cloneNode();
  document.body.append(novo);
  dialogo.close();
  // O close sai numa tarefa à parte, que atrasa com a suíte inteira rodando em paralelo: prazo maior.
  await esperar(() => document.activeElement === novo, PRAZO_DO_CLOSE_MS);
  verificar(
    'editor de expressão: fechado por outro caminho, o evento close limpa e devolve o foco',
    !dialogo.open && document.activeElement === novo,
    document.activeElement?.outerHTML.slice(0, 80),
  );
  editor.abrir({ nos: [no], propriedade: obrigatoria, valor: '$F{NOME}' });
  verificar('editor de expressão: depois do close, abre de novo', dialogo.open);
  dialogo.querySelector('#irw-expr-cancelar').click();

  const { analisarJrxml } = await import('/index/app/nucleo/xml.js');
  const resposta = await fetch('/testes/casos/regra-class-ausente-tabela.jrxml');
  const comTabela = analisarJrxml(await resposta.text());
  const [fora, naCelula] = comTabela.getElementsByTagName('textField');
  editor.abrir({
    nos: [fora, naCelula],
    propriedade: propriedadePorId(fora, 'textFieldExpression'),
    valor: '$F{VALOR}',
  });
  const grupos = [...dialogo.querySelectorAll('optgroup')].map((grupo) => grupo.label);
  verificar(
    'editor de expressão: seleção em datasets diferentes não lista nem confere referências',
    dialogo.querySelector('.expr-contexto').textContent.startsWith('dataset desconhecido') &&
      JSON.stringify(grupos) === JSON.stringify(['Trechos']) &&
      [...dialogo.querySelectorAll('.expr-avisos li')].every(
        (li) => !li.textContent.includes('VALOR'),
      ),
    grupos.join(),
  );
  dialogo.querySelector('#irw-expr-cancelar').click();

  // Fechado (Esc) e reaberto na mesma tarefa: o close do fechamento anterior chega depois e não pode encerrar o
  // diálogo novo (antes, zerava o estado e o Aplicar lançava exceção com o diálogo aberto).
  let fechou = false;
  dialogo.addEventListener('close', () => (fechou = true), { once: true });
  const expressao = propriedadePorId(no, 'textFieldExpression');
  editor.abrir({ nos: [no], propriedade: expressao, valor: '$F{NOME}' });
  dialogo.dispatchEvent(new Event('cancel', { cancelable: true }));
  editor.abrir({ nos: [no], propriedade: expressao, valor: '$F{NOME}' });
  await esperar(() => fechou, PRAZO_DO_CLOSE_MS);
  const abertoDepoisDoClose = dialogo.open;
  dialogo.querySelector('#irw-expr-aplicar').click();
  verificar(
    'editor de expressão: close atrasado de um fechamento anterior não encerra o diálogo reaberto',
    fechou && abertoDepoisDoClose && !dialogo.open,
    `${fechou} ${abertoDepoisDoClose} ${dialogo.open}`,
  );
  novo.remove();
  dialogo.remove();
}

// Integração dos cards 11, 13 e 14: o ƒx de uma definição abre o editor de expressão com o dataset dela (aqui, o
// subDataset), sem a class (que fica no painel); a referência que não existe aparece no editor e, depois de aplicar,
// na contagem de avisos (a mesma noção de "definido no contexto", dados.js).
const DEFINICOES_COM_EXPRESSAO = `<jasperReport xmlns="${NS}" name="defs" columnWidth="555">
	<subDataset name="DS">
		<field name="DSF" class="java.math.BigDecimal"/>
		<variable name="SOMA" class="java.math.BigDecimal" calculation="Sum">
			<variableExpression><![CDATA[$F{DSF}]]></variableExpression>
		</variable>
	</subDataset>
	<field name="CAMPO" class="java.lang.String"/>
	<detail>
		<band height="20"/>
	</detail>
</jasperReport>`;

async function testarFxNasDefinicoes() {
  const { documentos } = await import('/index/app/nucleo/documentos.js');
  const documento = documentos.abrir({
    nome: 'defs.jrxml',
    texto: DEFINICOES_COM_EXPRESSAO,
    origem: { tipo: 'local' },
  });
  const t = telaDoInspector();
  const { app } = t;
  dispensarAvisos(app);
  const contagem = app.querySelector('.status-avisos');
  const semErro = () => /^✖ 0 /.test(contagem.textContent);
  const comUmErro = () => /^✖ 1 /.test(contagem.textContent);
  const expressao = () => documento.doc.getElementsByTagName('variableExpression')[0].textContent;
  const abrirItem = (li) => li.querySelector(':scope > .arvore-linha .arvore-alternador')?.click();
  await esperar(semErro);
  const errosAntes = semErro();

  t.clicar(t.item('subDatasets'));
  abrirItem(t.item('DS'));
  const variaveisDoSub = t
    .linhas()
    .filter((li) => t.rotuloDe(li) === 'Variáveis')
    .at(-1);
  t.clicar(variaveisDoSub);
  t.clicar(t.item('SOMA'));
  await proximaTarefa();
  const fx = document.getElementById('irw-prop-variableExpression-fx');
  verificar(
    'integração 13+14: variável do subDataset selecionada no inspector tem o ƒx habilitado na expressão',
    fx?.disabled === false && Boolean(document.getElementById('irw-prop--class')),
  );
  fx?.click();
  const dialogo = document.querySelector('dialog.dialogo-expressao');
  const opcoes = [...document.getElementById('irw-expr-lista').options].map((o) => o.textContent);
  verificar(
    'integração 13+14: o editor abre no subDataset da variável, sem a linha da class',
    dialogo.open &&
      document.querySelector('.expr-contexto').textContent.startsWith('subDataset DS') &&
      opcoes.includes('DSF · BigDecimal') &&
      !opcoes.some((texto) => texto.startsWith('CAMPO ')) &&
      document.querySelector('.expr-classe').hidden,
    `${document.querySelector('.expr-contexto').textContent} · ${opcoes.slice(0, 4)}`,
  );
  const campo = document.getElementById('irw-expr-texto');
  digitar(campo, '$F{DSF}.add(new java.math.BigDecimal($F{CAMPO}))');
  const avisosDoEditor = [...document.getElementById('irw-expr-avisos').children].map(
    (li) => li.textContent,
  );
  tecla(dialogo, 'Enter', { ctrlKey: true });
  await esperar(comUmErro);
  verificar(
    'integração 11+13+14: $F{CAMPO} do relatório acusado no editor; aplicar grava e a contagem ganha 1 erro',
    errosAntes &&
      avisosDoEditor.includes('$F{CAMPO} não existe no subDataset DS.') &&
      !dialogo.open &&
      expressao() === '$F{DSF}.add(new java.math.BigDecimal($F{CAMPO}))' &&
      documento.doc.getElementsByTagName('variable')[0].getAttribute('class') ===
        'java.math.BigDecimal' &&
      comUmErro(),
    `${avisosDoEditor} · ${contagem.textContent}`,
  );
  documentos.desfazer(documento.id);
  await esperar(semErro);
  verificar(
    'integração 11+13+14: um desfazer volta a expressão e a contagem',
    expressao() === '$F{DSF}' && semErro(),
    contagem.textContent,
  );
  dispensarAvisos(app);
  documentos.fechar(documento.id);
}

async function executar() {
  const nomes = (new URLSearchParams(location.search).get('amostras') ?? '')
    .split(',')
    .filter(Boolean);
  try {
    verificar('amostras informadas', nomes.length > 0);
    await testarAmostras(nomes);
    await testarCasosDeBorda();
    await testarXss();
    await testarInterface();
    await testarAbaXml();
    await testarPendenciasDaAbaXml();
    await testarAmostrasNaAbaXml(nomes);
    await testarJrxmlGrandeNaAbaXml();
    testarParsererrorNoArquivo();
    await testarGeometria();
    await testarRevisaoDoCard4();
    await testarDesignerComAbaXml();
    await testarCard7();
    await testarRevisaoDoCard7();
    await testarPaleta();
    await testarInspector();
    await testarInspectorComDtd();
    await testarXssNoInspector();
    await testarDesempenhoDoInspector();
    await testarPropriedades();
    await testarRevisaoDoCard10();
    await testarIntegracaoDosCards8a10();
    await testarAbasDeDocumento();
    await testarCard11({ verificar, esperar, tecla, clicar, dispensarAvisos, baixados });
    await testarCard16({ verificar, esperar, duploClique, dispensarAvisos });
    await testarEditorDeExpressao();
    await testarCadastroDeDados();
    await testarFxNasDefinicoes();
    await testarCard17({ verificar, esperar, tecla, dispensarAvisos, telaDoInspector, baixados });
    await testarCard15({ verificar, esperar, dispensarAvisos });
    await testarCard18({ verificar, esperar, tecla, ponteiro, telaDoInspector, dispensarAvisos });
    await testarCard19({ verificar, esperar, tecla, clicar, dispensarAvisos, baixados });
  } catch (erro) {
    verificar('execução sem exceção', false, erro.stack ?? erro);
  }
  const saida = document.createElement('pre');
  saida.id = 'resultado-dos-testes';
  saida.textContent = JSON.stringify(resultados);
  const arquivos = document.createElement('pre');
  arquivos.id = 'arquivos-baixados';
  arquivos.textContent = JSON.stringify(baixados);
  document.body.append(arquivos, saida);
}

await executar();
