import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.Reader;
import java.lang.reflect.InvocationHandler;
import java.lang.reflect.Proxy;
import java.nio.file.Files;
import java.util.Properties;
import javax.servlet.ReadListener;
import javax.servlet.ServletInputStream;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpServletResponse;
import javax.servlet.http.HttpSession;
// IMPORTACOES_DO_JSP

/**
 * Molde do verificador do index.jsp (ferramentas/testar-index-jsp.mjs): o bloco <%! %> do JSP entra no lugar de
 * DECLARACOES_DO_JSP e o main chama as funcoes dele com dubles de requisicao, sessao e Connection.
 * Cada comando imprime o resultado em stdout (UTF-8); os arquivos de entrada sao UTF-8.
 */
public class VerificadorJsp {

    // DECLARACOES_DO_JSP

    public static void main(String[] args) throws Exception {
        if (args.length == 0) throw new IllegalArgumentException("informe o comando");
        String comando = args[0];
        // Banco falso so com falso.banco: sem ele nao ha JNDI, como fora do WildFly (o teste do erro interno conta com isso).
        if (System.getProperty("falso.banco") != null) {
            System.setProperty(javax.naming.Context.INITIAL_CONTEXT_FACTORY, FabricaDeContextoFalsa.class.getName());
        }
        capturarAuditoria();
        if ("atender".equals(comando)) {
            // Quatro linhas: status, corpo (JSON, ou um resumo do PDF), as chamadas feitas a conexao do banco falso e a
            // auditoria.
            Resposta resposta = atender(pedidoFalso(propriedades(args[1])));
            String corpo = resposta.pdf == null ? resposta.json
                    : "{\"pdf\":true,\"paginas\":" + resposta.paginas + ",\"inicio\":" + jsonTexto(new String(resposta.pdf, 0, 5, "ISO-8859-1")) + "}";
            System.out.print(resposta.status + "\n" + corpo + "\n" + jsonListaDeTextos(BancoFalso.chamadas()) + "\n"
                    + jsonListaDeTextos(AUDITORIA));
        } else if ("parada-do-preview".equals(comando)) {
            // parada-do-preview <jrxml>: um Preview de verdade com prazos curtos, ate o Thread.stop; mostra o que a conexao viu.
            java.util.List<ArquivoEnviado> arquivos = java.util.Collections.singletonList(
                    new ArquivoEnviado("parada", Files.readAllBytes(new File(args[1]).toPath())));
            Resposta resposta = executarComLimites(new java.math.BigDecimal(12), "preview", "parada",
                    new Preview(arquivos, new java.util.HashMap<String, String>()), Long.getLong("prazo.ms", 8000), 300);
            System.out.print(resposta.json + "\n" + jsonListaDeTextos(BancoFalso.chamadas()) + "\n" + jsonListaDeTextos(AUDITORIA));
        } else if ("erros-de-compilacao".equals(comando)) {
            // erros-de-compilacao <mensagem>: o tratamento da mensagem do compilador, sem unidades compiladas.
            StringBuilder json = new StringBuilder();
            for (ErroDoRelatorio erro : errosDeCompilacao("a", new JRException(texto(args[1])), new java.util.ArrayList<JRCompilationUnit>())) {
                json.append(json.length() > 0 ? "," : "").append(erro.json());
            }
            System.out.print("[" + json + "]");
        } else if ("limites".equals(comando)) {
            System.out.print(TesteDosLimites.executar());
        } else if ("preparar".equals(comando)) {
            Properties parametros = propriedades(args[2]);
            ConsultaPreparada consulta = prepararConsulta(texto(args[1]), comPrefixo(parametros, "padrao."), comPrefixo(parametros, "valor."));
            System.out.print("{\"sql\":" + jsonTexto(consulta.sql) + ",\"precisaDeValor\":" + jsonListaDeTextos(consulta.precisaDeValor)
                    + ",\"recusa\":" + jsonTexto(motivoDeRecusa(consulta.sql, args.length > 3 ? args[3] : DIALETO_ORACLE)) + "}");
        } else if ("consulta".equals(comando)) {
            // consulta <produto do banco> <modo da conexao> <sql> <parametros>: a acao inteira, com a conexao falsa.
            java.util.List<String> chamadas = new java.util.ArrayList<String>();
            Properties parametros = propriedades(args[4]);
            String json;
            try {
                json = jsonDaConsulta(conexaoDeMetadados(args[2], chamadas, args[1]), texto(args[3]),
                        comPrefixo(parametros, "padrao."), comPrefixo(parametros, "valor."));
            } catch (java.sql.SQLException sobeParaOErroInterno) {
                json = "\"EXCECAO " + sobeParaOErroInterno.getMessage() + "\"";
            }
            System.out.print(jsonListaDeTextos(chamadas) + "\n" + json);
        } else if ("log".equals(comando)) {
            System.out.print(textoParaLog(texto(args[1])));
        } else if ("codificar".equals(comando)) {
            // codificar <charset> <entrada UTF-8> <saida>: monta amostras em EBCDIC e afins para os testes.
            Files.write(new File(args[3]).toPath(), texto(args[2]).getBytes(args[1]));
        } else if ("metadados".equals(comando)) {
            java.util.List<String> chamadas = new java.util.ArrayList<String>();
            String json;
            try {
                json = jsonDosMetadados(conexaoDeMetadados(args[2], chamadas, "Oracle"), semPontoEVirgulaFinal(texto(args[1])));
            } catch (java.sql.SQLException falha) {
                json = "EXCECAO " + falha.getMessage();
            }
            System.out.print(jsonListaDeTextos(chamadas) + "\n" + json);
        } else if ("tabelas".equals(comando) || "colunas".equals(comando)) {
            java.util.List<String> chamadas = new java.util.ArrayList<String>();
            java.sql.Connection conexao = conexaoDoDicionario(Integer.parseInt(args[2]), "colunas".equals(comando), chamadas);
            String json = "tabelas".equals(comando) ? jsonDasTabelas(conexao, args[1]) : jsonDasColunas(conexao, args[1], args.length > 3 ? args[3] : null);
            System.out.print(jsonListaDeTextos(chamadas) + "\n" + json);
        } else if ("dialeto".equals(comando)) {
            System.out.print(dialetoDa(conexaoDoProduto(args[1])));
        } else if ("pode-executar".equals(comando)) {
            System.out.print(podeExecutar(new java.math.BigDecimal(args[1])) + " " + contagemDaSessaoJape());
        } else if ("validar".equals(comando) || "carregar".equals(comando)) {
            // Um resultado por linha, na ordem dos arquivos: uma JVM so para varios JRXML (carregar o JR custa segundos).
            for (int i = 1; i < args.length; i++) {
                byte[] jrxml = Files.readAllBytes(new File(args[i]).toPath());
                System.out.println("validar".equals(comando) ? jsonDaValidacao(jrxml) : carregarSemListaBranca(jrxml));
            }
        } else {
            throw new IllegalArgumentException("comando desconhecido: " + comando);
        }
    }

