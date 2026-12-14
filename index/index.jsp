<%@ page language="java" contentType="text/html; charset=UTF-8" pageEncoding="UTF-8" isELIgnored="true" session="false" trimDirectiveWhitespaces="true"%>
<%@ page import="java.io.ByteArrayInputStream" %>
<%@ page import="java.io.ByteArrayOutputStream" %>
<%@ page import="java.io.File" %>
<%@ page import="java.io.IOException" %>
<%@ page import="java.io.InputStream" %>
<%@ page import="java.io.UnsupportedEncodingException" %>
<%@ page import="java.lang.reflect.Method" %>
<%@ page import="java.math.BigDecimal" %>
<%@ page import="java.net.URLDecoder" %>
<%@ page import="java.nio.charset.StandardCharsets" %>
<%@ page import="java.nio.file.Files" %>
<%@ page import="java.security.MessageDigest" %>
<%@ page import="java.security.NoSuchAlgorithmException" %>
<%@ page import="java.sql.Connection" %>
<%@ page import="java.sql.PreparedStatement" %>
<%@ page import="java.sql.ResultSet" %>
<%@ page import="java.sql.ResultSetMetaData" %>
<%@ page import="java.sql.SQLException" %>
<%@ page import="java.sql.Timestamp" %>
<%@ page import="java.time.LocalDate" %>
<%@ page import="java.time.LocalDateTime" %>
<%@ page import="java.util.ArrayList" %>
<%@ page import="java.util.Arrays" %>
<%@ page import="java.util.Collection" %>
<%@ page import="java.util.HashMap" %>
<%@ page import="java.util.HashSet" %>
<%@ page import="java.util.LinkedHashMap" %>
<%@ page import="java.util.List" %>
<%@ page import="java.util.Locale" %>
<%@ page import="java.util.Map" %>
<%@ page import="java.util.Set" %>
<%@ page import="java.util.UUID" %>
<%@ page import="java.util.Collections" %>
<%@ page import="java.util.logging.Level" %>
<%@ page import="java.util.logging.Logger" %>
<%@ page import="java.util.regex.Matcher" %>
<%@ page import="java.util.regex.Pattern" %>
<%@ page import="javax.naming.InitialContext" %>
<%@ page import="javax.naming.NamingException" %>
<%@ page import="javax.sql.DataSource" %>
<%@ page import="javax.xml.XMLConstants" %>
<%@ page import="javax.xml.parsers.ParserConfigurationException" %>
<%@ page import="javax.xml.parsers.SAXParser" %>
<%@ page import="javax.xml.parsers.SAXParserFactory" %>
<%@ page import="net.sf.jasperreports.compilers.JRGroovyCompiler" %>
<%@ page import="net.sf.jasperreports.engine.JRDataset" %>
<%@ page import="net.sf.jasperreports.engine.JRException" %>
<%@ page import="net.sf.jasperreports.engine.JRExpression" %>
<%@ page import="net.sf.jasperreports.engine.JRParameter" %>
<%@ page import="net.sf.jasperreports.engine.JRQuery" %>
<%@ page import="net.sf.jasperreports.engine.JasperExportManager" %>
<%@ page import="net.sf.jasperreports.engine.JasperPrint" %>
<%@ page import="net.sf.jasperreports.engine.JasperReport" %>
<%@ page import="net.sf.jasperreports.engine.component.ComponentsBundle" %>
<%@ page import="net.sf.jasperreports.engine.component.ComponentsEnvironment" %>
<%@ page import="net.sf.jasperreports.engine.component.ComponentsXmlParser" %>
<%@ page import="net.sf.jasperreports.engine.design.JRCompilationUnit" %>
<%@ page import="net.sf.jasperreports.engine.design.JRJdtCompiler" %>
<%@ page import="net.sf.jasperreports.engine.design.JRValidationException" %>
<%@ page import="net.sf.jasperreports.engine.design.JRValidationFault" %>
<%@ page import="net.sf.jasperreports.engine.design.JasperDesign" %>
<%@ page import="net.sf.jasperreports.engine.fill.JRBaseFiller" %>
<%@ page import="net.sf.jasperreports.engine.fill.JRExpressionEvalException" %>
<%@ page import="net.sf.jasperreports.engine.fill.JRFiller" %>
<%@ page import="net.sf.jasperreports.engine.fill.JRSwapFileVirtualizer" %>
<%@ page import="net.sf.jasperreports.engine.util.JRSaver" %>
<%@ page import="net.sf.jasperreports.engine.util.JRSwapFile" %>
<%@ page import="net.sf.jasperreports.engine.xml.JRReportSaxParserFactory" %>
<%@ page import="net.sf.jasperreports.engine.xml.JRXmlDigester" %>
<%@ page import="net.sf.jasperreports.engine.xml.JRXmlDigesterFactory" %>
<%@ page import="net.sf.jasperreports.engine.xml.JRXmlLoader" %>
<%@ page import="net.sf.jasperreports.governors.MaxPagesGovernor" %>
<%@ page import="net.sf.jasperreports.governors.MaxPagesGovernorException" %>
<%@ page import="org.xml.sax.InputSource" %>
<%@ page import="org.xml.sax.SAXException" %>
<%@ page import="org.xml.sax.SAXParseException" %>
<%@ page import="java.util.concurrent.Executor" %>
<%@ page import="net.sf.jasperreports.engine.JRSubreport" %>
<%@ page import="net.sf.jasperreports.engine.design.JRDesignExpression" %>
<%@ page import="net.sf.jasperreports.engine.design.JRDesignSubreport" %>
<%@ page import="net.sf.jasperreports.engine.design.JRDesignSubreportParameter" %>
<%@ page import="net.sf.jasperreports.engine.util.JRElementsVisitor" %>
<%@ page import="net.sf.jasperreports.engine.util.JRVisitorSupport" %>
<%@ page import="net.sf.jasperreports.components.list.ListComponent" %>
<%@ page import="net.sf.jasperreports.components.table.TableComponent" %>
<%@ page import="net.sf.jasperreports.crosstabs.JRCrosstab" %>
<%@ page import="net.sf.jasperreports.engine.JRChart" %>
<%@ page import="net.sf.jasperreports.engine.JRComponentElement" %>
<%@ page import="net.sf.jasperreports.engine.JRDatasetRun" %>
<%@ page import="net.sf.jasperreports.engine.JRElementDataset" %>
<%@ page import="net.sf.jasperreports.engine.component.Component" %>
<%@ page import="net.sf.jasperreports.engine.design.JRDesignDatasetParameter" %>
<%@ page import="net.sf.jasperreports.engine.design.JRDesignDatasetRun" %>
<%--
    Casca e backend do iReportWeb (DESENHO.md 1.6 e 1.7). Fonte restrito a ASCII: o WildFly mostra "?" para
    caracteres acima de U+00FF no JSP; textos com acento usam entidade HTML no HTML e escape \u nas strings Java.
    Os .js e .css sao servidos como arquivos estaticos da pasta extraida do componente (sonda do card 2, caminho A).
    Sem ?acao= o JSP serve a casca; com ?acao= responde JSON (app/ui/servidor.js).
--%>
<%!
private static final Logger LOG_DE_AUDITORIA = Logger.getLogger("iReportWeb.auditoria");
private static final String ATRIBUTO_USUARIO_LOGADO = "usuarioLogado";
// CSRF: um site de fora nao consegue mandar cabecalho proprio sem preflight CORS, que o Sankhya nao libera.
private static final String CABECALHO_CSRF = "X-iReportWeb";
private static final int LIMITE_DO_CORPO_EM_BYTES = 5 * 1024 * 1024;
private static final List<String> ACOES_SEM_CORPO = Arrays.asList("sessao", "dicionario");
private static final List<String> ACOES_COM_CORPO = Arrays.asList("validar-carga", "metadados-query", "compilar", "preview");
// Executam codigo do JRXML (expressoes Java/Groovy): exigem podeExecutar (D1/D2) e rodam com os limites do card 15.
private static final List<String> ACOES_QUE_EXECUTAM = Arrays.asList("compilar", "preview");
private static final String JNDI_DATASOURCE_SANKHYA = "java:/MGEDS";
private static final String DIALETO_ORACLE = "oracle";
private static final String DIALETO_SQLSERVER = "sqlserver";
private static final int TAMANHO_MAXIMO_NO_LOG = 200;
private static final int TAMANHO_DO_CODIGO_DE_CORRELACAO = 8;

/** Status HTTP e corpo de uma acao: JSON ou, no preview que deu certo, o PDF com o numero de paginas. */
private static final class Resposta {
    final int status;
    final String json;
    final byte[] pdf;
    final int paginas;

    Resposta(int status, String json) {
        this.status = status;
        this.json = json;
        this.pdf = null;
        this.paginas = 0;
    }

    Resposta(byte[] pdf, int paginas) {
        this.status = HttpServletResponse.SC_OK;
        this.json = null;
        this.pdf = pdf;
        this.paginas = paginas;
    }
}

/** Corpo acima de LIMITE_DO_CORPO_EM_BYTES (413). */
private static final class CorpoGrandeDemaisException extends Exception {
    CorpoGrandeDemaisException() {
        super("Conte\u00fado acima de " + (LIMITE_DO_CORPO_EM_BYTES / (1024 * 1024)) + " MB.");
    }
}

/*
 * Regras comuns (DESENHO 1.6): usuario so pelo atributo de sessao, sem fallback para a thread (o pool pode estar com
 * outro usuario); cabecalho X-iReportWeb; POST nas acoes com corpo; corpo limitado.
 */
private static Resposta atender(HttpServletRequest pedido) {
    String acao = pedido.getParameter("acao");
    Object usuario = usuarioDaSessao(pedido.getSession(false));
    BigDecimal codUsu = codigoDoUsuario(usuario);
    if (codUsu == null) return erro(HttpServletResponse.SC_UNAUTHORIZED, "Sess\u00e3o do Sankhya n\u00e3o encontrada. Entre no Sankhya de novo.");
    if (!"1".equals(pedido.getHeader(CABECALHO_CSRF))) return erro(HttpServletResponse.SC_FORBIDDEN, "Requisi\u00e7\u00e3o recusada: n\u00e3o veio da tela do iReportWeb.");
    boolean comCorpo = ACOES_COM_CORPO.contains(acao);
    if (!comCorpo && !ACOES_SEM_CORPO.contains(acao)) return erro(HttpServletResponse.SC_BAD_REQUEST, "A\u00e7\u00e3o desconhecida.");
    if (comCorpo && !"POST".equalsIgnoreCase(pedido.getMethod())) return erro(HttpServletResponse.SC_METHOD_NOT_ALLOWED, "A\u00e7\u00e3o exige POST.");
    boolean executa = ACOES_QUE_EXECUTAM.contains(acao);
    if (executa && execucaoDesligada()) return recusaAuditada(pedido, codUsu, HttpServletResponse.SC_SERVICE_UNAVAILABLE, "interruptor", EXECUCAO_DESLIGADA);
    if (executa && !podeExecutar(codUsu)) return recusaAuditada(pedido, codUsu, HttpServletResponse.SC_FORBIDDEN, "sem permissao", SEM_PERMISSAO_PARA_EXECUTAR);
    try {
        if (executa) return executarRelatorio(acao, pedido, codUsu);
        return new Resposta(HttpServletResponse.SC_OK, comCorpo ? executarAcaoComCorpo(acao, pedido, codUsu) : executarAcaoSemCorpo(acao, pedido, usuario, codUsu));
    } catch (CorpoGrandeDemaisException grandeDemais) {
        return erro(HttpServletResponse.SC_REQUEST_ENTITY_TOO_LARGE, grandeDemais.getMessage());
    } catch (Exception | StackOverflowError falha) {
        return erroInterno(acao, codUsu, falha);
    }
}

/*
 * A mensagem da excecao pode trazer dado do banco ou do servidor (caminho, nome de datasource, valor convertido num
 * erro de SQL): ao cliente vai so um codigo, e o detalhe fica no server.log junto com ele.
 */
private static Resposta erroInterno(String acao, BigDecimal codUsu, Throwable falha) {
    String codigo = registrarFalha("na acao " + acao + " CODUSU=" + codUsu, falha);
    return erro(HttpServletResponse.SC_INTERNAL_SERVER_ERROR, "Falha no servidor (c\u00f3digo " + codigo + "). O detalhe est\u00e1 no server.log.");
}

/** Registra a falha no server.log com um codigo curto, que e o unico detalhe que vai ao cliente. */
private static String registrarFalha(String contexto, Throwable falha) {
    String codigo = UUID.randomUUID().toString().substring(0, TAMANHO_DO_CODIGO_DE_CORRELACAO);
    LOG_DE_AUDITORIA.log(Level.WARNING, "iReportWeb: falha " + codigo + " " + contexto, falha);
    return codigo;
}

private static String executarAcaoSemCorpo(String acao, HttpServletRequest pedido, Object usuario, BigDecimal codUsu)
        throws NamingException, SQLException {
    try (Connection conexao = conexaoDoSankhya()) {
        if ("sessao".equals(acao)) return jsonDaSessao(codUsu, nomeDoUsuario(usuario), dialetoDa(conexao), podeExecutar(codUsu));
        String tabela = pedido.getParameter("tabela");
        String prefixo = pedido.getParameter("prefixo");
        return tabela != null ? jsonDasColunas(conexao, tabela, prefixo) : jsonDasTabelas(conexao, prefixo);
    }
}

private static String executarAcaoComCorpo(String acao, HttpServletRequest pedido, BigDecimal codUsu)
        throws IOException, CorpoGrandeDemaisException, NamingException, SQLException {
    byte[] corpo = lerCorpo(pedido);
    auditar(pedido, codUsu, acao, corpo);
    if ("validar-carga".equals(acao)) return jsonDaValidacao(corpo);
    try (Connection conexao = conexaoDoSankhya()) {
        return jsonDaConsulta(conexao, new String(corpo, StandardCharsets.UTF_8),
                parametrosComPrefixo(pedido, "padrao."), parametrosComPrefixo(pedido, "valor."));
    }
}

