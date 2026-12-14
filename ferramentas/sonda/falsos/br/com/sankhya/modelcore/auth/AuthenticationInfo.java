package br.com.sankhya.modelcore.auth;

import java.math.BigDecimal;

/**
 * Falso do AuthenticationInfo do ERP para o verificador do index.jsp. getCurrentOrNull devolve o usuario posto na
 * "thread" pelo teste: o JSP nao pode usa-lo (DESENHO 1.6, regra 1), e o teste prova que sem sessao a resposta e 401.
 */
public class AuthenticationInfo {
    private static AuthenticationInfo daThread;
    private final BigDecimal codUsu;
    private final String nome;

    public AuthenticationInfo(BigDecimal codUsu, String nome) {
        this.codUsu = codUsu;
        this.nome = nome;
    }

    public BigDecimal getUserID() {
        return codUsu;
    }

    public String getName() {
        return nome;
    }

    public static AuthenticationInfo getCurrentOrNull() {
        return daThread;
    }

    public static void autenticarThread(Object usuario) {
        daThread = (AuthenticationInfo) usuario;
    }
}