    /** Linhas do logger de auditoria do JSP, para os testes conferirem o que foi registrado. */
    static final java.util.List<String> AUDITORIA = java.util.Collections.synchronizedList(new java.util.ArrayList<String>());

    private static void capturarAuditoria() {
        LOG_DE_AUDITORIA.addHandler(new java.util.logging.Handler() {
            public void publish(java.util.logging.LogRecord registro) {
                AUDITORIA.add(registro.getMessage());
            }

            public void flush() {
            }

            public void close() {
            }
        });
    }

    /** Pula a lista branca de proposito: prova a segunda barreira, o resolvedor de entidades do parser. */
    private static String carregarSemListaBranca(byte[] jrxml) {
        try {
            carregarDesenho(jrxml);
            return "OK";
        } catch (Throwable falha) {
            return ("FALHA " + mensagemDaCausa(falha)).replaceAll("\\s+", " ");
        }
    }

    /** Mensagem da causa raiz (o carregar mostra o motivo real da falha, que o JSP so registra no log). */
    private static String mensagemDaCausa(Throwable falha) {
        Throwable raiz = falha;
        while (raiz.getCause() != null && raiz.getCause() != raiz) raiz = raiz.getCause();
        if (raiz instanceof org.xml.sax.SAXException && ((org.xml.sax.SAXException) raiz).getException() != null) {
            raiz = ((org.xml.sax.SAXException) raiz).getException();
        }
        return mensagemDe(raiz);
    }

    private static String texto(String caminho) throws IOException {
        return new String(Files.readAllBytes(new File(caminho).toPath()), java.nio.charset.StandardCharsets.UTF_8);
    }

    private static Properties propriedades(String caminho) throws IOException {
        Properties propriedades = new Properties();
        try (Reader leitor = new InputStreamReader(Files.newInputStream(new File(caminho).toPath()), "UTF-8")) {
            propriedades.load(leitor);
        }
        return propriedades;
    }

