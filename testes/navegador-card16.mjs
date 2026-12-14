// Card 16 na interface real (chamado por navegador.mjs), contra o dublê do Sankhya do servidor-dev
// (ferramentas/dubles-sankhya.mjs): "Abrir do Sankhya" com busca e paginação, abertura de todos os arquivos do
// relatório, subrelatório do mesmo relatório, "Salvar no Sankhya" com cópia de segurança, conflito, sem permissão e
// sessão expirada. XSS: a descrição do relatório #902 tem um <img onerror>.

import { codificarJrxml } from '/index/app/nucleo/xml.js';

const controlar = (consulta) => fetch(`/dubles/sankhya?${consulta}`, { method: 'POST' });

async function bytesNoDuble(nurfe, nome) {
  const resposta = await controlar(`acao=arquivo&nurfe=${nurfe}&nome=${encodeURIComponent(nome)}`);
  return new Uint8Array(await resposta.arrayBuffer());
}

const iguais = (a, b) => a.length === b.length && a.every((byte, indice) => byte === b[indice]);

function tela() {
  const app = document.querySelector('.app');
  return {
    app,
    abrirDoSankhya: [...app.querySelectorAll('button')].find(
      (botao) => botao.textContent === 'Abrir do Sankhya',
    ),
    salvar: app.querySelector('button[aria-keyshortcuts="Control+S"]'),
    dialogo: document.querySelector('dialog.dialogo-sankhya'),
    busca: document.querySelector('#sankhya-busca'),
    itens: () => [...document.querySelectorAll('.sankhya-item')],
    situacao: document.querySelector('.sankhya-situacao'),
    erro: document.querySelector('.sankhya-erro'),
    proxima: [...document.querySelectorAll('.sankhya-paginacao button')].find(
      (b) => b.textContent === 'Próxima',
    ),
    anterior: [...document.querySelectorAll('.sankhya-paginacao button')].find(
      (b) => b.textContent === 'Anterior',
    ),
    envio: () => document.querySelector('dialog.dialogo-sankhya-envio'),
    avisos: () => [...app.querySelectorAll('.aviso-texto')].map((aviso) => aviso.textContent),
    abaAtual: () => app.querySelector('.abas-documento [aria-selected="true"]'),
  };
}

// Executa a ação e devolve os downloads ({nome, bytes}) feitos por <a download>, sem baixar de verdade.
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
      bytes: new Uint8Array(await (await fetch(endereco)).arrayBuffer()),
    })),
  );
}

async function buscar(t, esperar, texto) {
  t.busca.value = texto;
  t.busca.form.requestSubmit();
  await esperar(
    () => t.dialogo.getAttribute('aria-busy') === 'false' && t.situacao.textContent !== 'Buscando…',
  );
}

export async function testarCard16({ verificar, esperar, duploClique, dispensarAvisos }) {
  const { documentos } = await import('/index/app/nucleo/documentos.js');
  for (const aberto of documentos.lista()) documentos.fechar(aberto.id);
  await controlar('acao=reiniciar');
  const t = tela();
  dispensarAvisos(t.app);
  const ferramentas = { verificar, esperar, duploClique, documentos, t };
  try {
    await testarDialogo(ferramentas);
    await testarAbertura(ferramentas);
    await testarSubrelatorio(ferramentas);
    await testarSalvar(ferramentas);
    await testarConflito(ferramentas);
    await testarRevisaoDoCard16(ferramentas);
    await testarFalhas(ferramentas);
  } finally {
    if (t.dialogo.open) t.dialogo.close();
    if (t.envio()?.open) t.envio().close();
    await controlar('acao=reiniciar');
    for (const aberto of documentos.lista()) documentos.fechar(aberto.id);
    dispensarAvisos(t.app);
  }
}