/** Recusa de compilar/preview antes de ler o corpo (interruptor, permissao), com auditoria como as demais. */
private static Resposta recusaAuditada(HttpServletRequest pedido, BigDecimal codUsu, int status, String motivo, String mensagem) {
    auditarTermino(codUsu, pedido.getParameter("acao"), pedido.getParameter("nome"), 0, "recusado http=" + status + " " + motivo);
    return erro(status, mensagem);
}

private static Resposta erro(int status, String mensagem) {
    return new Resposta(status, jsonErro(mensagem));
}

// ---------------------------------------------------------------- usuario, permissao e auditoria

private static Object usuarioDaSessao(HttpSession sessao) {
    return sessao == null ? null : sessao.getAttribute(ATRIBUTO_USUARIO_LOGADO);
}

/** CODUSU do AuthenticationInfo da sessao (por reflexao: o JSP nao depende das classes do ERP para compilar). */
private static BigDecimal codigoDoUsuario(Object usuario) {
    if (usuario == null) return null;
    try {
        Object codigo = usuario.getClass().getMethod("getUserID").invoke(usuario);
        return codigo instanceof BigDecimal ? (BigDecimal) codigo : null;
    } catch (ReflectiveOperationException falha) {
        LOG_DE_AUDITORIA.log(Level.WARNING, "iReportWeb: usuario da sessao nao identificado", falha);
        return null;
    }
}

private static String nomeDoUsuario(Object usuario) {
    try {
        return String.valueOf(usuario.getClass().getMethod("getName").invoke(usuario));
    } catch (ReflectiveOperationException falha) {
        LOG_DE_AUDITORIA.log(Level.WARNING, "iReportWeb: nome do usuario nao lido", falha);
        return "";
    }
}

private static final BigDecimal CODUSU_SUP = BigDecimal.ZERO;
// Recurso da tela Relatorios Formatados: o proprio ERP liga as entidades Relatorio e ArquivoRelatorio a ele
// (Sankhya 4.36). Card 6, DESENHO 1.6.
private static final String RECURSO_RELATORIOS_FORMATADOS = "br.com.sankhya.core.cfg.RelFormatados";
private static final String CLASSE_PERMISSOES = "br.com.sankhya.modelcore.auth.MGEAuthorizationManager";
private static final String CLASSE_SESSAO_JAPE = "br.com.sankhya.jape.core.JapeSession";
private static final String SIGLA_INCLUIR = "I";
private static final String SIGLA_ALTERAR = "A";

/*
 * D1/D2: executar codigo do JRXML (compilar e preview, card 15) exige inclusao ou alteracao em Relatorios Formatados,
 * ou ser o SUP. Falha fechada: qualquer erro ao consultar a API do ERP nega, e so o SUP continua podendo.
 */
private static boolean podeExecutar(BigDecimal codUsu) {
    if (execucaoDesligada()) return false;
    if (CODUSU_SUP.compareTo(codUsu) == 0) return true;
    try {
        return temInclusaoOuAlteracao(codUsu);
    } catch (ReflectiveOperationException | RuntimeException | LinkageError falha) {
        LOG_DE_AUDITORIA.log(Level.WARNING, "iReportWeb: permissao de Relatorios Formatados nao conferida para CODUSU="
                + codUsu + "; execucao negada", falha);
        return false;
    }
}

private static boolean temInclusaoOuAlteracao(BigDecimal codUsu) throws ReflectiveOperationException {
    Class<?> sessaoJape = Class.forName(CLASSE_SESSAO_JAPE);
    Object sessao = sessaoJape.getMethod("open").invoke(null);
    try {
        Object autorizacao = Class.forName(CLASSE_PERMISSOES).getMethod("getMGEResourceAuthorization", String.class, BigDecimal.class)
                .invoke(null, RECURSO_RELATORIOS_FORMATADOS, codUsu);
        Method temAutorizacao = autorizacao.getClass().getMethod("hasAuthorization", String.class);
        return Boolean.TRUE.equals(temAutorizacao.invoke(autorizacao, SIGLA_INCLUIR))
                || Boolean.TRUE.equals(temAutorizacao.invoke(autorizacao, SIGLA_ALTERAR));
    } finally {
        sessaoJape.getMethod("close", Class.forName(CLASSE_SESSAO_JAPE + "$SessionHandle")).invoke(null, sessao);
    }
}

/** Auditoria no server.log: CODUSU, IP, acao, nome do relatorio e SHA-256 do conteudo (nunca o conteudo). */
private static void auditar(HttpServletRequest pedido, BigDecimal codUsu, String acao, byte[] conteudo) {
    LOG_DE_AUDITORIA.info("iReportWeb: CODUSU=" + codUsu + " [" + pedido.getRemoteAddr() + "] " + acao
            + " nome=" + textoParaLog(pedido.getParameter("nome")) + " sha256=" + sha256(conteudo));
}

/** Sem quebra de linha nem controle (inclusive U+0085, U+2028 e U+2029): o nome vem do usuario e nao pode forjar linhas no log. */
private static String textoParaLog(String texto) {
    if (texto == null) return "-";
    String limpo = texto.replaceAll("[\\p{Cc}\\p{Zl}\\p{Zp}]", "?");
    return limpo.length() > TAMANHO_MAXIMO_NO_LOG ? limpo.substring(0, TAMANHO_MAXIMO_NO_LOG) : limpo;
}

private static String sha256(byte[] conteudo) {
    try {
        StringBuilder hexa = new StringBuilder();
        for (byte b : MessageDigest.getInstance("SHA-256").digest(conteudo)) hexa.append(String.format("%02x", b));
        return hexa.toString();
    } catch (NoSuchAlgorithmException semSha256) {
        throw new IllegalStateException(semSha256);
    }
}

// ---------------------------------------------------------------- corpo, conexao e JSON

private static byte[] lerCorpo(HttpServletRequest pedido) throws IOException, CorpoGrandeDemaisException {
    if (pedido.getContentLengthLong() > LIMITE_DO_CORPO_EM_BYTES) throw new CorpoGrandeDemaisException();
    ByteArrayOutputStream corpo = new ByteArrayOutputStream();
    byte[] bloco = new byte[8192];
    try (InputStream entrada = pedido.getInputStream()) {
        for (int lidos; (lidos = entrada.read(bloco)) != -1; ) {
            corpo.write(bloco, 0, lidos);
            if (corpo.size() > LIMITE_DO_CORPO_EM_BYTES) throw new CorpoGrandeDemaisException();
        }
    }
    return corpo.toByteArray();
}

/*
 * Valores digitados (param., padrao., valor.) chegam na URL em UTF-8 (URLSearchParams do cliente). O WildFly do Sankhya
 * decodifica a URL em ISO-8859-1 (url-charset do standalone.xml), e o getParameter devolveria os acentos trocados: por isso
 * a leitura e da query string crua, em UTF-8, qualquer que seja a configuracao do servidor. Vale a primeira ocorrencia.
 */
private static Map<String, String> parametrosComPrefixo(HttpServletRequest pedido, String prefixo) throws UnsupportedEncodingException {
    Map<String, String> parametros = new HashMap<String, String>();
    String consulta = pedido.getQueryString();
    if (consulta == null) return parametros;
    for (String par : consulta.split("&")) {
        int igual = par.indexOf('=');
        String nome = URLDecoder.decode(igual < 0 ? par : par.substring(0, igual), "UTF-8");
        if (!nome.startsWith(prefixo) || parametros.containsKey(nome.substring(prefixo.length()))) continue;
        parametros.put(nome.substring(prefixo.length()), igual < 0 ? "" : URLDecoder.decode(par.substring(igual + 1), "UTF-8"));
    }
    return parametros;
}

private static Connection conexaoDoSankhya() throws NamingException, SQLException {
    return ((DataSource) new InitialContext().lookup(JNDI_DATASOURCE_SANKHYA)).getConnection();
}

private static String dialetoDa(Connection conexao) throws SQLException {
    String produto = conexao.getMetaData().getDatabaseProductName().toLowerCase(Locale.ROOT);
    if (produto.contains("oracle")) return DIALETO_ORACLE;
    if (produto.contains("sql server")) return DIALETO_SQLSERVER;
    throw new SQLException("Banco n\u00e3o suportado: " + produto);
}

private static String mensagemDe(Throwable falha) {
    String mensagem = falha.getMessage();
    return mensagem == null || mensagem.trim().isEmpty() ? falha.getClass().getSimpleName() : mensagem;
}

private static String jsonErro(String mensagem) {
    return "{\"sucesso\":false,\"erro\":" + jsonTexto(mensagem) + "}";
}

private static String jsonTexto(String texto) {
    if (texto == null) return "null";
    StringBuilder saida = new StringBuilder("\"");
    for (char c : texto.toCharArray()) {
        if (c == '"' || c == '\\') saida.append('\\').append(c);
        else if (c < 0x20 || c == '<' || c == '>' || c == '&' || c == 0x2028 || c == 0x2029) saida.append(String.format("\\u%04x", (int) c));
        else saida.append(c);
    }
    return saida.append('"').toString();
}

private static String jsonListaDeTextos(List<String> textos) {
    StringBuilder saida = new StringBuilder("[");
    for (String texto : textos) saida.append(saida.length() > 1 ? "," : "").append(jsonTexto(texto));
    return saida.append(']').toString();
}

private static String jsonDaSessao(BigDecimal codUsu, String nome, String dialeto, boolean podeExecutar) {
    return "{\"sucesso\":true,\"codUsu\":" + codUsu.toPlainString() + ",\"nome\":" + jsonTexto(nome)
            + ",\"dialeto\":" + jsonTexto(dialeto) + ",\"podeExecutar\":" + podeExecutar + "}";
}

// ---------------------------------------------------------------- dicionario (TDDTAB, TDDCAM, TDDOPC)

private static final int LIMITE_DO_DICIONARIO = 200;
private static final int LIMITE_DE_LINHAS_DAS_COLUNAS = 20000;
private static final int PRAZO_DO_DICIONARIO_EM_SEGUNDOS = 10;
// Mesmo SQL nos dois dialetos: LIKE com ESCAPE e LEFT JOIN sao ANSI; o limite vem do setMaxRows, sem ROWNUM nem TOP.
private static final String SQL_TABELAS = "SELECT NOMETAB, DESCRTAB FROM TDDTAB WHERE NOMETAB LIKE ? ESCAPE '\\' ORDER BY NOMETAB";
private static final String SQL_COLUNAS = "SELECT C.NUCAMPO, C.NOMECAMPO, C.DESCRCAMPO, C.TIPCAMPO, O.VALOR, O.OPCAO"
        + " FROM TDDCAM C LEFT JOIN TDDOPC O ON O.NUCAMPO = C.NUCAMPO"
        + " WHERE C.NOMETAB = ? AND C.NOMECAMPO LIKE ? ESCAPE '\\' ORDER BY C.NOMECAMPO, C.NUCAMPO, O.VALOR";

private static String jsonDasTabelas(Connection conexao, String prefixo) throws SQLException {
    StringBuilder tabelas = new StringBuilder();
    int quantidade = 0;
    try (PreparedStatement comando = conexao.prepareStatement(SQL_TABELAS)) {
        comando.setQueryTimeout(PRAZO_DO_DICIONARIO_EM_SEGUNDOS);
        comando.setMaxRows(LIMITE_DO_DICIONARIO + 1);
        comando.setString(1, padraoDoPrefixo(prefixo));
        try (ResultSet linhas = comando.executeQuery()) {
            boolean truncado = false;
            while (linhas.next()) {
                if (quantidade == LIMITE_DO_DICIONARIO) {
                    truncado = true;
                    break;
                }
                tabelas.append(quantidade++ > 0 ? "," : "").append("{\"nome\":").append(jsonTexto(linhas.getString(1)))
                        .append(",\"descricao\":").append(jsonTexto(linhas.getString(2))).append('}');
            }
            return "{\"sucesso\":true,\"tabelas\":[" + tabelas + "],\"truncado\":" + truncado + "}";
        }
    }
}

/** Tabelas com mais de 200 campos (a TGFCAB tem mais) se navegam pelo prefixo do nome do campo. */
private static String jsonDasColunas(Connection conexao, String tabela, String prefixo) throws SQLException {
    Map<String, StringBuilder> colunas = new LinkedHashMap<String, StringBuilder>();
    boolean truncado = false;
    try (PreparedStatement comando = conexao.prepareStatement(SQL_COLUNAS)) {
        comando.setQueryTimeout(PRAZO_DO_DICIONARIO_EM_SEGUNDOS);
        comando.setMaxRows(LIMITE_DE_LINHAS_DAS_COLUNAS);
        comando.setString(1, tabela.trim().toUpperCase(Locale.ROOT));
        comando.setString(2, padraoDoPrefixo(prefixo));
        try (ResultSet linhas = comando.executeQuery()) {
            while (linhas.next()) {
                String nuCampo = linhas.getString(1);
                StringBuilder coluna = colunas.get(nuCampo);
                if (coluna == null && colunas.size() == LIMITE_DO_DICIONARIO) {
                    truncado = true;
                    break;
                }
                if (coluna == null) colunas.put(nuCampo, coluna = novaColuna(linhas));
                if (linhas.getString(5) != null) adicionarOpcao(coluna, linhas.getString(5), linhas.getString(6));
            }
        }
    }
    StringBuilder json = new StringBuilder("{\"sucesso\":true,\"colunas\":[");
    int indice = 0;
    for (StringBuilder coluna : colunas.values()) json.append(indice++ > 0 ? "," : "").append(coluna).append("]}");
    return json.append("],\"truncado\":").append(truncado).append('}').toString();
}

