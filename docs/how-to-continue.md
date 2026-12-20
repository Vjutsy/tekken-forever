# Як продовжити роботу

## Запустити гру в себе

Потрібен Node.js 22.18 або новіший.

```bash
git clone https://github.com/vjutsy/tekken-forever.git
cd tekken-forever
npm install
npm run dev          # гра на http://localhost:5173 (і в локальній мережі, для телефона)
npm run server       # лобі для онлайну на :8080 (в іншому терміналі)
```

Корисні адреси: `?demo=1` — комп'ютер проти комп'ютера (`&p1=fungo&p2=bzyk`), `?demo=1&day=1` — увесь день.

## Перевірки перед кожним PR

```bash
npm test             # тести гри (Vitest) і сервера
npm run typecheck
npm run build && node client/tools/screenshots.ts /tmp/shots     # скриншоти (потрібен Chrome)
node client/tools/online-e2e.ts day                               # онлайн двома браузерами
```

GitHub Actions запускає тести на кожен PR; після злиття в `main` гра сама оновлюється на GitHub Pages.

## Як ставити завдання AI (Claude Code чи інший)

1. Відкрити репозиторій у Claude Code (термінал, застосунок або https://claude.ai/code).
2. AI сам читає [`../CLAUDE.md`](../CLAUDE.md): там правила коду (детермінована симуляція,
   цілі числа, що де лежить, як додати бійця).
3. Для контексту про задум і рішення дати йому цю папку: «прочитай docs/README.md».
4. Описати бажання своїми словами українською. AI робить гілку, маленький PR з тестами і скриншотами.
5. Переглянути PR, пограти в гру (або в превʼю), злити.

Правила роботи, що склалися:

- Питання власниці — картками з варіантами, рекомендація позначена.
- Тексти гри, README і описи PR — українською; код і коментарі — англійською.
- Нові налаштування — в екран «Налаштування», не на головне меню.
- Не повертати розклад/години бою без прохання.
- Персонажі, імена й арт — тільки оригінальні.

## Хостинг

- **GitHub Pages**: `.github/workflows/pages.yml` публікує `client/dist` після кожного злиття в `main`.
  Адреса сервера для онлайну — змінна репозиторію `SERVER_URL` (за замовчуванням `wss://tekken-forever.onrender.com`).
- **Render**: `render.yaml` (Blueprint «tekken forever», гілка `main`) — один безкоштовний вебсервіс:
  лобі + сама гра. Вхід у Render — через Google-акаунт власниці.
- **Власний сервер (Docker)**: `.github/workflows/docker.yml` збирає образ Bun distroless і кладе в
  `ghcr.io/vjutsy/tekken-forever`; на сервері `make deploy`, порт 28417. Див. [deploy.md](deploy.md).

## Де ще лежали матеріали

- Анкета з чату: [plan/questionnaire.html](plan/questionnaire.html) (копія; живі відповіді збережено в [plan/answers.json](plan/answers.json)).
- Дизайн-полотно: https://claude.ai/artifact/6AsWzYtqZMWyNTxyuxmNTK (приватне, з акаунта власниці).
- Ігрова збірка-превʼю в Claude: https://claude.ai/artifact/5iCL1RAUqMkJ5mugy4Uf6Q (стара, актуальна гра — на GitHub Pages).
- Уся історія коду, включно з першою Godot-версією, — в історії git цього репозиторію.
