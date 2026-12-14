// Relatórios cadastrados no Sankhya (card 16; DESENHO.md 1.6 D3, 2.4 e o registro do card 16):
// - "Abrir do Sankhya": diálogo com busca por descrição ou número (NURFE), 50 por página; escolher um relatório abre
//   todos os arquivos dele em abas, com origem {tipo: 'sankhya', nurfe, ...}, e ativa o principal;
// - "Salvar no Sankhya" (chamado por arquivo.js depois do avisos.conferirAntesDeEnviar): relê o arquivo no Sankhya,
//   mostra o destino e o conflito (arquivo ou DHALTER do relatório diferentes dos da abertura), baixa a cópia de
//   segurança, envia e confere pelo getReportFiles que o gravado é o enviado (sem isso, não marca salvo);
// - subrelatório de um documento do Sankhya vem do mesmo relatório (abas-documento.js, card 12).
//
// Origem de um documento do Sankhya: {tipo, nurfe, sequencia, descricao, dhalter, base64}. sequencia é a da abertura
// (o envio troca o arquivo pelo NOME e o ERP dá outra SEQUENCIA; ela fica parada para a chave do rascunho não mudar).
// base64 é o arquivo como o Sankhya o devolveu (já reescrito pelo ERP) e dhalter o do relatório: as referências do
// conflito. Depois de um envio, os outros documentos abertos do mesmo relatório ganham o DHALTER novo se o arquivo
// deles continua igual no Sankhya (o envio do próprio editor muda o DHALTER do relatório inteiro).
//
// Descrição, nome, usuário e mensagens vêm do Sankhya: entram na tela só por textContent (DESENHO.md 1.2).

import { NS_JASPER } from '../nucleo/dom.js';
import { jrxmlDoSubrelatorio } from '../nucleo/documentos.js';
import { codificarJrxml, decodificarJrxml } from '../nucleo/xml.js';
import { baixarBytes } from './arquivo.js';
import { botao, elemento } from './layout.js';
import {
  ErroDoSankhya,
  conteudoEquivalente,
  enviarArquivo,
  lerArquivos,
  listarRelatorios,
  mensagemDeNomeRecusado,
  nomeAceitoNoEnvio,
} from './sankhya-servico.js';

const MUDANCAS = ['editar', 'desfazer', 'refazer'];
const MENSAGEM_MUDOU_DEPOIS_DA_CONFERENCIA =
  'o documento mudou depois da conferência; salve de novo.';
const AVISO_MUDOU_COM_O_DIALOGO_ABERTO =
  'O Sankhya mudou enquanto o diálogo estava aberto: nada foi enviado. Confira de novo.';
const RESPOSTA_ENVIAR = 'enviar';
const EXTENSAO = /\.jrxml$/i;
const AVISO_DE_REESCRITA =
  'O Sankhya devolve o JRXML reescrito: sem comentários nem linhas em branco, em UTF-8 e com a propriedade ' +
  'ireport.definition. Salvar no Sankhya grava esse conteúdo.';

const ehDoSankhya = (documento) => documento?.origem.tipo === 'sankhya';

function mensagemDeErro(erro, contexto) {
  if (erro instanceof ErroDoSankhya && ['erro', 'acesso'].includes(erro.motivo))
    return `${contexto}: ${erro.message}`;
  if (erro instanceof ErroDoSankhya) return erro.message;
  return `${contexto}: ${erro?.message ?? erro}`;
}