    private static java.util.Map<String, String> comPrefixo(Properties propriedades, String prefixo) {
        java.util.Map<String, String> mapa = new java.util.HashMap<String, String>();
        for (String chave : propriedades.stringPropertyNames()) {
            if (chave.startsWith(prefixo)) mapa.put(chave.substring(prefixo.length()), propriedades.getProperty(chave));
        }
        return mapa;
    }

    /** "I 1/1": aberturas/fechamentos da JapeSession falsa; "-" sem os falsos no classpath. */
    private static String contagemDaSessaoJape() {
        try {
            Class<?> jape = Class.forName("br.com.sankhya.jape.core.JapeSession");
            return jape.getField("abertas").get(null) + "/" + jape.getField("fechadas").get(null);
        } catch (ReflectiveOperationException semFalsos) {
            return "-";
        }
    }

    // ------------------------------------------------------------ dubles de requisicao e sessao

    /*
     * Propriedades: acao, metodo, cabecalho, usuario (CODUSU; vazio = sessao sem usuarioLogado), sessao=false (sem
     * HttpSession), threadAutenticada (CODUSU posto na thread do AuthenticationInfo falso), corpo (arquivo),
     * contentLength e p.<nome> (outros parametros).
     * Como o WildFly do Sankhya (url-charset ISO-8859-1), getParameter devolve o valor UTF-8 da URL lido em ISO-8859-1;
     * a query string crua vem codificada em UTF-8, como o cliente a manda.
     */
    private static HttpServletRequest pedidoFalso(final Properties p) throws Exception {
        final byte[] corpo = p.containsKey("corpo") ? Files.readAllBytes(new File(p.getProperty("corpo")).toPath()) : new byte[0];
        final HttpSession sessao = "false".equals(p.getProperty("sessao")) ? null : sessaoFalsa(p.getProperty("usuario", ""));
        if (p.containsKey("threadAutenticada")) autenticarThread(p.getProperty("threadAutenticada"));
        final java.util.Map<String, String[]> parametros = new java.util.HashMap<String, String[]>();
        final StringBuilder consulta = new StringBuilder("acao=").append(java.net.URLEncoder.encode(p.getProperty("acao", ""), "UTF-8"));
        for (String chave : p.stringPropertyNames()) {
            if (!chave.startsWith("p.")) continue;
            String valor = p.getProperty(chave);
            parametros.put(chave.substring(2), new String[] { comoNoWildFly(valor) });
            consulta.append('&').append(java.net.URLEncoder.encode(chave.substring(2), "UTF-8")).append('=')
                    .append(java.net.URLEncoder.encode(valor, "UTF-8"));
        }
        parametros.put("acao", new String[] { p.getProperty("acao") });
        return (HttpServletRequest) objetoFalso(HttpServletRequest.class, new InvocationHandler() {
            public Object invoke(Object proxy, java.lang.reflect.Method metodo, Object[] argumentos) {
                String nome = metodo.getName();
                if ("getParameter".equals(nome)) return parametros.containsKey(argumentos[0]) ? parametros.get(argumentos[0])[0] : null;
                if ("getParameterMap".equals(nome)) return parametros;
                if ("getQueryString".equals(nome)) return consulta.toString();
                if ("getHeader".equals(nome)) return CABECALHO_CSRF.equalsIgnoreCase((String) argumentos[0]) ? p.getProperty("cabecalho") : null;
                if ("getMethod".equals(nome)) return p.getProperty("metodo", "GET");
                if ("getSession".equals(nome)) return sessao;
                if ("getRemoteAddr".equals(nome)) return "127.0.0.1";
                if ("getContentLengthLong".equals(nome)) return Long.parseLong(p.getProperty("contentLength", String.valueOf(corpo.length)));
                if ("getInputStream".equals(nome)) return entradaDe(corpo);
                throw new UnsupportedOperationException(nome);
            }
        });
    }

    private static String comoNoWildFly(String valor) {
        return new String(valor.getBytes(java.nio.charset.StandardCharsets.UTF_8), java.nio.charset.StandardCharsets.ISO_8859_1);
    }

    private static HttpSession sessaoFalsa(String codUsu) throws Exception {
        final Object usuario = codUsu.isEmpty() ? null : usuarioFalso(codUsu);
        return (HttpSession) objetoFalso(HttpSession.class, new InvocationHandler() {
            public Object invoke(Object proxy, java.lang.reflect.Method metodo, Object[] argumentos) {
                if ("getAttribute".equals(metodo.getName())) return ATRIBUTO_USUARIO_LOGADO.equals(argumentos[0]) ? usuario : null;
                throw new UnsupportedOperationException(metodo.getName());
            }
        });
    }

