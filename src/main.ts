// settings must stay the first import: it puts the settings object at the top of script.js.
import { settings } from './settings';
import { onReady } from './core/dom';
import { createLogger } from './core/log';
import type { SlackModule } from './core/module';
import { modules } from './modules';
import type { ModuleId } from './modules';

declare global {
  interface Window {
    __slackModToys?: boolean;
    slackModToys?: { settings: typeof settings; enabled: ModuleId[] };
  }
}

/** Space-separated ids of running modules; module CSS is scoped on it (see vite.config.ts). */
const MODULES_ATTRIBUTE = 'data-smt-modules';

const log = createLogger();

const start = () => {
  const enabled: ModuleId[] = [];

  for (const id of Object.keys(modules) as ModuleId[]) {
    const { enabled: isEnabled, ...options } = settings[id];
    if (!isEnabled) {
      continue;
    }
    const module = modules[id] as SlackModule<typeof options>;
    try {
      module.setup(options);
      enabled.push(id);
    } catch (error) {
      log.error(`module "${id}" (${module.title}) failed to start`, error);
    }
  }

  document.documentElement.setAttribute(MODULES_ATTRIBUTE, enabled.join(' '));
  window.slackModToys = { settings, enabled };
  log.info('started:', enabled.join(', ') || 'no modules enabled');
};

// slack-mod may evaluate the script more than once in the same page.
if (!window.__slackModToys) {
  window.__slackModToys = true;
  onReady(start);
}