// Diálogo de confirmação: resolve true com o botão primário, false com Cancelar, Esc ou fechamento. aoConfirmar roda
// dentro do submit (gesto do usuário): é ali que a cópia de segurança é baixada.
function criarConfirmacaoDoEnvio() {
  const titulo = elemento('h2', {
    classe: 'dialogo-titulo',
    texto: 'Salvar no Sankhya',
    atributos: { id: 'sankhya-envio-titulo' },
  });
  const destino = elemento('p', { classe: 'dialogo-mensagem sankhya-destino' });
  const conflito = elemento('p', {
    classe: 'dialogo-mensagem sankhya-conflito',
    atributos: { role: 'alert' },
  });
  const enviar = elemento('button', {
    classe: 'botao botao-primario',
    atributos: { type: 'submit', value: RESPOSTA_ENVIAR },
  });
  const cancelar = elemento('button', {
    classe: 'botao',
    texto: 'Cancelar',
    atributos: { type: 'submit', value: 'cancelar', autofocus: '' },
  });
  const formulario = elemento('form', { atributos: { method: 'dialog' } }, [
    destino,
    conflito,
    elemento('div', { classe: 'dialogo-botoes' }, [enviar, cancelar]),
  ]);
  const dialogo = elemento(
    'dialog',
    {
      classe: 'dialogo dialogo-sankhya-envio',
      atributos: {
        'aria-labelledby': 'sankhya-envio-titulo',
        'aria-describedby': 'sankhya-envio-destino',
      },
    },
    [titulo, formulario],
  );
  destino.id = 'sankhya-envio-destino';
  document.body.append(dialogo);
  return ({ textoDoDestino, textoDoConflito, rotulo, aoConfirmar }) => {
    if (dialogo.open) return Promise.resolve(false);
    destino.textContent = textoDoDestino;
    conflito.textContent = textoDoConflito;
    conflito.hidden = !textoDoConflito;
    enviar.textContent = rotulo;
    dialogo.showModal();
    return new Promise((resolver) => {
      const responder = (sim) => {
        formulario.removeEventListener('submit', aoEnviar);
        dialogo.removeEventListener('cancel', aoCancelar);
        dialogo.removeEventListener('close', aoFechar);
        resolver(sim);
      };
      const aoEnviar = (evento) => {
        const sim = evento.submitter?.value === RESPOSTA_ENVIAR;
        if (sim) aoConfirmar();
        responder(sim);
      };
      const aoCancelar = () => responder(false);
      // O close de um fechamento anterior pode chegar depois de reabrir (tarefa à parte): só vale com o diálogo fechado.
      const aoFechar = () => dialogo.open || responder(false);
      formulario.addEventListener('submit', aoEnviar);
      dialogo.addEventListener('cancel', aoCancelar);
      dialogo.addEventListener('close', aoFechar);
    });
  };
}

function nomeDaCopia(nome, nurfe) {
  const agora = new Date();
  const dois = (numero) => String(numero).padStart(2, '0');
  const carimbo =
    `${agora.getFullYear()}${dois(agora.getMonth() + 1)}${dois(agora.getDate())}-` +
    `${dois(agora.getHours())}${dois(agora.getMinutes())}${dois(agora.getSeconds())}`;
  return `${nome.replace(EXTENSAO, '')}.sankhya-${nurfe}-${carimbo}.jrxml`;
}

function descreverDestino({ nurfe, descricao }, nome, existe) {
  const relatorio = descricao ? `#${nurfe} ${descricao}` : `#${nurfe}`;
  return existe
    ? `Enviar ${nome} ao relatório ${relatorio}. Antes do envio, o arquivo que está no Sankhya é baixado como cópia ` +
        'de segurança.'
    : `${nome} não existe mais no relatório ${relatorio}: o envio cria o arquivo de novo.`;
}

// Conflito (texto do aviso, ou '' sem conflito): sem a referência da abertura (rascunho antigo, conferência que
// falhou), o arquivo sumiu ou não é o da abertura, ou o DHALTER do relatório mudou desde então (outra pessoa enviou
// este ou outro arquivo dele). Referência ausente nunca desliga a checagem: vira conflito.
function textoDoConflito({ nurfe, base64, dhalter }, nome, arquivoNoSankhya, dhalterNoSankhya) {
  const consequencia = `Enviar sobrescreve ${nome}; a versão do Sankhya fica na cópia de segurança.`;
  if (!base64 || !dhalter)
    return (
      `Sem a referência da abertura de ${nome} (rascunho antigo ou conferência que falhou): não dá para saber se ` +
      `ele mudou no Sankhya. ${consequencia}`
    );
  if (!arquivoNoSankhya)
    return `${nome} foi removido do relatório #${nurfe} no Sankhya depois que você abriu: o envio cria o arquivo de novo.`;
  if (arquivoNoSankhya.base64 !== base64)
    return `${nome} foi alterado no Sankhya depois que você abriu (última alteração do relatório: ${dhalterNoSankhya || '?'}). ${consequencia}`;
  if (dhalterNoSankhya !== dhalter)
    return (
      `O relatório #${nurfe} foi alterado no Sankhya depois que você abriu (${dhalter} na abertura, ` +
      `${dhalterNoSankhya || '?'} agora): este ou outro arquivo dele pode ter mudado. ${consequencia}`
    );
  return '';
}

