# iReportWeb

Editor visual de relatórios para o Sankhya, que funciona direto no navegador. Com ele você cria e ajusta os
relatórios da tela **Relatórios Formatados** do jeito que fazia no iReport: arrastando campos, textos, imagens e
gráficos numa página, sem instalar nada no computador.

![Editor com um relatório de exemplo aberto, no tema claro](docs/imagens/editor-claro.png)
_Editor com o relatório de exemplo "Pedido de Venda" aberto._

## Para que serve

O iReport, programa usado há anos para desenhar os relatórios do Sankhya, está desatualizado e precisa ser instalado
em cada computador. O iReportWeb faz o mesmo trabalho dentro do próprio Sankhya, como um painel (dashboard): você abre,
edita e salva o relatório sem sair do sistema e sem copiar arquivos de um lado para o outro.

## O que dá para fazer

- **Criar e editar relatórios visualmente.** Arraste da paleta textos, campos, imagens, linhas, retângulos, quadros e
  subrelatórios para a página. Mova, redimensione, alinhe e distribua os elementos com o mouse ou o teclado, com régua,
  grade e guias.
- **Abrir e salvar direto no Sankhya.** O botão **Abrir do Sankhya** lista os seus Relatórios Formatados; ao salvar, o
  editor guarda antes uma cópia de segurança do arquivo como estava e confere se o Sankhya recebeu o conteúdo certo.
  Também dá para abrir arquivos `.jrxml` do computador e baixar uma cópia.
- **Ver o resultado em PDF.** A aba **Preview** gera o relatório com os dados do Sankhya, para conferir antes de
  publicar.
- **Ser avisado do que não vai funcionar.** O editor confere o relatório enquanto você trabalha e avisa o que a versão
  do Sankhya não aceita, com a explicação e um clique que leva ao elemento com problema. Arquivos feitos em versões mais
  novas do iReport ou do Jaspersoft Studio são ajustados automaticamente na abertura, com aviso.
- **Gráficos e código de barras.** Gráficos de pizza, barras e linhas, e códigos de barras (Code128, EAN-13 e outros).
- **Montar fórmulas com ajuda.** O editor de expressões lista os campos, parâmetros e variáveis do relatório e traz
  fórmulas prontas (data, valor em reais, texto sem nulo, linhas zebradas).
- **Escrever a consulta (SQL) com ajuda.** O editor da consulta sugere tabelas e colunas do Sankhya e lê os campos que a
  consulta devolve, sem executá-la.
- **Trabalhar com vários relatórios ao mesmo tempo**, em abas, e abrir o subrelatório com um duplo clique.
- **Não perder o trabalho.** As alterações não salvas ficam guardadas no navegador e podem ser recuperadas se a
  página for fechada por engano.
- **Tema claro ou escuro** e atalhos de teclado para quase tudo (a tecla **?** mostra a lista).

![O mesmo editor no tema escuro](docs/imagens/editor-escuro.png)
_Tema escuro._

![Paleta de elementos, árvore do relatório e painel de propriedades](docs/imagens/paineis.png)
_À esquerda, a paleta e a árvore do relatório; à direita, as propriedades do elemento selecionado._

![Editor de expressões com a lista de campos e fórmulas prontas](docs/imagens/editor-de-expressao.png)
_Editor de expressões: campos do relatório, fórmulas prontas e avisos enquanto se digita._

![Lista de avisos de compatibilidade com a versão do Sankhya](docs/imagens/aviso-de-compatibilidade.png)
_Avisos de compatibilidade: o clique num aviso seleciona o elemento com problema._

![Aba Preview com o PDF gerado](docs/imagens/preview-pdf.png)
_Aba Preview com o PDF do relatório de exemplo (dados fictícios)._

## Atalhos mais usados

| Atalho                | O que faz                          |
| --------------------- | ---------------------------------- |
| Ctrl+O                | Abrir arquivo                      |
| Ctrl+S                | Salvar (no Sankhya, se veio de lá) |
| Ctrl+Z / Ctrl+Y       | Desfazer / refazer                 |
| Ctrl+C / Ctrl+V       | Copiar / colar                     |
| Ctrl+D                | Duplicar                           |
| Setas                 | Mover o elemento selecionado       |
| Alt+1 / Alt+2 / Alt+3 | Designer / XML / Preview           |
| ?                     | Lista completa de atalhos          |

## Como instalar no Sankhya

Quem instala precisa ter acesso ao **Construtor de Componentes de BI** e à **Autorização de Customizações**.