/** Prefixo em maiusculas para LIKE, com os curingas do proprio texto escapados. */
private static String padraoDoPrefixo(String prefixo) {
    return (prefixo == null ? "" : prefixo.trim().toUpperCase(Locale.ROOT)).replaceAll("([\\\\%_])", "\\\\$1") + "%";
}

/** Coluna ainda aberta no array de opcoes: jsonDasColunas fecha com "]}". */
private static StringBuilder novaColuna(ResultSet linha) throws SQLException {
    return new StringBuilder("{\"nome\":").append(jsonTexto(linha.getString(2)))
            .append(",\"descricao\":").append(jsonTexto(linha.getString(3)))
            .append(",\"tipo\":").append(jsonTexto(linha.getString(4)))
            .append(",\"opcoes\":[");
}

private static void adicionarOpcao(StringBuilder coluna, String valor, String rotulo) {
    if (coluna.charAt(coluna.length() - 1) != '[') coluna.append(',');
    coluna.append("{\"valor\":").append(jsonTexto(valor)).append(",\"rotulo\":").append(jsonTexto(rotulo)).append('}');
}

// ---------------------------------------------------------------- metadados-query

private static final int PRAZO_DOS_METADADOS_EM_SEGUNDOS = 10;
// Acima disso o defaultValueExpression nao e tratado como literal: o usuario digita o valor.
private static final int TAMANHO_MAXIMO_DO_PADRAO = 4000;
private static final int TAMANHO_MAXIMO_DO_ERRO_DO_BANCO = 300;
private static final String PREFIXO_DE_ERRO_ORACLE = "ORA-";
private static final Pattern PARAMETRO_DA_QUERY = Pattern.compile("\\$(P!|P|X)\\{([^}]*)\\}");
private static final Pattern PALAVRA = Pattern.compile("[A-Za-z_][A-Za-z0-9_$#]*");
private static final Pattern PRIMEIRA_PALAVRA = Pattern.compile("^[\\s(]*([A-Za-z_]+)");
private static final Set<String> PALAVRAS_RECUSADAS = new HashSet<String>(Arrays.asList(
        "INTO", "UPDATE", "OPENROWSET", "OPENQUERY", "OPENDATASOURCE", "INSERT", "DELETE", "MERGE", "DROP", "ALTER",
        "CREATE", "TRUNCATE", "GRANT", "REVOKE", "EXEC", "EXECUTE", "BEGIN", "DECLARE", "CALL",
        "SHUTDOWN", "KILL", "WAITFOR", "DBCC", "BACKUP", "RESTORE", "RECONFIGURE", "DENY", "LOCK", "COMMIT", "ROLLBACK",
        "SAVEPOINT"));
// O SQL Server aceita varios comandos no mesmo lote sem ";": tudo o que nao e consulta fica fora.
private static final Set<String> PALAVRAS_RECUSADAS_NO_SQLSERVER = new HashSet<String>(Arrays.asList(
        "SET", "USE", "SETUSER", "IF", "WHILE", "GOTO", "WRITETEXT", "UPDATETEXT", "READTEXT", "BULK", "OPEN", "FETCH",
        "CLOSE", "DEALLOCATE", "RAISERROR", "THROW", "PRINT", "RETURN", "REVERT", "CHECKPOINT"));
private static final List<String> PREFIXOS_RECUSADOS = Arrays.asList("DBMS_", "UTL_");
/*
 * O getMetaData do mssql-jdbc (conforme versao e useFmtOnly) e do jTDS manda "SET FMTONLY ON <sql> SET FMTONLY OFF"
 * como lote, e o FMTONLY nao impede todo comando. Ate uma sonda com SQL Server real provar que o describe nao
 * executa (roteiro interno de validacao do SQL Server), a acao fica desligada nesse dialeto.
 */
private static final String METADADOS_DESLIGADOS_NO_SQLSERVER = "No SQL Server a leitura dos campos pela query est\u00e1"
        + " desligada at\u00e9 ser validada nesse banco. Crie os campos \u00e0 m\u00e3o.";

/** SQL depois da troca dos parametros do JasperReports, e os $P!{} que ainda precisam de valor. */
private static final class ConsultaPreparada {
    final String sql;
    final List<String> precisaDeValor;

    ConsultaPreparada(String sql, List<String> precisaDeValor) {
        this.sql = sql;
        this.precisaDeValor = precisaDeValor;
    }
}

/*
 * metadados-query inteira, com a conexao ja aberta: dialeto, parametros, somente SELECT e describe. Erro de SQL do
 * Oracle volta com o codigo ORA e a primeira linha da mensagem: o describe nao executa, entao a mensagem so fala da
 * propria query (identificador, sintaxe), nunca de dado.
 */
private static String jsonDaConsulta(Connection conexao, String texto, Map<String, String> padroes, Map<String, String> valores)
        throws SQLException {
    String dialeto = dialetoDa(conexao);
    if (DIALETO_SQLSERVER.equals(dialeto)) return jsonErro(METADADOS_DESLIGADOS_NO_SQLSERVER);
    ConsultaPreparada consulta = prepararConsulta(texto, padroes, valores);
    if (!consulta.precisaDeValor.isEmpty()) return "{\"sucesso\":true,\"precisaDeValor\":" + jsonListaDeTextos(consulta.precisaDeValor) + "}";
    String recusa = motivoDeRecusa(consulta.sql, dialeto);
    if (recusa != null) return jsonErro(recusa);
    try {
        return jsonDosMetadados(conexao, semPontoEVirgulaFinal(consulta.sql));
    } catch (SQLException falha) {
        // So o erro ORA da propria query volta ao cliente; erro de rede ou de driver vira erroInterno com codigo.
        if (!mensagemDe(falha).startsWith(PREFIXO_DE_ERRO_ORACLE)) throw falha;
        return jsonErro("O banco recusou a query: " + primeiraLinha(mensagemDe(falha)));
    }
}

private static String primeiraLinha(String mensagem) {
    String linha = mensagem.trim().split("[\\r\\n]", 2)[0];
    return linha.length() > TAMANHO_MAXIMO_DO_ERRO_DO_BANCO ? linha.substring(0, TAMANHO_MAXIMO_DO_ERRO_DO_BANCO) : linha;
}

/*
 * Troca textual, como o JasperReports faz antes de mandar a query ao banco (vale tambem dentro de aspas):
 * $P{X} vira "?", que o prepare aceita sem valor; $X{...} vira "1=1"; $P!{X} recebe o valor digitado ou, sem ele, o
 * defaultValueExpression do parametro quando e um literal String simples.
 */
private static ConsultaPreparada prepararConsulta(String texto, Map<String, String> padroes, Map<String, String> valores) {
    StringBuffer sql = new StringBuffer();
    List<String> precisaDeValor = new ArrayList<String>();
    Matcher parametro = PARAMETRO_DA_QUERY.matcher(texto);
    while (parametro.find()) {
        String nome = parametro.group(2).trim();
        String troca = "P".equals(parametro.group(1)) ? "?" : "X".equals(parametro.group(1)) ? "1=1" : textoDoParametro(nome, padroes, valores);
        if (troca == null && !precisaDeValor.contains(nome)) precisaDeValor.add(nome);
        parametro.appendReplacement(sql, Matcher.quoteReplacement(troca == null ? "" : troca));
    }
    parametro.appendTail(sql);
    return new ConsultaPreparada(sql.toString(), precisaDeValor);
}

private static String textoDoParametro(String nome, Map<String, String> padroes, Map<String, String> valores) {
    if (valores.containsKey(nome)) return valores.get(nome);
    String padrao = padroes.get(nome);
    return padrao == null || padrao.length() > TAMANHO_MAXIMO_DO_PADRAO ? null : literalJavaSimples(padrao.trim());
}

/*
 * Conteudo de um literal String Java ("...", com \" \' \\ \n \t \r), ou null se a expressao for outra coisa. Leitura
 * caractere a caractere: regex com alternancia repetida estoura a pilha em texto longo.
 */
private static String literalJavaSimples(String expressao) {
    int ultimo = expressao.length() - 1;
    if (ultimo < 1 || expressao.charAt(0) != '"' || expressao.charAt(ultimo) != '"') return null;
    StringBuilder texto = new StringBuilder();
    for (int i = 1; i < ultimo; i++) {
        char c = expressao.charAt(i);
        if (c == '"') return null;
        if (c != '\\') {
            texto.append(c);
            continue;
        }
        if (++i >= ultimo) return null;
        int escape = "\"'\\ntr".indexOf(expressao.charAt(i));
        if (escape < 0) return null;
        texto.append("\"'\\\n\t\r".charAt(escape));
    }
    return texto.toString();
}

/*
 * Somente SELECT (DESENHO 1.6), conferido fora de strings, comentarios e identificadores entre aspas ou colchetes.
 * O setReadOnly e ignorado pelo mssql-jdbc e nao e garantia no Oracle: esta lista e a barreira real.
 */
private static String motivoDeRecusa(String sql, String dialeto) {
    String visivel;
    try {
        visivel = semStringsNemComentarios(sql, DIALETO_ORACLE.equals(dialeto));
    } catch (IllegalArgumentException malFormado) {
        return malFormado.getMessage();
    }
    if (semPontoEVirgulaFinal(visivel).indexOf(';') >= 0) return "Somente um comando: h\u00e1 \";\" no meio da query.";
    Matcher primeira = PRIMEIRA_PALAVRA.matcher(visivel);
    String inicio = primeira.find() ? primeira.group(1).toUpperCase(Locale.ROOT) : "";
    if (!"SELECT".equals(inicio) && !"WITH".equals(inicio)) return "Somente consultas: a query precisa come\u00e7ar com SELECT ou WITH.";
    Matcher palavra = PALAVRA.matcher(visivel);
    while (palavra.find()) {
        String encontrada = palavra.group().toUpperCase(Locale.ROOT);
        if (palavraRecusada(encontrada, dialeto)) return "Somente consultas: \"" + encontrada + "\" n\u00e3o \u00e9 aceito na query.";
    }
    return null;
}

private static boolean palavraRecusada(String palavra, String dialeto) {
    if (PALAVRAS_RECUSADAS.contains(palavra)) return true;
    if (!DIALETO_ORACLE.equals(dialeto) && PALAVRAS_RECUSADAS_NO_SQLSERVER.contains(palavra)) return true;
    for (String prefixo : PREFIXOS_RECUSADOS) if (palavra.startsWith(prefixo)) return true;
    return false;
}

/** Remove um ";" final (com espacos depois), que o Oracle recusa no prepare. */
private static String semPontoEVirgulaFinal(String sql) {
    return sql.replaceFirst(";\\s*$", "");
}

/*
 * Mesmo tamanho do original, com o conteudo de strings ('...', N'...' e, so no Oracle, q'[...]'), comentarios (-- e
 * /* * /) e identificadores ("..." e [...]) trocado por espacos. Comentario aninhado do SQL Server so aumenta o que e
 * comentario para o banco, entao a leitura sem aninhamento nunca esconde codigo dele.
 */
private static String semStringsNemComentarios(String sql, boolean oracle) {
    StringBuilder visivel = new StringBuilder(sql);
    int posicao = 0;
    while (posicao < sql.length()) {
        int fim = fimDoTrechoOculto(sql, posicao, oracle);
        if (fim < 0) {
            posicao++;
            continue;
        }
        for (int i = posicao; i < fim; i++) visivel.setCharAt(i, ' ');
        posicao = fim;
    }
    return visivel.toString();
}

/** Fim (exclusivo) do trecho oculto que comeca em posicao, ou -1 se nao comeca um ali. */
private static int fimDoTrechoOculto(String sql, int posicao, boolean oracle) {
    if (sql.startsWith("--", posicao)) return fimDaLinha(sql, posicao);
    if (sql.startsWith("/*", posicao)) return depoisDe(sql, "*/", posicao + 2, "Coment\u00e1rio /* sem fechamento.");
    if (oracle && inicioDeQuote(sql, posicao)) return fimDoQuote(sql, posicao + 2);
    char c = sql.charAt(posicao);
    if (c == '\'') return fimDaString(sql, posicao + 1);
    if (c == '"') return depoisDe(sql, "\"", posicao + 1, "Identificador entre aspas sem fechamento.");
    if (c == '[') return depoisDe(sql, "]", posicao + 1, "Identificador entre colchetes sem fechamento.");
    return -1;
}

/** O comentario "--" acaba no primeiro \r ou \n: um CR sozinho tambem quebra a linha para o banco. */
private static int fimDaLinha(String sql, int desde) {
    for (int i = desde; i < sql.length(); i++) if (sql.charAt(i) == '\r' || sql.charAt(i) == '\n') return i;
    return sql.length();
}

private static int depoisDe(String sql, String terminador, int desde, String mensagemSemFim) {
    int fim = sql.indexOf(terminador, desde);
    if (fim < 0) throw new IllegalArgumentException(mensagemSemFim);
    return fim + terminador.length();
}

/** '' dentro da string e um apostrofo. */
private static int fimDaString(String sql, int desde) {
    for (int i = desde; i < sql.length(); i++) {
        if (sql.charAt(i) != '\'') continue;
        if (i + 1 < sql.length() && sql.charAt(i + 1) == '\'') {
            i++;
            continue;
        }
        return i + 1;
    }
    throw new IllegalArgumentException("String sem fechamento na query.");
}

/** q'X...X' (ou nq') do Oracle, com q no inicio de uma palavra. */
private static boolean inicioDeQuote(String sql, int posicao) {
    if (posicao + 2 >= sql.length() || Character.toLowerCase(sql.charAt(posicao)) != 'q' || sql.charAt(posicao + 1) != '\'') return false;
    int antes = posicao - 1;
    if (antes >= 0 && Character.toLowerCase(sql.charAt(antes)) == 'n') antes--;
    return antes < 0 || !(Character.isLetterOrDigit(sql.charAt(antes)) || sql.charAt(antes) == '_');
}

