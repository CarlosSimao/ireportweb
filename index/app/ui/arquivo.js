// Abrir (botão ou arrastar, um ou vários arquivos), salvar e baixar cópia. As abas de documento ficam em
// abas-documento.js (card 12).
//
// Salvar por origem (card 11; DESENHO.md 2.4):
// - local: Salvar (Ctrl+S) e Baixar cópia (Ctrl+Shift+S) baixam o .jrxml e marcam o documento como salvo;
// - Sankhya: Salvar é "Salvar no Sankhya" (confere as regras e a validar-carga antes e entrega o envio ao sankhya.js,
//   card 16) e Baixar cópia baixa sem tocar no Sankhya, e o documento continua alterado.
// Antes de gravar, quem tem edição por aplicar (a aba XML) aplica (irw:aplicar-pendencias). Com erro de
// compatibilidade, o download pede confirmação ("Baixar mesmo assim"); o envio ao Sankhya é recusado.
// XML malformado (DESENHO.md 2.5) abre sem Document, direto na aba XML, e não é gravado até ser corrigido.

import { verificarCompatibilidade } from '../nucleo/compatibilidade.js';
import { ErroDeXml, codificarJrxml, decodificarJrxml } from '../nucleo/xml.js';
import { botao, elemento } from './layout.js';
import { registrarAtalho } from './teclado.js';

const TIPOS_ACEITOS = '.jrxml,.xml';
const TEMPO_PARA_LIBERAR_URL_MS = 10000;
const RESPOSTA_BAIXAR = 'baixar';
const MENSAGEM_DE_MALFORMADO = 'O XML está malformado: corrija na aba XML antes de gravar.';

// Mensagens de erro podem conter trechos do arquivo: vão para a tela só por textContent (layout.avisar).
function mensagemDeFalha(nome, erro) {
  const posicao =
    erro instanceof ErroDeXml && erro.linha
      ? ` (linha ${erro.linha}, coluna ${erro.coluna ?? '?'})`
      : '';
  return `${nome}: ${erro.message}${posicao}`;
}

// Antes de gravar ou fechar, quem tem edição por aplicar (a aba XML) aplica; cancelado = não deu (o erro fica na tela).
export function aplicarPendencias() {
  return document.dispatchEvent(new Event('irw:aplicar-pendencias', { cancelable: true }));
}

// Campo com edição por confirmar (painel de propriedades, edição no lugar, barra de texto) grava ao perder o foco: o
// blur síncrono confirma antes de serializar, e nada é marcado salvo com o estado de antes. O foco volta ao campo se
// ele continuar na página (a edição no lugar some ao confirmar).
function confirmarCampoEmFoco() {
  const foco = document.activeElement;
  if (!foco || foco === document.body) return;
  foco.blur();
  if (foco.isConnected) foco.focus({ preventScroll: true });
}

function temArquivos(evento) {
  return Array.from(evento.dataTransfer?.types ?? []).includes('Files');
}

// Também baixa a cópia de segurança do envio ao Sankhya (sankhya.js).
export function baixarBytes(nome, bytes) {
  const endereco = URL.createObjectURL(new Blob([bytes], { type: 'application/xml' }));
  const link = elemento('a', { atributos: { href: endereco, download: nome } });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(endereco), TEMPO_PARA_LIBERAR_URL_MS);
}