const arquivoDe = (leitura, nome) => leitura.arquivos.find((arquivo) => arquivo.nome === nome);
// A leitura feita para o diálogo ainda vale: mesmo DHALTER e o mesmo arquivo (ou ausente nas duas).
const mesmaLeitura = (antes, depois, nome) =>
  antes.dhalter === depois.dhalter &&
  arquivoDe(antes, nome)?.base64 === arquivoDe(depois, nome)?.base64;
const iguais = (a, b) => a.length === b.length && a.every((byte, indice) => byte === b[indice]);

const textoDaCopia = (copia) =>
  copia ? ` A cópia de segurança do que estava no Sankhya foi baixada (${copia}).` : '';

// Principal: o arquivo que nenhum outro do mesmo relatório chama como subrelatório (ou o primeiro).
function principalEntre(abertos) {
  const chamados = new Set();
  for (const { doc } of abertos) {
    for (const subreport of doc?.getElementsByTagNameNS(NS_JASPER, 'subreport') ?? []) {
      const arquivo = jrxmlDoSubrelatorio(subreport);
      if (arquivo) chamados.add(arquivo.nome.toLowerCase());
    }
  }
  return abertos.find(({ nome }) => !chamados.has(nome.toLowerCase())) ?? abertos[0];
}

export function criarSankhya({ layout, documentos }) {
  const confirmarEnvio = criarConfirmacaoDoEnvio();
  const enviando = new Set();

  const abertoDoSankhya = (nurfe, nome) =>
    documentos
      .lista()
      .find(
        (documento) =>
          ehDoSankhya(documento) && documento.origem.nurfe === nurfe && documento.nome === nome,
      );

  // Abre um arquivo lido do Sankhya (ou ativa o já aberto). Erro de abertura vira aviso e devolve null.
  function abrirArquivo(relatorio, dhalter, arquivo) {
    const aberto = abertoDoSankhya(relatorio.nurfe, arquivo.nome);
    if (aberto) return aberto;
    const origem = {
      tipo: 'sankhya',
      nurfe: relatorio.nurfe,
      sequencia: arquivo.sequencia,
      descricao: relatorio.descricao,
      dhalter,
      base64: arquivo.base64,
    };
    try {
      const texto = decodificarJrxml(arquivo.bytes);
      return documentos.abrir({ nome: arquivo.nome, texto, origem, aceitarMalformado: true });
    } catch (erro) {
      layout.avisar(`${arquivo.nome} (Sankhya #${relatorio.nurfe}): ${erro.message}`, 'erro');
      return null;
    }
  }

  // Abre todos os arquivos do relatório e ativa o principal. Lança ErroDoSankhya.
  async function abrirRelatorio(relatorio) {
    const lido = await lerArquivos(relatorio.nurfe);
    if (!lido.arquivos.length)
      throw new ErroDoSankhya(`O relatório #${relatorio.nurfe} não tem arquivos.`, 'erro');
    layout.limparAvisos();
    const abertos = lido.arquivos
      .map((arquivo) => abrirArquivo(lido.relatorio, lido.dhalter, arquivo))
      .filter(Boolean);
    const principal = principalEntre(abertos);
    if (principal) documentos.ativar(principal.id);
    layout.avisar(`Relatório #${relatorio.nurfe} aberto do Sankhya. ${AVISO_DE_REESCRITA}`);
    return abertos;
  }

  // Subrelatório do mesmo relatório do pai: o documento aberto; null se o relatório não tem esse arquivo; undefined se
  // a leitura falhou (o aviso já está na tela).
  async function abrirIrmao(pai, nome) {
    try {
      const { relatorio, dhalter, arquivos } = await lerArquivos(pai.origem.nurfe);
      const arquivo = arquivos.find(
        (candidato) => candidato.nome.toLowerCase() === nome.toLowerCase(),
      );
      if (!arquivo) return null;
      const aberto = abrirArquivo(relatorio, dhalter, arquivo);
      if (aberto) layout.avisar(`${arquivo.nome} aberto do Sankhya. ${AVISO_DE_REESCRITA}`);
      return aberto;
    } catch (erro) {
      layout.avisar(mensagemDeErro(erro, `Leitura de ${nome} no Sankhya`), 'erro');
      return undefined;
    }
  }

  // validado: os bytes que o avisos.conferirAntesDeEnviar conferiu (arquivo.js); só eles podem ir ao Sankhya.
  async function salvar(documento, validado) {
    if (enviando.has(documento.id)) return;
    enviando.add(documento.id);
    try {
      await enviarComConfirmacao(documento, validado);
    } catch (erro) {
      layout.avisar(mensagemDeErro(erro, `Envio de ${documento.nome} ao Sankhya recusado`), 'erro');
    } finally {
      enviando.delete(documento.id);
    }
  }

  const mudouDesdeAConferencia = (documento, validado) =>
    !iguais(codificarJrxml(documento.doc, documento.finalDeLinha), validado);

  // Lê o Sankhya, mostra o diálogo e, confirmado, relê: se o Sankhya mudou com o diálogo aberto, nada é enviado e o
  // diálogo volta com a leitura nova. Edição depois da conferência (durante a leitura ou com o diálogo aberto) recusa.
  async function enviarComConfirmacao(documento, validado) {
    const { origem, nome } = documento;
    if (!nomeAceitoNoEnvio(nome)) throw new ErroDoSankhya(mensagemDeNomeRecusado(nome), 'erro');
    let leitura = await lerArquivos(origem.nurfe);
    let mudouComODialogo = false;
    for (;;) {
      if (mudouDesdeAConferencia(documento, validado))
        throw new ErroDoSankhya(MENSAGEM_MUDOU_DEPOIS_DA_CONFERENCIA, 'erro');
      const copia = await confirmarComLeitura(documento, validado, leitura, mudouComODialogo);
      if (copia === undefined || !documentos.lista().includes(documento)) return;
      const agora = await lerArquivos(origem.nurfe);
      if (mesmaLeitura(leitura, agora, nome)) {
        await enviarEConferir(documento, validado, copia);
        return;
      }
      leitura = agora;
      mudouComODialogo = true;
    }
  }

  // Resolve com o nome da cópia de segurança (null sem arquivo no Sankhya) ou undefined sem envio. A cópia é baixada no
  // clique (gesto do usuário), depois de conferir que o documento ainda é o validado.
  async function confirmarComLeitura(documento, validado, leitura, mudouComODialogo) {
    const { origem, nome } = documento;
    const atual = arquivoDe(leitura, nome);
    const conflito = textoDoConflito(origem, nome, atual, leitura.dhalter);
    const aviso = mudouComODialogo
      ? `${AVISO_MUDOU_COM_O_DIALOGO_ABERTO} ${conflito}`.trim()
      : conflito;
    let copia = null;
    let recusado = false;
    const confirmado = await confirmarEnvio({
      textoDoDestino: descreverDestino(origem, nome, Boolean(atual)),
      textoDoConflito: aviso,
      rotulo: aviso ? 'Sobrescrever no Sankhya' : 'Enviar',
      aoConfirmar() {
        recusado = mudouDesdeAConferencia(documento, validado);
        if (recusado || !atual) return;
        copia = nomeDaCopia(nome, origem.nurfe);
        baixarBytes(copia, atual.bytes);
      },
    });
    if (recusado) throw new ErroDoSankhya(MENSAGEM_MUDOU_DEPOIS_DA_CONFERENCIA, 'erro');
    return confirmado ? copia : undefined;
  }

  async function enviarEConferir(documento, validado, copia) {
    const { origem, nome } = documento;
    let mudou = false;
    const pararDeOuvir = documentos.aoMudar(({ tipo, documento: mudado }) => {
      if (mudado.id === documento.id && MUDANCAS.includes(tipo)) mudou = true;
    });
    try {
      await enviarArquivo(origem.nurfe, nome, validado);
      const conferido = await conferirEnvio(documento, validado, copia);
      if (!conferido || !documentos.lista().includes(documento)) return;
      if (!mudou) documentos.marcarSalvo(documento.id);
      layout.avisar(
        mudou
          ? `${nome} salvo no Sankhya (#${origem.nurfe}) com o conteúdo do momento do envio; as alterações feitas ` +
              'durante o envio continuam por salvar.'
          : `${nome} salvo no Sankhya (#${origem.nurfe}).`,
        'ok',
      );
    } finally {
      pararDeOuvir();
    }
  }

  // Conferência depois do envio (condição da D3): o Sankhya devolve o arquivo com o nome e o conteúdo enviados
  // (equivalentes: o ERP reescreve o JRXML). Sem isso, aviso de divergência, o documento continua por salvar e as
  // referências do conflito ficam as antigas (o que voltou não é adotado).
  async function conferirEnvio(documento, bytes, copia) {
    const { origem, nome } = documento;
    let lido;
    try {
      lido = await lerArquivos(origem.nurfe);
    } catch (erro) {
      layout.avisar(
        `${nome} foi enviado, mas a conferência no Sankhya falhou (${mensagemDeErro(erro, 'leitura')}): o ` +
          `documento continua por salvar.${textoDaCopia(copia)}`,
        'erro',
      );
      return false;
    }
    const gravado = arquivoDe(lido, nome);
    if (gravado && conteudoEquivalente(bytes, gravado.bytes)) {
      atualizarReferencias(origem.nurfe, lido, documento);
      return true;
    }
    layout.avisar(
      `Divergência: depois do envio, o Sankhya não devolve ${nome} com o conteúdo enviado. Confira o relatório ` +
        `#${origem.nurfe} no Sankhya; o documento continua por salvar.${textoDaCopia(copia)}`,
      'erro',
    );
    return false;
  }

  // O que o Sankhya devolve passa a ser a referência do documento enviado. Os outros do mesmo relatório só ganham o
  // DHALTER novo se o arquivo deles continua o mesmo (senão o conflito deles tem de aparecer).
  function atualizarReferencias(nurfe, { dhalter, arquivos }, enviado) {
    for (const documento of documentos.lista()) {
      if (!ehDoSankhya(documento) || documento.origem.nurfe !== nurfe) continue;
      const noSankhya = arquivos.find((arquivo) => arquivo.nome === documento.nome);
      if (documento === enviado) {
        documento.origem.base64 = noSankhya?.base64 ?? null;
        documento.origem.dhalter = dhalter;
      } else if (noSankhya && noSankhya.base64 === documento.origem.base64) {
        documento.origem.dhalter = dhalter;
      }
    }
  }

  const dialogo = criarDialogoDeAbertura({ abrirRelatorio });
  const botaoAbrir = botao({
    rotulo: 'Abrir do Sankhya',
    titulo: 'Abrir um relatório cadastrado em Relatórios Formatados',
    aoClicar: dialogo.abrir,
  });
  layout.registrarGrupo('Sankhya', [botaoAbrir]);

  return { abrirDialogo: dialogo.abrir, salvar, abrirIrmao };
}

