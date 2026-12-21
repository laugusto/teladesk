# Checklist — publicar a extensão TelaDesk na Chrome Web Store (taxa única US$ 5 aprovada)

## Antes de começar
- [ ] Pacote pronto: `TelaDesk-Extensao-Lojas-1.0.0.zip` (mesmo zip do Edge, manifest.json na raiz)
- [ ] Textos prontos: `textos-ficha-chrome.md`
- [ ] Privacidade publicada: https://laugusto.github.io/teladesk/privacidade-extensao.html
- [ ] Ícone 128x128 no pacote; bloco promocional opcional: `promo-chrome-440x280.png`
- [ ] Capturas obrigatórias no Chrome (pelo menos 1, 1280x800 ou 640x400): seguir `capturas.md`
- [ ] Conta Google com verificação em duas etapas ativada (exigida para publicar)
- [ ] Cartão para a taxa única de registro de desenvolvedor: US$ 5

## Conta e pagamento (Leandro faz; ninguém paga/submete por ele)
1. [ ] Acessar o Chrome Web Store Developer Dashboard com a conta Google dele e aceitar o acordo de desenvolvedor.
2. [ ] Pagar a taxa única de registro de US$ 5.
3. [ ] Confirmar e-mail de contato do desenvolvedor no painel.

## Envio da extensão
4. [ ] "Novo item" e enviar `TelaDesk-Extensao-Lojas-1.0.0.zip`.
5. [ ] Ficha da loja: colar nome, descrição curta, descrição completa, categoria Produtividade e idioma Português (Brasil) de `textos-ficha-chrome.md`.
6. [ ] Enviar ícone, capturas de tela e, se quiser, o bloco promocional 440x280.
7. [ ] Privacidade: colar finalidade única, justificativa de cada permissão (especialmente `debugger`), declarar que não coleta dados, marcar as certificações e colar a URL da privacidade.
8. [ ] Notas para o revisor: colar as instruções de teste de `textos-ficha-chrome.md`.
9. [ ] Distribuição: público, regiões padrão (ou restringir ao Brasil, se preferir).
10. [ ] Revisar tudo e enviar para revisão.

## O que esperar
- A revisão pode demorar e pode pedir ajustes, principalmente por causa da permissão `debugger`. Não há prazo garantido nem aprovação garantida.
- Se pedirem ajustes: ler o e-mail/relatório, corrigir exatamente o ponto apontado, aumentar a versão no manifest se reenviar pacote, e resubmeter. Avisar a Muse com o texto do relatório para preparar a correção.
- Não apagar o download manual do site até a loja aprovar.

## Depois que aprovar
- [ ] Copiar o link público da extensão na Chrome Web Store e o ID da extensão (o ID muda ao publicar na loja e é diferente do ID do Edge).
- [ ] Avisar a Muse com link + ID para atualizar o site/artefato: botão "Instalar extensão" no Chrome apontando para a loja, clicar e instalar sem baixar zip.
- [ ] Testar em Chrome limpo: instalar pela loja, compartilhar tela, solicitar controle, aprovar e clicar/digitar na aba.

## Publicada (21/12/2026)
- Status no painel do desenvolvedor, captura do Leandro: **Publicada - público**.
- ID da extensão no Chrome: `pppbjaildaoidakbbahnlebopabgbmhn`
- Link público oficial, verificado em 21/12/2026: https://chromewebstore.google.com/detail/pppbjaildaoidakbbahnlebopabgbmhn (versão 1.0.0 na loja)
- Site e espaço atualizados em 21/12/2026: `CHROME_WEBSTORE_URL` preenchida, botão "Instalar extensão" por navegador (Chrome -> Chrome Web Store, Edge -> Edge Add-ons), detecção reconhecendo também o ID do Chrome além de manual e Edge, zip manual como alternativa.
- Pendente do Leandro: enviar a atualização **1.0.5** como atualização no painel do Chrome e no Partner Center do Edge. As lojas entregam a 1.0.0 até lá.
