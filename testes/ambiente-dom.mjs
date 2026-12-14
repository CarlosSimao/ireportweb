// DOMParser e XMLSerializer do navegador, no Node, pelo @xmldom/xmldom. A versão 0.8 aceita XML malformado só com
// aviso; aqui todo aviso ou erro vira exceção, como o parsererror do navegador.

import { DOMParser as DOMParserDoXmldom, XMLSerializer } from '@xmldom/xmldom';

function lancar(mensagem) {
  throw new Error(mensagem);
}

class DOMParserEstrito {
  parseFromString(texto, tipo) {
    const errorHandler = { warning: lancar, error: lancar, fatalError: lancar };
    return new DOMParserDoXmldom({ locator: {}, errorHandler }).parseFromString(texto, tipo);
  }
}

globalThis.DOMParser = DOMParserEstrito;
globalThis.XMLSerializer = XMLSerializer;