1. Baixe o arquivo **`iReportWeb.zip`** na página de [Releases](../../releases) (ou na raiz deste repositório).
2. No Sankhya, abra o **Construtor de Componentes de BI** e crie um componente do tipo **HTML5** com o título
   **iReportWeb**.
3. Envie o `iReportWeb.zip` e informe `index/index.jsp` como página de entrada. Salve.
4. Abra a tela **Autorização de Customizações** e libere o componente. Sem esse passo, o Sankhya mostra "acesso
   negado" ao abrir.
5. Pronto: abra o componente como qualquer outro painel do Sankhya.

Para atualizar para uma versão nova, envie o zip novo **no mesmo componente**, em vez de criar outro.

## Requisitos e limites

- **Navegador:** Chrome, Edge, Firefox ou Safari atualizados. Em janelas com menos de 800 px de largura o editor
  avisa que a área é pequena; recolha o menu do Sankhya para ganhar espaço.
- **Quem pode usar:** qualquer usuário que entra no Sankhya consegue abrir e editar. Para **abrir e salvar no Sankhya**,
  o usuário precisa de acesso à tela **Relatórios Formatados**; para **gerar o PDF**, da permissão de incluir ou alterar
  nessa tela.
- **Versão dos relatórios:** o editor trabalha no formato que o Sankhya entende (JasperReports 4). Arquivos de versões
  muito novas do Jaspersoft Studio (7 em diante) não abrem.
- **Pré-visualização:** é uma amostra para conferência (até 500 linhas, 50 páginas e 30 segundos). O resultado final é
  o da tela Relatórios Formatados.
- **Só relatórios da tela Relatórios Formatados:** relatórios de outros tipos (nota fiscal, boleto e semelhantes) não
  aparecem no **Abrir do Sankhya**.
- **SQL Server:** o editor não foi testado num Sankhya com SQL Server; nele, a leitura automática dos campos da
  consulta fica desligada, e os campos são criados à mão.
- **Comentários no arquivo:** o Sankhya devolve o relatório reescrito, sem comentários nem linhas em branco. O editor
  avisa quando isso acontece.
- **Nomes de arquivo com acento** não podem ser salvos no Sankhya pelo editor; renomeie o arquivo ou use **Baixar
  cópia**.

## Perguntas frequentes

**Preciso instalar alguma coisa no computador?**
Não. O editor roda no navegador, dentro do Sankhya.

**Posso estragar um relatório que já funciona?**
Antes de salvar no Sankhya, o editor baixa uma cópia do arquivo como estava e se recusa a salvar se o relatório tiver
erro que impeça o uso. Se alguém tiver mudado o relatório depois que você o abriu, ele avisa antes de sobrescrever.

**Funciona com os relatórios que eu já fiz no iReport?**
Sim. Abra o `.jrxml` pelo botão **Abrir** ou pelo **Abrir do Sankhya**. O que o editor ainda não desenha (por exemplo,
tabelas cruzadas) aparece marcado na página e é mantido intacto ao salvar; esses itens podem ser editados pela aba
**XML**.

**O preview mostra dados reais?**
Sim, com os dados do Sankhya e as permissões do usuário que está usando o editor. A consulta é somente leitura.

**Fechei a página sem salvar. Perdi tudo?**
Provavelmente não. Ao abrir o editor de novo, ele oferece **Recuperar rascunho** (rascunhos ficam guardados por 7
dias, no navegador onde foram feitos).

**O preview diz que o relatório "não gerou páginas". O que é isso?**
A consulta (SQL) do relatório não trouxe nenhuma linha com os parâmetros informados. Confira os filtros da aba
**Preview** e se existem dados para o período escolhido.

**Aparecem muitos avisos de "fonte fora do servidor". É grave?**
Não. Significa que a fonte usada no relatório (por exemplo, Arial) não está instalada no servidor do Sankhya, e no PDF
ela é trocada por outra parecida. O relatório continua funcionando; o aviso só serve para você saber que a aparência do
PDF pode mudar um pouco.

**O Sankhya não compila o meu relatório por causa do `R$` numa fórmula. O que fazer?**
Em relatórios com a linguagem **Groovy**, um texto entre aspas duplas com um `$` solto, como `"R$ "`, não compila. O
editor avisa antes de você ir ao servidor. Escreva `"R\$ "` ou use aspas simples (`'R$ '`).

## Licença

[MIT](LICENSE). Os esquemas do JasperReports 4.0.0 usados pelo editor têm licença própria (LGPL v3), descrita no
arquivo [NOTICE](NOTICE).
