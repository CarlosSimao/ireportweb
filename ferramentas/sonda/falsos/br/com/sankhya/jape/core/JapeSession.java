package br.com.sankhya.jape.core;

/** Falso da JapeSession do ERP: conta aberturas e fechamentos para o teste conferir o close no finally. */
public class JapeSession {
    public static int abertas;
    public static int fechadas;

    public static SessionHandle open() {
        abertas++;
        return new SessionHandle();
    }

    public static void close(SessionHandle sessao) {
        fechadas++;
    }

    public static class SessionHandle {
    }
}
