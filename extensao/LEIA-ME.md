# TelaDesk — extensão de controle no navegador (opcional)

O TelaDesk é **100% web, sem instalador**: compartilhar tela, assistir, chat,
convite com link, ponteiro remoto e guiar com ponteiro funcionam só no
navegador, sem esta extensão.

Esta extensão é o **conector opcional** para um passo a mais: com a aprovação
do dono da tela na sessão, a outra pessoa passa a controlar **só dentro da
aba escolhida** do Chrome/Edge (mouse e teclado injetados na página via
`chrome.debugger`). Ela **não** controla o sistema operacional nem outros
programas, não usa executável e não usa host nativo.

## Instalar manualmente (enquanto não está na loja)

1. Baixe `TelaDesk-Extensao.zip` no site oficial e descompacte.
2. No Chrome, abra `chrome://extensions` (no Edge, `edge://extensions`).
3. Ligue o **Modo do desenvolvedor**.
4. Clique em **Carregar sem compactação** e selecione a pasta
   `teladesk-extensao` descompactada (a que contém `manifest.json`).
5. Volte ao TelaDesk e recarregue a página: o estado da extensão aparece na
   sessão. Para testar o controle, deixe aberta a aba que será controlada
   (não a aba do TelaDesk) e aprove o pedido na sessão.

Passo futuro: publicar na Chrome Web Store e no Edge Add-ons para instalar
com um clique — ainda não está nas lojas.

## Permissões (mínimas)

- `debugger`: injetar mouse/teclado na aba aprovada (`Input.dispatch*`).
  Enquanto anexado, o Chrome mostra o aviso de depuração na aba e o ícone
  da extensão fica com selo **ON**; revogar na sessão (ou no popup) desanexa
  na hora.
- `tabs`: identificar a aba ativa/escolhida e mostrar o título dela.
- `storage`: guardar o estado da sessão de controle (aba/sessão) se o
  service worker reiniciar.
- `externally_connectable`: só `https://laugusto.github.io/*` (site oficial)
  pode falar com a extensão. Sem aprovação do dono da tela, nenhum evento é
  injetado.
