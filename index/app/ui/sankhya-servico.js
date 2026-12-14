// Relatórios Formatados do Sankhya (TSIRFE/TSIRFA) com a sessão do navegador (DESENHO.md 1.6 "Relatórios cadastrados
// no Sankhya" e o registro do card 16). Nada passa pelo index.jsp: as chamadas são as do próprio ERP, na mesma origem.
//
// - Lista: CRUDServiceProvider.loadRecords da entidade Relatorio, com o critério da tela Relatórios Formatados (TIPO
//   'RU' ou nulo), o recurso da tela (RelFormatados) e 50 por página.
// - Arquivos: VisualizadorRelatorios.getReportFiles: todos os arquivos do NURFE em base64, com o DHALTER do
//   relatório. O ERP devolve o JRXML reescrito (UTF-8): comentários e linhas em branco não voltam. lerArquivos só lê
//   o NURFE que o usuário consegue listar pela tela Relatórios Formatados.
// - Gravação: /mge/uploadArquivoServlet.mge, o caminho da tela Relatórios Formatados (acao=carregar guarda o NURFE na
//   sessão HTTP; acao=salvar recebe o arquivo em multipart). O servlet confere a permissão da tela, troca o arquivo
//   de mesmo NOME (nova SEQUENCIA), grava os bytes como vieram e atualiza DHALTER e CODUSU do relatório. Outros
//   serviços de gravação não são usados: o editor grava só pelo mesmo caminho da tela.
//
// Erros viram ErroDoSankhya com `motivo`: 'sessao' (login ausente ou expirado), 'tempo', 'rede' ou 'erro' (mensagem
// do ERP, por exemplo sem permissão). As mensagens vêm do servidor: a interface as exibe só por textContent.

import { analisarJrxml, decodificarJrxml } from '../nucleo/xml.js';

