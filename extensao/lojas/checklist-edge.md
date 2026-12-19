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
4. [ ] Colar a URL da privacidade e declarar somente atividade do usuário (cliques/mouse/rolagem/teclas processados em tempo real para injetar na aba aprovada, sem armazenamento), sem coleta/venda de dados pessoais, histórico ou conteúdo de páginas.
5. [ ] Colar as justificativas de permissões, especialmente `debugger`, e as notas para o revisor.
6. [ ] Enviar o logo `logo-loja-300x300.png` e, se quiser, as capturas de tela (opcionais).
7. [ ] Revisar tudo e enviar para certificação/revisão.

## O que esperar
- A revisão pode demorar e pode pedir ajustes, principalmente por causa da permissão `debugger`. Não há prazo garantido nem aprovação garantida.
- Se pedirem ajustes: ler o relatório, corrigir exatamente o ponto apontado, aumentar a versão no manifest se reenviar pacote, e resubmeter. Avisar a Muse com o texto do relatório para preparar a correção.
- Não apagar o download manual do site até a loja aprovar.

## Depois que aprovar
- [ ] Copiar o link público da extensão na loja do Edge e o novo ID da extensão (o ID muda ao publicar na loja).
- [x] Detecção no site e no artefato já reconhece o ID manual e o ID da loja do Edge (CRX acima).
- [ ] Ao aprovar, colar a URL pública em `EDGE_ADDONS_URL` e trocar o botão para "Instalar extensão" apontando para a loja do Edge, para clicar e instalar sem baixar zip.
- [ ] Testar em Edge limpo: clicar em Instalar, aprovar, compartilhar tela, solicitar controle, aprovar e clicar/digitar na aba.
- [ ] Manter ou aposentar o zip manual conforme o teste; Chrome continua funcionando para compartilhar/assistir/guiar.

## Submissão em análise (19/12/2026)

- Versão enviada: 1.0.0 · Categoria: Produtividade · Visibilidade: Público · Idioma da ficha: Inglês (Estados Unidos)
- Status: em análise no Microsoft Edge Add-ons; a Microsoft informou retorno em até 7 dias úteis (sem promessa de aprovação nem de prazo além disso).
- ID da Store: `0RDCKFGHW25D`
- ID DE CRX (ID da extensão instalada pela loja): `jjicleaddolboamldjnhinmobogaffea`
- Product ID: `3bd44cb4-f231-44c5-a3b-20dcdb07cf21`
- URL pública: ainda não existe; estará disponível depois que a extensão for publicada. Até lá, `EDGE_ADDONS_URL` continua vazio no site/artefato e o download manual pelo .zip continua sendo o caminho.
- Site e artefato já reconhecem os dois IDs na detecção da extensão (manual `pbgpgcgiahofpmopdcjnnkcchnengiak` e loja `jjicleaddolboamldjnhinmobogaffea`), então instalar pela loja já vira "Solicitar controle no navegador" sem ajuste posterior.
- Quando aprovar: colar a URL pública em `EDGE_ADDONS_URL` (site e artefato) e trocar o botão para "Instalar extensão" apontando para a loja do Edge; depois testar em Edge limpo.