private static int fimDoQuote(String sql, int posicaoDoDelimitador) {
    char abre = sql.charAt(posicaoDoDelimitador);
    int par = "[{(<".indexOf(abre);
    char fecha = par >= 0 ? "]})>".charAt(par) : abre;
    return depoisDe(sql, fecha + "'", posicaoDoDelimitador + 1, "String q'...' sem fechamento.");
}

/*
 * Colunas e classes Java sem executar: so PreparedStatement.getMetaData() (o ojdbc faz o describe). Conexao em
 * readOnly, sem autocommit, com prazo e rollback no fim; o estado da conexao volta ao do pool.
 */
private static String jsonDosMetadados(Connection conexao, String sql) throws SQLException {
    boolean autoCommitOriginal = conexao.getAutoCommit();
    boolean somenteLeituraOriginal = conexao.isReadOnly();
    conexao.setAutoCommit(false);
    try {
        conexao.setReadOnly(true);
        try (PreparedStatement comando = conexao.prepareStatement(sql)) {
            comando.setQueryTimeout(PRAZO_DOS_METADADOS_EM_SEGUNDOS);
            ResultSetMetaData metadados = comando.getMetaData();
            if (metadados == null) return jsonErro("O banco n\u00e3o informou os campos desta query sem execut\u00e1-la. Crie os campos \u00e0 m\u00e3o.");
            return jsonDosCampos(metadados);
        }
    } finally {
        restaurarConexao(conexao, autoCommitOriginal, somenteLeituraOriginal);
    }
}

private static String jsonDosCampos(ResultSetMetaData metadados) throws SQLException {
    StringBuilder campos = new StringBuilder();
    for (int coluna = 1; coluna <= metadados.getColumnCount(); coluna++) {
        campos.append(coluna > 1 ? "," : "").append("{\"nome\":").append(jsonTexto(metadados.getColumnLabel(coluna)))
                .append(",\"classe\":").append(jsonTexto(metadados.getColumnClassName(coluna)))
                .append(",\"tipo\":").append(jsonTexto(metadados.getColumnTypeName(coluna))).append('}');
    }
    return "{\"sucesso\":true,\"campos\":[" + campos + "]}";
}

/** Cada passo em separado: uma falha no rollback nao pode deixar a conexao do pool em readOnly. */
private static void restaurarConexao(Connection conexao, boolean autoCommit, boolean somenteLeitura) {
    try {
        conexao.rollback();
    } catch (SQLException falha) {
        LOG_DE_AUDITORIA.log(Level.WARNING, "iReportWeb: rollback dos metadados falhou", falha);
    }
    try {
        conexao.setReadOnly(somenteLeitura);
    } catch (SQLException falha) {
        LOG_DE_AUDITORIA.log(Level.WARNING, "iReportWeb: readOnly da conexao nao restaurado", falha);
    }
    try {
        conexao.setAutoCommit(autoCommit);
    } catch (SQLException falha) {
        LOG_DE_AUDITORIA.log(Level.WARNING, "iReportWeb: autoCommit da conexao nao restaurado", falha);
    }
}

// ---------------------------------------------------------------- validar-carga (anti-XXE/SSRF)

private static final String NOME_DA_RAIZ = "jasperReport";
private static final List<String> PUBLIC_IDS_ACEITOS = Arrays.asList(
        "-//JasperReports//DTD Report Design//EN", "//JasperReports//DTD Report Design//EN", "-//JasperReports//DTD JasperReport//EN");
private static final String SYSTEM_ID_ACEITO = "http://jasperreports.sourceforge.net/dtds/jasperreport.dtd";
private static final Pattern DOCTYPE_PUBLICO = Pattern.compile(
        "<!DOCTYPE\\s+([^\\s>\\[]+)\\s+PUBLIC\\s+(?:\"([^\"]*)\"|'([^']*)')\\s+(?:\"([^\"]*)\"|'([^']*)')\\s*>");
private static final String BOM_UTF8_EM_LATIN1 = "\u00ef\u00bb\u00bf";
private static final int TAMANHO_MAXIMO_DA_DECLARACAO = 200;
private static final Pattern CODIFICACAO_DECLARADA = Pattern.compile("\\sencoding\\s*=\\s*[\"']([^\"']*)[\"']");
private static final Set<String> CODIFICACOES_ACEITAS = new HashSet<String>(Arrays.asList(
        "utf-8", "utf8", "us-ascii", "ascii", "iso-8859-1", "iso8859-1", "iso_8859-1", "latin1"));
private static final String CODIFICACAO_NAO_ACEITA = "Codifica\u00e7\u00e3o n\u00e3o aceita: o arquivo deve estar em UTF-8,"
        + " US-ASCII ou ISO-8859-1 e come\u00e7ar com \"<\".";
private static final Pattern DECLARACAO_DE_ENTIDADE = Pattern.compile("<!ENTITY", Pattern.CASE_INSENSITIVE);

/** Validacao do proprio carregador do ERP (JRXmlLoader, XSD ou DTD conforme o cabecalho), sem compilar. */
private static String jsonDaValidacao(byte[] jrxml) {
    String recusa = motivoDeRecusaDoXml(jrxml);
    if (recusa != null) return jsonDeCargaInvalida(null, null, recusa);
    try {
        carregarDesenho(jrxml);
        return "{\"sucesso\":true,\"valido\":true}";
    } catch (JRException | RuntimeException | SAXException | IOException falha) {
        SAXParseException local = causaComLocal(falha);
        if (local != null) return jsonDeCargaInvalida(local.getLineNumber(), local.getColumnNumber(), mensagemDe(local));
        return jsonDeCargaInvalida(null, null, mensagemSemDetalhe(falha));
    }
}

/*
 * Falha sem local no XML (JRException, RuntimeException): a mensagem pode trazer detalhe do servidor, entao vai so
 * ao log. A recusa de referencia externa e do proprio JSP e continua visivel.
 */
private static String mensagemSemDetalhe(Throwable falha) {
    for (Throwable causa = falha; causa != null; causa = causa.getCause()) {
        if (causa instanceof RecusaDeEntidadeExterna) return causa.getMessage();
    }
    return "O JasperReports n\u00e3o carregou o arquivo (c\u00f3digo " + registrarFalha("na validar-carga", falha)
            + "). O detalhe est\u00e1 no server.log.";
}

private static String jsonDeCargaInvalida(Integer linha, Integer coluna, String mensagem) {
    return "{\"sucesso\":true,\"valido\":false,\"erros\":[{\"linha\":" + linha + ",\"coluna\":" + coluna
            + ",\"mensagem\":" + jsonTexto(mensagem) + "}]}";
}

/*
 * Repete no servidor a lista branca do cliente (DESENHO 1.4), sem confiar no front. Os bytes sao lidos como
 * ISO-8859-1 so para achar o prologo, que e ASCII em UTF-8 e em Latin-1; codificacao de 2 bytes (UTF-16, com 0x00)
 * e recusada, porque esconderia o DOCTYPE desta leitura.
 */
private static String motivoDeRecusaDoXml(byte[] jrxml) {
    String texto = new String(jrxml, StandardCharsets.ISO_8859_1);
    if (!codificacaoAceita(jrxml, texto)) return CODIFICACAO_NAO_ACEITA;
    if (DECLARACAO_DE_ENTIDADE.matcher(texto).find()) return "Declara\u00e7\u00e3o de entidade (<!ENTITY) n\u00e3o \u00e9 aceita.";
    int inicio = posicaoDoDoctype(texto);
    if (inicio < 0) return null;
    Matcher doctype = DOCTYPE_PUBLICO.matcher(texto).region(inicio, texto.length());
    boolean aceito = doctype.lookingAt() && NOME_DA_RAIZ.equals(doctype.group(1))
            && PUBLIC_IDS_ACEITOS.contains(primeiroNaoNulo(doctype.group(2), doctype.group(3)))
            && SYSTEM_ID_ACEITO.equals(primeiroNaoNulo(doctype.group(4), doctype.group(5)));
    return aceito ? null : "DOCTYPE n\u00e3o aceito. S\u00f3 vale o da DTD do JasperReports (PUBLIC \""
            + PUBLIC_IDS_ACEITOS.get(0) + "\" \"" + SYSTEM_ID_ACEITO + "\"), sem subconjunto interno.";
}

/*
 * So codificacoes em que o prologo e ASCII byte a byte, para a leitura acima valer: sem 0x00 (UTF-16/32), primeiro
 * byte depois do BOM igual a "<" (EBCDIC comeca com 0x4C) e encoding declarado na lista (ISO-2022-JP esconderia
 * "<!ENTITY" atras de ESC ( B).
 */
private static boolean codificacaoAceita(byte[] jrxml, String texto) {
    for (byte b : jrxml) if (b == 0) return false;
    int inicio = texto.startsWith(BOM_UTF8_EM_LATIN1) ? BOM_UTF8_EM_LATIN1.length() : 0;
    if (!texto.startsWith("<", inicio)) return false;
    if (!texto.startsWith("<?xml", inicio)) return true;
    int fim = texto.indexOf("?>", inicio);
    if (fim < 0 || fim - inicio > TAMANHO_MAXIMO_DA_DECLARACAO) return false;
    Matcher codificacao = CODIFICACAO_DECLARADA.matcher(texto.substring(inicio, fim));
    return !codificacao.find() || CODIFICACOES_ACEITAS.contains(codificacao.group(1).toLowerCase(Locale.ROOT));
}

private static String primeiroNaoNulo(String primeiro, String segundo) {
    return primeiro != null ? primeiro : segundo;
}

/** Percorre o prologo (BOM, declaracao, instrucoes, comentarios) ate o DOCTYPE; -1 se chegar a raiz sem ele. */
private static int posicaoDoDoctype(String texto) {
    int posicao = texto.startsWith(BOM_UTF8_EM_LATIN1) ? BOM_UTF8_EM_LATIN1.length() : 0;
    while (true) {
        while (posicao < texto.length() && Character.isWhitespace(texto.charAt(posicao))) posicao++;
        if (texto.startsWith("<?", posicao)) posicao = depoisDoTerminador(texto, "?>", posicao + 2);
        else if (texto.startsWith("<!--", posicao)) posicao = depoisDoTerminador(texto, "-->", posicao + 4);
        else return texto.startsWith("<!DOCTYPE", posicao) ? posicao : -1;
    }
}

private static int depoisDoTerminador(String texto, String terminador, int desde) {
    int fim = texto.indexOf(terminador, desde);
    return fim < 0 ? texto.length() : fim + terminador.length();
}

/*
 * Mesmo carregador do JRXmlLoader.load, com o resolvedor de entidades trocado: o do JasperReports devolve
 * new InputSource(systemId) para endereco desconhecido, e o parser buscaria esse endereco (XXE/SSRF). Aqui so passam
 * a DTD e os XSD do proprio jar.
 */
private static JasperDesign carregarDesenho(byte[] jrxml) throws JRException, SAXException, IOException {
    FabricaDeParser fabrica = new FabricaDeParser();
    DigesterSemRede digester = new DigesterSemRede(fabrica.createParser(), fabrica.esquemasInternos());
    for (Object item : ComponentsEnvironment.getComponentBundles()) {
        ComponentsXmlParser parser = ((ComponentsBundle) item).getXmlParser();
        if (parser.getInternalSchemaResource() != null) digester.addInternalEntityResource(parser.getPublicSchemaLocation(), parser.getInternalSchemaResource());
    }
    try {
        JRXmlDigesterFactory.configureDigester(digester);
    } catch (ParserConfigurationException falha) {
        throw new JRException(falha);
    }
    return new JRXmlLoader(digester).loadXML(new InputSource(new ByteArrayInputStream(jrxml)));
}

/*
 * Expoe os XSD internos (URLs do proprio jar) que o parser carrega como schemaSource e liga o processamento seguro
 * (limite de expansao de entidades do Xerces): segunda barreira contra "billion laughs" se a lista branca falhar.
 */
private static final class FabricaDeParser extends JRReportSaxParserFactory {
    @Override
    protected SAXParserFactory createSAXParserFactory() throws ParserConfigurationException, SAXException {
        SAXParserFactory fabrica = super.createSAXParserFactory();
        fabrica.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
        return fabrica;
    }

    Set<String> esquemasInternos() {
        Set<String> esquemas = new HashSet<String>();
        for (Object esquema : getSchemaLocations()) esquemas.add(String.valueOf(esquema));
        return esquemas;
    }
}

private static final class DigesterSemRede extends JRXmlDigester {
    private final Set<String> esquemasInternos;

    DigesterSemRede(SAXParser parser, Set<String> esquemasInternos) {
        super(parser);
        this.esquemasInternos = esquemasInternos;
    }

    @Override
    public InputSource resolveEntity(String publicId, String systemId) {
        if (systemId != null && esquemasInternos.contains(systemId)) return super.resolveEntity(publicId, systemId);
        InputSource interna = super.resolveEntity(publicId, systemId);
        if (interna != null && interna.getByteStream() != null) return interna;
        throw new RecusaDeEntidadeExterna(systemId);
    }
}

/*
 * Runtime para atravessar a assinatura de resolveEntity do JRXmlDigester (sem throws); o parser a propaga e o
 * carregamento falha antes de qualquer acesso a rede ou a arquivo.
 */
private static final class RecusaDeEntidadeExterna extends RuntimeException {
    RecusaDeEntidadeExterna(String systemId) {
        super("Refer\u00eancia externa recusada: " + systemId);
    }
}

private static SAXParseException causaComLocal(Throwable falha) {
    for (Throwable causa = falha; causa != null; causa = causa.getCause()) {
        if (causa instanceof SAXParseException) return (SAXParseException) causa;
        if (causa instanceof SAXException && ((SAXException) causa).getException() instanceof SAXParseException) {
            return (SAXParseException) ((SAXException) causa).getException();
        }
    }
    return null;
}

