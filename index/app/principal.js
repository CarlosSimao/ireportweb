// Entrada do iReportWeb: monta a tela, carrega o CSS de cada área e liga os módulos ao contrato de documentos.
// Cada módulo novo entra com uma linha de registro aqui (DESENHO.md 3).

import { documentos } from './nucleo/documentos.js';
import { criarAbaPreview } from './ui/aba-preview.js';
import { criarAbaXml } from './ui/aba-xml.js';
import { criarAbasDeDocumento } from './ui/abas-documento.js';
import { criarArquivo } from './ui/arquivo.js';
import { criarListaDeAtalhos } from './ui/atalhos.js';
import { criarAvisos } from './ui/avisos.js';
import { criarBarraDeTexto } from './ui/barra-texto.js';
import { criarCanvas } from './ui/canvas.js';
import { criarEditorDeExpressao } from './ui/expressao.js';
import { criarCadastroDeDados } from './ui/dados.js';
import { criarInspector } from './ui/inspector.js';
import { criarLayout } from './ui/layout.js';
import { criarNovoRelatorio } from './ui/novo-relatorio.js';
import { criarPaleta } from './ui/paleta.js';
import { criarPainelDePropriedades } from './ui/propriedades.js';
import { criarEditorDeQuery } from './ui/query.js';
import { criarRascunho } from './ui/rascunho.js';
import { criarSankhya } from './ui/sankhya.js';
import { ligarEdicaoNoLugar } from './ui/texto-no-lugar.js';

const CSS_DAS_AREAS = [
  'ui/canvas.css',
  'ui/arquivo.css',
  'ui/propriedades.css',
  'ui/barra-texto.css',
  'ui/aba-xml.css',
  'ui/paleta.css',
  'ui/inspector.css',
  'ui/abas-documento.css',
  'ui/avisos.css',
  'ui/expressao.css',
  'ui/dados.css',
  'ui/query.css',
  'ui/sankhya.css',
  'ui/aba-preview.css',
  'ui/atalhos.css',
];
const MOTIVO_SEM_DESIGNER = 'XML malformado: corrija na aba XML';
const VERSAO_ALVO = 'JR 4.0.0';
const LINGUAGEM_PADRAO = 'java';

function carregarCss(caminho) {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL(caminho, import.meta.url).href;
  document.head.append(link);
}

/*
 * Moldura nativa do dashboard HTML5 (frame Dashboard.html5, mesma origem): esconde o painel de filtros recolhido
 * (.VCompactBar e os 22px reservados para ele), as faixas brancas (janela com 99% e borda de 1px) e o botão
 * "Imprimir Gráfico" (.chartConfigButton). A barra de título (.DashWindow-TopBar) fica: tem os botões de edição.
 * Classes do Sankhya 4.36: se mudarem, só volta a moldura.
 */
function removerMolduraDoDashboard() {
  const ID_DO_ESTILO = 'ireportweb-sem-moldura';
  const CLASSE_QUE_OCUPA_A_JANELA = 'ireportweb-ocupa-janela';
  // O GWT fixa em pixels o tamanho do iframe e dos wrappers: sem forçar 100% neles, a faixa branca continua.
  const CSS_SEM_MOLDURA = [
    '.VCompactBar { display: none !important; }',
    '.dyna-gadget > div { padding: 0 !important; background: transparent !important; }',
    '.dashWindow-size { width: 100% !important; height: 100% !important; margin: 0 !important; }',
    '.DashWindow { border: 0 !important; }',
    '.chartConfigButton { display: none !important; }',
    `.${CLASSE_QUE_OCUPA_A_JANELA} { width: 100% !important; height: 100% !important; left: 0 !important;` +
      ' top: 0 !important; margin: 0 !important; padding: 0 !important; border: 0 !important; }',
  ].join('\n');
  let frame;
  try {
    frame = window.frameElement;
  } catch {
    return; // Origem diferente: não há o que ajustar.
  }
  if (!frame?.closest('.DashWindow-Container')) return;
  for (
    let no = frame;
    no && !no.classList.contains('DashWindow-Container');
    no = no.parentElement
  ) {
    no.classList.add(CLASSE_QUE_OCUPA_A_JANELA);
  }
  const documentoDoDashboard = frame.ownerDocument;
  if (documentoDoDashboard.getElementById(ID_DO_ESTILO)) return;
  const estilo = documentoDoDashboard.createElement('style');
  estilo.id = ID_DO_ESTILO;
  estilo.textContent = CSS_SEM_MOLDURA;
  documentoDoDashboard.head.append(estilo);
}

