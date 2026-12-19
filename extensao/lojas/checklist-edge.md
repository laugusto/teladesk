# Checklist — publicar a extensão TelaDesk no Microsoft Edge Add-ons (gratuito)

Chrome Web Store também aprovada pelo Leandro (taxa única US$ 5): ver `checklist-chrome.md` e `passo-a-passo-ambos.md`.

## Antes de começar
- [ ] Pacote pronto: `TelaDesk-Extensao-Lojas-1.0.0.zip` (manifest.json na raiz do zip)
- [ ] Textos prontos: `textos-ficha-edge.md`
- [ ] Privacidade publicada: https://laugusto.github.io/teladesk/privacidade-extensao.html
- [ ] Logo da loja pronto: `logo-loja-300x300.png` (300x300)
- [ ] Capturas (opcionais no Edge Add-ons, até 6 em 1280x800 ou 640x480): seguir `capturas.md` se for enviar
- [ ] E-mail de contato da ficha: leandro.ads@gmail.com

## Conta e envio (Leandro faz login; ninguém submete por ele)
1. [ ] Criar/entrar na conta de desenvolvedor do Microsoft Edge Add-ons no Partner Center com a conta Microsoft dele. Registro de desenvolvedor do Edge é gratuito.
2. [ ] Criar nova extensão e enviar `TelaDesk-Extensao-Lojas-1.0.0.zip`.
3. [ ] Colar nome, descrição curta, descrição completa, categoria e termos de busca de `textos-ficha-edge.md`.
4. [ ] Colar a URL da privacidade e declarar que não há coleta/venda de dados.
5. [ ] Colar as justificativas de permissões, especialmente `debugger`, e as notas para o revisor.
6. [ ] Enviar o logo `logo-loja-300x300.png` e, se quiser, as capturas de tela (opcionais).
7. [ ] Revisar tudo e enviar para certificação/revisão.

## O que esperar
- A revisão pode demorar e pode pedir ajustes, principalmente por causa da permissão `debugger`. Não há prazo garantido nem aprovação garantida.
- Se pedirem ajustes: ler o relatório, corrigir exatamente o ponto apontado, aumentar a versão no manifest se reenviar pacote, e resubmeter. Avisar a Muse com o texto do relatório para preparar a correção.
- Não apagar o download manual do site até a loja aprovar.

## Depois que aprovar
- [ ] Copiar o link público da extensão na loja do Edge e o novo ID da extensão (o ID muda ao publicar na loja).
- [ ] Atualizar no site e no artefato: `EXT_ID` para o ID da loja e botão "Instalar extensão" apontando para a loja do Edge, para clicar e instalar sem baixar zip.
- [ ] Testar em Edge limpo: clicar em Instalar, aprovar, compartilhar tela, solicitar controle, aprovar e clicar/digitar na aba.
- [ ] Manter ou aposentar o zip manual conforme o teste; Chrome continua funcionando para compartilhar/assistir/guiar.