// ---------------------------------------------------------------- compilar e preview (card 15, DESENHO 1.6)

/*
 * Interruptor de emergencia: com a propriedade de sistema ireportweb.execucao=desligada, compilar e preview respondem
 * 503 e a sessao informa podeExecutar=false. O jboss-cli (/system-property=ireportweb.execucao:add(value=desligada))
 * aplica na hora, sem reiniciar o WildFly. O corte normal continua sendo a permissao de Relatorios Formatados.
 */
private static final String PROPRIEDADE_DO_INTERRUPTOR = "ireportweb.execucao";
private static final String INTERRUPTOR_DESLIGADO = "desligada";
private static final String EXECUCAO_DESLIGADA = "Compilar e preview est\u00e3o desligados neste servidor (propriedade de sistema "
        + PROPRIEDADE_DO_INTERRUPTOR + "=" + INTERRUPTOR_DESLIGADO + ").";
private static final String SEM_PERMISSAO_PARA_EXECUTAR = "Compilar e preview exigem permiss\u00e3o de inclus\u00e3o ou altera\u00e7\u00e3o"
        + " em Relat\u00f3rios Formatados (ou ser o SUP).";
private static final int MAXIMO_DE_EXECUCOES_SIMULTANEAS = 2;
private static final long PRAZO_DA_EXECUCAO_MS = 30000;
private static final long PRAZO_DO_CANCELAMENTO_MS = 10000;
private static final long NANOS_POR_MILISSEGUNDO = 1000000L;
private static final int LIMITE_DE_LINHAS = 500;
private static final int LIMITE_DE_PAGINAS = 50;
private static final int LIMITE_DE_ARQUIVOS = 30;
private static final int PAGINAS_DO_VIRTUALIZADOR_EM_MEMORIA = 10;
private static final int TAMANHO_DO_BLOCO_DE_TROCA = 4096;
private static final int CRESCIMENTO_DO_ARQUIVO_DE_TROCA = 100;
private static final int TAMANHO_MAXIMO_DA_MENSAGEM_DE_COMPILACAO = 2000;
private static final String DESFECHO_CONCLUIDO = "concluido";
private static final String DESFECHO_CANCELADO = "cancelado";
private static final String DESFECHO_PARADO = "parado-por-Thread.stop";
private static final String DESFECHO_PRESO = "preso-depois-do-Thread.stop";
private static final String PARAMETRO_SUBREPORT_DIR = "SUBREPORT_DIR";
private static final String PARAMETRO_PDIR_MODELO = "PDIR_MODELO";
// Como o ERP (Sankhya 4.36): PDIR_MODELO so existe com a propriedade de sistema dir.modelos.
private static final String PROPRIEDADE_DIR_MODELOS = "dir.modelos";
private static final Locale LOCALE_DO_PREVIEW = new Locale("pt", "BR");
private static final String EXTENSAO_DO_COMPILADO = ".jasper";
private static final Pattern NOME_DE_ARQUIVO_ENVIADO = Pattern.compile("[\\p{L}\\p{N}_][\\p{L}\\p{N}_ .\\-]{0,99}");
private static final Pattern NOME_DO_PRINCIPAL = Pattern.compile("[\\p{L}\\p{N}_(][\\p{L}\\p{N}_ .\\-(),]{0,99}");
private static final Pattern DISPOSITIVO_DO_WINDOWS = Pattern.compile("^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\\.|$)", Pattern.CASE_INSENSITIVE);
private static final Pattern TAMANHO_DE_ARQUIVO = Pattern.compile("[0-9]{1,9}");
private static final String CORPO_MAL_FORMADO = "Corpo mal formado: esperado <nome>\\n<tamanho>\\n<bytes> por arquivo.";
private static final String INICIO_DO_ERRO_DE_COMPILACAO = "Errors were encountered when compiling report expressions class file:";
// Do JRGroovyCompiler, sobre o proprio relatorio (closure numa expressao): vai ao cliente como esta.
private static final String CLOSURE_DO_GROOVY = "Too many groovy classes were generated.";
// JDT: "N. mensagem", a linha gerada e o marcador <---> sob o trecho com erro.
private static final Pattern PROBLEMA_DO_JDT = Pattern.compile("(?m)^\\d+\\. (.*)\\R(.*)\\R( *)<-*>");
// Groovy: "unidade: linha: mensagem @ line N, column M."
private static final Pattern PROBLEMA_DO_GROOVY = Pattern.compile("(\\S+): \\d+: (.*?) @ line (\\d+), column (\\d+)\\.");
private static final Pattern MARCA_DA_EXPRESSAO = Pattern.compile("\\$JR_EXPR_ID=(\\d+)\\$|\\bid == (\\d+)\\b");
private static final int LINHAS_ATE_O_ID_DA_EXPRESSAO = 5;
private static final String SUBRELATORIO_AUSENTE = "Could not load object from location";
private static final String IMAGEM_AUSENTE = "Byte data not found at";
/*
 * Classe anonima ou interna numa expressao: o JDT a compila, mas o JR 4.0.0 so carrega a classe do avaliador e o fill
 * falha com NoClassDefFoundError. O ERP tem a mesma limitacao (Sankhya local, card 15). O JDT devolve as classes da
 * unidade em ordem variavel: com a interna por ultimo, o avaliador recebe os bytes dela e a carga falha com
 * "(wrong name: <avaliador>$N)"; com o avaliador por ultimo, ele carrega e a avaliacao falha com "<avaliador>$N",
 * dentro de uma JRExpressionEvalException.
 */
private static final Pattern CLASSE_INTERNA = Pattern.compile("\\$\\d+\\)?$");
private static final String CLASSE_INTERNA_NAO_SUPORTADA = "Classe an\u00f4nima ou interna em express\u00e3o n\u00e3o funciona no"
        + " JasperReports 4.0.0 do servidor (o avaliador \u00e9 carregado sem ela). Troque por um m\u00e9todo est\u00e1tico ou por c\u00f3digo direto.";
private static final String SEM_PAGINAS = "O relat\u00f3rio n\u00e3o gerou p\u00e1ginas (a query n\u00e3o trouxe linhas e o whenNoDataType"
        + " n\u00e3o imprime nada).";
private static final String PASSOU_DO_LIMITE_DE_PAGINAS = "O preview passou de " + LIMITE_DE_PAGINAS
        + " p\u00e1ginas e foi interrompido. Filtre mais pelos par\u00e2metros.";
// CODUSU com compilar ou preview em andamento. A vaga sai so no finally da propria thread de execucao.
private static final Set<BigDecimal> EM_EXECUCAO = new HashSet<BigDecimal>();

private static boolean execucaoDesligada() {
    return INTERRUPTOR_DESLIGADO.equalsIgnoreCase(System.getProperty(PROPRIEDADE_DO_INTERRUPTOR));
}

/** JRXML enviado ao compilar ou preview: nome sem extensao (o do .jasper do subrelatorio) e bytes. */
private static final class ArquivoEnviado {
    final String nome;
    final byte[] bytes;

    ArquivoEnviado(String nome, byte[] bytes) {
        this.nome = nome;
        this.bytes = bytes;
    }
}

/** Desenho carregado com o nome do arquivo de onde veio. */
private static final class DesenhoCarregado {
    final String arquivo;
    final JasperDesign desenho;

    DesenhoCarregado(String arquivo, JasperDesign desenho) {
        this.arquivo = arquivo;
        this.desenho = desenho;
    }
}

/**
 * Erro devolvido ao cliente: linha e coluna no XML (carga) ou o texto da expressao (com linha e coluna nela, quando
 * se acham) ou o nome do campo/parametro/variavel, para a tela selecionar o no.
 */
private static final class ErroDoRelatorio {
    final String arquivo;
    final String mensagem;
    Integer linha;
    Integer coluna;
    String expressao;
    Integer linhaDaExpressao;
    Integer colunaDaExpressao;
    String nome;

    ErroDoRelatorio(String arquivo, String mensagem) {
        this.arquivo = arquivo;
        this.mensagem = mensagem;
    }

    String json() {
        return "{\"arquivo\":" + jsonTexto(arquivo) + ",\"linha\":" + linha + ",\"coluna\":" + coluna
                + ",\"expressao\":" + jsonTexto(expressao) + ",\"linhaDaExpressao\":" + linhaDaExpressao
                + ",\"colunaDaExpressao\":" + colunaDaExpressao + ",\"nome\":" + jsonTexto(nome)
                + ",\"mensagem\":" + jsonTexto(mensagem) + "}";
    }

    String chave() {
        return mensagem + "\n" + expressao + "\n" + colunaDaExpressao;
    }
}

/** O que roda na thread dedicada; cancelar() vem da thread da requisicao quando o prazo acaba. */
private abstract static class Trabalho {
    // Marcada pela thread da requisicao antes do Thread.stop: a thread dedicada, ao morrer, descarta a conexao em vez
    // de devolve-la ao pool (o stop pode chegar no meio de uma chamada do driver).
    volatile boolean paradoPorStop;

    abstract Resposta executar() throws Exception;

    void cancelar() {
    }
}

/** Thread dedicada (daemon) com o resultado do trabalho. A vaga do usuario sai no finally dela, e so ali. */
private static final class Execucao implements Runnable {
    final Thread thread;
    private final Trabalho trabalho;
    private final BigDecimal codUsu;
    volatile Resposta resposta;
    volatile Throwable falha;

    Execucao(BigDecimal codUsu, String acao, Trabalho trabalho) {
        this.codUsu = codUsu;
        this.trabalho = trabalho;
        this.thread = new Thread(this, "iReportWeb-" + acao + "-" + codUsu.toPlainString());
        this.thread.setDaemon(true);
    }

    public void run() {
        try {
            resposta = trabalho.executar();
        } catch (Throwable erro) {
            // Inclui o ThreadDeath do Thread.stop: a thread termina aqui e a falha vai para a resposta e o log.
            falha = erro;
        } finally {
            liberarVaga(codUsu);
        }
    }
}

private static Resposta executarRelatorio(String acao, HttpServletRequest pedido, BigDecimal codUsu)
        throws IOException, CorpoGrandeDemaisException, InterruptedException {
    byte[] corpo = lerCorpo(pedido);
    auditar(pedido, codUsu, acao, corpo);
    List<ArquivoEnviado> arquivos;
    try {
        arquivos = lerArquivos(corpo);
    } catch (IllegalArgumentException malFormado) {
        return erro(HttpServletResponse.SC_BAD_REQUEST, malFormado.getMessage());
    }
    Trabalho trabalho = "preview".equals(acao) ? new Preview(arquivos, parametrosComPrefixo(pedido, "param.")) : new Compilacao(arquivos);
    return executarComLimites(codUsu, acao, arquivos.get(0).nome, trabalho, PRAZO_DA_EXECUCAO_MS, PRAZO_DO_CANCELAMENTO_MS);
}

/*
 * Corpo de compilar e preview: um ou mais arquivos, cada um como "<nome>\n<tamanho em bytes>\n<bytes>"; o primeiro e o
 * principal. O nome vira <nome>.jasper na pasta temporaria: so letras, numeros, espaco, "_", "." e "-", sem "..".
 */
private static List<ArquivoEnviado> lerArquivos(byte[] corpo) {
    List<ArquivoEnviado> arquivos = new ArrayList<ArquivoEnviado>();
    Set<String> nomes = new HashSet<String>();
    int posicao = 0;
    while (posicao < corpo.length) {
        if (arquivos.size() == LIMITE_DE_ARQUIVOS) throw new IllegalArgumentException("No m\u00e1ximo " + LIMITE_DE_ARQUIVOS + " arquivos.");
        int fimDoNome = indiceDaQuebra(corpo, posicao);
        int inicio = indiceDaQuebra(corpo, fimDoNome + 1) + 1;
        String nome = new String(corpo, posicao, fimDoNome - posicao, StandardCharsets.UTF_8);
        String tamanho = new String(corpo, fimDoNome + 1, inicio - fimDoNome - 2, StandardCharsets.ISO_8859_1);
        if (!TAMANHO_DE_ARQUIVO.matcher(tamanho).matches()) throw new IllegalArgumentException(CORPO_MAL_FORMADO);
        if (!nomeAceito(nome, nomes, arquivos.isEmpty())) throw new IllegalArgumentException(nomeRecusado(nome));
        int fim = inicio + Integer.parseInt(tamanho);
        if (fim > corpo.length) throw new IllegalArgumentException(CORPO_MAL_FORMADO);
        arquivos.add(new ArquivoEnviado(nome, Arrays.copyOfRange(corpo, inicio, fim)));
        posicao = fim;
    }
    if (arquivos.isEmpty()) throw new IllegalArgumentException(CORPO_MAL_FORMADO);
    return arquivos;
}

private static int indiceDaQuebra(byte[] corpo, int desde) {
    for (int i = desde; i < corpo.length; i++) if (corpo[i] == '\n') return i;
    throw new IllegalArgumentException(CORPO_MAL_FORMADO);
}

/*
 * Sem repetir (sem diferenciar maiusculas, como o Windows). O principal nao vira arquivo (aceita tambem "(", ")" e ",",
 * comuns em nome de relatorio; o log o limpa); o subrelatorio vira <nome>.jasper: so o conjunto seguro, sem ".." e sem
 * nome de dispositivo do Windows (CON.jasper abriria o console).
 */
private static boolean nomeAceito(String nome, Set<String> nomes, boolean principal) {
    Pattern permitido = principal ? NOME_DO_PRINCIPAL : NOME_DE_ARQUIVO_ENVIADO;
    if (!permitido.matcher(nome).matches() || nome.contains("..")) return false;
    if (!principal && DISPOSITIVO_DO_WINDOWS.matcher(nome).find()) return false;
    return nomes.add(nome.toLowerCase(Locale.ROOT));
}

