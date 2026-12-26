# Casa em Dia – Controle de Validades e Estoque
PWA estático (HTML/CSS/JS). Dados no IndexedDB do aparelho — sem servidor, sem custo.

## Novidades da v2
- **Grupos de estoque (cruzamento entre marcas):** produtos "Em estoque" com o mesmo *grupo* (ex.: `Pilha AAA`) têm as quantidades somadas e comparadas ao mínimo.
  Ex.: 2 Panasonic AAA + 4 Duracell AAA, mínimo 5 → total **6** → estoque OK.
  - O mínimo do grupo é o **maior** mínimo entre os produtos do grupo.
  - Produtos **vencidos não contam** na soma.
  - O app sugere grupos sozinho (pilhas pelo tamanho AAA/AA/9V…, ou por nome de grupo já existente) com um aviso "Somar no estoque?".
- **Aba Estoque:** barras de nível por grupo/produto, botões − / + para registrar consumo, atalho para a lista de compras.
- **Compras por grupo:** a lista pede "Pilha AAA" (quantidade que falta para sair do mínimo); ao marcar "Comprei" você escolhe a marca que entrou (ou cadastra outra) e, se quiser, a nova validade.
- **Exportar/Importar JSON** em Ajustes: importar pode *mesclar* (mantém o que você tem e só adiciona o que falta) ou *substituir tudo*; aceita também uma lista simples de produtos.
- **Compartilhar lista por QR / código / link** (Compras → 📱 QR / código): o QR contém um link do app; ao apontar a câmera, o outro celular abre o app com a lista para importar. Também dá para colar o código ou o link em **📥 Receber lista**, escanear o QR pela câmera dentro do app ou ler uma foto/print do QR. Itens repetidos não duplicam (prevalece a maior quantidade). A câmera exige HTTPS (GitHub Pages já é).
- **Zerar estoque** (Ajustes): zera a quantidade de todos os produtos "Em estoque", com opção de baixar um backup antes.
- Lista de compras com ajuste de quantidade e botão **Compartilhar** (WhatsApp etc.).
- Filtro "Estoque baixo", lembrete de backup (30 dias), atalhos do app (`?novo=1`, `?v=stock`, `?v=shopping`).
- Correções: avisos de estoque baixo não se repetem para itens já na lista; ICS com escape correto; estado padrão não é mais compartilhado entre sessões.

## Publicar no GitHub Pages
1. Crie um repositório e envie **o conteúdo desta pasta** na raiz (`index.html` na raiz).
2. *Settings → Pages → Build and deployment → Deploy from a branch → `main` / `(root)`*.
3. Acesse `https://SEU-USUARIO.github.io/NOME-DO-REPO/`. No celular: menu do navegador → "Instalar app" / "Adicionar à tela inicial".
- O service worker usa **rede primeiro**: ao publicar uma versão nova, ela aparece no próximo uso com internet. Ao mudar arquivos, aumente `casa-em-dia-vN` em `sw.js` para limpar o cache antigo.
- Os dados ficam no navegador de cada aparelho (IndexedDB, por domínio). **Faça backup** em Ajustes → Exportar; use Importar para levar os dados para outro aparelho.

## Rodar local
`python -m http.server 8080` e abra http://localhost:8080 (service worker exige HTTPS ou localhost).

## Notificações
- Notificações locais via Service Worker (ao abrir o app, a cada 30 min com app aberto e Periodic Background Sync onde suportado, ex.: Chrome Android instalado).
- Push com app fechado em qualquer navegador exige servidor Web Push (VAPID). Opção gratuita: Cloudflare Workers + Cron Trigger. O `sw.js` já trata o evento `push`.
- iOS: notificações só funcionam com o app adicionado à tela inicial (iOS 16.4+).

## Compartilhar com outros dispositivos (servidor gratuito)
O GitHub Pages só entrega arquivos; ele não guarda dados compartilhados. Para sincronizar estoque e listas entre celulares, use o `servidor/worker.js` no Cloudflare Workers (plano grátis, sem cartão para este uso). Os nomes dos menus do Cloudflare podem mudar um pouco.
1. Crie uma conta em cloudflare.com.
2. **Storage & databases → KV → Create** e crie um namespace (ex.: `casa-em-dia-kv`).
3. **Workers & Pages → Create → Worker**, dê um nome (ex.: `casa-em-dia`), abra o editor de código, apague o conteúdo e cole o arquivo `servidor/worker.js`. Clique em **Deploy**.
4. No Worker: **Settings → Bindings → Add → KV namespace**: nome da variável `KV` e o namespace do passo 2. Salve e faça **Deploy** de novo.
5. Copie a URL do Worker (ex.: `https://casa-em-dia.seu-usuario.workers.dev`) e cole em **Ajustes → Compartilhar com outros dispositivos**.

Como usar: no primeiro aparelho, **Criar com este código** (ex.: `lista-casa1`, com ou sem senha). Nos outros, digite a mesma URL e código (ou escaneie o QR de **Mostrar QR para outro aparelho**), a senha se houver, e toque em **Entrar em uma lista existente**. A partir daí, as alterações são enviadas sozinhas e chegam ao abrir o app ou em até 20 segundos.
- **Sem senha:** código temporário, apagado após 2 dias sem alteração.
- **Com senha:** a lista fica salva no servidor para reconectar quando quiser.
- Fotos não são sincronizadas. Se duas pessoas editarem ao mesmo tempo, a última alteração vence.
- Entrar em uma lista troca os dados daquele aparelho pelos da lista (faça backup antes).

## Gestos e fotos (v4)
- **Deslizar para a esquerda** um card: em Início, Produtos e Estoque abre a edição do item; em Compras pede confirmação e exclui o item. O gesto só vale para movimento mais horizontal que vertical, então a rolagem não é afetada.
- **Fotos nos itens de Compras:** toque na miniatura para ver, trocar ou remover a foto (galeria ou câmera). Se o item tiver produto cadastrado sem foto, a foto do item vai para o produto na primeira compra. Fotos de compras não são sincronizadas (como as dos produtos).
- Layout se adapta a celular, tablet e computador, sem rolagem horizontal.

## Bibliotecas embutidas (`vendor/`)
`qrcode-generator` (MIT) gera o QR e `jsQR` (Apache-2.0) lê o QR em navegadores sem `BarcodeDetector`. Funcionam offline, sem CDN. Licenças em `vendor/LICENSES.txt`.

## Listas de compras e sazonais
- Em **Compras**, abas por lista: Mercado (padrão) e listas sazonais (Natal, Ano Novo, Festas, Churrasco, Aniversário ou uma lista sua). Itens de listas sazonais não entram no estoque ao comprar.
- Cada item tem um **carrinho** (caixa de marcar): ao marcar, o item fica riscado e entra no **total do carrinho**. Preço unitário × quantidade gera o valor da linha, e a barra mostra o total da lista.
- O preço é lembrado da última compra do mesmo item.
- Só entra em **Precisam ser comprados** o que está abaixo do estoque mínimo (ex.: mínimo 1 com 1 em estoque não aparece).

## Calendário
- **Exportar todos (.ics):** Apple Calendário, Google Agenda e Outlook importam o arquivo. Exportar de novo atualiza os eventos sem duplicar.
- **Google Agenda (sincronização direta):** cria a agenda "Casa em Dia" e os lembretes ficam no Google, com o app fechado. Precisa de um Client ID OAuth próprio (passo a passo em Ajustes).

## Estrutura
`app.js`: DB, Status, Estoque (grupos), Compras, Notificações, Calendário, Views, Formulário, Backup. Para sincronizar na nuvem, troque o módulo DB.
