# Деплой на власний сервер (Docker, Bun distroless)

Один контейнер віддає і саму гру, і онлайн-лобі (WebSocket) на одному порту.
Без nginx і без SSL: звичайний `http://` і `ws://`.

**Порт на сервері: `28417`** (випадковий нестандартний; змінюється через `HOST_PORT`).
Усередині контейнера сервер слухає `8080`.

## Як це влаштовано

На сервері **нічого не збирається**. Усе збирає GitHub Actions (`.github/workflows/docker.yml`)
після кожного злиття в `main`:

1. гра (`client/dist`) — `npm run build`;
2. сервер лобі — `bun build` у **один файл** `server.js` (~5 КБ, бібліотека `ws` уже всередині,
   `node_modules` не потрібні);
3. образ на `oven/bun:distroless` лише копіює ці файли (без `RUN`, без оболонки, без пакетів),
   для `linux/amd64` і `linux/arm64`;
4. образ публікується як `ghcr.io/vjutsy/tekken-forever:latest` (і з тегом коміту `sha-…`).

На сервері `make deploy` лише завантажує готовий образ і перезапускає контейнер: секунди.

## Перший запуск на сервері

Потрібні Docker з Compose і `make`. На сервер достатньо двох файлів: `docker-compose.yml` і `Makefile`
(або весь репозиторій).

```bash
git clone https://github.com/Vjutsy/tekken-forever.git && cd tekken-forever
make deploy          # pull + up -d + прибрати старі образи
make ps              # стан і healthcheck
```

Гра: `http://<IP-сервера>:28417`. Порт треба відкрити у фаєрволі (наприклад, `ufw allow 28417/tcp`).

**Один раз у GitHub**: після першої збірки пакет у GHCR може бути приватним. Щоб сервер міг
завантажувати його без логіна: GitHub → профіль → **Packages → tekken-forever → Package settings →
Change visibility → Public**. Або залишити приватним і на сервері виконати
`GHCR_USER=Vjutsy GHCR_TOKEN=<токен з read:packages> make login`.

## Команди

| Команда | Що робить |
|---|---|
| `make deploy` | завантажити найновіший образ і перезапустити (основна команда) |
| `make up` / `make down` / `make restart` | запустити / зупинити / перезапустити |
| `make logs` | логи сервера |
| `make ps` | стан контейнера |
| `make health` | запит до `/health` |
| `make local` | зібрати все локально (npm + bun + docker build) і запустити — якщо GitHub недоступний |

## Налаштування

Через змінні або файл `.env` поруч із `docker-compose.yml`:

```env
HOST_PORT=28417
IMAGE=ghcr.io/vjutsy/tekken-forever:latest   # або :sha-abc1234, щоб відкотитись на конкретну версію
ALLOWED_ORIGINS=                              # порожньо = будь-яке джерело
```

Контейнер працює від непривілейованого користувача, з файловою системою лише для читання,
без Linux-capabilities, із ротацією логів (3 × 10 МБ).
