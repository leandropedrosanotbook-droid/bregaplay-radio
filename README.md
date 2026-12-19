# BregaPlay Rádio Web — pacote para a Vercel

App completo (visual, efeitos, player, menu, slide de parceiros, pedidos de música) + painel ADM com senha.
Funciona fora do Claude e pode ser instalado no celular como aplicativo (PWA).

## O que tem aqui
- `index.html` — o aplicativo (mesmo design do Artifact)
- `img/` e `icons/` — nova logomarca oficial e ícones atualizados do app instalável
- `manifest.webmanifest` e `sw.js` — tornam o site instalável
- `api/` — servidor (funções da Vercel): login do ADM, slides/config, imagens, caixa de pedidos e comunidade (perfis/votos/gestão administrativa)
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
- **Comunidade:** painel de cadastros com busca, visualização de WhatsApp (somente ADM), edição de nome/cidade/bairro/telefone, bloqueio, reativação, exclusão e exportação CSV.
- **Enquetes:** criar votações com 2 a 6 opções, descrição e data opcional de encerramento; pausar, reativar e excluir, acompanhando os resultados. As enquetes ativas aparecem automaticamente na aba Comunidade.
- **Config:** WhatsApp da rádio, **link do streaming** (faz o botão play tocar a rádio ao vivo) e tempo de cada slide.

## Comunidade BregaPlay (novo)
- Nova aba **Comunidade** na navegação inferior.
- Cadastro de perfil com foto opcional, nome/apelido, WhatsApp, cidade e bairro.
- O WhatsApp fica privado e não é exibido no ranking público. Nome, foto e localização podem aparecer na comunidade.
- Votação da Batalha do Brega, enquetes dinâmicas e ranking agregado por bairro/cidade.
- Moderação administrativa de usuários e enquetes protegida pela sessão do Painel ADM.
- Os perfis e votos são guardados no Upstash Redis já usado pelo projeto. Não é necessário criar outro banco.
- O WhatsApp é coletado, mas não há verificação por código nesta versão. A identificação do perfil usa o cadastro salvo no aparelho; para uma comunidade com autenticação forte, recomenda-se adicionar confirmação por SMS/WhatsApp antes de abrir amplamente as votações. O perfil fica salvo no aparelho usado para o cadastro.
- `preview-comunidade.html` é uma prévia visual independente, com dados fictícios e interações demonstrativas. Ela não grava cadastros ou votos reais.

## Instalar como aplicativo
Na tela inicial, use o botão **Instalar aplicativo**. Android e navegadores compatíveis podem abrir a confirmação nativa; no iPhone/iPad, o botão mostra o passo a passo do Safari para **Adicionar à Tela de Início**. Em computadores compatíveis, use a opção de instalação do Chrome ou Edge.

## Observações
- Sem o banco conectado o site abre normal, mas slides, pedidos, painel, cadastros e votos não são salvos.
- Os pedidos têm limite de 1 envio a cada 20 s por pessoa; o login do ADM bloqueia após 8 tentativas por minuto.
- Música em arquivo de áudio não é enviada pelo app: o ouvinte manda um link (ou usa o atalho do WhatsApp).
- O slide de teste que estava no Artifact não vem junto; recadastre os banners no painel.
- Domínio próprio: Vercel → Settings → Domains.

## Atualização visual
- Identidade azul-marinho, azul elétrico e ciano aplicada ao fundo completo da aplicação.
- Cabeçalho simplificado com a nova logomarca oficial BregaPlay.SITE.
- Card de reprodução mantém a identificação de música e artista, mas usa sempre a logomarca quadrada no lugar da capa da faixa.
- Botão de instalação visível na tela inicial quando o site não está instalado; usa o prompt nativo quando disponível e instruções específicas como alternativa.
- Ícones PWA e cache do service worker atualizados para a nova identidade.
