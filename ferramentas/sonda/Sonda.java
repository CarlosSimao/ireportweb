import java.io.File;
import java.util.HashMap;
import java.util.Map;

import net.sf.jasperreports.engine.JREmptyDataSource;
import net.sf.jasperreports.engine.JasperCompileManager;
import net.sf.jasperreports.engine.JasperExportManager;
import net.sf.jasperreports.engine.JasperFillManager;
import net.sf.jasperreports.engine.JasperPrint;
import net.sf.jasperreports.engine.JasperReport;
import net.sf.jasperreports.engine.design.JasperDesign;
import net.sf.jasperreports.engine.xml.JRXmlLoader;

/**
 * Carrega e compila cada JRXML no JasperReports 4.0.0, com os jars do servidor no classpath.
 * Saída, uma linha por arquivo: "OK\tcaminho" ou "FALHA\tcaminho\tetapa\tmensagem".
 * Com -Dsonda.pastaDeModelos=<pasta>, também preenche (uma linha vazia) com PDIR_MODELO apontando para a pasta,
 * como o ERP faz, e exporta o PDF: serve para provar o que a imagem faz com o arquivo presente ou ausente e que
 * gráficos e códigos de barras são desenhados com os jars do servidor.
 */
public class Sonda {

    private static final int TAMANHO_MAXIMO_DA_MENSAGEM = 400;

    public static void main(String[] caminhos) {
        for (String caminho : caminhos) {
            System.out.println(verificar(caminho));
        }
    }

    private static String verificar(String caminho) {
        String etapa = "load";
        try {
            JasperDesign desenho = JRXmlLoader.load(new File(caminho));
            etapa = "compile";
            JasperReport relatorio = JasperCompileManager.compileReport(desenho);
            String pastaDeModelos = System.getProperty("sonda.pastaDeModelos");
            if (pastaDeModelos != null) {
                etapa = "fill";
                Map<String, Object> parametros = new HashMap<String, Object>();
                parametros.put("PDIR_MODELO", pastaDeModelos + File.separator);
                JasperPrint impressao = JasperFillManager.fillReport(relatorio, parametros, new JREmptyDataSource(1));
                // Gráfico e código de barras só são desenhados (JFreeChart, barbecue, barcode4j) na exportação.
                etapa = "export";
                JasperExportManager.exportReportToPdf(impressao);
            }
            return "OK\t" + caminho;
        } catch (Throwable falha) {
            return "FALHA\t" + caminho + "\t" + etapa + "\t" + mensagemDaCausaRaiz(falha);
        }
    }

    private static String mensagemDaCausaRaiz(Throwable falha) {
        Throwable raiz = falha;
        while (raiz.getCause() != null) {
            raiz = raiz.getCause();
        }
        String mensagem = (raiz.getClass().getSimpleName() + ": " + raiz.getMessage()).replaceAll("\\s+", " ");
        return mensagem.length() > TAMANHO_MAXIMO_DA_MENSAGEM ? mensagem.substring(0, TAMANHO_MAXIMO_DA_MENSAGEM) : mensagem;
    }
}
