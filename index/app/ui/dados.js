// Cadastro de dados na interface (card 13, DESENHO.md 2.3): os diálogos de Novo, Renomear e Excluir que o menu do
// inspector chama, e o campo de texto criado ao soltar um campo, parâmetro ou variável do inspector numa banda.
// Cada ação confirmada é um passo de desfazer (canvas.editar). Nomes e expressões entram só por value e textContent.

import {
  CLASSES_SUGERIDAS,
  PREDEFINICOES_DE_PARAMETRO,
  TIPOS_COM_CLASSE,
  criarDefinicao,
  criarEstiloCondicional,
  excluirDefinicao,
  nomeSugerido,
  renomearDefinicao,
  datasetDe,
  rotuloDoTipo,
  usosDaDefinicao,
  validarClasse,
  validarNome,
} from '../nucleo/dados.js';
import { definirTextoCdata, ehElemento, estaNoDocumento, filho, filhos } from '../nucleo/dom.js';
import { campoDeTexto, criar, inserir } from '../nucleo/fabrica.js';
import { elementos } from '../nucleo/relatorio.js';
import { elemento } from './layout.js';

const EVENTO_DE_SOLTURA = 'irw:soltar-do-inspector';
const ID_DAS_CLASSES = 'irw-dados-classes';
let numeroDoDialogo = 0;

// Diálogo modal com um formulário: responde no submit (síncrono, com o botão clicado) e no Esc (cancel), sem esperar
// o close, que o Chrome entrega atrasado sob carga. confirmar() devolve false para manter o diálogo aberto.
function abrirDialogo({ titulo, conteudo, rotuloDoConfirmar, perigoso = false, confirmar }) {
  const erro = elemento('p', { classe: 'dados-erro', atributos: { role: 'alert' } });
  const confirmarBotao = elemento('button', {
    classe: perigoso ? 'botao' : 'botao botao-primario',
    texto: rotuloDoConfirmar,
    atributos: { type: 'submit' },
  });
  const cancelar = elemento('button', {
    classe: perigoso ? 'botao botao-primario' : 'botao',
    texto: 'Cancelar',
    atributos: { type: 'button' },
  });
  const formulario = elemento('form', { classe: 'dados-formulario' }, [
    ...conteudo,
    erro,
    elemento('div', { classe: 'dialogo-botoes' }, [confirmarBotao, cancelar]),
  ]);
  const cabecalho = elemento('h2', { classe: 'dialogo-titulo', texto: titulo });
  const dialogo = elemento('dialog', { classe: 'dialogo dialogo-dados' }, [cabecalho, formulario]);
  cabecalho.id = `irw-dados-titulo-${++numeroDoDialogo}`;
  dialogo.setAttribute('aria-labelledby', cabecalho.id);
  document.body.append(dialogo);
  return new Promise((resolver) => {
    const fechar = (resposta) => {
      dialogo.close();
      dialogo.remove();
      resolver(resposta);
    };
    formulario.addEventListener('submit', (evento) => {
      evento.preventDefault();
      try {
        if (confirmar((mensagem) => (erro.textContent = mensagem)) !== false) fechar(true);
      } catch (falha) {
        erro.textContent = falha.message;
      }
    });
    // Digitar limpa a recusa anterior.
    formulario.addEventListener('input', ({ target }) => {
      erro.textContent = '';
      target.removeAttribute('aria-invalid');
    });
    cancelar.addEventListener('click', () => fechar(false));
    dialogo.addEventListener('cancel', (evento) => {
      evento.preventDefault();
      fechar(false);
    });
    dialogo.showModal();
    (perigoso ? cancelar : (formulario.querySelector('input') ?? confirmarBotao)).focus();
  });
}

function campo(rotulo, entrada) {
  return elemento('label', { classe: 'dados-campo' }, [
    elemento('span', { texto: rotulo }),
    entrada,
  ]);
}

function entradaDeTexto(valor, atributos = {}) {
  const entrada = elemento('input', {
    atributos: { type: 'text', spellcheck: 'false', autocomplete: 'off', ...atributos },
  });
  entrada.value = valor;
  return entrada;
}

// O datalist filtra pelo valor atual: com "java.lang.String" preenchido só essa opção aparece. Ao focar, esvazia o campo
// para listar todas; ao sair vazio, restaura o valor anterior.
function mostrarTodasAsClasses(entrada) {
  let anterior = entrada.value;
  entrada.addEventListener('focus', () => {
    anterior = entrada.value;
    entrada.value = '';
  });
  entrada.addEventListener('blur', () => {
    if (!entrada.value.trim()) entrada.value = anterior;
  });
}

function listaDeClasses() {
  return elemento(
    'datalist',
    { atributos: { id: ID_DAS_CLASSES } },
    CLASSES_SUGERIDAS.map((classe) => elemento('option', { atributos: { value: classe } })),
  );
}