const URL_DO_SERVICO = '/mge/service.sbr';
const URL_DO_ENVIO = '/mge/uploadArquivoServlet.mge';
export const RECURSO_DOS_RELATORIOS = 'br.com.sankhya.core.cfg.RelFormatados';
const TEMPO_LIMITE_MS = 30000;
const STATUS_OK = '1';
// status "3" do service.sbr: "Não autorizado." (sem login na sessão).
const STATUS_SEM_SESSAO = '3';
// Critério da tela Relatórios Formatados: os demais tipos (nota, boleto...) são editados em outras telas.
const CRITERIO_DA_TELA = "(this.TIPO = 'RU' OR this.TIPO IS NULL)";
const SO_DIGITOS = /^\d{1,9}$/;
// Sucesso do servlet: a página devolvida fecha o popup (UploadArquivos.jsp, só com UploadArquivoServlet_Fechar).
const MARCA_DE_ENVIO_OK = /window\.close\(\)/;
const CHARSET = /charset=["']?([\w.:-]+)/i;
const CLASSE_DO_ERRO = 'uploadArquivo-error';
const MENSAGEM_DE_SESSAO =
  'Sessão do Sankhya expirada ou ausente: entre de novo no Sankhya e repita a operação.';
const MENSAGEM_DE_TEMPO = `O Sankhya não respondeu em ${TEMPO_LIMITE_MS / 1000} s.`;
const MENSAGEM_DE_REDE = 'Sankhya inacessível (rede ou fora do Sankhya).';
const MENSAGEM_ENVIO_SEM_CONFIRMACAO =
  'O Sankhya não confirmou a gravação (sessão expirada ou resposta inesperada). Confira o relatório antes de repetir.';

export class ErroDoSankhya extends Error {
  constructor(mensagem, motivo) {
    super(mensagem);
    this.name = 'ErroDoSankhya';
    this.motivo = motivo;
  }
}

// Base64 do ERP (Base64Impl, com quebra de linha a cada 76) → bytes. O atob ignora os espaços e as quebras.
export function bytesDoBase64(base64) {
  let binario;
  try {
    binario = atob(base64);
  } catch {
    throw new ErroDoSankhya('O Sankhya devolveu um arquivo em base64 inválido.', 'erro');
  }
  const bytes = new Uint8Array(binario.length);
  for (let indice = 0; indice < binario.length; indice++)
    bytes[indice] = binario.charCodeAt(indice);
  return bytes;
}

// Corpo do CRUDServiceProvider.loadRecords da lista. Busca só com dígitos procura também o NURFE; o texto vai como
// parâmetro, nunca no critério.
export function pedidoDaLista({ busca = '', pagina = 0 }) {
  return corpoDaLista(pagina, ...criterioDaBusca(busca));
}

// % e _ digitados valem como texto: escapados com \ e ESCAPE no LIKE (conferido no Sankhya local).
const escaparNoLike = (texto) => texto.replace(/[\\%_]/g, (caractere) => `\\${caractere}`);
const DESCRICAO_CONTEM = "UPPER(this.DESCRICAO) LIKE UPPER(?) ESCAPE '\\'";

function criterioDaBusca(busca) {
  const texto = busca.trim();
  const parametros = [{ $: `%${escaparNoLike(texto)}%`, type: 'S' }];
  let expressao = `${CRITERIO_DA_TELA} AND ${DESCRICAO_CONTEM}`;
  if (SO_DIGITOS.test(texto)) {
    expressao = `${CRITERIO_DA_TELA} AND (${DESCRICAO_CONTEM} OR this.NURFE = ?)`;
    parametros.push({ $: texto, type: 'I' });
  }
  return [expressao, parametros];
}

// Um relatório só, pelo número e com o critério da tela: é a checagem de acesso antes de ler os arquivos.
export function pedidoDoRelatorio(nurfe) {
  return corpoDaLista(0, `${CRITERIO_DA_TELA} AND this.NURFE = ?`, [
    { $: String(nurfe), type: 'I' },
  ]);
}

function corpoDaLista(pagina, expressao, parametros) {
  return {
    dataSet: {
      rootEntity: 'Relatorio',
      includePresentationFields: 'N',
      offsetPage: String(pagina),
      orderByExpression: 'DESCRICAO',
      criteria: { expression: { $: expressao }, parameter: parametros },
      entity: [
        { path: '', fieldset: { list: 'NURFE,DESCRICAO,DHALTER' } },
        { path: 'Usuario', field: { name: 'NOMEUSU' } },
      ],
    },
  };
}

// Resposta da lista → {relatorios: [{nurfe, descricao, dhalter, usuario}], temMais}. Um registro só vem como objeto.
export function lerLista(corpo) {
  const entidades = corpo?.entities ?? {};
  const relatorios = [].concat(entidades.entity ?? []).map((registro) => ({
    nurfe: Number(registro.f0?.$),
    descricao: registro.f1?.$ ?? '',
    dhalter: registro.f2?.$ ?? '',
    usuario: registro.f3?.$ ?? '',
  }));
  return { relatorios, temMais: entidades.hasMoreResult === 'true' };
}

// Resposta do getReportFiles → {dhalter, arquivos: [{nome, sequencia, base64, bytes}]}. base64 sem espaços: é o que
// se compara para saber se o arquivo mudou no Sankhya.
export function lerArquivosDaResposta(corpo) {
  const arquivos = corpo?.files ?? {};
  return {
    dhalter: arquivos.dhalter ?? '',
    arquivos: [].concat(arquivos.file ?? []).map((arquivo) => {
      const base64 = (arquivo.$ ?? '').replace(/\s+/g, '');
      return {
        nome: arquivo.nome,
        sequencia: Number(arquivo.sequencia),
        base64,
        bytes: bytesDoBase64(base64),
      };
    }),
  };
}

export async function listarRelatorios(filtro) {
  return lerLista(await chamarServico('CRUDServiceProvider.loadRecords', pedidoDaLista(filtro)));
}

// Lê os arquivos só se o relatório aparece para o usuário na lista da tela Relatórios Formatados. Devolve também
// {relatorio} da lista.
export async function lerArquivos(nurfe) {
  const numero = Number(nurfe);
  if (!Number.isInteger(numero) || numero <= 0)
    throw new ErroDoSankhya(`Número de relatório inválido: ${nurfe}.`, 'erro');
  const { relatorios } = lerLista(
    await chamarServico('CRUDServiceProvider.loadRecords', pedidoDoRelatorio(numero)),
  );
  const relatorio = relatorios.find((candidato) => candidato.nurfe === numero);
  if (!relatorio) throw new ErroDoSankhya(mensagemSemAcesso(numero), 'acesso');
  const resposta = lerArquivosDaResposta(
    await chamarServico('VisualizadorRelatorios.getReportFiles', { relatorio: { nuRfe: numero } }),
  );
  return { ...resposta, relatorio };
}

const mensagemSemAcesso = (nurfe) =>
  `O relatório #${nurfe} não aparece para você em Relatórios Formatados (sem acesso, de outro tipo ou removido): ` +
  'o editor não o lê.';

// Atributos que o JRXmlWriter do ERP sempre escreve: entram na comparação. Os demais podem sumir (valor padrão) ou
// mudar de forma na reescrita.
const ATRIBUTOS_CONFERIDOS = {
  jasperReport: ['name'],
  reportElement: ['x', 'y', 'width', 'height'],
  parameter: ['name'],
  field: ['name'],
  variable: ['name'],
};
const PROPRIEDADE_DO_ERP = 'ireport.definition';
const NO_ELEMENTO = 1;
const NO_TEXTO = 3;
const NO_CDATA = 4;

// Assinatura do conteúdo para a conferência depois do envio: elementos na ordem, textos e CDATA sem espaços nas pontas
// e os ATRIBUTOS_CONFERIDOS. Ignora comentários, espaços, os demais atributos, a <property name="ireport.definition">
// que o ERP acrescenta e elemento sem nada disso dentro (o JRXmlWriter acrescenta <textElement/>, <pen/>...).
// ponytail: não pega mudança só num atributo fora da lista; serve para ver que o arquivo gravado é o enviado (e não
// outro), não para comparar versões.
function assinatura(no) {
  const partes = [];
  for (const filho of Array.from(no.childNodes)) {
    if (filho.nodeType === NO_TEXTO || filho.nodeType === NO_CDATA) {
      const texto = filho.data.trim();
      if (texto) partes.push(`#${texto}`);
    } else if (filho.nodeType === NO_ELEMENTO) {
      partes.push(...assinaturaDoElemento(filho));
    }
  }
  return partes;
}

function assinaturaDoElemento(elemento) {
  if (elemento.localName === 'property' && elemento.getAttribute('name') === PROPRIEDADE_DO_ERP)
    return [];
  const atributos = (ATRIBUTOS_CONFERIDOS[elemento.localName] ?? []).map(
    (nome) => `${nome}=${elemento.getAttribute(nome) ?? ''}`,
  );
  const dentro = assinatura(elemento);
  if (!atributos.length && !dentro.length) return [];
  return [`<${elemento.localName} ${atributos.join(' ')}`, ...dentro, '>'];
}

// O arquivo devolvido pelo ERP (reescrito) tem o mesmo conteúdo do enviado? Arquivo que não abre não é equivalente.
export function conteudoEquivalente(enviado, devolvido) {
  try {
    const [a, b] = [enviado, devolvido].map((bytes) =>
      assinaturaDoElemento(analisarJrxml(decodificarJrxml(bytes)).documentElement).join('\n'),
    );
    return a === b;
  } catch {
    return false;
  }
}

// Um envio por vez: o servlet guarda o NURFE na sessão entre carregar e salvar, e dois envios cruzados desviariam o
// arquivo. ponytail: só protege os envios desta página; outra aba enviando no mesmo instante ainda cruza.
let filaDeEnvio = Promise.resolve();

// O servlet lê o nome do arquivo no multipart como ISO-8859-1, e o navegador o manda em UTF-8: nome acentuado chega
// trocado ("ação" vira "aÃ§Ã£o", conferido no Sankhya local) e o envio criaria outro arquivo em vez de substituir este.
const NOME_ACEITO_NO_ENVIO = /^[\x20-\x7e]+$/;
export const nomeAceitoNoEnvio = (nome) => NOME_ACEITO_NO_ENVIO.test(nome);
export const mensagemDeNomeRecusado = (nome) =>
  `O nome ${nome} tem caracteres fora do ASCII (acento, cedilha, símbolo): o envio ao Sankhya grava o nome com outra ` +
  'codificação e criaria um arquivo novo em vez de substituir este. Renomeie o arquivo no Sankhya sem esses ' +
  'caracteres, ou use Baixar cópia.';

export function enviarArquivo(nurfe, nome, bytes) {
  if (!nomeAceitoNoEnvio(nome))
    return Promise.reject(new ErroDoSankhya(mensagemDeNomeRecusado(nome), 'erro'));
  const envio = filaDeEnvio.then(() => enviarAgora(nurfe, nome, bytes));
  filaDeEnvio = envio.catch(() => {});
  return envio;
}

async function enviarAgora(nurfe, nome, bytes) {
  const carregar = new URL(URL_DO_ENVIO, location.href);
  carregar.search = new URLSearchParams({ acao: 'carregar', nurfe: String(nurfe) }).toString();
  conferirPaginaDoEnvio(await buscarTexto(carregar, {}), false);
  const formulario = new FormData();
  formulario.append('conteudo', new Blob([bytes], { type: 'application/xml' }), nome);
  const salvar = new URL(URL_DO_ENVIO, location.href);
  salvar.search = 'acao=salvar';
  conferirPaginaDoEnvio(await buscarTexto(salvar, { method: 'POST', body: formulario }), true);
}

// O servlet responde sempre 200 com a página do popup: erro na <span class="uploadArquivo-error">, sucesso com o
// window.close(). Sem nenhum dos dois depois do salvar, não houve gravação confirmada (a sessão sem login cai aqui).
function conferirPaginaDoEnvio(pagina, exigirConfirmacao) {
  const erro = erroDaPagina(pagina);
  if (erro !== null) throw new ErroDoSankhya(erro || 'Erro no envio.', 'erro');
  if (exigirConfirmacao && !MARCA_DE_ENVIO_OK.test(pagina))
    throw new ErroDoSankhya(MENSAGEM_ENVIO_SEM_CONFIRMACAO, 'sessao');
}

// Texto da <span class="uploadArquivo-error"> (a mensagem vai crua para a página, sem escape), ou null sem ela. O
// DOMParser em text/html não executa script e decodifica todas as entidades; só o textContent sai.
function erroDaPagina(pagina) {
  if (!pagina.includes(CLASSE_DO_ERRO)) return null;
  const doc = new DOMParser().parseFromString(pagina, 'text/html');
  const erro = Array.from(doc.getElementsByTagName('span')).find((span) =>
    (span.getAttribute('class') ?? '').split(/\s+/).includes(CLASSE_DO_ERRO),
  );
  return erro ? erro.textContent.replace(/\s+/g, ' ').trim() : null;
}

async function chamarServico(servico, corpo) {
  const url = new URL(URL_DO_SERVICO, location.href);
  url.search = new URLSearchParams({
    serviceName: servico,
    outputType: 'json',
    resourceID: RECURSO_DOS_RELATORIOS,
  }).toString();
  const texto = await buscarTexto(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json;charset=UTF-8' },
    body: JSON.stringify({ serviceName: servico, requestBody: corpo }),
  });
  let resposta;
  try {
    resposta = JSON.parse(texto);
  } catch {
    // Página de login ou de erro no lugar do JSON.
    throw new ErroDoSankhya(MENSAGEM_DE_SESSAO, 'sessao');
  }
  if (resposta.status === STATUS_OK) return resposta.responseBody;
  if (resposta.status === STATUS_SEM_SESSAO) throw new ErroDoSankhya(MENSAGEM_DE_SESSAO, 'sessao');
  throw new ErroDoSankhya(resposta.statusMessage || `Erro do Sankhya em ${servico}.`, 'erro');
}

// Response.text() decodifica sempre como UTF-8; a página do servlet é ISO-8859-1 (UploadArquivos.jsp).
function textoNaCodificacao(resposta, bytes) {
  const codificacao = CHARSET.exec(resposta.headers.get('Content-Type') ?? '')?.[1] ?? 'utf-8';
  try {
    return new TextDecoder(codificacao).decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}

async function buscarTexto(url, opcoes) {
  let resposta;
  try {
    resposta = await fetch(url, {
      ...opcoes,
      cache: 'no-store',
      credentials: 'same-origin',
      signal: AbortSignal.timeout(TEMPO_LIMITE_MS),
    });
    return textoNaCodificacao(resposta, await resposta.arrayBuffer());
  } catch (erro) {
    if (erro?.name === 'TimeoutError') throw new ErroDoSankhya(MENSAGEM_DE_TEMPO, 'tempo');
    throw new ErroDoSankhya(MENSAGEM_DE_REDE, 'rede');
  }
}