async function testarDialogo({ verificar, esperar, t }) {
  verificar('card 16: botão "Abrir do Sankhya" na barra', Boolean(t.abrirDoSankhya));
  t.abrirDoSankhya.click();
  await esperar(() => t.itens().length > 0);
  verificar(
    'card 16: o diálogo abre com o foco na busca e lista a primeira página (50) com Próxima ativa',
    t.dialogo.open &&
      document.activeElement === t.busca &&
      t.itens().length === 50 &&
      !t.proxima.disabled &&
      t.anterior.disabled,
    `${t.itens().length} ${t.proxima.disabled}`,
  );
  t.proxima.click();
  await esperar(() => t.itens().length === 13);
  verificar(
    'card 16: Próxima traz a segunda página (13) e desliga a própria; Anterior volta a valer',
    t.itens().length === 13 && t.proxima.disabled && !t.anterior.disabled,
  );
  await buscar(t, esperar, 'onerror');
  const [item] = t.itens();
  verificar(
    'card 16: XSS: a descrição do Sankhya aparece como texto, sem criar <img>',
    t.itens().length === 1 &&
      item.textContent.includes('<img src=x onerror=alert(16)>') &&
      !t.dialogo.querySelector('img'),
    item?.textContent,
  );
  await buscar(t, esperar, '901');
  verificar(
    'card 16: busca por número acha o NURFE',
    t.itens().length === 1 && t.itens()[0].textContent.startsWith('#901'),
  );
  await buscar(t, esperar, 'nada disso');
  verificar('card 16: busca sem resultado avisa', t.situacao.textContent === 'Nenhum relatório.');
}

async function testarAbertura({ verificar, esperar, documentos, t }) {
  await buscar(t, esperar, '900');
  t.itens()[0].click();
  await esperar(() => !t.dialogo.open);
  const nomes = documentos.lista().map(({ nome }) => nome);
  const capa = documentos.atual();
  verificar(
    'card 16: escolher o relatório abre todos os arquivos em abas e ativa o principal (o que chama os outros)',
    nomes.join() === 'Itens.jrxml,pedido_venda.jrxml' && capa?.nome === 'pedido_venda.jrxml',
    `${nomes.join()} / ${capa?.nome}`,
  );
  verificar(
    'card 16: origem Sankhya com NURFE, descrição e a referência do conflito; aba mostra "Sankhya #900"',
    capa.origem.tipo === 'sankhya' &&
      capa.origem.nurfe === 900 &&
      capa.origem.descricao === 'IRW Pedido de Venda (dev)' &&
      capa.origem.base64.length > 0 &&
      capa.origem.dhalter === '2026-12-01 12:00:00.0' &&
      t.abaAtual().textContent.includes('Sankhya #900') &&
      t.salvar.textContent === 'Salvar no Sankhya',
    t.abaAtual()?.textContent,
  );
  verificar(
    'card 16: abrir do Sankhya avisa que o ERP devolve o JRXML reescrito e que salvar grava esse conteúdo',
    t
      .avisos()
      .some(
        (aviso) =>
          aviso.startsWith(
            'Relatório #900 aberto do Sankhya. O Sankhya devolve o JRXML reescrito',
          ) && aviso.includes('Salvar no Sankhya grava esse conteúdo.'),
      ),
    t.avisos().join(' | '),
  );
  t.app.querySelector('.avisos').replaceChildren();
  t.abrirDoSankhya.click();
  await buscar(t, esperar, '900');
  t.itens()[0].click();
  await esperar(() => !t.dialogo.open);
  verificar(
    'card 16: abrir de novo o mesmo relatório não duplica as abas',
    documentos.lista().length === 2,
  );
  t.abrirDoSankhya.click();
  await buscar(t, esperar, '901');
  t.itens()[0].click();
  await esperar(() => !t.dialogo.open);
  verificar(
    'card 16: arquivo ISO-8859-1 do Sankhya abre com os acentos',
    documentos.atual()?.nome === 'latin1.jrxml' &&
      documentos.atual().doc.documentElement.textContent.includes('Coração, pão e ação'),
  );
  documentos.fechar(documentos.atual().id);
}

