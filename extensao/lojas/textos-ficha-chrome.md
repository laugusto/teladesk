# TelaDesk — textos prontos para a Chrome Web Store

> O Leandro aprovou pagar a taxa única de US$ 5 da conta de desenvolvedor do Chrome.
> Mesmo pacote do Edge: `TelaDesk-Extensao-Lojas-1.0.0.zip` (manifest.json na raiz).

## Nome / título
TelaDesk — Controle no navegador

## Descrição curta (resumo, máx. 132 caracteres)
Com aprovação do dono da tela, permite ao TelaDesk controlar só dentro da aba escolhida do Chrome. Opcional e revogável.

## Categoria sugerida
Produtividade (Productivity) — alternativa: Ferramentas (Tools)

## Idioma da ficha
Português (Brasil)

## Descrição completa
O TelaDesk é um software 100% web para compartilhar tela ponto a ponto, sem instalar nada: compartilhar, assistir, conversar no chat da sessão, convidar com link e guiar a outra pessoa com o ponteiro funcionam direto no navegador, em https://laugusto.github.io/teladesk/

Esta extensão é o conector opcional para um passo a mais. Quando o dono da tela aprova na sessão, a outra pessoa passa a clicar e digitar de verdade dentro da aba escolhida do Google Chrome — útil para suporte em sistemas web, treinamento e ajuda remota guiada.

Sem a extensão, o navegador não permite mexer no mouse/teclado de outra aba: nesse caso, o TelaDesk guia com ponteiro e quem clica é o dono da tela. Com a extensão, o controle acontece só dentro da aba aprovada, com indicador visível e revogação a qualquer momento.

A extensão não controla o Windows, a área de trabalho nem outros programas. Não usa executável nem host nativo. Não coleta histórico de navegação nem conteúdo das páginas.

## Finalidade única (single purpose — colar no formulário de privacidade)
Permitir, com aprovação do dono da tela, que a pessoa autorizada numa sessão TelaDesk clique e digite dentro da aba aprovada do Chrome, de forma revogável. Nada além disso.

## Justificativa das permissões (colar uma a uma no formulário)

### debugger
Necessária para a função principal e única da extensão: injetar eventos de mouse e teclado (Input.dispatchMouseEvent / Input.dispatchKeyEvent) na aba que o dono da tela aprovou explicitamente numa sessão TelaDesk. Sem essa permissão, o navegador não oferece nenhuma forma de a pessoa autorizada clicar/digitar dentro da aba. O debugger só é anexado após aprovação do dono da tela, o Chrome mostra o aviso de depuração, o ícone mostra selo ON, e revogar na sessão ou no popup desanexa imediatamente. Nenhum evento é injetado sem aprovação. A extensão não lê conteúdo da página, não coleta dados de navegação e não acessa outras abas.

### tabs
Necessária para identificar a aba aprovada/escolhida para controle e mostrar o título dela ao dono da tela no popup, para ele saber exatamente qual aba está sendo controlada. Também permite encerrar o controle se a aba for fechada. Não é usada para coletar histórico nem monitorar navegação.

### storage
Necessária para guardar temporariamente, só no navegador, o estado da sessão de controle (aba aprovada e se o controle está ativo), caso o service worker reinicie durante a sessão. Não guarda dados pessoais, histórico ou conteúdo de páginas.

### externally_connectable (só https://laugusto.github.io/*)
Somente a página oficial do TelaDesk pode falar com a extensão. Nenhum outro site pode enviar comandos. Mesmo a página oficial só consegue ativar o controle depois da aprovação explícita do dono da tela na sessão. (Declarar se o formulário pedir justificativa de host/conexões.)

## Uso de dados (Data usage — declarar no formulário)
- A extensão NÃO coleta dados do usuário: marcar "não coleto dados" / nenhum tipo de dado coletado, conforme as opções do formulário.
- Certificações: não vende nem transfere dados a terceiros; não usa dados para finalidade diferente da finalidade única; não usa dados para crédito/empréstimo.
- Política de privacidade: https://laugusto.github.io/teladesk/privacidade-extensao.html

## Notas para o revisor (colar em "Notes for reviewer" / instruções de teste)
1. Abra https://laugusto.github.io/teladesk/ no Chrome, crie conta/entrar e compartilhe a tela em um computador; em outro navegador/computador, entre na sessão pelo convite com link.
2. Sem a extensão, o visitante usa "Solicitar guiar com ponteiro" e só o ponteiro aparece.
3. Com a extensão instalada no computador que compartilha, o visitante usa "Solicitar controle no navegador"; o dono da tela aprova explicitamente.
4. Só após a aprovação a extensão anexa o debugger na aba aprovada e injeta mouse/teclado. O aviso de depuração do Chrome e o selo ON no ícone ficam visíveis.
5. Revogar na sessão ou clicar em "Encerrar controle agora" no popup desanexa imediatamente.
6. A extensão não controla o sistema operacional nem outros programas, não usa host nativo e só aceita mensagens de https://laugusto.github.io/*.

## Imagens exigidas pelo Chrome
- Ícone da loja: 128x128 (já no pacote: `pacote/icons/icon128.png`).
- Capturas de tela: pelo menos 1, em 1280x800 ou 640x400 — seguir `capturas.md` (roteiro de capturas reais, sem código de sessão ou e-mail visível). No Chrome as capturas são obrigatórias, diferente do Edge.
- Bloco promocional pequeno (opcional): 440x280 — arquivo `promo-chrome-440x280.png` nesta pasta.
