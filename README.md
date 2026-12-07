# FitChat

**Contar calorias tão fácil quanto mandar uma mensagem.** O FitChat é um site com um chat no estilo WhatsApp:
você conta o exercício que fez, do jeito que falaria com um amigo, e o bot identifica a atividade, estima as
calorias gastas e guarda tudo no seu histórico.

Cada usuário tem login próprio. As atividades, as conversas e cada ação ficam salvas no PostgreSQL.

![Página inicial do FitChat](docs/images/landing.png)

## Como funciona

1. **Crie sua conta** com nome, e-mail, senha e peso. O peso entra no cálculo das calorias.
2. **Converse com o bot.** Ele responde com um menu de 4 opções:

   | Opção | O que faz |
   |---|---|
   | **1** | Cadastrar uma atividade: descreva em texto livre, ex.: _"Corri 5 km em 30 minutos, treino puxado, 158 bpm"_ |
   | **2** | Consultar as atividades de um dia (`hoje`, `ontem` ou `dd/mm/aaaa`) |
   | **3** | Ver o resumo do mês: total de calorias, tempo e atividade mais praticada |
   | **4** | Excluir uma atividade pelo ID |
   | **0** | Voltar ao menu a qualquer momento |

3. **Acompanhe no histórico** o total de calorias, as atividades do mês, um gráfico dos últimos 14 dias,
   as modalidades mais praticadas, a linha do tempo de ações e as conversas de cada dia.

| Chat | Histórico |
|---|---|
| ![Chat registrando uma corrida](docs/images/chat.png) | ![Histórico com gráfico e ranking](docs/images/historico.png) |

O bot reconhece 14 modalidades pelo texto: corrida, caminhada, ciclismo, natação, musculação, crossfit/HIIT,
pular corda, futebol, vôlei, basquete, tênis, lutas, dança e yoga/alongamento. Para as outras, usa uma
estimativa genérica.

> As capturas usam uma conta de exemplo.

## Tecnologias

| Camada | Tecnologia |
|---|---|
| Frontend | HTML, CSS e JavaScript puros, servidos pelo próprio backend |
| Backend | Node.js + Express, sessão com JWT em cookie HttpOnly, senhas com bcrypt |
| Banco | PostgreSQL 16 (tabelas criadas automaticamente na primeira execução) |
| Infra | Docker Compose: app + banco, container sem root e somente leitura |

## Como rodar

Requisito: Docker (com Docker Compose).

```bash
docker compose up -d --build
```

Acesse **http://localhost:3000**. Para usar outra porta: `APP_PORT=8080 docker compose up -d`.

Para produção, copie `.env.example` para `.env` e defina `JWT_SECRET` (mín. 32 caracteres aleatórios)
e `DB_PASSWORD`. Atenção: `DB_PASSWORD` só é aplicada quando o volume do banco é criado; para trocá-la
depois, use `ALTER USER` no PostgreSQL ou recrie o volume (`docker compose down -v`, apaga os dados).

## Segurança

- **Sessão em cookie `HttpOnly` + `SameSite=Strict`**: o token não fica no `localStorage` nem é acessível
  pelo JavaScript/console. Em HTTPS, use `COOKIE_SECURE=true`.
- **Logout real**: invalida o token no servidor (versão de sessão no banco).
- **Sem segredo padrão**: se `JWT_SECRET` faltar ou for fraco, o app gera um aleatório a cada início.
- **Senhas** com bcrypt (custo 12), mínimo de 8 caracteres com letras e números.
- **Força bruta**: limite de tentativas de login, cadastro e mensagens por IP.
- **Login não revela** se um e-mail está cadastrado (tempo de resposta constante).
- **CSRF**: requisições que alteram dados exigem mesma origem e `Content-Type: application/json`.
- **Cabeçalhos**: CSP restritiva (sem scripts inline), `X-Frame-Options`, `nosniff`, `Referrer-Policy`,
  sem `X-Powered-By`; respostas da API com `Cache-Control: no-store`.
- **Dados**: SQL sempre parametrizado; cada consulta filtra pelo usuário logado; a API nunca devolve
  `senha_hash` nem campos internos; entradas inválidas retornam 400 (nunca detalhes de erro).
- **Docker**: banco sem porta exposta ao host; app sem root, com sistema de arquivos somente leitura.
- Se o app ficar atrás de um proxy reverso (nginx etc.), defina `TRUST_PROXY=1` para o limite por IP funcionar.

| Comando | O que faz |
|---|---|
| `docker compose logs -f app` | Ver logs da aplicação |
| `docker compose down` | Parar (mantém os dados) |
| `docker compose down -v` | Parar **e apagar** o banco |

## Estrutura

```
index.html            Landing page
views/login.html      Login e criação de conta
views/chat.html       Simulador de WhatsApp (precisa de login)
views/historico.html  Resumo, gráfico, atividades, linha do tempo e conversas
script/ style/        JS e CSS do frontend (api.js = cliente da API + sessão)
backend/src/          API Node.js (Express + PostgreSQL)
  server.js           Servidor HTTP (serve também o frontend)
  db.js               Conexão e criação automática das tabelas
  bot.js              Lógica do menu 1–4 do chat
  calorias.js         Estimativa de calorias (MET × peso × tempo)
  routes/             auth, chat, historico
Dockerfile            Imagem única: API + frontend
docker-compose.yml    App + PostgreSQL subindo juntos
```

## API

A autenticação usa o cookie `fitchat_sessao` (HttpOnly), definido no login/cadastro.

| Método | Rota | Descrição |
|---|---|---|
| POST | `/api/auth/cadastro` | Cria conta `{nome, email, senha, peso_kg}` e inicia a sessão |
| POST | `/api/auth/login` | Login `{email, senha}` e inicia a sessão |
| POST | `/api/auth/logout` | Encerra a sessão |
| GET | `/api/auth/sessao` | Usuário logado ou `null` |
| PUT | `/api/auth/perfil` | Atualiza `{nome, peso_kg}` |
| GET | `/api/chat/mensagens` | Últimas 100 mensagens da conversa |
| POST | `/api/chat/mensagens` | Envia `{texto}` e recebe as respostas do bot |
| GET | `/api/historico/resumo` | Totais, mês atual, últimos 14 dias, ranking |
| GET | `/api/historico/atividades?mes=AAAA-MM` | Lista de atividades |
| DELETE | `/api/historico/atividades/:id` | Exclui uma atividade |
| GET | `/api/historico/eventos?limite=&antes=` | Linha do tempo de ações |
| GET | `/api/historico/conversas` | Dias com conversa |
| GET | `/api/historico/conversas/:data` | Mensagens de um dia |

## Cálculo de calorias

`kcal = MET da atividade × peso (kg) × horas`, com ajuste de ±15% quando a descrição indica
treino intenso ("puxado", "pesado") ou leve ("leve", "tranquilo"). A duração é lida do texto
("30 min", "1h10", "meia hora") ou estimada pela distância em atividades como corrida e ciclismo.
