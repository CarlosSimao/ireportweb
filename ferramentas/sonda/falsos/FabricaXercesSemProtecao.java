import javax.xml.XMLConstants;
import javax.xml.parsers.ParserConfigurationException;
import org.xml.sax.SAXNotRecognizedException;
import org.xml.sax.SAXNotSupportedException;

/**
 * Xerces do servidor com o processamento seguro desligado, como um parser configurado sem limite de expansao.
 * Injetado no teste por -Djavax.xml.parsers.SAXParserFactory: prova que o index.jsp liga o limite por conta propria,
 * sem depender do padrao do parser (o Xerces do WildFly e o do JDK ja vem com ele ligado).
 */
public class FabricaXercesSemProtecao extends org.apache.xerces.jaxp.SAXParserFactoryImpl {
    public FabricaXercesSemProtecao() throws ParserConfigurationException, SAXNotRecognizedException, SAXNotSupportedException {
        setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, false);
    }
}