    private static Object usuarioFalso(String codUsu) throws Exception {
        return Class.forName("br.com.sankhya.modelcore.auth.AuthenticationInfo")
                .getConstructor(java.math.BigDecimal.class, String.class).newInstance(new java.math.BigDecimal(codUsu), "USUARIO " + codUsu);
    }

    private static void autenticarThread(String codUsu) throws Exception {
        Class.forName("br.com.sankhya.modelcore.auth.AuthenticationInfo").getMethod("autenticarThread", Object.class)
                .invoke(null, usuarioFalso(codUsu));
    }

    private static ServletInputStream entradaDe(byte[] corpo) {
        final ByteArrayInputStream bytes = new ByteArrayInputStream(corpo);
        return new ServletInputStream() {
            public int read() {
                return bytes.read();
            }

            public boolean isFinished() {
                return bytes.available() == 0;
            }

            public boolean isReady() {
                return true;
            }

            public void setReadListener(ReadListener ouvinte) {
                throw new UnsupportedOperationException();
            }
        };
    }

    // ------------------------------------------------------------ dubles de Connection

    /** modo: ok (duas colunas), nulo (getMetaData devolve null) ou falha (getMetaData lanca). Registra cada chamada. */
    private static java.sql.Connection conexaoDeMetadados(final String modo, final java.util.List<String> chamadas, String produto)
            throws java.sql.SQLException {
        final java.sql.DatabaseMetaData banco = (java.sql.DatabaseMetaData) conexaoDoProduto(produto).getMetaData();
        final java.sql.ResultSetMetaData metadados = (java.sql.ResultSetMetaData) objetoFalso(java.sql.ResultSetMetaData.class, new InvocationHandler() {
            private final String[][] colunas = { { "NUNOTA", "java.math.BigDecimal", "NUMBER" }, { "DTNEG", "java.sql.Timestamp", "DATE" } };

            public Object invoke(Object proxy, java.lang.reflect.Method metodo, Object[] argumentos) {
                String nome = metodo.getName();
                if ("getColumnCount".equals(nome)) return colunas.length;
                int coluna = (Integer) argumentos[0] - 1;
                if ("getColumnLabel".equals(nome)) return colunas[coluna][0];
                if ("getColumnClassName".equals(nome)) return colunas[coluna][1];
                if ("getColumnTypeName".equals(nome)) return colunas[coluna][2];
                throw new UnsupportedOperationException(nome);
            }
        });
        final java.sql.PreparedStatement comando = (java.sql.PreparedStatement) objetoFalso(java.sql.PreparedStatement.class, new InvocationHandler() {
            public Object invoke(Object proxy, java.lang.reflect.Method metodo, Object[] argumentos) throws java.sql.SQLException {
                String nome = metodo.getName();
                chamadas.add(nome + (argumentos == null ? "" : "(" + argumentos[0] + ")"));
                if ("getMetaData".equals(nome) && "rede".equals(modo)) throw new java.sql.SQLException("IO Error: Connection reset by 10.0.0.5:1521");
                if ("getMetaData".equals(nome) && "falha".equals(modo)) {
                    throw new java.sql.SQLException("ORA-00942: table or view does not exist\nlinha 2 com detalhe");
                }
                if ("getMetaData".equals(nome)) return "nulo".equals(modo) ? null : metadados;
                if (nome.startsWith("execute")) throw new IllegalStateException("executou a query");
                return null;
            }
        });
        return (java.sql.Connection) objetoFalso(java.sql.Connection.class, new InvocationHandler() {
            public Object invoke(Object proxy, java.lang.reflect.Method metodo, Object[] argumentos) {
                String nome = metodo.getName();
                if ("getMetaData".equals(nome)) return banco;
                chamadas.add(nome + (argumentos == null ? "" : "(" + argumentos[0] + ")"));
                if ("getAutoCommit".equals(nome)) return true;
                if ("isReadOnly".equals(nome)) return false;
                if ("prepareStatement".equals(nome)) return comando;
                if (nome.startsWith("create") || nome.startsWith("prepareCall")) throw new IllegalStateException("fora do prepareStatement");
                return null;
            }
        });
    }