async function testarSubrelatorio({ verificar, esperar, duploClique, documentos, t }) {
  documentos.fechar(documentos.buscarPeloNome('Itens.jrxml').id);
  const capa = documentos.buscarPeloNome('pedido_venda.jrxml');
  documentos.ativar(capa.id);
  const seletores = [];
  const clicarOriginal = HTMLInputElement.prototype.click;
  HTMLInputElement.prototype.click = function () {
    if (this.type === 'file') seletores.push(this);
    else clicarOriginal.call(this);
  };
  try {
    const [subreport] = t.app.querySelectorAll('.elemento-subreport');
    duploClique(subreport);
    await esperar(() => documentos.atual()?.nome === 'Itens.jrxml');
  } finally {
    HTMLInputElement.prototype.click = clicarOriginal;
  }
  const itens = documentos.atual();
  verificar(
    'card 16: subrelatório de documento do Sankhya vem do mesmo relatório, sem pedir arquivo',
    itens?.nome === 'Itens.jrxml' && itens.origem.nurfe === 900 && seletores.length === 0,
    `${itens?.nome} ${seletores.length}`,
  );
  documentos.ativar(capa.id);
  const [, itensMat] = t.app.querySelectorAll('.elemento-subreport');
  HTMLInputElement.prototype.click = function () {
    if (this.type === 'file') seletores.push(this);
    else clicarOriginal.call(this);
  };
  try {
    duploClique(itensMat);
    await esperar(() => seletores.length > 0);
  } finally {
    HTMLInputElement.prototype.click = clicarOriginal;
  }
  verificar(
    'card 16: sub que o relatório do Sankhya não tem cai no seletor de arquivo, com o motivo',
    seletores.length === 1 &&
      t
        .avisos()
        .some((aviso) => aviso.startsWith('O relatório #900 do Sankhya não tem Itens_mat.jrxml.')),
    t.avisos().join(' | '),
  );
  t.app.querySelector('.avisos').replaceChildren();
}

// Salvar: conferência, diálogo, cópia de segurança antes e o envio com os bytes do documento.
async function salvarConfirmando({ esperar, t }, resposta = 'enviar') {
  let dialogoAberto = false;
  let texto = '';
  let rotulo = '';
  const baixados = await capturarDownloads(async () => {
    t.salvar.click();
    dialogoAberto = await esperar(() => t.envio()?.open, 8000);
    if (!dialogoAberto) return;
    texto = t.envio().textContent;
    rotulo = t.envio().querySelector('button[value="enviar"]').textContent;
    // Close atrasado de um fechamento anterior (o Chrome o entrega numa tarefa à parte, card 18): com o diálogo aberto,
    // não pode valer como Cancelar.
    t.envio().dispatchEvent(new Event('close'));
    t.envio().querySelector(`button[value="${resposta}"]`).click();
  });
  return { dialogoAberto, texto, rotulo, baixados };
}

const avisoSalvo = (t, nome) =>
  t.avisos().some((aviso) => aviso.startsWith(`${nome} salvo no Sankhya`));

