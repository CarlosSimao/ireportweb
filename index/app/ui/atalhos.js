// Lista de atalhos (card 18, DESENHO.md 2.3): a tecla ? ou o botão ? da barra abrem um <dialog> nativo, que prende o
// foco, fecha com Esc e devolve o foco a quem o abriu. Só texto fixo, por textContent.

import { botao, elemento } from './layout.js';
import { registrarAtalho } from './teclado.js';

const SECOES = [
  {
    titulo: 'Arquivo e documentos',
    atalhos: [
      ['Ctrl+O', 'Abrir arquivo .jrxml'],
      ['Ctrl+S', 'Salvar (no Sankhya, se o documento veio de lá)'],
      ['Ctrl+Shift+S', 'Baixar cópia'],
      ['Alt+PageDown / Alt+PageUp', 'Próximo / anterior documento'],
      ['Delete', 'Fechar a aba de documento em foco'],
      ['Alt+1 / Alt+2 / Alt+3', 'Designer / XML / Preview (no Preview, Alt+3 gera o PDF)'],
    ],
  },
  {
    titulo: 'Edição',
    atalhos: [
      ['Ctrl+Z', 'Desfazer'],
      ['Ctrl+Y ou Ctrl+Shift+Z', 'Refazer'],
      ['Ctrl+C / Ctrl+X / Ctrl+V', 'Copiar / recortar / colar'],
      ['Ctrl+D', 'Duplicar'],
      ['Delete', 'Excluir a seleção'],
      ['Enter ou F2', 'Editar o texto no lugar (campo de texto: editor de expressão)'],
      ['F2', 'Renomear na árvore do inspector'],
    ],
  },
  {
    titulo: 'Seleção e geometria (com o canvas em foco)',
    atalhos: [
      ['Tab / Shift+Tab', 'Próximo / anterior elemento'],
      ['Ctrl+A', 'Selecionar tudo da banda ou do frame'],
      ['Esc', 'Limpar a seleção ou cancelar o gesto'],
      ['Setas / Shift+setas', 'Mover 1 pt / um passo da grade'],
      ['Ctrl+setas / Ctrl+Shift+setas', 'Redimensionar 1 pt / um passo da grade'],
      ['Ctrl+Shift+] / Ctrl+Shift+[', 'Trazer para frente / enviar para trás'],
      ['Ctrl+B / Ctrl+I / Ctrl+U', 'Negrito / itálico / sublinhado do texto selecionado'],
    ],
  },
  {
    titulo: 'Exibição',
    atalhos: [
      ['Ctrl++ / Ctrl+- / Ctrl+0', 'Aproximar / afastar / 100%'],
      ['Ctrl+roda do mouse', 'Zoom'],
      ['Ctrl+G / Ctrl+Shift+G', 'Grade / snap'],
      ['?', 'Esta lista'],
    ],
  },
];

function tabela({ titulo, atalhos }) {
  return elemento('table', { classe: 'atalhos-tabela' }, [
    elemento('caption', { texto: titulo }),
    elemento(
      'tbody',
      {},
      atalhos.map(([teclas, acao]) =>
        elemento('tr', {}, [
          elemento('th', { texto: teclas, atributos: { scope: 'row' } }),
          elemento('td', { texto: acao }),
        ]),
      ),
    ),
  ]);
}

export function criarListaDeAtalhos({ layout }) {
  const fechar = elemento('button', {
    classe: 'botao',
    texto: 'Fechar',
    atributos: { type: 'submit', value: 'fechar', autofocus: '' },
  });
  const dialogo = elemento(
    'dialog',
    { classe: 'dialogo dialogo-atalhos', atributos: { 'aria-labelledby': 'atalhos-titulo' } },
    [
      elemento('h2', {
        classe: 'dialogo-titulo',
        texto: 'Atalhos do teclado',
        atributos: { id: 'atalhos-titulo' },
      }),
      elemento('div', { classe: 'atalhos-secoes' }, SECOES.map(tabela)),
      elemento('form', { atributos: { method: 'dialog' } }, [
        elemento('div', { classe: 'dialogo-botoes' }, [fechar]),
      ]),
    ],
  );
  document.body.append(dialogo);
  const abrir = () => {
    if (!dialogo.open) dialogo.showModal();
  };
  const botaoAtalhos = botao({ icone: '?', titulo: 'Atalhos do teclado (?)', aoClicar: abrir });
  botaoAtalhos.setAttribute('aria-keyshortcuts', '?');
  botaoAtalhos.setAttribute('aria-haspopup', 'dialog');
  layout.registrarGrupo('Ajuda', [botaoAtalhos], 'direita');
  registrarAtalho('?', abrir);
}