    /** Dicionario com N tabelas (ou N colunas, a primeira com duas opcoes). Registra SQL, parametro e limites. */
    private static java.sql.Connection conexaoDoDicionario(final int quantidade, final boolean colunas, final java.util.List<String> chamadas) {
        final java.sql.PreparedStatement comando = (java.sql.PreparedStatement) objetoFalso(java.sql.PreparedStatement.class, new InvocationHandler() {
            public Object invoke(Object proxy, java.lang.reflect.Method metodo, Object[] argumentos) {
                String nome = metodo.getName();
                if ("setString".equals(nome)) chamadas.add("setString(" + argumentos[1] + ")");
                else if (argumentos != null) chamadas.add(nome + "(" + argumentos[0] + ")");
                if ("executeQuery".equals(nome)) return colunas ? linhasDasColunas(quantidade) : linhasDasTabelas(quantidade);
                return null;
            }
        });
        return (java.sql.Connection) objetoFalso(java.sql.Connection.class, new InvocationHandler() {
            public Object invoke(Object proxy, java.lang.reflect.Method metodo, Object[] argumentos) {
                if (!"prepareStatement".equals(metodo.getName())) throw new UnsupportedOperationException(metodo.getName());
                chamadas.add("prepareStatement(" + argumentos[0] + ")");
                return comando;
            }
        });
    }

    /** Linhas de TDDTAB: NOMETAB, DESCRTAB. */
    private static java.sql.ResultSet linhasDasTabelas(int quantidade) {
        java.util.List<String[]> linhas = new java.util.ArrayList<String[]>();
        for (int i = 1; i <= quantidade; i++) linhas.add(new String[] { String.format("T%03d", i), "Tabela á <b>" + i + "</b>" });
        return linhasFalsas(linhas);
    }

    /** Linhas de TDDCAM + TDDOPC: NUCAMPO, NOMECAMPO, DESCRCAMPO, TIPCAMPO, VALOR, OPCAO; o primeiro campo tem duas opcoes. */
    private static java.sql.ResultSet linhasDasColunas(int quantidade) {
        java.util.List<String[]> linhas = new java.util.ArrayList<String[]>();
        for (int i = 1; i <= quantidade; i++) {
            String nome = String.format("C%03d", i);
            if (i == 1) {
                linhas.add(new String[] { "1", nome, "Campo á", "S", "A", "Opção \"A\"" });
                linhas.add(new String[] { "1", nome, "Campo á", "S", "B", "Opção B" });
            } else {
                linhas.add(new String[] { String.valueOf(i), nome, "Campo " + i, "I", null, null });
            }
        }
        return linhasFalsas(linhas);
    }

    private static java.sql.ResultSet linhasFalsas(final java.util.List<String[]> linhas) {
        return (java.sql.ResultSet) objetoFalso(java.sql.ResultSet.class, new InvocationHandler() {
            private int atual = -1;

            public Object invoke(Object proxy, java.lang.reflect.Method metodo, Object[] argumentos) {
                String nome = metodo.getName();
                if ("next".equals(nome)) return ++atual < linhas.size();
                if ("getString".equals(nome)) return linhas.get(atual)[(Integer) argumentos[0] - 1];
                if ("close".equals(nome)) return null;
                throw new UnsupportedOperationException(nome);
            }
        });
    }

    private static java.sql.Connection conexaoDoProduto(final String produto) {
        final java.sql.DatabaseMetaData metadados = (java.sql.DatabaseMetaData) objetoFalso(java.sql.DatabaseMetaData.class, new InvocationHandler() {
            public Object invoke(Object proxy, java.lang.reflect.Method metodo, Object[] argumentos) {
                return produto;
            }
        });
        return (java.sql.Connection) objetoFalso(java.sql.Connection.class, new InvocationHandler() {
            public Object invoke(Object proxy, java.lang.reflect.Method metodo, Object[] argumentos) {
                return metadados;
            }
        });
    }

    private static Object objetoFalso(Class<?> tipo, InvocationHandler respostas) {
        return Proxy.newProxyInstance(tipo.getClassLoader(), new Class<?>[] { tipo }, respostas);
    }

    // ------------------------------------------------------------ banco falso do java:/MGEDS (compilar e preview)

    /** JNDI falso: qualquer lookup devolve o DataSource do BancoFalso. Ligado no main com a propriedade falso.banco. */
    public static class FabricaDeContextoFalsa implements javax.naming.spi.InitialContextFactory {
        public javax.naming.Context getInitialContext(java.util.Hashtable<?, ?> ambiente) {
            return (javax.naming.Context) objetoFalso(javax.naming.Context.class, new InvocationHandler() {
                public Object invoke(Object proxy, java.lang.reflect.Method metodo, Object[] argumentos) {
                    if ("lookup".equals(metodo.getName())) return BancoFalso.fonte();
                    return BancoFalso.valorPadrao(metodo.getReturnType());
                }
            });
        }
    }