private static String nomeRecusado(String nome) {
    String visivel = nome.length() > TAMANHO_MAXIMO_NO_LOG ? nome.substring(0, TAMANHO_MAXIMO_NO_LOG) : nome;
    return "Nome de arquivo n\u00e3o aceito: \"" + visivel + "\". Use letras, n\u00fameros, espa\u00e7o, \"_\", \".\" ou \"-\""
            + " (no principal tamb\u00e9m \"(\", \")\" e \",\"), sem repetir nem usar nome de dispositivo do Windows.";
}

/*
 * Limites reais (DESENHO 1.6): uma vaga por usuario (409) e MAXIMO_DE_EXECUCOES_SIMULTANEAS no servidor (503); o
 * trabalho roda numa thread dedicada e a requisicao espera ate o prazo. Auditoria do fim com CODUSU, nome, duracao e
 * desfecho.
 */
private static Resposta executarComLimites(BigDecimal codUsu, String acao, String nome, Trabalho trabalho, long prazoMs,
        long prazoDoCancelamentoMs) throws InterruptedException {
    Resposta recusa = reservarVaga(codUsu);
    if (recusa != null) {
        auditarTermino(codUsu, acao, nome, 0, "recusado http=" + recusa.status);
        return recusa;
    }
    long inicio = System.nanoTime();
    Execucao execucao;
    try {
        execucao = new Execucao(codUsu, acao, trabalho);
        execucao.thread.start();
    } catch (RuntimeException | Error semThread) {
        // Sem thread nao ha finally que libere: a vaga sai aqui.
        liberarVaga(codUsu);
        auditarTermino(codUsu, acao, nome, 0, "falha ao iniciar a thread");
        return erroInterno(acao, codUsu, semThread);
    }
    String desfecho;
    try {
        desfecho = aguardar(execucao.thread, trabalho, prazoMs, prazoDoCancelamentoMs);
    } catch (InterruptedException interrompida) {
        auditarTermino(codUsu, acao, nome, (System.nanoTime() - inicio) / NANOS_POR_MILISSEGUNDO,
                "requisicao interrompida (trabalho cancelado; a vaga sai quando a thread terminar)");
        throw interrompida;
    }
    Resposta resposta = respostaDoDesfecho(desfecho, execucao, acao, codUsu, prazoMs);
    auditarTermino(codUsu, acao, nome, (System.nanoTime() - inicio) / NANOS_POR_MILISSEGUNDO,
            desfecho + (resposta.pdf != null ? " pdf paginas=" + resposta.paginas : " http=" + resposta.status));
    return resposta;
}

private static Resposta reservarVaga(BigDecimal codUsu) {
    synchronized (EM_EXECUCAO) {
        if (EM_EXECUCAO.contains(codUsu)) {
            return erro(HttpServletResponse.SC_CONFLICT, "Preview anterior ainda em execu\u00e7\u00e3o. Aguarde ele terminar.");
        }
        if (EM_EXECUCAO.size() >= MAXIMO_DE_EXECUCOES_SIMULTANEAS) {
            return erro(HttpServletResponse.SC_SERVICE_UNAVAILABLE, "Servidor ocupado com outro preview. Tente de novo em instantes.");
        }
        EM_EXECUCAO.add(codUsu);
        return null;
    }
}

private static void liberarVaga(BigDecimal codUsu) {
    synchronized (EM_EXECUCAO) {
        EM_EXECUCAO.remove(codUsu);
    }
}

/*
 * Prazo, cancelamento e, como ultimo recurso, Thread.stop: cancelFill e interrupt param o preenchimento entre registros
 * e nas esperas de I/O (inclusive a query, pelo cancel do statement), mas nao um laco dentro de uma expressao. Uma
 * thread que nem assim termina (codigo nativo) segue com a vaga ate o reinicio do WildFly. Devolve o desfecho.
 */
@SuppressWarnings("deprecation")
private static String aguardar(Thread thread, Trabalho trabalho, long prazoMs, long prazoDoCancelamentoMs) throws InterruptedException {
    try {
        thread.join(prazoMs);
        if (!thread.isAlive()) return DESFECHO_CONCLUIDO;
        trabalho.cancelar();
        thread.interrupt();
        thread.join(prazoDoCancelamentoMs);
        if (!thread.isAlive()) return DESFECHO_CANCELADO;
        LOG_DE_AUDITORIA.warning("iReportWeb: Thread.stop em " + thread.getName() + " (nao terminou " + prazoDoCancelamentoMs
                + " ms depois do cancelamento)");
        trabalho.paradoPorStop = true;
        thread.stop();
        thread.join(prazoDoCancelamentoMs);
        return thread.isAlive() ? DESFECHO_PRESO : DESFECHO_PARADO;
    } catch (InterruptedException requisicaoInterrompida) {
        trabalho.cancelar();
        thread.interrupt();
        throw requisicaoInterrompida;
    }
}

private static Resposta respostaDoDesfecho(String desfecho, Execucao execucao, String acao, BigDecimal codUsu, long prazoMs) {
    if (DESFECHO_CONCLUIDO.equals(desfecho)) {
        return execucao.falha != null ? erroInterno(acao, codUsu, execucao.falha) : execucao.resposta;
    }
    // Falha da thread depois do cancelamento (no descarte da conexao, por exemplo) nao vai ao cliente, mas ao log.
    if (execucao.falha != null && !(execucao.falha instanceof ThreadDeath)) registrarFalha("depois do cancelamento do " + acao, execucao.falha);
    String mensagem = ("preview".equals(acao) ? "O preview passou de " : "A compila\u00e7\u00e3o passou de ") + (prazoMs / 1000)
            + " s e foi cancelad" + ("preview".equals(acao) ? "o." : "a.");
    if (DESFECHO_PRESO.equals(desfecho)) {
        mensagem += " A execu\u00e7\u00e3o n\u00e3o terminou e ocupa uma vaga at\u00e9 o rein\u00edcio do servidor (registrado no server.log).";
    }
    return new Resposta(HttpServletResponse.SC_OK, jsonErro(mensagem));
}

private static void auditarTermino(BigDecimal codUsu, String acao, String nome, long duracaoMs, String resultado) {
    LOG_DE_AUDITORIA.info("iReportWeb: CODUSU=" + codUsu + " " + acao + " fim nome=" + textoParaLog(nome) + " duracao="
            + duracaoMs + "ms resultado=" + resultado);
}

private static Resposta respostaDosErros(List<ErroDoRelatorio> erros) {
    StringBuilder json = new StringBuilder("{\"sucesso\":true,\"erros\":[");
    for (int i = 0; i < erros.size(); i++) json.append(i > 0 ? "," : "").append(erros.get(i).json());
    return new Resposta(HttpServletResponse.SC_OK, json.append("]}").toString());
}

/** compilar: carrega e compila o principal e os subs, cada um por si, e devolve todos os erros. */
private static final class Compilacao extends Trabalho {
    private final List<ArquivoEnviado> arquivos;

    Compilacao(List<ArquivoEnviado> arquivos) {
        this.arquivos = arquivos;
    }

    @Override
    Resposta executar() {
        List<ErroDoRelatorio> erros = new ArrayList<ErroDoRelatorio>();
        for (DesenhoCarregado carregado : carregarDesenhos(arquivos, erros)) compilarDesenho(carregado, erros);
        return respostaDosErros(erros);
    }
}

/*
 * preview: carga, somente SELECT em toda query (antes de compilar), compilacao com os subs em <pasta>/<nome>.jasper,
 * fill com a conexao do pool em somente leitura e PDF. A pasta temporaria sai no finally desta thread.
 */
private static final class Preview extends Trabalho {
    private final List<ArquivoEnviado> arquivos;
    private final Map<String, String> valores;
    private volatile JRBaseFiller preenchedor;

    Preview(List<ArquivoEnviado> arquivos, Map<String, String> valores) {
        this.arquivos = arquivos;
        this.valores = valores;
    }

    @Override
    Resposta executar() throws Exception {
        File pasta = Files.createTempDirectory("irw-preview-").toFile();
        try {
            return executarNaPasta(pasta);
        } finally {
            apagarPasta(pasta);
        }
    }

    @Override
    void cancelar() {
        cancelarPreenchimento(preenchedor);
    }

    private Resposta executarNaPasta(File pasta) throws Exception {
        List<ErroDoRelatorio> erros = new ArrayList<ErroDoRelatorio>();
        List<DesenhoCarregado> desenhos = carregarDesenhos(arquivos, erros);
        if (!erros.isEmpty()) return respostaDosErros(erros);
        Map<String, Object> digitados;
        try {
            digitados = valoresDigitados(desenhos.get(0).desenho, valores);
        } catch (IllegalArgumentException invalido) {
            return new Resposta(HttpServletResponse.SC_OK, jsonErro(invalido.getMessage()));
        }
        Connection conexao = conexaoDoSankhya();
        try {
            String recusa = recusaDasConsultas(desenhos, dialetoDa(conexao), textosDosValores(digitados));
            if (recusa != null) return new Resposta(HttpServletResponse.SC_OK, jsonErro(recusa));
            JasperReport principal = compilarParaPreencher(desenhos, pasta, erros);
            if (principal == null) return respostaDosErros(erros);
            return preencherSomenteLeitura(principal, parametrosDoPreview(digitados, pasta), conexao, pasta);
        } catch (ThreadDeath morte) {
            paradoPorStop = true;
            throw morte;
        } finally {
            if (paradoPorStop) descartarConexao(conexao);
            else fecharConexao(conexao);
        }
    }

    /** Mesmo cuidado da metadados-query: readOnly, sem autocommit, rollback no fim e o estado do pool de volta. */
    private Resposta preencherSomenteLeitura(JasperReport principal, Map<String, Object> parametros, Connection conexao, File pasta)
            throws SQLException, JRException {
        boolean autoCommitOriginal = conexao.getAutoCommit();
        boolean somenteLeituraOriginal = conexao.isReadOnly();
        conexao.setAutoCommit(false);
        try {
            conexao.setReadOnly(true);
            return preencherEExportar(principal, parametros, conexao, pasta);
        } finally {
            // Depois do Thread.stop a conexao vai ser descartada: nada de rollback numa chamada do driver pela metade.
            if (!paradoPorStop) restaurarConexao(conexao, autoCommitOriginal, somenteLeituraOriginal);
        }
    }

    private Resposta preencherEExportar(JasperReport principal, Map<String, Object> parametros, Connection conexao, File pasta)
            throws JRException {
        JRSwapFileVirtualizer virtualizador = new JRSwapFileVirtualizer(PAGINAS_DO_VIRTUALIZADOR_EM_MEMORIA,
                new JRSwapFile(pasta.getAbsolutePath(), TAMANHO_DO_BLOCO_DE_TROCA, CRESCIMENTO_DO_ARQUIVO_DE_TROCA));
        try {
            parametros.put(JRParameter.REPORT_VIRTUALIZER, virtualizador);
            preenchedor = JRFiller.createFiller(principal);
            JasperPrint impressao = preenchedor.fill(parametros, conexao);
            if (impressao.getPages().isEmpty()) return new Resposta(HttpServletResponse.SC_OK, jsonErro(SEM_PAGINAS));
            return new Resposta(JasperExportManager.exportReportToPdf(impressao), impressao.getPages().size());
        } catch (JRException | RuntimeException falha) {
            return respostaDaFalhaDoPreenchimento(falha);
        } catch (NoClassDefFoundError classeInterna) {
            if (!ehClasseInterna(classeInterna)) throw classeInterna;
            return new Resposta(HttpServletResponse.SC_OK, jsonErro(CLASSE_INTERNA_NAO_SUPORTADA));
        } finally {
            virtualizador.cleanup();
        }
    }
}

private static List<DesenhoCarregado> carregarDesenhos(List<ArquivoEnviado> arquivos, List<ErroDoRelatorio> erros) {
    List<DesenhoCarregado> desenhos = new ArrayList<DesenhoCarregado>();
    for (ArquivoEnviado arquivo : arquivos) {
        JasperDesign desenho = carregarParaExecutar(arquivo, erros);
        if (desenho != null) desenhos.add(new DesenhoCarregado(arquivo.nome, desenho));
    }
    return desenhos;
}

/** Mesma barreira da validar-carga (lista branca do prologo e carregador sem rede); a falha vira erro com linha. */
private static JasperDesign carregarParaExecutar(ArquivoEnviado arquivo, List<ErroDoRelatorio> erros) {
    String recusa = motivoDeRecusaDoXml(arquivo.bytes);
    if (recusa != null) {
        erros.add(new ErroDoRelatorio(arquivo.nome, recusa));
        return null;
    }
    try {
        return carregarDesenho(arquivo.bytes);
    } catch (JRException | RuntimeException | SAXException | IOException falha) {
        SAXParseException local = causaComLocal(falha);
        ErroDoRelatorio erro = new ErroDoRelatorio(arquivo.nome, local != null ? mensagemDe(local) : mensagemSemDetalhe(falha));
        if (local != null) {
            erro.linha = local.getLineNumber();
            erro.coluna = local.getColumnNumber();
        }
        erros.add(erro);
        return null;
    }
}

/*
 * Compilador do servidor por linguagem: JRJdtCompiler (o que o ERP usa) ou JRGroovyCompiler. Erros do JRVerifier
 * voltam com a expressao ou o nome da origem; erros do compilador, ligados a expressao pela linha do codigo gerado.
 */