// Recusa com o motivo na linha de erro, marca o campo e devolve o foco a ele.
function recusar(mostrarErro, entrada, motivo) {
  mostrarErro(motivo);
  entrada.setAttribute('aria-invalid', 'true');
  entrada.focus();
  return false;
}

function nomeDoDataset(dataset) {
  return ehElemento(dataset, 'subDataset') ? ` em ${dataset.getAttribute('name')}` : '';
}

// canvas: editar e selecionar (card 4); layout: avisar.
export function criarCadastroDeDados({ canvas, layout }) {
  // Cria e seleciona; null se o canvas recusou (limite de altura das bandas, card 7).
  function gravarCriacao(criarNo) {
    let no = null;
    const gravou = canvas.editar(() => (no = criarNo()));
    if (!gravou) return null;
    canvas.selecionar([no]);
    return no;
  }

  function novo(dono, tipo) {
    if (tipo === 'conditionalStyle') {
      gravarCriacao(() => criarEstiloCondicional(dono));
      return Promise.resolve(true);
    }
    return dialogoDeNovo(dono, tipo);
  }

  function dialogoDeNovo(dataset, tipo) {
    const nome = entradaDeTexto(nomeSugerido(dataset, tipo));
    const classe = entradaDeTexto('java.lang.String', { list: ID_DAS_CLASSES });
    mostrarTodasAsClasses(classe);
    const doParametro = tipo === 'parameter' ? camposDoParametro(dataset, nome, classe) : null;
    const conteudo = [
      ...(doParametro ? [doParametro.predefinicoes] : []),
      campo('Nome', nome),
      ...(TIPOS_COM_CLASSE.includes(tipo) ? [campo('Classe', classe), listaDeClasses()] : []),
      ...(doParametro?.campos ?? []),
    ];
    const resposta = abrirDialogo({
      titulo: `Novo ${rotuloDoTipo(tipo)}${nomeDoDataset(dataset)}`,
      conteudo,
      rotuloDoConfirmar: 'Criar',
      confirmar(mostrarErro) {
        const motivo = validarNome(dataset, tipo, nome.value);
        if (motivo) return recusar(mostrarErro, nome, motivo);
        const motivoDaClasse =
          TIPOS_COM_CLASSE.includes(tipo) && validarClasse(classe.value.trim());
        if (motivoDaClasse) return recusar(mostrarErro, classe, motivoDaClasse);
        const opcoes = { classe: classe.value.trim(), ...doParametro?.opcoes() };
        // Recusada pelo limite das bandas, o canvas já avisou: o diálogo fecha igual.
        gravarCriacao(() => criarDefinicao(dataset, tipo, nome.value, opcoes));
        return true;
      },
    });
    nome.select();
    return resposta;
  }

  // Parâmetros padrão do Sankhya: PDIR_MODELO e SUBREPORT_DIR criam com um clique; PK_ e P_ preenchem o prefixo, a
  // classe e o "pedir ao usuário", e o foco volta ao nome para completar.
  function camposDoParametro(dataset, nome, classe) {
    const pedir = elemento('input', { atributos: { type: 'checkbox' } });
    pedir.checked = true;
    const descricao = entradaDeTexto('');
    const tabela = entradaDeTexto('', { placeholder: 'ex.: TGFPAR' });
    const botoes = PREDEFINICOES_DE_PARAMETRO.map((predefinicao) => {
      const botao = elemento('button', {
        classe: 'botao dados-predefinicao',
        texto: predefinicao.rotulo,
        atributos: { type: 'button' },
      });
      if (predefinicao.completo && validarNome(dataset, 'parameter', predefinicao.nome)) {
        botao.disabled = true;
        botao.title = `${predefinicao.nome} já está declarado.`;
      }
      botao.addEventListener('click', () => {
        nome.value = predefinicao.nome;
        classe.value = predefinicao.classe;
        pedir.checked = predefinicao.pedir;
        if (predefinicao.completo) {
          botao.form.requestSubmit();
          return;
        }
        nome.focus();
        nome.setSelectionRange(nome.value.length, nome.value.length);
      });
      return botao;
    });
    return {
      predefinicoes: elemento('div', { classe: 'dados-predefinicoes' }, [
        elemento('span', { texto: 'Padrão Sankhya:' }),
        ...botoes,
      ]),
      campos: [
        elemento('label', { classe: 'dados-campo dados-marcar' }, [
          pedir,
          elemento('span', { texto: 'Pedir ao usuário (isForPrompting)' }),
        ]),
        campo('Descrição', descricao),
        campo('Tabela (nomeTabela)', tabela),
      ],
      opcoes: () => ({
        pedir: pedir.checked,
        descricao: descricao.value.trim(),
        tabela: tabela.value.trim(),
      }),
    };
  }

  function renomear(no) {
    const tipo = no.localName;
    const atual = no.getAttribute('name');
    const usos = usosDaDefinicao(no);
    const nome = entradaDeTexto(atual);
    const atualizar = elemento('input', { atributos: { type: 'checkbox' } });
    atualizar.checked = true;
    const conteudo = [campo('Novo nome', nome)];
    conteudo.push(
      usos
        ? elemento('label', { classe: 'dados-campo dados-marcar' }, [
            atualizar,
            elemento('span', { texto: `Atualizar ${textoDeUsos(usos)} (expressões e atributos)` }),
          ])
        : elemento('p', { classe: 'dados-nota', texto: 'Nenhum uso no relatório.' }),
    );
    const resposta = abrirDialogo({
      titulo: `Renomear ${rotuloDoTipo(tipo)} ${atual}`,
      conteudo,
      rotuloDoConfirmar: 'Renomear',
      confirmar(mostrarErro) {
        if (nome.value === atual || !estaNoDocumento(no)) return true;
        const motivo = validarNome(datasetDe(no), tipo, nome.value, no);
        if (motivo) return recusar(mostrarErro, nome, motivo);
        const atualizarUsos = Boolean(usos) && atualizar.checked;
        canvas.editar(() => renomearDefinicao(no, nome.value, { atualizarUsos }));
        return true;
      },
    });
    nome.select();
    return resposta;
  }

  // Sem uso (e grupo sem elementos nas bandas), exclui direto: o desfazer volta. Com uso, avisa quantos e confirma.
  function excluir(no) {
    const usos = ehElemento(no, 'conditionalStyle') ? 0 : usosDaDefinicao(no);
    const elementosDoGrupo = ehElemento(no, 'group') ? contarElementosDoGrupo(no) : 0;
    const apagar = () => canvas.editar(() => excluirDefinicao(no));
    if (!usos && !elementosDoGrupo) {
      apagar();
      return Promise.resolve(true);
    }
    const nome = no.getAttribute('name');
    const avisos = [];
    if (usos) {
      avisos.push(
        `${nome} tem ${textoDeUsos(usos)} no relatório (expressões e atributos). Eles ficam sem a definição: a ` +
          'verificação de compatibilidade os aponta como erro, e o relatório só volta a compilar depois de corrigi-los.',
      );
    }
    if (elementosDoGrupo) {
      avisos.push(
        `O cabeçalho e o rodapé do grupo saem junto, com ${elementosDoGrupo} elemento(s).`,
      );
    }
    return abrirDialogo({
      titulo: `Excluir ${rotuloDoTipo(no.localName)} ${nome}`,
      conteudo: avisos.map((texto) => elemento('p', { classe: 'dialogo-mensagem', texto })),
      rotuloDoConfirmar: 'Excluir mesmo assim',
      perigoso: true,
      confirmar() {
        if (estaNoDocumento(no)) apagar();
        return true;
      },
    });
  }

  // Soltar do inspector (card 9): o text field da origem no ponto, e o rótulo com o nome no columnHeader quando cai
  // numa banda do detail, como o iReport faz. Um passo de desfazer, com o campo selecionado.
  document.addEventListener(EVENTO_DE_SOLTURA, ({ detail: { no, contentor, x, y } }) => {
    if (!estaNoDocumento(no) || !estaNoDocumento(contentor)) return;
    // Definição de subDataset só vale dentro da tabela, lista ou gráfico que roda esse dataset, não numa banda.
    const dataset = datasetDe(no);
    if (dataset !== no.ownerDocument.documentElement) {
      layout.avisar(
        `${no.getAttribute('name')} é do subDataset ${dataset.getAttribute('name')}: numa banda do relatório o JR não o ` +
          'encontra. Arraste um campo, parâmetro ou variável do relatório.',
      );
      return;
    }
    gravarCriacao(() => {
      const textField = inserir(contentor, campoDeTexto(no), { x, y });
      const cabecalho = cabecalhoDaColuna(contentor);
      if (cabecalho) criarRotulo(cabecalho, textField, no.getAttribute('name'));
      return textField;
    });
  });

  return { novo, renomear, excluir };
}

function textoDeUsos(usos) {
  return usos === 1 ? '1 uso' : `${usos} usos`;
}

function contarElementosDoGrupo(grupo) {
  return filhos(grupo)
    .flatMap((secao) => filhos(secao, 'band'))
    .reduce((total, banda) => total + elementos(banda).length, 0);
}

// Primeira banda do columnHeader, só para o que cai direto numa banda do detail.
function cabecalhoDaColuna(contentor) {
  if (!ehElemento(contentor, 'band') || !ehElemento(contentor.parentNode, 'detail')) return null;
  const secao = filho(contentor.ownerDocument.documentElement, 'columnHeader');
  return secao && filho(secao, 'band');
}

function criarRotulo(cabecalho, textField, nome) {
  const caixa = filho(textField, 'reportElement');
  const rotulo = criar(cabecalho, 'staticText', {
    x: Number(caixa.getAttribute('x')),
    y: 0,
    width: Number(caixa.getAttribute('width')),
  });
  definirTextoCdata(filho(rotulo, 'text'), nome);
}
