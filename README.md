# BregaPlay Rádio Web — pacote para a Vercel

App completo (visual, efeitos, player, menu, slide de parceiros, pedidos de música) + painel ADM com senha.
Funciona fora do Claude e pode ser instalado no celular como aplicativo (PWA).

## O que tem aqui
- `index.html` — o aplicativo (mesmo design do Artifact)
- `img/` e `icons/` — fundo, logomarca e ícones do app instalável
- `manifest.webmanifest` e `sw.js` — tornam o site instalável
- `api/` — servidor (funções da Vercel): login do ADM, slides/config, imagens dos slides e caixa de pedidos
- `vercel.json`, `package.json`

## Passo a passo (uns 10 minutos)

### 1. Colocar o projeto na Vercel
Opção A (mais simples): crie um repositório no GitHub, envie TODOS os arquivos desta pasta (na raiz do repositório, sem pasta extra),
depois na Vercel: **Add New → Project → Import** o repositório → **Deploy**.
Opção B: instale a CLI (`npm i -g vercel`), abra um terminal nesta pasta e rode `vercel --prod`.

### 2. Conectar o banco de dados (guarda slides, configurações e pedidos)
No painel do projeto na Vercel: **Storage → Create / Connect Database → Upstash Redis** (plano gratuito serve).
Conecte ao projeto. Isso cria sozinho as variáveis `KV_REST_API_URL` e `KV_REST_API_TOKEN` (ou `UPSTASH_REDIS_REST_URL/TOKEN`).

### 3. Criar a senha do ADM
**Settings → Environment Variables** → crie:
- `ADMIN_PASSWORD` = a senha que você quiser (use uma forte)
- (opcional) `SESSION_SECRET` = qualquer texto longo e aleatório

### 4. Redeploy
**Deployments → ⋯ no último deploy → Redeploy** (necessário para as variáveis valerem).

## Como usar
- Abra o site → botão ☰ → **Painel ADM** → digite a senha.
- **Slides:** adicione banners (1200 × 525 px), reordene, ative/desative, exclua. Toque em **Salvar e publicar** — vale na hora para todos.
- **Pedidos / Enviadas:** lista dos pedidos e músicas enviados pelos ouvintes (atualiza sozinha a cada 10 s). Dá para marcar como concluído, abrir o link ou chamar o ouvinte no WhatsApp.
- **Config:** WhatsApp da rádio, **link do streaming** (faz o botão play tocar a rádio ao vivo) e tempo de cada slide.

## Instalar como aplicativo
No celular, abra o site no Chrome (Android) ou Safari (iPhone) e use o botão **Instalar aplicativo** do menu ☰
(ou ⋮ → Instalar aplicativo / Compartilhar → Adicionar à Tela de Início).

## Observações
- Sem o banco conectado o site abre normal, mas slides, pedidos e painel não salvam.
- Os pedidos têm limite de 1 envio a cada 20 s por pessoa; o login do ADM bloqueia após 8 tentativas por minuto.
- Música em arquivo de áudio não é enviada pelo app: o ouvinte manda um link (ou usa o atalho do WhatsApp).
- O slide de teste que estava no Artifact não vem junto; recadastre os banners no painel.
- Domínio próprio: Vercel → Settings → Domains.
