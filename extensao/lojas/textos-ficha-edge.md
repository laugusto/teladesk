# TelaDesk — textos prontos para o Microsoft Edge Add-ons

> Edge Add-ons (gratuito). Chrome Web Store também aprovada (US$ 5): ver `textos-ficha-chrome.md`.

## Nome / título
TelaDesk — Controle no navegador

## Descrição curta
Com aprovação do dono da tela, permite ao TelaDesk controlar só dentro da aba escolhida do Edge. Opcional e revogável.

## Categoria sugerida
Produtividade (alternativa: Ferramentas / Acessibilidade, se a loja oferecer e fizer mais sentido na tela de envio)

## Descrição completa
O TelaDesk é um software 100% web para compartilhar tela ponto a ponto, sem instalar nada: compartilhar, assistir, conversar no chat da sessão, convidar com link e guiar a outra pessoa com o ponteiro funcionam direto no navegador, em https://laugusto.github.io/teladesk/

Esta extensão é o conector opcional para um passo a mais. Quando o dono da tela aprova na sessão, a outra pessoa passa a clicar e digitar de verdade dentro da aba escolhida do Microsoft Edge — útil para suporte em sistemas web, treinamento e ajuda remota guiada.

Sem a extensão, o navegador não permite mexer no mouse/teclado de outra aba: nesse caso, o TelaDesk guia com ponteiro e quem clica é o dono da tela. Com a extensão, o controle acontece só dentro da aba aprovada, com indicador visível e revogação a qualquer momento.

A extensão não controla o Windows, a área de trabalho nem outros programas. Não usa executável nem host nativo. Não coleta histórico de navegação nem conteúdo das páginas.

Recomendamos usar o Microsoft Edge como navegador principal do TelaDesk, especialmente no computador que vai ser controlado.

## Justificativa das permissões (colar na revisão)

### debugger
Necessária para a função principal e única da extensão: injetar eventos de mouse e teclado (Input.dispatchMouseEvent / Input.dispatchKeyEvent) na aba que o dono da tela aprovou explicitamente numa sessão TelaDesk. Sem essa permissão, o navegador não oferece nenhuma forma de a pessoa autorizada clicar/digitar dentro da aba. O debugger só é anexado após aprovação do dono da tela, o Edge mostra o aviso de depuração, o ícone mostra selo ON, e revogar na sessão ou no popup desanexa imediatamente. Nenhum evento é injetado sem aprovação. A extensão não lê conteúdo da página, não coleta dados de navegação e não acessa outras abas.

### tabs
Necessária para identificar a aba aprovada/escolhida para controle e mostrar o título dela ao dono da tela no popup, para ele saber exatamente qual aba está sendo controlada. Também permite encerrar o controle se a aba for fechada. Não é usada para coletar histórico nem monitorar navegação.

### storage
Necessária para guardar temporariamente, só no navegador, o estado da sessão de controle (aba aprovada e se o controle está ativo), caso o service worker reinicie durante a sessão. Não guarda dados pessoais, histórico ou conteúdo de páginas.

### externally_connectable (só https://laugusto.github.io/*)
Somente a página oficial do TelaDesk pode falar com a extensão. Nenhum outro site pode enviar comandos. Mesmo a página oficial só consegue ativar o controle depois da aprovação explícita do dono da tela na sessão.

## Finalidade única (single purpose)
Permitir, com aprovação do dono da tela, que a pessoa autorizada numa sessão TelaDesk clique e digite dentro da aba aprovada do Edge, de forma revogável. Nada além disso.

## Coleta de dados (declarar na ficha)
A extensão não coleta, não vende e não compartilha dados pessoais, histórico de navegação ou conteúdo de páginas. Estado temporário da sessão fica só no navegador. Política de privacidade: https://laugusto.github.io/teladesk/privacidade-extensao.html

## Notas para o revisor (colar em "Notes for certification" / observações)
1. Abra https://laugusto.github.io/teladesk/ no Edge, crie conta/entrar e compartilhe a tela em um computador; em outro navegador/computador, entre na sessão pelo convite com link.
2. Sem a extensão, o visitante usa "Solicitar guiar com ponteiro" e só o ponteiro aparece.
3. Com a extensão instalada no computador que compartilha, o visitante usa "Solicitar controle no navegador"; o dono da tela aprova explicitamente.
4. Só após a aprovação a extensão anexa o debugger na aba aprovada e injeta mouse/teclado. O aviso de depuração do Edge e o selo ON no ícone ficam visíveis.
5. Revogar na sessão ou clicar em "Encerrar controle agora" no popup desanexa imediatamente.
6. A extensão não controla o sistema operacional nem outros programas, não usa host nativo e só aceita mensagens de https://laugusto.github.io/*.

## Termos de busca (até 7, máx. 30 caracteres cada — colar no Partner Center)
1. compartilhamento de tela
2. controle remoto
3. suporte remoto
4. tela compartilhada
5. acesso remoto navegador
6. ajuda remota
7. teladesk

## Logo da loja
`logo-loja-300x300.png` (300x300, tamanho recomendado pelo Edge Add-ons; mínimo é 128x128).