async function testarSalvar({ verificar, esperar, documentos, t }) {
  const capa = documentos.buscarPeloNome('pedido_venda.jrxml');
  documentos.ativar(capa.id);
  const antes = await bytesNoDuble(900, 'pedido_venda.jrxml');
  documentos.editar(capa.id, (doc) => doc.documentElement.setAttribute('name', 'pedido_venda_v2'));
  const cancelado = await salvarConfirmando({ esperar, t }, 'cancelar');
  verificar(
    'card 16: Salvar no Sankhya mostra o relatório e o arquivo de destino; Cancelar não baixa nem envia',
    cancelado.dialogoAberto &&
      cancelado.texto.includes(
        'Enviar pedido_venda.jrxml ao relatório #900 IRW Pedido de Venda (dev)',
      ) &&
      cancelado.rotulo === 'Enviar' &&
      cancelado.baixados.length === 0 &&
      iguais(await bytesNoDuble(900, 'pedido_venda.jrxml'), antes) &&
      capa.alterado,
    cancelado.texto,
  );
  const enviado = await salvarConfirmando({ esperar, t });
  await esperar(() => avisoSalvo(t, 'pedido_venda.jrxml'), 20000);
  const [copia] = enviado.baixados;
  const noSankhya = await bytesNoDuble(900, 'pedido_venda.jrxml');
  verificar(
    'card 16: aceite 4: a cópia de segurança (o arquivo do Sankhya) é baixada antes do envio',
    enviado.baixados.length === 1 &&
      /^pedido_venda\.sankhya-900-\d{8}-\d{6}\.jrxml$/.test(copia.nome) &&
      iguais(copia.bytes, antes),
    `${copia?.nome} / ${enviado.dialogoAberto} / ${enviado.rotulo} / ${enviado.texto} / ${t.avisos().join(' | ')}`,
  );
  verificar(
    'card 16: o Sankhya guarda byte a byte o que o editor serializou; o documento fica salvo',
    iguais(noSankhya, codificarJrxml(capa.doc, capa.finalDeLinha)) &&
      new TextDecoder().decode(noSankhya).includes('name="pedido_venda_v2"') &&
      !capa.alterado &&
      avisoSalvo(t, 'pedido_venda.jrxml'),
    t.avisos().join(' | '),
  );
  const itens = documentos.buscarPeloNome('Itens.jrxml');
  documentos.ativar(itens.id);
  documentos.editar(itens.id, (doc) => doc.documentElement.setAttribute('name', 'Itens_v2'));
  const segundo = await salvarConfirmando({ esperar, t });
  await esperar(() => avisoSalvo(t, 'Itens.jrxml'), 20000);
  verificar(
    'card 16: outro arquivo do mesmo relatório salva sem falso conflito (o DHALTER mudou pelo envio anterior)',
    segundo.rotulo === 'Enviar' && !itens.alterado,
    segundo.texto,
  );
  t.app.querySelector('.avisos').replaceChildren();
}