    /*
     * Banco do preview: falso.banco (produto do banco, ex.: Oracle), falso.linhas (linhas de toda query) e falso.colunas
     * (nomes separados por virgula). Cada coluna devolve um valor fixo pelo tipo pedido (getString "X",
     * getBigDecimal 1...). Registra as chamadas a conexao, o SQL preparado e quantas linhas foram lidas.
     */
    static final class BancoFalso {
        private static final java.util.List<String> CHAMADAS = java.util.Collections.synchronizedList(new java.util.ArrayList<String>());
        private static final java.util.concurrent.atomic.AtomicInteger LINHAS_LIDAS = new java.util.concurrent.atomic.AtomicInteger();

        static java.util.List<String> chamadas() {
            java.util.List<String> todas = new java.util.ArrayList<String>(CHAMADAS);
            todas.add("linhasLidas=" + LINHAS_LIDAS.get());
            return todas;
        }

        static javax.sql.DataSource fonte() {
            return (javax.sql.DataSource) objetoFalso(javax.sql.DataSource.class, new InvocationHandler() {
                public Object invoke(Object proxy, java.lang.reflect.Method metodo, Object[] argumentos) {
                    return "getConnection".equals(metodo.getName()) ? conexao() : valorPadrao(metodo.getReturnType());
                }
            });
        }

        private static java.sql.Connection conexao() {
            return (java.sql.Connection) objetoFalso(java.sql.Connection.class, new InvocationHandler() {
                public Object invoke(Object proxy, java.lang.reflect.Method metodo, Object[] argumentos) throws java.sql.SQLException {
                    String nome = metodo.getName();
                    if ("getMetaData".equals(nome)) return metadadosDoBanco();
                    // Como o ojdbc no Sankhya local: abort numa thread com o interrupt marcado falha na leitura do socket.
                    if ("abort".equals(nome) && Thread.currentThread().isInterrupted()) {
                        CHAMADAS.add("abort-falhou");
                        throw new java.sql.SQLRecoverableException("Erro de ES: Socket read interrupted");
                    }
                    CHAMADAS.add(nome + (argumentos == null ? "" : "(" + argumentos[0] + ")"));
                    if ("getAutoCommit".equals(nome)) return true;
                    if ("isReadOnly".equals(nome)) return false;
                    if (nome.startsWith("prepare") || nome.startsWith("create")) return comando(argumentos == null ? "" : String.valueOf(argumentos[0]));
                    return valorPadrao(metodo.getReturnType());
                }
            });
        }

        private static java.sql.DatabaseMetaData metadadosDoBanco() {
            return (java.sql.DatabaseMetaData) objetoFalso(java.sql.DatabaseMetaData.class, new InvocationHandler() {
                public Object invoke(Object proxy, java.lang.reflect.Method metodo, Object[] argumentos) {
                    if ("getDatabaseProductName".equals(metodo.getName())) return System.getProperty("falso.banco");
                    return valorPadrao(metodo.getReturnType());
                }
            });
        }

        // Um comentario /*linhas=N*/ na query troca o falso.linhas so para ela (principal e sub com quantidades diferentes).
        private static final java.util.regex.Pattern LINHAS_DA_QUERY = java.util.regex.Pattern.compile("/\\*linhas=(\\d+)\\*/");

        private static java.sql.PreparedStatement comando(final String sql) {
            return (java.sql.PreparedStatement) objetoFalso(java.sql.PreparedStatement.class, new InvocationHandler() {
                public Object invoke(Object proxy, java.lang.reflect.Method metodo, Object[] argumentos) {
                    if ("executeQuery".equals(metodo.getName())) return linhas(sql);
                    return valorPadrao(metodo.getReturnType());
                }
            });
        }

        private static java.sql.ResultSet linhas(String sql) {
            java.util.regex.Matcher daQuery = LINHAS_DA_QUERY.matcher(sql);
            final int total = daQuery.find() ? Integer.parseInt(daQuery.group(1)) : Integer.getInteger("falso.linhas", 0);
            final String[] colunas = System.getProperty("falso.colunas", "").split(",");
            final java.sql.ResultSetMetaData metadados = (java.sql.ResultSetMetaData) objetoFalso(java.sql.ResultSetMetaData.class, new InvocationHandler() {
                public Object invoke(Object proxy, java.lang.reflect.Method metodo, Object[] argumentos) {
                    String nome = metodo.getName();
                    if ("getColumnCount".equals(nome)) return colunas.length;
                    if ("getColumnName".equals(nome) || "getColumnLabel".equals(nome)) return colunas[(Integer) argumentos[0] - 1];
                    if ("getColumnType".equals(nome)) return java.sql.Types.VARCHAR;
                    return valorPadrao(metodo.getReturnType());
                }
            });
            return (java.sql.ResultSet) objetoFalso(java.sql.ResultSet.class, new InvocationHandler() {
                private int atual;

                public Object invoke(Object proxy, java.lang.reflect.Method metodo, Object[] argumentos) {
                    String nome = metodo.getName();
                    if ("next".equals(nome)) {
                        boolean temLinha = atual++ < total;
                        if (temLinha) LINHAS_LIDAS.incrementAndGet();
                        return temLinha;
                    }
                    if ("getMetaData".equals(nome)) return metadados;
                    if ("wasNull".equals(nome)) return false;
                    return valorPadrao(metodo.getReturnType());
                }
            });
        }

