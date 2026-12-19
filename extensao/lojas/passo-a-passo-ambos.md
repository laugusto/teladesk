# TelaDesk — passo a passo para publicar a extensão nas duas lojas

Mesmo pacote para as duas: `TelaDesk-Extensao-Lojas-1.0.0.zip`.
Privacidade (colar nas duas): https://laugusto.github.io/teladesk/privacidade-extensao.html
Ninguém cria conta, paga ou submete pelo Leandro — login e pagamento são dele.

---

## 1) Microsoft Edge Add-ons — gratuito
Textos: `textos-ficha-edge.md` · Checklist detalhado: `checklist-edge.md`

1. Entrar no Partner Center do Microsoft Edge Add-ons com a conta Microsoft e registrar-se como desenvolvedor (gratuito).
2. Criar nova extensão e enviar `TelaDesk-Extensao-Lojas-1.0.0.zip`.
3. Colar nome, descrição curta, descrição completa, categoria Produtividade e os 7 termos de busca de `textos-ficha-edge.md`.
4. Colar a URL da privacidade e declarar que não há coleta/venda de dados.
5. Colar as justificativas de permissões (especialmente `debugger`) e as notas para o revisor.
6. Enviar o logo `logo-loja-300x300.png`. Capturas são opcionais no Edge (roteiro em `capturas.md`, se quiser incluir).
7. Enviar para certificação/revisão e aguardar. Pode demorar e podem pedir ajustes por causa do `debugger`; sem prazo nem aprovação garantidos.
8. Ao aprovar: copiar o link público da loja e o novo ID da extensão e passar para a Muse atualizar o botão "Instalar extensão" do site.

## 2) Chrome Web Store — taxa única de US$ 5 (aprovada pelo Leandro)
Textos: `textos-ficha-chrome.md` · Checklist detalhado: `checklist-chrome.md`

1. Ativar verificação em duas etapas na conta Google (exigida para publicar).
2. Acessar o Chrome Web Store Developer Dashboard, aceitar o acordo de desenvolvedor e pagar a taxa única de US$ 5.
3. Confirmar o e-mail de contato do desenvolvedor no painel.
4. "Novo item" e enviar o mesmo `TelaDesk-Extensao-Lojas-1.0.0.zip`.
5. Ficha da loja: colar nome, descrição curta, descrição completa, categoria Produtividade e idioma Português (Brasil) de `textos-ficha-chrome.md`.
6. Enviar ícone 128x128 (já no pacote), capturas de tela obrigatórias (pelo menos 1, 1280x800 ou 640x400, roteiro em `capturas.md`) e, se quiser, o bloco promocional `promo-chrome-440x280.png`.
7. Privacidade: colar finalidade única, justificativa de cada permissão (especialmente `debugger`), declarar que não coleta dados, marcar as certificações e colar a URL da privacidade.
8. Colar as notas/instruções de teste para o revisor.
9. Distribuição pública e enviar para revisão. Pode demorar e podem pedir ajustes; sem prazo nem aprovação garantidos.
10. Ao aprovar: copiar o link público da loja e o ID da extensão (diferente do ID do Edge) e passar para a Muse atualizar o botão "Instalar extensão" do site.

---

## Se qualquer loja pedir ajustes
Mandar o texto do relatório/e-mail para a Muse, que prepara a correção exatamente no ponto apontado, sobe a versão do manifest se for reenviar pacote, e o Leandro resubmete.
Até as lojas aprovarem, o download manual do .zip continua no site.