async function testarConflito({ verificar, esperar, documentos, t }) {
  const capa = documentos.buscarPeloNome('pedido_venda.jrxml');
  documentos.ativar(capa.id);
  await controlar('acao=alterar&nurfe=900&nome=pedido_venda.jrxml');
  const alterado = await bytesNoDuble(900, 'pedido_venda.jrxml');
  documentos.editar(capa.id, (doc) => doc.documentElement.setAttribute('name', 'pedido_venda_v3'));
  const cancelado = await salvarConfirmando({ esperar, t }, 'cancelar');
  verificar(
    'card 16: conflito (alterado no Sankhya depois da abertura) é avisado e pede "Sobrescrever"; Cancelar mantém',
    cancelado.texto.includes('foi alterado no Sankhya depois que você abriu') &&
      cancelado.rotulo === 'Sobrescrever no Sankhya' &&
      iguais(await bytesNoDuble(900, 'pedido_venda.jrxml'), alterado) &&
      capa.alterado,
    cancelado.texto,
  );
  const sobrescrito = await salvarConfirmando({ esperar, t });
  await esperar(() => avisoSalvo(t, 'pedido_venda.jrxml'), 20000);
  verificar(
    'card 16: Sobrescrever guarda a versão alheia na cópia de segurança e envia',
    sobrescrito.baixados.length === 1 &&
      iguais(sobrescrito.baixados[0].bytes, alterado) &&
      iguais(
        await bytesNoDuble(900, 'pedido_venda.jrxml'),
        codificarJrxml(capa.doc, capa.finalDeLinha),
      ) &&
      !capa.alterado,
    `${sobrescrito.baixados.length} / ${capa.alterado} / ${t.envio()?.open} / ${sobrescrito.rotulo} / ${t.avisos().join(' | ')}`,
  );
  t.app.querySelector('.avisos').replaceChildren();
  // DHALTER: outra pessoa troca o Itens; a capa não mudou no Sankhya, mas o relatório sim.
  await controlar('acao=alterar&nurfe=900&nome=Itens.jrxml');
  documentos.editar(capa.id, (doc) => doc.documentElement.setAttribute('name', 'pedido_venda_v5'));
  const peloDhalter = await salvarConfirmando({ esperar, t }, 'cancelar');
  verificar(
    'card 16: conflito pelo DHALTER (outro arquivo do relatório mudou depois da abertura) também pede "Sobrescrever"',
    peloDhalter.texto.includes('O relatório #900 foi alterado no Sankhya depois que você abriu') &&
      peloDhalter.rotulo === 'Sobrescrever no Sankhya',
    peloDhalter.texto,
  );
  // Divergência: o servlet confirma, mas o Sankhya não guarda o enviado.
  const antes = await bytesNoDuble(900, 'pedido_venda.jrxml');
  const referencia = { ...capa.origem };
  await controlar('acao=desviar&valor=1');
  const desviado = await salvarConfirmando({ esperar, t });
  await esperar(() => t.avisos().some((aviso) => aviso.startsWith('Divergência')), 4000);
  verificar(
    'card 16: depois do envio, o getReportFiles confere o gravado; divergência avisa, cita a cópia e não marca salvo',
    t
      .avisos()
      .some(
        (aviso) =>
          aviso.startsWith(
            'Divergência: depois do envio, o Sankhya não devolve pedido_venda.jrxml',
          ) && aviso.includes(`(${desviado.baixados[0]?.nome})`),
      ) &&
      capa.alterado &&
      iguais(await bytesNoDuble(900, 'pedido_venda.jrxml'), antes),
    t.avisos().join(' | '),
  );
  verificar(
    'revisão 16, item 4: na divergência, as referências do conflito ficam as antigas (o que voltou não é adotado)',
    capa.origem.base64 === referencia.base64 && capa.origem.dhalter === referencia.dhalter,
  );
  t.app.querySelector('.avisos').replaceChildren();
}

// Só fetch, sem setTimeout: com o getReportFiles segurado, a rede pendente pausa o relógio virtual do Chrome headless e
// um temporizador nunca dispararia. Cada ida ao servidor deixa o tempo real correr.
async function esperarSegurado() {
  for (let volta = 0; volta < 500; volta++) {
    const { n } = await (await controlar('acao=segurados')).json();
    if (n > 0) return true;
  }
  return false;
}