// Criado no primeiro uso: o diálogo de fechar das abas (card 12) continua sendo o primeiro dialog.dialogo da página.
function criarConfirmacao() {
  let dialogo = null;
  let mensagem = null;
  const montar = () => {
    mensagem = elemento('p', { classe: 'dialogo-mensagem', atributos: { id: 'baixar-msg' } });
    const botoes = elemento('div', { classe: 'dialogo-botoes' }, [
      elemento('button', {
        classe: 'botao',
        texto: 'Baixar mesmo assim',
        atributos: { type: 'submit', value: RESPOSTA_BAIXAR },
      }),
      elemento('button', {
        classe: 'botao botao-primario',
        texto: 'Cancelar',
        atributos: { type: 'submit', value: 'cancelar', autofocus: '' },
      }),
    ]);
    dialogo = elemento(
      'dialog',
      {
        classe: 'dialogo dialogo-baixar',
        atributos: { 'aria-labelledby': 'baixar-titulo', 'aria-describedby': 'baixar-msg' },
      },
      [
        elemento('h2', {
          classe: 'dialogo-titulo',
          texto: 'Erros de compatibilidade',
          atributos: { id: 'baixar-titulo' },
        }),
        elemento('form', { atributos: { method: 'dialog' } }, [mensagem, botoes]),
      ],
    );
    document.body.append(dialogo);
  };
  // Resposta no submit (síncrono, com o botão clicado) ou no cancel (Esc); o close vale como Cancelar.
  return (texto) => {
    if (!dialogo) montar();
    if (dialogo.open) return Promise.resolve(false);
    mensagem.textContent = texto;
    dialogo.showModal();
    return new Promise((resolver) => {
      const formulario = dialogo.querySelector('form');
      const responder = (baixar) => {
        formulario.removeEventListener('submit', aoEnviar);
        dialogo.removeEventListener('cancel', aoCancelar);
        dialogo.removeEventListener('close', aoFechar);
        resolver(baixar);
      };
      const aoEnviar = (evento) => responder(evento.submitter?.value === RESPOSTA_BAIXAR);
      const aoCancelar = () => responder(false);
      // O close de um fechamento anterior pode chegar depois de reabrir (tarefa à parte): só vale com o diálogo fechado.
      const aoFechar = () => dialogo.open || responder(false);
      formulario.addEventListener('submit', aoEnviar);
      dialogo.addEventListener('cancel', aoCancelar);
      dialogo.addEventListener('close', aoFechar);
    });
  };
}

function textoDaConfirmacao(documento, erros) {
  const quantidade = erros === 1 ? '1 erro' : `${erros} erros`;
  return (
    `"${documento.nome}" tem ${quantidade} de compatibilidade com o JR 4.0.0: o servidor não vai carregar ou ` +
    'compilar este arquivo como está. A lista fica nos avisos (barra de status).'
  );
}

