# slack-mod-toys

Модульные доработки десктопного Slack. Собираются в `script.js` и `style.css`, которые
[slack-mod](https://github.com/avin/slack-mod) инжектирует в клиент при запуске.

Проект лежит в `slack/injection/injection-app` и всегда собирает файлы на уровень выше,
в `slack/injection/`. Своей папки `dist` нет.

## Команды

```sh
npm install
npm run dev     # пересборка при каждом изменении (с inline sourcemap)
npm run build   # обычная сборка
npm run check   # typecheck + oxlint + проверка oxfmt
npm run format  # oxfmt
```

При коммите pre-commit-хук (husky + lint-staged) прогоняет по застейдженным файлам
`oxlint --fix` и `oxfmt`, добавляет исправления в коммит и запускает `tsc --noEmit`.
Если остались ошибки, которые не исправились автоматически, коммит не пройдёт.

slack-mod читает файлы один раз при старте Slack, поэтому после пересборки Slack нужно
перезапустить.

## Настройки

Модули включаются и выключаются в [`src/settings.ts`](src/settings.ts):

```ts
export const settings: Settings = {
  'channel-icons': {
    enabled: true,
  },
};
```

В бандл попадают все модули, `enabled` только решает, запускать ли модуль. Объект
`settings` идёт первым в собранном `script.js`, так что его можно поправить и там, но
следующая сборка перезапишет правку.

## Модули

| id              | что делает                                                                                                      |
| --------------- | --------------------------------------------------------------------------------------------------------------- |
| `channel-icons` | ПКМ по каналу в сайдбаре → «Set channel icon…»: эмодзи из пикера Slack заменяет `#` канала в сайдбаре и в шапке |

## Как устроено

- `src/main.ts` — точка входа: для каждого включённого модуля вызывает `setup(options)`
  и записывает id запущенных модулей в `<html data-smt-modules="...">`.
- `src/core/` — общие хелперы (DOM, логгер, тип модуля).
- `src/modules/<id>/` — модуль. `index.ts` экспортирует `defineModule({ title, setup })`.
- CSS модуля (`src/modules/<id>/*.css`) при сборке автоматически оборачивается в
  `:root[data-smt-modules~="<id>"]` (PostCSS-плагин в `vite.config.ts`), поэтому стили
  выключенного модуля лежат в `style.css`, но ни на что не действуют. Селектор,
  начинающийся с `:root` или `html`, получает условие прямо на корень.

Отладка из DevTools Slack: `window.slackModToys` (настройки и запущенные модули),
`window.slackChannelIcons.list()` / `.clear()`.

## Добавить модуль

1. Создать `src/modules/<id>/index.ts`:

   ```ts
   import { defineModule } from '../../core/module';
   import './style.css';

   export default defineModule<{ delayMs: number }>({
     title: 'My module',
     setup({ delayMs }) {
       // навесить слушатели, наблюдатели и т. п.
     },
   });
   ```

2. Добавить его в `src/modules/index.ts` под ключом, совпадающим с именем папки: по этому
   ключу скоупится CSS.
3. Добавить `'<id>': { enabled: true, delayMs: 300 }` в `src/settings.ts`. TypeScript
   подскажет, если модуль забыт или опции не совпадают.

Правила:

- Пока модуль выключен, он ничего не делает: никаких побочных эффектов на верхнем
  уровне файлов, всё запускается из `setup`.
- В `src/settings.ts` импортируются только типы, иначе объект настроек перестанет быть
  первым в `script.js`.
- `build.emptyOutDir` должен оставаться `false`: `outDir` — это родительская папка, где
  лежит и сам проект.