// Revisão do card 16: edição depois da conferência (durante a leitura e com o diálogo aberto), Sankhya mudando com o
// diálogo aberto e referência ausente.
async function testarRevisaoDoCard16({ verificar, esperar, documentos, t }) {
  const capa = documentos.buscarPeloNome('pedido_venda.jrxml');
  documentos.ativar(capa.id);
  documentos.editar(capa.id, (doc) => doc.documentElement.setAttribute('name', 'revisao_1'));
  const antes = await bytesNoDuble(900, 'pedido_venda.jrxml');
  const recusa =
    'Envio de pedido_venda.jrxml ao Sankhya recusado: o documento mudou depois da conferência; salve de novo.';
  // Item 1: edição enquanto o getReportFiles está segurado (depois da validar-carga).
  await controlar('acao=segurar&valor=1');
  let baixados = await capturarDownloads(async () => {
    t.salvar.click();
    const segurou = await esperarSegurado();
    documentos.editar(capa.id, (doc) => doc.documentElement.setAttribute('name', 'nao_validado'));
    await controlar('acao=segurar&valor=0');
    await esperar(() => t.avisos().includes(recusa) || !segurou, 4000);
  });
  verificar(
    'revisão 16, item 1: edição durante a releitura recusa o envio ("o documento mudou depois da conferência")',
    t.avisos().includes(recusa) &&
      !t.envio()?.open &&
      baixados.length === 0 &&
      iguais(await bytesNoDuble(900, 'pedido_venda.jrxml'), antes) &&
      capa.alterado,
    t.avisos().join(' | '),
  );
  t.app.querySelector('.avisos').replaceChildren();
  // Item 1: edição com o diálogo aberto; a cópia de segurança nem é baixada.
  baixados = await capturarDownloads(async () => {
    t.salvar.click();
    await esperar(() => t.envio()?.open, 4000);
    documentos.editar(capa.id, (doc) => doc.documentElement.setAttribute('name', 'com_dialogo'));
    t.envio().querySelector('button[value="enviar"]').click();
    await esperar(() => t.avisos().includes(recusa), 4000);
  });
  verificar(
    'revisão 16, item 1: edição com o diálogo aberto também recusa, sem baixar a cópia nem enviar',
    t.avisos().includes(recusa) &&
      baixados.length === 0 &&
      iguais(await bytesNoDuble(900, 'pedido_venda.jrxml'), antes),
    t.avisos().join(' | '),
  );
  t.app.querySelector('.avisos').replaceChildren();
  // Item 2: o Sankhya muda com o diálogo aberto.
  let textoReaberto = '';
  baixados = await capturarDownloads(async () => {
    t.salvar.click();
    await esperar(() => t.envio()?.open, 4000);
    await controlar('acao=alterar&nurfe=900&nome=pedido_venda.jrxml');
    t.envio().querySelector('button[value="enviar"]').click();
    await esperar(
      () => t.envio()?.open && t.envio().textContent.includes('enquanto o diálogo'),
      4000,
    );
    textoReaberto = t.envio()?.textContent ?? '';
    t.envio()?.querySelector('button[value="cancelar"]').click();
  });
  const alterado = await bytesNoDuble(900, 'pedido_venda.jrxml');
  verificar(
    'revisão 16, item 2: Sankhya mudou com o diálogo aberto: nada é enviado e o diálogo volta com o conflito',
    textoReaberto.includes('O Sankhya mudou enquanto o diálogo estava aberto: nada foi enviado.') &&
      textoReaberto.includes('Sobrescrever no Sankhya') &&
      new TextDecoder().decode(alterado).endsWith('<!-- alterado por outra pessoa -->\n') &&
      !new TextDecoder().decode(alterado).includes('com_dialogo') &&
      capa.alterado,
    textoReaberto,
  );
  // Item 5: referência ausente (rascunho antigo) é conflito, nunca checagem desligada.
  const semReferencia = documentos.abrir({
    nome: 'Itens.jrxml',
    texto: '<jasperReport xmlns="http://jasperreports.sourceforge.net/jasperreports" name="i"/>',
    origem: { tipo: 'sankhya', nurfe: 900, sequencia: 1, descricao: 'IRW Pedido de Venda (dev)' },
  });
  const semRef = await salvarConfirmando({ esperar, t }, 'cancelar');
  verificar(
    'revisão 16, item 5: sem base64/DHALTER da abertura, o diálogo trata como conflito ("Sobrescrever")',
    semRef.texto.includes('Sem a referência da abertura de Itens.jrxml') &&
      semRef.rotulo === 'Sobrescrever no Sankhya',
    semRef.texto,
  );
  documentos.fechar(semReferencia.id);
  // Nome fora do ASCII: recusado antes de ler o Sankhya.
  const acentuado = documentos.abrir({
    nome: 'Relatório.jrxml',
    texto: '<jasperReport xmlns="http://jasperreports.sourceforge.net/jasperreports" name="a"/>',
    origem: {
      tipo: 'sankhya',
      nurfe: 900,
      sequencia: 9,
      descricao: 'x',
      dhalter: 'd',
      base64: 'x',
    },
  });
  t.salvar.click();
  await esperar(() => t.avisos().some((aviso) => aviso.includes('fora do ASCII')), 4000);
  verificar(
    'revisão 16, item 3: nome acentuado é recusado com o motivo, sem diálogo (o servlet trocaria o nome)',
    t
      .avisos()
      .some((aviso) =>
        aviso.startsWith(
          'Envio de Relatório.jrxml ao Sankhya recusado: O nome Relatório.jrxml tem caracteres fora',
        ),
      ) && !t.envio()?.open,
    t.avisos().join(' | '),
  );
  documentos.fechar(acentuado.id);
  documentos.ativar(capa.id);
  t.app.querySelector('.avisos').replaceChildren();
}

