import type { ModuleSettings, SlackModule } from '../core/module';
import channelIcons from './channel-icons';
import copyAsMarkdown from './copy-as-markdown';
import llmCorrector from './llm-corrector';
import middleClick from './middle-click';
import quoteSelection from './quote-selection';
import userAvatars from './user-avatars';

/**
 * Every module that goes into the bundle. The key must equal the module's folder
 * name in `src/modules/`: it is the module's id in settings, logs and CSS scoping.
 */
export const modules = {
  'channel-icons': channelIcons,
  'copy-as-markdown': copyAsMarkdown,
  'llm-corrector': llmCorrector,
  'middle-click': middleClick,
  'quote-selection': quoteSelection,
  'user-avatars': userAvatars,
} satisfies Record<string, SlackModule<never>>;

export type ModuleId = keyof typeof modules;

export type Settings = { [Id in ModuleId]: ModuleSettings<(typeof modules)[Id]> };