        static Object valorPadrao(Class<?> tipo) {
            if (tipo == boolean.class) return false;
            if (tipo == int.class) return 1;
            if (tipo == long.class) return 1L;
            if (tipo == double.class) return 1d;
            if (tipo == float.class) return 1f;
            if (tipo == short.class) return (short) 1;
            if (tipo == byte.class) return (byte) 1;
            if (tipo == String.class || tipo == Object.class) return "X";
            if (tipo == java.math.BigDecimal.class) return java.math.BigDecimal.ONE;
            if (tipo == java.sql.Timestamp.class) return new java.sql.Timestamp(0);
            if (tipo == java.sql.Date.class) return new java.sql.Date(0);
            if (tipo == java.sql.Time.class) return new java.sql.Time(0);
            return null;
        }
    }

    // ------------------------------------------------------------ limites do preview com dubles de trabalho

    /*
     * Vagas (409 e 503), vaga liberada so no termino real, prazo com cancelamento e Thread.stop, com prazos curtos.
     * Devolve um JSON com os status de cada passo e as linhas da auditoria.
     */
    static final class TesteDosLimites {
        private static final long CURTO_MS = 300;
        static volatile boolean negarThreads;
        private static final long FOLGA_MS = 5000;
        static volatile boolean liberarTeimoso;
        static volatile long voltas;

        static String executar() throws Exception {
            StringBuilder json = new StringBuilder("{");
            json.append(vagas()).append(',').append(prazo()).append(',').append(parada()).append(',').append(teimoso())
                    .append(',').append(semThread()).append(',').append(interrompida());
            return json.append(",\"auditoria\":").append(jsonListaDeTextos(AUDITORIA)).append('}').toString();
        }

        private static Resposta rodar(int codUsu, Trabalho trabalho, long prazoMs, long prazoDoCancelamentoMs) throws InterruptedException {
            return executarComLimites(new java.math.BigDecimal(codUsu), "preview", "teste " + codUsu, trabalho, prazoMs, prazoDoCancelamentoMs);
        }

        private static Trabalho rapido() {
            return new Trabalho() {
                Resposta executar() {
                    return new Resposta(200, "{\"sucesso\":true}");
                }
            };
        }

        private static Thread emSegundoPlano(final int codUsu, final Trabalho trabalho) {
            Thread thread = new Thread(new Runnable() {
                public void run() {
                    try {
                        rodar(codUsu, trabalho, FOLGA_MS, FOLGA_MS);
                    } catch (InterruptedException interrompido) {
                        throw new IllegalStateException(interrompido);
                    }
                }
            });
            thread.start();
            return thread;
        }

        private static void esperarVagas(int quantidade) throws InterruptedException {
            long limite = System.currentTimeMillis() + FOLGA_MS;
            while (vagasOcupadas() != quantidade && System.currentTimeMillis() < limite) Thread.sleep(10);
        }

        private static int vagasOcupadas() {
            synchronized (EM_EXECUCAO) {
                return EM_EXECUCAO.size();
            }
        }

        private static String vagas() throws Exception {
            final java.util.concurrent.CountDownLatch soltar = new java.util.concurrent.CountDownLatch(1);
            Trabalho esperando = new Trabalho() {
                Resposta executar() throws Exception {
                    soltar.await();
                    return new Resposta(200, "{\"sucesso\":true}");
                }
            };
            Thread primeiro = emSegundoPlano(5, esperando);
            esperarVagas(1);
            int conflito = rodar(5, rapido(), CURTO_MS, CURTO_MS).status;
            Thread segundo = emSegundoPlano(6, esperando);
            esperarVagas(2);
            int semVaga = rodar(7, rapido(), CURTO_MS, CURTO_MS).status;
            soltar.countDown();
            primeiro.join();
            segundo.join();
            int depois = rodar(5, rapido(), CURTO_MS, CURTO_MS).status;
            return "\"conflito\":" + conflito + ",\"semVaga\":" + semVaga + ",\"depoisDeTerminar\":" + depois;
        }