private static JasperReport compilarDesenho(DesenhoCarregado carregado, List<ErroDoRelatorio> erros) {
    List<JRCompilationUnit> unidades = new ArrayList<JRCompilationUnit>();
    String linguagem = carregado.desenho.getLanguage();
    try {
        if (linguagem == null || "java".equalsIgnoreCase(linguagem)) return new CompiladorJava(unidades).compileReport(carregado.desenho);
        if ("groovy".equalsIgnoreCase(linguagem)) return new CompiladorGroovy(unidades).compileReport(carregado.desenho);
        erros.add(new ErroDoRelatorio(carregado.arquivo, "Linguagem n\u00e3o suportada no servidor: " + linguagem + "."));
    } catch (JRValidationException invalido) {
        for (Object falha : invalido.getFaults()) erros.add(erroDaValidacao(carregado.arquivo, (JRValidationFault) falha));
    } catch (JRException falha) {
        erros.addAll(errosDeCompilacao(carregado.arquivo, falha, unidades));
    }
    return null;
}

/** JDT do servidor guardando as unidades compiladas: com elas a linha do codigo gerado volta a expressao. */
private static final class CompiladorJava extends JRJdtCompiler {
    private final List<JRCompilationUnit> unidades;

    CompiladorJava(List<JRCompilationUnit> unidades) {
        this.unidades = unidades;
    }

    @Override
    protected String compileUnits(JRCompilationUnit[] lista, String classpath, File pastaTemporaria) {
        unidades.addAll(Arrays.asList(lista));
        return super.compileUnits(lista, classpath, pastaTemporaria);
    }
}

private static final class CompiladorGroovy extends JRGroovyCompiler {
    private final List<JRCompilationUnit> unidades;

    CompiladorGroovy(List<JRCompilationUnit> unidades) {
        this.unidades = unidades;
    }

    @Override
    protected String compileUnits(JRCompilationUnit[] lista, String classpath, File pastaTemporaria) throws JRException {
        unidades.addAll(Arrays.asList(lista));
        return super.compileUnits(lista, classpath, pastaTemporaria);
    }

    // O relatorio guarda a classe do compilador, que o fill instancia para carregar o avaliador: tem de ser a do JR,
    // e nao esta (sem construtor vazio e fora do classloader do JR). O JRJdtCompiler ja devolve a dele.
    @Override
    protected String getCompilerClass() {
        return JRGroovyCompiler.class.getName();
    }
}

private static ErroDoRelatorio erroDaValidacao(String arquivo, JRValidationFault falha) {
    ErroDoRelatorio erro = new ErroDoRelatorio(arquivo, falha.getMessage());
    Object origem = falha.getSource();
    if (origem instanceof JRExpression) erro.expressao = ((JRExpression) origem).getText();
    else erro.nome = nomeDaOrigem(origem);
    return erro;
}

/** getName() de campo, parametro, variavel, grupo ou estilo; outra origem (elemento, banda) fica sem nome. */
private static String nomeDaOrigem(Object origem) {
    if (origem == null) return null;
    try {
        Object nome = origem.getClass().getMethod("getName").invoke(origem);
        return nome instanceof String ? (String) nome : null;
    } catch (ReflectiveOperationException semNome) {
        return null;
    }
}

/*
 * Mensagem do compilador lida problema a problema (o JDT repete cada um nos tres metodos de avaliacao: sai repetido).
 * Falha que nao e de compilacao das expressoes pode trazer caminho do servidor: vai so com codigo.
 */
private static List<ErroDoRelatorio> errosDeCompilacao(String arquivo, JRException falha, List<JRCompilationUnit> unidades) {
    String mensagem = mensagemDe(falha);
    if (mensagem.startsWith(CLOSURE_DO_GROOVY)) return Collections.singletonList(new ErroDoRelatorio(arquivo, limitar(mensagem.trim())));
    if (!mensagem.startsWith(INICIO_DO_ERRO_DE_COMPILACAO)) return Collections.singletonList(erroDeCompilacaoSemDetalhe(arquivo, falha));
    Map<String, ErroDoRelatorio> erros = new LinkedHashMap<String, ErroDoRelatorio>();
    Matcher jdt = PROBLEMA_DO_JDT.matcher(mensagem);
    while (jdt.find()) adicionarSemRepetir(erros, erroDoJdt(arquivo, jdt, unidades));
    Matcher groovy = PROBLEMA_DO_GROOVY.matcher(mensagem);
    while (groovy.find()) adicionarSemRepetir(erros, erroDoGroovy(arquivo, groovy, unidades));
    if (erros.isEmpty()) return Collections.singletonList(erroDeCompilacaoSemDetalhe(arquivo, falha));
    return new ArrayList<ErroDoRelatorio>(erros.values());
}

/** Mensagem que nao se le problema a problema pode trazer caminho ou nome de classe do servidor: so o codigo (card 6). */
private static ErroDoRelatorio erroDeCompilacaoSemDetalhe(String arquivo, JRException falha) {
    return new ErroDoRelatorio(arquivo, "O JasperReports n\u00e3o compilou o arquivo (c\u00f3digo " + registrarFalha("na compilacao", falha)
            + "). O detalhe est\u00e1 no server.log.");
}

private static void adicionarSemRepetir(Map<String, ErroDoRelatorio> erros, ErroDoRelatorio erro) {
    if (!erros.containsKey(erro.chave())) erros.put(erro.chave(), erro);
}

private static String limitar(String texto) {
    return texto.length() > TAMANHO_MAXIMO_DA_MENSAGEM_DE_COMPILACAO ? texto.substring(0, TAMANHO_MAXIMO_DA_MENSAGEM_DE_COMPILACAO) : texto;
}

/** O JDT nao da o numero da linha: ela e achada pelo proprio texto no codigo gerado de cada unidade. */
private static ErroDoRelatorio erroDoJdt(String arquivo, Matcher problema, List<JRCompilationUnit> unidades) {
    String codigo = problema.group(2);
    for (JRCompilationUnit unidade : unidades) {
        String[] linhas = unidade.getSourceCode().split("\\r?\\n", -1);
        for (int i = 0; i < linhas.length; i++) {
            if (!linhas[i].trim().equals(codigo.trim())) continue;
            return erroNaExpressao(arquivo, problema.group(1), expressaoDaLinha(unidade, linhas, i + 1), codigo, problema.group(3).length());
        }
    }
    return new ErroDoRelatorio(arquivo, problema.group(1));
}

private static ErroDoRelatorio erroDoGroovy(String arquivo, Matcher problema, List<JRCompilationUnit> unidades) {
    int linha = Integer.parseInt(problema.group(3));
    for (JRCompilationUnit unidade : unidades) {
        // O Groovy compila a unidade como "calculator_<nome>".
        if (!problema.group(1).endsWith(unidade.getName())) continue;
        String[] linhas = unidade.getSourceCode().split("\\r?\\n", -1);
        String codigo = linha >= 1 && linha <= linhas.length ? linhas[linha - 1] : "";
        return erroNaExpressao(arquivo, problema.group(2), expressaoDaLinha(unidade, linhas, linha), codigo, Integer.parseInt(problema.group(4)) - 1);
    }
    return new ErroDoRelatorio(arquivo, problema.group(2));
}

/*
 * Pelo mapa de linhas do gerador ou, sem ele (o do Groovy nao tem), pelo id da expressao no codigo gerado: o comentario
 * //$JR_EXPR_ID=N$ na propria linha (Java) ou o "if (id == N)" logo acima dela (Groovy). linha comeca em 1.
 */
private static JRExpression expressaoDaLinha(JRCompilationUnit unidade, String[] linhas, int linha) {
    JRExpression expressao = unidade.getCompilationSource() == null ? null : unidade.getCompilationSource().getExpressionAtLine(linha);
    for (int i = linha - 1; expressao == null && i >= 0 && i >= linha - 1 - LINHAS_ATE_O_ID_DA_EXPRESSAO; i--) {
        Matcher marca = MARCA_DA_EXPRESSAO.matcher(linhas[i]);
        if (marca.find()) return expressaoPeloId(unidade, Integer.parseInt(marca.group(1) != null ? marca.group(1) : marca.group(2)));
    }
    return expressao;
}

/** O id do codigo gerado e o do coletor da compilacao, nao o JRExpression.getId() (contador global da JVM). */
private static JRExpression expressaoPeloId(JRCompilationUnit unidade, int id) {
    for (Object candidata : unidade.getExpressions()) {
        Integer doColetor = unidade.getCompileTask().getExpressionId((JRExpression) candidata);
        if (doColetor != null && doColetor == id) return (JRExpression) candidata;
    }
    return null;
}

/*
 * Linha e coluna dentro da expressao, quando o trecho dela aparece igual na linha gerada (sem $F/$P/$V, que o JR troca
 * por chamadas): coluna = posicao do erro na linha gerada menos o inicio do trecho.
 */
private static ErroDoRelatorio erroNaExpressao(String arquivo, String mensagem, JRExpression expressao, String codigo, int colunaNoCodigo) {
    ErroDoRelatorio erro = new ErroDoRelatorio(arquivo, mensagem);
    if (expressao == null || expressao.getText() == null) return erro;
    erro.expressao = expressao.getText();
    String[] linhas = expressao.getText().split("\\r?\\n", -1);
    for (int i = 0; i < linhas.length; i++) {
        String trecho = linhas[i].trim();
        int inicio = trecho.isEmpty() ? -1 : codigo.indexOf(trecho);
        if (inicio < 0 || colunaNoCodigo < inicio || colunaNoCodigo > inicio + trecho.length()) continue;
        erro.linhaDaExpressao = i + 1;
        erro.colunaDaExpressao = colunaNoCodigo - inicio + linhas[i].indexOf(trecho) + 1;
        break;
    }
    return erro;
}

/*
 * Somente SELECT (as mesmas regras da metadados-query, por dialeto) em toda query do principal e dos subs, antes de
 * compilar: o fill executa a query de verdade, tambem no SQL Server. $P!{X} entra com o mesmo valor que o fill usa: o
 * digitado (sem os em branco e os reservados) ou, sem ele, o literal padrao; padrao calculado ou parametro de sub ficam
 * vazios na checagem (limite registrado no DESENHO).
 */
private static String recusaDasConsultas(List<DesenhoCarregado> desenhos, String dialeto, Map<String, String> valores) {
    for (DesenhoCarregado carregado : desenhos) {
        List<JRDataset> datasets = new ArrayList<JRDataset>();
        datasets.add(carregado.desenho.getMainDataset());
        for (Object dataset : carregado.desenho.getDatasetsList()) datasets.add((JRDataset) dataset);
        for (JRDataset dataset : datasets) {
            boolean digitados = carregado == desenhos.get(0) && dataset.isMainDataset();
            String recusa = recusaDaConsulta(dataset, dialeto, digitados ? valores : Collections.<String, String>emptyMap());
            if (recusa != null) return carregado.arquivo + ": " + recusa;
        }
    }
    return null;
}

private static String recusaDaConsulta(JRDataset dataset, String dialeto, Map<String, String> valores) {
    JRQuery consulta = dataset.getQuery();
    if (consulta == null || consulta.getText() == null || consulta.getText().trim().isEmpty()) return null;
    String linguagem = consulta.getLanguage();
    if (linguagem != null && !"sql".equalsIgnoreCase(linguagem)) return "Somente queries SQL no preview (language=\"" + linguagem + "\").";
    return motivoDeRecusa(prepararConsulta(consulta.getText(), padroesDoDataset(dataset), valores).sql, dialeto);
}

private static Map<String, String> padroesDoDataset(JRDataset dataset) {
    Map<String, String> padroes = new HashMap<String, String>();
    for (JRParameter parametro : dataset.getParameters()) {
        JRExpression padrao = parametro.getDefaultValueExpression();
        if (padrao != null && padrao.getText() != null) padroes.put(parametro.getName(), padrao.getText());
    }
    return padroes;
}

/** Os valores que o fill recebe, como texto ($P!{} usa o toString): a checagem de SQL ve exatamente o que vai ao banco. */
private static Map<String, String> textosDosValores(Map<String, Object> digitados) {
    Map<String, String> textos = new HashMap<String, String>();
    for (Map.Entry<String, Object> valor : digitados.entrySet()) textos.put(valor.getKey(), String.valueOf(valor.getValue()));
    return textos;
}

/** O principal leva o limite de paginas; os subs vao para <pasta>/<nome>.jasper, que $P{SUBREPORT_DIR} + "X.jasper" acha. */
private static JasperReport compilarParaPreencher(List<DesenhoCarregado> desenhos, File pasta, List<ErroDoRelatorio> erros) throws JRException {
    JasperDesign desenhoPrincipal = desenhos.get(0).desenho;
    desenhoPrincipal.setProperty(MaxPagesGovernor.PROPERTY_MAX_PAGES_ENABLED, "true");
    desenhoPrincipal.setProperty(MaxPagesGovernor.PROPERTY_MAX_PAGES, String.valueOf(LIMITE_DE_PAGINAS));
    for (DesenhoCarregado carregado : desenhos) limitarLinhasDosSubrelatorios(carregado.desenho);
    JasperReport principal = compilarDesenho(desenhos.get(0), erros);
    for (DesenhoCarregado sub : desenhos.subList(1, desenhos.size())) {
        JasperReport compilado = compilarDesenho(sub, erros);
        if (compilado != null) JRSaver.saveObject(compilado, new File(pasta, sub.arquivo + EXTENSAO_DO_COMPILADO));
    }
    return erros.isEmpty() ? principal : null;
}

/*
 * REPORT_MAX_COUNT tambem em cada subrelatorio: parametro do elemento (vale sobre o do usuario e sobre o mapa de
 * parametros), porque o JR nao repassa o do principal nem avalia padrao de parametro embutido. E em cada datasetRun
 * (grafico, crosstab, jr:table e jr:list, card 19): parametro do datasetRun, que vale sobre o mapa dele. Grafico e
 * crosstab agregam em memoria; sem o limite, o subDataset leria tudo ate o prazo de 30 s.
 */
