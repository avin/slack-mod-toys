import type { ModuleSettings, SlackModule } from '../core/module';
import channelIcons from './channel-icons';
import middleClick from './middle-click';

/**
 * Every module that goes into the bundle. The key must equal the module's folder
 * name in `src/modules/`: it is the module's id in settings, logs and CSS scoping.
 */
export const modules = {
  'channel-icons': channelIcons,
  'middle-click': middleClick,
} satisfies Record<string, SlackModule<never>>;

export type ModuleId = keyof typeof modules;

export type Settings = { [Id in ModuleId]: ModuleSettings<(typeof modules)[Id]> };
