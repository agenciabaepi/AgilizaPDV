# Agiliza – Avaliações Shopee e Mercado Livre (extensão do Chrome)

Baixa as fotos e os vídeos das avaliações de um produto da Shopee ou do
Mercado Livre num `.zip`, pronto para importar na loja online do AgilizaPDV.

## Instalar (uma vez)

1. Baixe https://agilizapdv.app/extensao-shopee/agiliza-avaliacoes-shopee.zip e
   descompacte numa pasta fixa (ex.: `Documentos/agiliza-avaliacoes-shopee`).
2. No Chrome, abra `chrome://extensions`.
3. Ligue o **Modo do desenvolvedor** (canto superior direito).
4. Clique em **Carregar sem compactação** e escolha essa pasta.
5. Fixe o ícone da extensão na barra (ícone de quebra-cabeça › alfinete).

## Atualizar

Quando sair versão nova, o popup mostra um aviso laranja. Clique em
**Baixar atualização**: o .zip novo é baixado e a página de extensões abre.
Descompacte o .zip **por cima da mesma pasta** (substituindo os arquivos) e
clique no botão de recarregar (↻) no card da extensão.

## Publicar uma versão nova (desenvolvimento)

1. Suba `"version"` no `manifest.json` (ex.: 1.1.0 → 1.2.0).
2. Na raiz do repositório:
   `node extensao-shopee-avaliacoes/empacotar.mjs "O que mudou"`
3. Faça o commit e o deploy do painel (`web`). O aviso aparece para todos na
   próxima vez que abrirem o popup.

## Usar

1. Entre na sua conta e abra a página do produto:
   - Shopee: `shopee.com.br/Nome-do-produto-i.123.456`
   - Mercado Livre: `.../p/MLB123`, `.../up/MLBU123` ou `produto.mercadolivre.com.br/MLB-123-...`
2. Clique no ícone da extensão, escolha os filtros (só com mídia, só do Brasil
   no Mercado Livre, nota mínima, período, quantidade) e clique em **Baixar .zip**.
   Deixe o popup aberto até aparecer “Pronto” (vídeos do Mercado Livre demoram mais:
   a extensão junta os pedaços e converte para MP4).
3. No painel AgilizaPDV, abra o produto › **Avaliações** › **Importar da Shopee ou
   do Mercado Livre**, escolha o `.zip`, decida o que fazer com os nomes e confirme.

### Nomes

O Mercado Livre não mostra quem avaliou, e a Shopee esconde o nome nas
avaliações anônimas (`j*****a`). Na importação dá para gerar nomes no formato
“Maria S.”: só para quem veio sem nome (padrão), para todas, ou nunca. O nome
gerado é sempre o mesmo para a mesma avaliação. No formulário de avaliação há
também o botão **Gerar nome**.

Na importação, cada avaliação mantém nome, nota,
comentário e data; as mídias sobem para o Storage da loja. Avaliações iguais
às que já existem são puladas, e vale o limite da loja: 6 mídias por
avaliação, 1 vídeo de até 80 MB.

## Se não vier nada

**Shopee:** às vezes ela recusa a chamada direta. A extensão também guarda as
avaliações que a própria página carrega: recarregue o produto, role até as
avaliações, passe algumas páginas delas (filtro “Com mídia” ajuda) e clique de
novo em **Baixar .zip**.

**Mercado Livre:** se ele pedir verificação, entre na conta, abra o produto
normalmente (resolvendo a verificação, se aparecer) e tente de novo.

## Conteúdo do .zip

```
avaliacoes.json   origem, produto + avaliações (autor, nota, comentário, data, mídias)
bruto.json        resposta original do site, para conferência
midias/           <id-da-avaliação>_<n>.jpg / .mp4
```