async function testarFalhas({ verificar, esperar, documentos, t }) {
  // Documento com origem de um NURFE que o usuário não lista (rascunho antigo, por exemplo): nada é lido nem enviado.
  await controlar('acao=ocultar&nurfe=901');
  const oculto = documentos.abrir({
    nome: 'latin1.jrxml',
    texto: '<jasperReport xmlns="http://jasperreports.sourceforge.net/jasperreports" name="l"/>',
    origem: {
      tipo: 'sankhya',
      nurfe: 901,
      sequencia: 1,
      descricao: 'x',
      dhalter: 'd',
      base64: 'x',
    },
  });
  documentos.editar(oculto.id, (doc) => doc.documentElement.setAttribute('name', 'l2'));
  t.salvar.click();
  await esperar(() => t.avisos().some((aviso) => aviso.includes('#901 não aparece')), 4000);
  verificar(
    'card 16: NURFE que o usuário não lista pela tela não é lido nem recebe envio',
    t
      .avisos()
      .includes(
        'Envio de latin1.jrxml ao Sankhya recusado: O relatório #901 não aparece para você em Relatórios ' +
          'Formatados (sem acesso, de outro tipo ou removido): o editor não o lê.',
      ) && !t.envio()?.open,
    t.avisos().join(' | '),
  );
  documentos.fechar(oculto.id);
  t.app.querySelector('.avisos').replaceChildren();
  const capa = documentos.buscarPeloNome('pedido_venda.jrxml');
  documentos.ativar(capa.id);
  documentos.editar(capa.id, (doc) => doc.documentElement.setAttribute('name', 'pedido_venda_v4'));
  const antes = await bytesNoDuble(900, 'pedido_venda.jrxml');
  await controlar('acao=permissao&valor=0');
  await salvarConfirmando({ esperar, t });
  await esperar(() => t.avisos().some((aviso) => aviso.includes('sem acesso')), 4000);
  verificar(
    'card 16: aceite 2: sem permissão, o erro do Sankhya aparece legível e nada é gravado',
    t
      .avisos()
      .includes(
        'Envio de pedido_venda.jrxml ao Sankhya recusado: Usuário sem acesso à tela Relatórios Formatados.',
      ) &&
      capa.alterado &&
      iguais(await bytesNoDuble(900, 'pedido_venda.jrxml'), antes),
    t.avisos().join(' | '),
  );
  await controlar('acao=permissao&valor=1');
  await controlar('acao=sessao&valor=0');
  t.app.querySelector('.avisos').replaceChildren();
  t.salvar.click();
  await esperar(() => t.avisos().some((aviso) => aviso.includes('expirada')), 4000);
  verificar(
    'card 16: sessão expirada: aviso para entrar de novo, sem diálogo de envio',
    t.avisos().some((aviso) => aviso.startsWith('Sessão do Sankhya expirada ou ausente')) &&
      !t.envio()?.open,
    t.avisos().join(' | '),
  );
  t.abrirDoSankhya.click();
  await buscar(t, esperar, '');
  verificar(
    'card 16: sessão expirada no diálogo de abertura: mensagem no diálogo e lista vazia',
    t.erro.textContent.startsWith('Sessão do Sankhya expirada') && t.itens().length === 0,
    t.erro.textContent,
  );
  t.dialogo.close();
  await controlar('acao=sessao&valor=1');
  t.app.querySelector('.avisos').replaceChildren();
}