// Diálogo "Abrir do Sankhya": busca, lista paginada e abertura do relatório escolhido.
function criarDialogoDeAbertura({ abrirRelatorio }) {
  const campo = elemento('input', {
    classe: 'campo sankhya-busca',
    atributos: {
      id: 'sankhya-busca',
      type: 'search',
      autocomplete: 'off',
      placeholder: 'Descrição ou número',
    },
  });
  const situacao = elemento('p', { classe: 'sankhya-situacao', atributos: { role: 'status' } });
  const erro = elemento('p', { classe: 'sankhya-erro', atributos: { role: 'alert' } });
  const lista = elemento('ul', {
    classe: 'sankhya-lista',
    atributos: { 'aria-label': 'Relatórios' },
  });
  const anterior = botao({ rotulo: 'Anterior', titulo: 'Página anterior' });
  const proxima = botao({ rotulo: 'Próxima', titulo: 'Próxima página' });
  const pagina = elemento('span', { classe: 'sankhya-pagina' });
  const fechar = botao({ rotulo: 'Fechar' });
  const busca = elemento('form', { classe: 'sankhya-formulario' }, [
    elemento('label', { texto: 'Buscar', atributos: { for: 'sankhya-busca' } }),
    campo,
    elemento('button', {
      classe: 'botao botao-primario',
      texto: 'Buscar',
      atributos: { type: 'submit' },
    }),
  ]);
  const dialogo = elemento(
    'dialog',
    { classe: 'dialogo dialogo-sankhya', atributos: { 'aria-labelledby': 'sankhya-titulo' } },
    [
      elemento('h2', {
        classe: 'dialogo-titulo',
        texto: 'Abrir do Sankhya',
        atributos: { id: 'sankhya-titulo' },
      }),
      busca,
      situacao,
      erro,
      lista,
      elemento('div', { classe: 'sankhya-paginacao' }, [anterior, pagina, proxima]),
      elemento('div', { classe: 'dialogo-botoes' }, [fechar]),
    ],
  );
  document.body.append(dialogo);

  const estado = { busca: '', pagina: 0, temMais: false, ocupado: false, pedido: 0 };

  function ocupar(ocupado, texto) {
    estado.ocupado = ocupado;
    dialogo.setAttribute('aria-busy', String(ocupado));
    situacao.textContent = texto;
    anterior.disabled = ocupado || estado.pagina === 0;
    proxima.disabled = ocupado || !estado.temMais;
    for (const item of lista.querySelectorAll('button')) item.disabled = ocupado;
  }

  function itemDoRelatorio(relatorio) {
    const item = elemento('button', { classe: 'sankhya-item', atributos: { type: 'button' } }, [
      elemento('span', { classe: 'sankhya-nurfe', texto: `#${relatorio.nurfe}` }),
      elemento('span', { classe: 'sankhya-descricao', texto: relatorio.descricao }),
      elemento('span', { classe: 'sankhya-alteracao', texto: relatorio.dhalter }),
      elemento('span', { classe: 'sankhya-usuario', texto: relatorio.usuario }),
    ]);
    item.title = `Abrir os arquivos do relatório #${relatorio.nurfe}`;
    item.addEventListener('click', () => void escolher(relatorio));
    return elemento('li', {}, [item]);
  }

  async function buscar(numeroDaPagina) {
    const pedido = ++estado.pedido;
    estado.pagina = numeroDaPagina;
    erro.textContent = '';
    ocupar(true, 'Buscando…');
    try {
      const { relatorios, temMais } = await listarRelatorios({
        busca: estado.busca,
        pagina: numeroDaPagina,
      });
      if (pedido !== estado.pedido) return;
      estado.temMais = temMais;
      lista.replaceChildren(...relatorios.map(itemDoRelatorio));
      pagina.textContent = `Página ${numeroDaPagina + 1}`;
      ocupar(
        false,
        relatorios.length ? `${relatorios.length} relatório(s) nesta página.` : 'Nenhum relatório.',
      );
    } catch (falha) {
      if (pedido !== estado.pedido) return;
      estado.temMais = false;
      lista.replaceChildren();
      erro.textContent = mensagemDeErro(falha, 'Lista dos Relatórios Formatados');
      ocupar(false, '');
    }
  }

  async function escolher(relatorio) {
    if (estado.ocupado) return;
    erro.textContent = '';
    ocupar(true, `Abrindo o relatório #${relatorio.nurfe}…`);
    try {
      await abrirRelatorio(relatorio);
      dialogo.close();
    } catch (falha) {
      erro.textContent = mensagemDeErro(falha, `Abertura do relatório #${relatorio.nurfe}`);
    } finally {
      ocupar(false, situacao.textContent.startsWith('Abrindo') ? '' : situacao.textContent);
    }
  }

  busca.addEventListener('submit', (evento) => {
    evento.preventDefault();
    estado.busca = campo.value;
    void buscar(0);
  });
  anterior.addEventListener('click', () => void buscar(Math.max(estado.pagina - 1, 0)));
  proxima.addEventListener('click', () => void buscar(estado.pagina + 1));
  fechar.addEventListener('click', () => dialogo.close());

  return {
    abrir() {
      if (dialogo.open) return;
      dialogo.showModal();
      campo.focus();
      if (!lista.childElementCount) void buscar(0);
    },
  };
}