        /** Thread.sleep(60000) interrompivel: o cancelamento (cancelar + interrupt) encerra dentro do prazo. */
        private static String prazo() throws Exception {
            final boolean[] cancelou = { false };
            Trabalho dorminhoco = new Trabalho() {
                Resposta executar() throws Exception {
                    Thread.sleep(60000);
                    return new Resposta(200, "{\"sucesso\":true}");
                }

                void cancelar() {
                    cancelou[0] = true;
                }
            };
            long inicio = System.currentTimeMillis();
            Resposta resposta = rodar(8, dorminhoco, CURTO_MS, FOLGA_MS);
            long duracao = System.currentTimeMillis() - inicio;
            return "\"prazo\":{\"json\":" + resposta.json + ",\"cancelou\":" + cancelou[0] + ",\"ms\":" + duracao
                    + ",\"vagasDepois\":" + vagasOcupadas() + "}";
        }

        /** Laco que ignora o interrupt: termina por Thread.stop, e a falha no "descarte" depois dele vai ao log. */
        private static String parada() throws Exception {
            Trabalho laco = new Trabalho() {
                Resposta executar() {
                    try {
                        while (true) voltas++;
                    } catch (ThreadDeath morte) {
                        throw new IllegalStateException("descarte falhou depois do stop");
                    }
                }
            };
            Resposta resposta = rodar(9, laco, CURTO_MS, CURTO_MS);
            esperarVagas(0);
            return "\"parada\":{\"json\":" + resposta.json + ",\"vagasDepois\":" + vagasOcupadas() + ",\"depois\":"
                    + rodar(9, rapido(), CURTO_MS, CURTO_MS).status + "}";
        }

        /** Laco que engole o ThreadDeath: a vaga fica ocupada (409) ate a thread terminar de verdade. */
        private static String teimoso() throws Exception {
            Trabalho teimoso = new Trabalho() {
                Resposta executar() {
                    while (!liberarTeimoso) {
                        try {
                            while (!liberarTeimoso) voltas++;
                        } catch (ThreadDeath morte) {
                            voltas = 0;
                        }
                    }
                    return new Resposta(200, "{\"sucesso\":true}");
                }
            };
            Resposta resposta = rodar(10, teimoso, CURTO_MS, CURTO_MS);
            int duranteATeimosia = rodar(10, rapido(), CURTO_MS, CURTO_MS).status;
            liberarTeimoso = true;
            esperarVagas(0);
            return "\"teimoso\":{\"json\":" + resposta.json + ",\"duranteATeimosia\":" + duranteATeimosia + ",\"depois\":"
                    + rodar(10, rapido(), CURTO_MS, CURTO_MS).status + "}";
        }

        /** A criacao da thread falha (SecurityManager que nega threads): a vaga nao pode ficar presa. */
        private static String semThread() throws Exception {
            System.setSecurityManager(new SecurityManager() {
                public void checkPermission(java.security.Permission permissao) {
                }

                public void checkAccess(ThreadGroup grupo) {
                    if (negarThreads) throw new SecurityException("thread negada pelo teste");
                }
            });
            negarThreads = true;
            Resposta resposta;
            try {
                resposta = rodar(11, rapido(), CURTO_MS, CURTO_MS);
            } finally {
                negarThreads = false;
            }
            return "\"semThread\":{\"status\":" + resposta.status + ",\"vagasDepois\":" + vagasOcupadas() + ",\"depois\":"
                    + rodar(11, rapido(), CURTO_MS, CURTO_MS).status + "}";
        }

        /** A requisicao e interrompida enquanto espera: auditada, e o trabalho cancelado termina e solta a vaga. */
        private static String interrompida() throws Exception {
            final Trabalho dorminhoco = new Trabalho() {
                Resposta executar() throws Exception {
                    Thread.sleep(60000);
                    return new Resposta(200, "{\"sucesso\":true}");
                }
            };
            final boolean[] lancou = { false };
            Thread requisicao = new Thread(new Runnable() {
                public void run() {
                    try {
                        rodar(13, dorminhoco, FOLGA_MS, FOLGA_MS);
                    } catch (InterruptedException esperado) {
                        lancou[0] = true;
                    }
                }
            });
            requisicao.start();
            esperarVagas(1);
            requisicao.interrupt();
            requisicao.join();
            esperarVagas(0);
            return "\"interrompida\":{\"lancou\":" + lancou[0] + ",\"vagasDepois\":" + vagasOcupadas() + "}";
        }
    }
}