function textoDaGeometria(geometria) {
  return geometria
    ? `x ${geometria.x}  y ${geometria.y}  l ${geometria.width}  a ${geometria.height}`
    : '';
}

function iniciar(raiz = document.body) {
  CSS_DAS_AREAS.forEach(carregarCss);
  const layout = criarLayout(raiz);
  const editorDeExpressao = criarEditorDeExpressao({
    editar: (alterar) => canvas.editar(alterar),
    compilarNoServidor: (doc) => abaPreview.compilarCopia(doc),
  });
  const propriedades = criarPainelDePropriedades(layout.areas.propriedades, {
    editar: (alterar) => canvas.editar(alterar),
    selecionar: (nos) => canvas.selecionar(nos),
    abrirEditorDeExpressao: editorDeExpressao.abrir,
  });
  const avisos = criarAvisos({ layout, documentos, selecionar: (nos) => canvas.selecionar(nos) });
  const arquivo = criarArquivo({
    layout,
    documentos,
    avisos,
    enviarAoSankhya: (documento, validado) => sankhya.salvar(documento, validado),
  });
  const sankhya = criarSankhya({ layout, documentos });
  const abaPreview = criarAbaPreview({ layout, documentos, avisos });
  criarRascunho({ layout, documentos });
  const modelosNovos = criarNovoRelatorio({ layout, documentos });
  criarListaDeAtalhos({ layout });
  let inspector = null;
  let abas = null;
  const canvas = criarCanvas(layout.areas.canvas, {
    layout,
    documentos,
    aoSelecionar({ nos, no, rotulo, geometria }) {
      propriedades.mostrar(nos);
      barraDeTexto.mostrar(nos);
      layout.status('geometria', textoDaGeometria(geometria));
      layout.status('selecao', rotulo);
      inspector?.marcar(canvas.selecionados());
      abas?.selecionou(no);
    },
    semDocumento: {
      abrir: [
        { rotulo: 'Abrir arquivo', aoClicar: () => arquivo.escolher() },
        { rotulo: 'Abrir do Sankhya', aoClicar: () => sankhya.abrirDialogo() },
      ],
      novo: modelosNovos,
    },
  });
  inspector = criarInspector(layout.areas.inspector, {
    canvas,
    areaDeSoltura: layout.areas.canvas,
    dados: criarCadastroDeDados({ canvas, layout }),
  });
  const barraDeTexto = criarBarraDeTexto({ editar: canvas.editar, escopo: canvas.area });
  layout.areas.documentos.before(barraDeTexto.elemento);
  ligarEdicaoNoLugar({ canvas, aoEditarExpressao: editorDeExpressao.editarCampoDeTexto });
  criarAbaXml(layout.areas.xml, { documentos });
  criarPaleta(layout.areas.paleta, { layout, documentos, canvas });
  criarEditorDeQuery({ layout, documentos, canvas });
  // Antes do ouvinte que redesenha o canvas: as abas guardam a seleção de quem sai (abas-documento.js).
  abas = criarAbasDeDocumento({ layout, documentos, canvas, arquivo, sankhya });

  let idComPendencia = null;
  const atualizarGravacao = () => {
    const atual = documentos.atual();
    if (!atual) layout.status('gravacao', '');
    else if (atual.alterado || atual.id === idComPendencia)
      layout.status('gravacao', 'Alterado', 'alterado');
    else layout.status('gravacao', 'Sem alterações');
  };
  const atualizar = () => {
    const atual = documentos.atual();
    // XML malformado (card 11): sem Document, o Designer fica indisponível e a aba XML mostra o erro.
    const malformado = Boolean(atual?.malformado);
    const desenhavel = malformado ? null : atual;
    // O inspector refaz a árvore antes: o canvas.mostrar avisa a seleção mantida, que o inspector marca.
    inspector.mostrar(desenhavel);
    canvas.mostrar(desenhavel);
    layout.bloquearAbaCentral('designer', malformado ? MOTIVO_SEM_DESIGNER : null);
    if (malformado) layout.mostrarAbaCentral('xml');
    const linguagem = desenhavel?.doc.documentElement.getAttribute('language') ?? LINGUAGEM_PADRAO;
    layout.status('versao', atual ? `${VERSAO_ALVO} · ${linguagem}` : VERSAO_ALVO);
    atualizarGravacao();
  };
  documentos.aoMudar(atualizar);
  documentos.aoMudar(abas.restaurarAoTrocar);
  // XML editado e ainda não aplicado conta como alterado (aba XML). Só o status: o canvas não muda.
  document.addEventListener('irw:pendencias', (evento) => {
    idComPendencia = evento.detail.id;
    atualizarGravacao();
  });
  atualizar();
}

removerMolduraDoDashboard();
iniciar();