// avisos: conferirAntesDeEnviar(documento) → Promise<boolean> (avisos.js), usado pelo ramo Sankhya do Salvar.
// enviarAoSankhya(documento, validado) → Promise: o envio do card 16 (sankhya.js), chamado só depois da conferência,
// com os bytes conferidos.
export function criarArquivo({ layout, documentos, avisos, enviarAoSankhya }) {
  const seletorDeArquivo = elemento('input', {
    atributos: {
      type: 'file',
      accept: TIPOS_ACEITOS,
      multiple: '',
      hidden: '',
      'aria-hidden': 'true',
    },
  });
  document.body.append(seletorDeArquivo);
  const confirmar = criarConfirmacao();

  // Avisos de uma abertura anterior saem: os que ficam na tela são só os desta leva de arquivos.
  // Devolve os documentos abertos (os que falharam ficam de fora, com o aviso na tela). XML malformado abre sem
  // Document, direto na aba XML.
  async function abrirArquivos(arquivos) {
    layout.limparAvisos();
    const abertos = [];
    for (const arquivo of arquivos) {
      try {
        const texto = decodificarJrxml(await arquivo.arrayBuffer());
        const origem = { tipo: 'local' };
        abertos.push(
          documentos.abrir({ nome: arquivo.name, texto, origem, aceitarMalformado: true }),
        );
      } catch (erro) {
        layout.avisar(mensagemDeFalha(arquivo.name, erro), 'erro');
      }
    }
    return abertos;
  }

  // O documento atual pronto para gravar (campo em foco confirmado, pendências aplicadas, XML bem formado), ou null.
  function documentoParaGravar() {
    confirmarCampoEmFoco();
    const documento = documentos.atual();
    if (!documento || !aplicarPendencias()) return null;
    if (!documento.malformado) return documento;
    layout.avisar(MENSAGEM_DE_MALFORMADO, 'erro');
    return null;
  }

  function gravar(documento, marcarSalvo) {
    if (!documentos.lista().includes(documento)) return;
    baixarBytes(documento.nome, codificarJrxml(documento.doc, documento.finalDeLinha));
    if (marcarSalvo) documentos.marcarSalvo(documento.id);
  }

  // Sem erro, baixa na hora; com erro, só depois do "Baixar mesmo assim".
  async function baixar(documento, marcarSalvo) {
    const erros = verificarCompatibilidade(documento.doc).filter(
      ({ severidade }) => severidade === 'erro',
    ).length;
    if (erros && !(await confirmar(textoDaConfirmacao(documento, erros)))) return;
    gravar(documento, marcarSalvo);
  }

  // Os bytes de agora são os que a conferência valida (edição durante ela a torna desatualizada e recusa); o envio só
  // manda esses bytes, e recusa se o documento mudar depois.
  async function salvarNoSankhya(documento) {
    const validado = codificarJrxml(documento.doc, documento.finalDeLinha);
    if (!(await avisos.conferirAntesDeEnviar(documento))) return;
    await enviarAoSankhya(documento, validado);
  }

  const ehLocal = (documento) => documento.origem.tipo === 'local';

  function salvar() {
    const documento = documentoParaGravar();
    if (!documento) return;
    if (ehLocal(documento)) void baixar(documento, true);
    else void salvarNoSankhya(documento);
  }

  function baixarCopia() {
    const documento = documentoParaGravar();
    if (documento) void baixar(documento, ehLocal(documento));
  }

  const escolher = () => seletorDeArquivo.click();
  seletorDeArquivo.addEventListener('change', async () => {
    await abrirArquivos(Array.from(seletorDeArquivo.files));
    seletorDeArquivo.value = '';
  });

  const botaoAbrir = botao({
    rotulo: 'Abrir',
    titulo: 'Abrir arquivo .jrxml (Ctrl+O)',
    aoClicar: escolher,
  });
  botaoAbrir.setAttribute('aria-keyshortcuts', 'Control+O');
  const botaoSalvar = botao({ rotulo: 'Salvar', aoClicar: salvar });
  botaoSalvar.setAttribute('aria-keyshortcuts', 'Control+S');
  const botaoBaixar = botao({
    rotulo: 'Baixar cópia',
    titulo: 'Baixar o .jrxml do documento atual',
    aoClicar: baixarCopia,
  });
  botaoBaixar.setAttribute('aria-keyshortcuts', 'Control+Shift+S');
  layout.registrarGrupo('Arquivo', [botaoAbrir, botaoSalvar, botaoBaixar]);
  // emTexto: no textarea da aba XML, o Ctrl+S do navegador salvaria a página.
  registrarAtalho('Ctrl+S', salvar, { emTexto: true });
  registrarAtalho('Ctrl+Shift+S', baixarCopia, { emTexto: true });
  // A tecla é gesto do usuário: o seletor de arquivo abre como no clique (card 18).
  registrarAtalho('Ctrl+O', escolher, { emTexto: true });

  const atualizar = () => {
    const documento = documentos.atual();
    const noSankhya = documento && !ehLocal(documento);
    botaoSalvar.disabled = botaoBaixar.disabled = !documento;
    botaoSalvar.lastChild.textContent = noSankhya ? 'Salvar no Sankhya' : 'Salvar';
    botaoSalvar.title = noSankhya
      ? 'Salvar no Sankhya (Ctrl+S): confere os erros e envia o arquivo'
      : 'Salvar (Ctrl+S): baixa o .jrxml';
  };
  documentos.aoMudar(atualizar);
  atualizar();

  // Arrastar arquivos para qualquer ponto do editor abre todos eles.
  document.addEventListener('dragover', (evento) => {
    if (!temArquivos(evento)) return;
    evento.preventDefault();
    document.documentElement.dataset.arrastando = 'true';
  });
  document.addEventListener('dragleave', (evento) => {
    if (!evento.relatedTarget) delete document.documentElement.dataset.arrastando;
  });
  document.addEventListener('drop', (evento) => {
    delete document.documentElement.dataset.arrastando;
    if (!temArquivos(evento)) return;
    evento.preventDefault();
    void abrirArquivos(Array.from(evento.dataTransfer.files));
  });

  return { escolher, abrirArquivos };
}