private static void limitarLinhasDosSubrelatorios(JasperDesign desenho) {
    JRElementsVisitor.visitReport(desenho, new JRVisitorSupport() {
        @Override
        public void visitSubreport(JRSubreport subrelatorio) {
            JRDesignSubreport elemento = (JRDesignSubreport) subrelatorio;
            JRDesignSubreportParameter parametro = new JRDesignSubreportParameter();
            parametro.setName(JRParameter.REPORT_MAX_COUNT);
            parametro.setExpression(expressaoDoLimiteDeLinhas());
            elemento.removeParameter(JRParameter.REPORT_MAX_COUNT);
            try {
                elemento.addParameter(parametro);
            } catch (JRException repetido) {
                throw new IllegalStateException(repetido);
            }
        }

        @Override
        public void visitChart(JRChart grafico) {
            limitarLinhasDoDataset(grafico.getDataset());
        }

        @Override
        public void visitCrosstab(JRCrosstab crosstab) {
            limitarLinhasDoDataset(crosstab.getDataset());
        }

        @Override
        public void visitComponentElement(JRComponentElement elemento) {
            Component componente = elemento.getComponent();
            if (componente instanceof TableComponent) {
                limitarLinhasDaExecucao(((TableComponent) componente).getDatasetRun());
            } else if (componente instanceof ListComponent) {
                limitarLinhasDaExecucao(((ListComponent) componente).getDatasetRun());
            }
        }
    });
}

private static JRDesignExpression expressaoDoLimiteDeLinhas() {
    JRDesignExpression limite = new JRDesignExpression();
    limite.setValueClassName(Integer.class.getName());
    limite.setText("new java.lang.Integer(" + LIMITE_DE_LINHAS + ")");
    return limite;
}

private static void limitarLinhasDoDataset(JRElementDataset dataset) {
    if (dataset != null) limitarLinhasDaExecucao(dataset.getDatasetRun());
}

private static void limitarLinhasDaExecucao(JRDatasetRun execucao) {
    if (!(execucao instanceof JRDesignDatasetRun)) return;
    JRDesignDatasetRun execucaoDoDesenho = (JRDesignDatasetRun) execucao;
    JRDesignDatasetParameter parametro = new JRDesignDatasetParameter();
    parametro.setName(JRParameter.REPORT_MAX_COUNT);
    parametro.setExpression(expressaoDoLimiteDeLinhas());
    execucaoDoDesenho.removeParameter(JRParameter.REPORT_MAX_COUNT);
    try {
        execucaoDoDesenho.addParameter(parametro);
    } catch (JRException repetido) {
        throw new IllegalStateException(repetido);
    }
}

/*
 * Valores digitados no formulario (param.<NOME>), convertidos pela class do parametro do principal. Vazio fica fora:
 * vale o defaultValueExpression. Os embutidos, SUBREPORT_DIR e PDIR_MODELO nao se trocam por aqui.
 */
private static Map<String, Object> valoresDigitados(JasperDesign principal, Map<String, String> valores) {
    Map<String, Object> digitados = new HashMap<String, Object>();
    for (JRParameter parametro : principal.getParameters()) {
        String nome = parametro.getName();
        String valor = valores.get(nome);
        boolean reservado = parametro.isSystemDefined() || PARAMETRO_SUBREPORT_DIR.equals(nome) || PARAMETRO_PDIR_MODELO.equals(nome);
        if (valor == null || valor.trim().isEmpty() || reservado) continue;
        digitados.put(nome, converterValor(nome, parametro.getValueClassName(), valor));
    }
    return digitados;
}

/** Numero com ponto ou virgula decimal (sem milhar); data yyyy-MM-dd; data e hora yyyy-MM-ddTHH:mm (datetime-local). */
private static Object converterValor(String nome, String classe, String texto) {
    String valor = texto.trim();
    try {
        if ("java.lang.String".equals(classe) || "java.lang.Object".equals(classe)) return texto;
        if ("java.math.BigDecimal".equals(classe)) return new BigDecimal(valor.replace(',', '.'));
        if ("java.lang.Integer".equals(classe)) return Integer.valueOf(valor);
        if ("java.lang.Long".equals(classe)) return Long.valueOf(valor);
        if ("java.lang.Short".equals(classe)) return Short.valueOf(valor);
        if ("java.lang.Double".equals(classe)) return Double.valueOf(valor.replace(',', '.'));
        if ("java.lang.Float".equals(classe)) return Float.valueOf(valor.replace(',', '.'));
        if ("java.lang.Boolean".equals(classe)) return Boolean.valueOf(valor);
        if ("java.sql.Date".equals(classe)) return java.sql.Date.valueOf(LocalDate.parse(valor));
        if ("java.sql.Timestamp".equals(classe) || "java.util.Date".equals(classe)) return Timestamp.valueOf(dataEHora(valor));
    } catch (RuntimeException invalido) {
        throw new IllegalArgumentException("Par\u00e2metro " + nome + ": valor inv\u00e1lido para " + classe + ".");
    }
    throw new IllegalArgumentException("Par\u00e2metro " + nome + ": o tipo " + classe
            + " n\u00e3o se digita no preview; deixe vazio para usar o valor padr\u00e3o.");
}

private static LocalDateTime dataEHora(String valor) {
    return valor.length() <= "yyyy-MM-dd".length() ? LocalDate.parse(valor).atStartOfDay() : LocalDateTime.parse(valor);
}

/** Parametros que o preview reproduz do ERP (DESENHO 1.6, fidelidade), mais os limites de linhas e o locale. */
private static Map<String, Object> parametrosDoPreview(Map<String, Object> digitados, File pasta) {
    Map<String, Object> parametros = new HashMap<String, Object>(digitados);
    parametros.put(JRParameter.REPORT_MAX_COUNT, LIMITE_DE_LINHAS);
    // Sem paginacao o relatorio vira uma pagina so e o governor de paginas nao conta nada.
    parametros.put(JRParameter.IS_IGNORE_PAGINATION, Boolean.FALSE);
    parametros.put(JRParameter.REPORT_LOCALE, LOCALE_DO_PREVIEW);
    parametros.put(PARAMETRO_SUBREPORT_DIR, pasta.getAbsolutePath() + File.separator);
    String modelos = System.getProperty(PROPRIEDADE_DIR_MODELOS);
    if (modelos != null) parametros.put(PARAMETRO_PDIR_MODELO, modelos);
    return parametros;
}

/*
 * Falha do fill: o limite de paginas, a expressao que falhou (ligada ao elemento) e o erro ORA da query voltam ao
 * cliente; o resto pode trazer caminho do servidor e vai so com codigo. Quem pode executar ja ve os dados no PDF.
 */
private static Resposta respostaDaFalhaDoPreenchimento(Exception falha) {
    for (Throwable causa = falha; causa != null; causa = causa.getCause()) {
        if (causa instanceof MaxPagesGovernorException) return new Resposta(HttpServletResponse.SC_OK, jsonErro(PASSOU_DO_LIMITE_DE_PAGINAS));
        if (ehClasseInterna(causa.getCause())) return new Resposta(HttpServletResponse.SC_OK, jsonErro(CLASSE_INTERNA_NAO_SUPORTADA));
        if (causa instanceof JRExpressionEvalException) return respostaDosErros(Collections.singletonList(erroDaAvaliacao((JRExpressionEvalException) causa)));
        String mensagem = mensagemDe(causa);
        if (causa instanceof SQLException && mensagem.startsWith(PREFIXO_DE_ERRO_ORACLE)) {
            return new Resposta(HttpServletResponse.SC_OK, jsonErro("O banco recusou a query: " + primeiraLinha(mensagem)));
        }
        if (mensagem.startsWith(SUBRELATORIO_AUSENTE)) return new Resposta(HttpServletResponse.SC_OK, jsonErro(subrelatorioAusente(mensagem)));
        if (mensagem.startsWith(IMAGEM_AUSENTE)) {
            return new Resposta(HttpServletResponse.SC_OK, jsonErro("Imagem n\u00e3o encontrada: " + nomeDoArquivoNaMensagem(mensagem, IMAGEM_AUSENTE)
                    + ". Sem a propriedade de sistema dir.modelos, PDIR_MODELO fica nulo, como no ERP."));
        }
    }
    return new Resposta(HttpServletResponse.SC_OK, jsonErro("O preenchimento falhou (c\u00f3digo " + registrarFalha("no preview", falha)
            + "). O detalhe est\u00e1 no server.log."));
}

private static boolean ehClasseInterna(Throwable falha) {
    return falha instanceof NoClassDefFoundError && CLASSE_INTERNA.matcher(mensagemDe(falha)).find();
}

private static ErroDoRelatorio erroDaAvaliacao(JRExpressionEvalException falha) {
    Throwable causa = falha.getCause();
    String detalhe = causa == null ? "" : ": " + causa.getClass().getSimpleName() + ": " + primeiraLinha(mensagemDe(causa));
    ErroDoRelatorio erro = new ErroDoRelatorio(null, "Erro ao avaliar a express\u00e3o" + detalhe);
    if (falha.getExpression() != null) erro.expressao = falha.getExpression().getText();
    return erro;
}

private static String subrelatorioAusente(String mensagem) {
    return "Subrelat\u00f3rio n\u00e3o encontrado: " + nomeDoArquivoNaMensagem(mensagem, SUBRELATORIO_AUSENTE)
            + ". Abra o JRXML dele no editor para o preview inclu\u00ed-lo.";
}

/** "<prefixo> : <caminho>" do JR: so o nome do arquivo, sem a pasta do servidor. */
private static String nomeDoArquivoNaMensagem(String mensagem, String prefixo) {
    return new File(mensagem.substring(prefixo.length()).replaceFirst("^\\s*:\\s*", "").trim()).getName();
}

/** Executor do abort na propria thread: o abort do ojdbc ja e imediato. */
private static final Executor EXECUTOR_NA_MESMA_THREAD = new Executor() {
    public void execute(Runnable tarefa) {
        tarefa.run();
    }
};

/*
 * Conexao de um preview parado por Thread.stop: abort (JDBC 4.1; o WrappedConnection do IronJacamar o repassa a conexao
 * fisica do ojdbc) e so depois o close da casca. A conexao fisica abortada sai do pool na validacao em segundo plano do
 * MGEDS (10 s) ou no proximo uso (OracleExceptionSorter). Sem abort no driver, fica so o close, registrado.
 */
private static void descartarConexao(Connection conexao) {
    // O interrupt do cancelamento ainda esta marcado: com ele o ojdbc acusa "Socket read interrupted" no abort (visto no
    // Sankhya local, UndeclaredThrowableException). A thread vai terminar de qualquer forma.
    Thread.interrupted();
    try {
        conexao.abort(EXECUTOR_NA_MESMA_THREAD);
        LOG_DE_AUDITORIA.warning("iReportWeb: conexao do preview parado por Thread.stop abortada (descartada do pool)");
    } catch (SQLException | RuntimeException | AbstractMethodError semAbort) {
        LOG_DE_AUDITORIA.log(Level.WARNING, "iReportWeb: abort falhou na conexao do preview parado; so o close", semAbort);
    }
    fecharConexao(conexao);
}

private static void fecharConexao(Connection conexao) {
    try {
        conexao.close();
    } catch (SQLException falha) {
        LOG_DE_AUDITORIA.log(Level.WARNING, "iReportWeb: close da conexao do preview falhou", falha);
    }
}

private static void cancelarPreenchimento(JRBaseFiller preenchedor) {
    if (preenchedor == null) return;
    try {
        preenchedor.cancelFill();
    } catch (JRException | RuntimeException falha) {
        LOG_DE_AUDITORIA.log(Level.WARNING, "iReportWeb: cancelFill do preview falhou", falha);
    }
}

/** A pasta so tem arquivos (os .jasper dos subs e o arquivo de troca do virtualizador). */
private static void apagarPasta(File pasta) {
    File[] arquivos = pasta.listFiles();
    if (arquivos != null) for (File arquivo : arquivos) apagar(arquivo);
    apagar(pasta);
}

private static void apagar(File arquivo) {
    if (!arquivo.delete()) LOG_DE_AUDITORIA.warning("iReportWeb: arquivo temporario do preview nao apagado: " + arquivo);
}

/** Pasta publica do componente: contexto + pasta do JSP. No Windows o forward traz "\" no caminho. */
private static String pastaPublica(HttpServletRequest pedido) {
    String caminho = pedido.getServletPath().replace('\\', '/');
    int barra = caminho.lastIndexOf('/');
    return pedido.getContextPath() + (barra < 0 ? "" : caminho.substring(0, barra));
}

private static String escaparAtributo(String texto) {
    return texto.replace("&", "&amp;").replace("\"", "&quot;").replace("<", "&lt;").replace(">", "&gt;");
}
%>
<%
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    if (request.getParameter("acao") != null) {
        Resposta resposta = atender(request);
        response.setStatus(resposta.status);
        if (resposta.pdf != null) {
            response.setContentType("application/pdf");
            response.setHeader("X-iReportWeb-Paginas", String.valueOf(resposta.paginas));
            response.setHeader("Content-Disposition", "inline; filename=\"preview.pdf\"");
            response.setContentLength(resposta.pdf.length);
            out.clear();
            response.getOutputStream().write(resposta.pdf);
            return;
        }
        response.setContentType("application/json;charset=UTF-8");
        out.print(resposta.json);
        return;
    }
    String pasta = escaparAtributo(pastaPublica(request));
%>
<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="script-src 'self'; object-src 'none'; base-uri 'none'">
<title>iReportWeb</title>
<script src="<%= pasta %>/app/tema.js"></script>
<link rel="stylesheet" href="<%= pasta %>/app/base.css">
<script type="module" src="<%= pasta %>/app/principal.js"></script>
</head>
<body>
<noscript>O iReportWeb precisa de JavaScript habilitado.</noscript>
</body>
</html>
