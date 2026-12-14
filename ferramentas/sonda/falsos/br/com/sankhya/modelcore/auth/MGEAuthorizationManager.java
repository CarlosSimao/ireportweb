package br.com.sankhya.modelcore.auth;

import java.math.BigDecimal;

/**
 * Falso da API de permissao do ERP (mesmas assinaturas da API do Sankhya 4.36). As siglas concedidas vem da
 * propriedade falso.siglas (ex.: "C", "IC", "A"); "erro" faz a consulta lancar, como uma falha do ERP.
 */
public class MGEAuthorizationManager {
    public static final String RECURSO_ESPERADO = "br.com.sankhya.core.cfg.RelFormatados";

    public static MGEResourceAuthorization getMGEResourceAuthorization(String recurso, BigDecimal codUsu) throws Exception {
        String siglas = System.getProperty("falso.siglas", "");
        if ("erro".equals(siglas)) throw new Exception("falha simulada da API de permissao");
        return new MGEResourceAuthorization(RECURSO_ESPERADO.equals(recurso) ? siglas : "");
    }

    public static class MGEResourceAuthorization {
        private final String siglas;

        public MGEResourceAuthorization(String siglas) {
            this.siglas = siglas;
        }

        public boolean hasAuthorization(String sigla) {
            return siglas.contains(sigla);
        }
    }
}
