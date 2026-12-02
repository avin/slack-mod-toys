/**
 * A feature that can be switched on and off in `src/settings.ts`.
 *
 * The module's key in `src/modules/index.ts` must equal its folder name in
 * `src/modules/`: that name scopes the module's CSS (see vite.config.ts).
 */
export interface SlackModule<Options extends object = Record<never, never>> {
  /** Human-readable name for logs. */
  title: string;
  /** Called once at startup, only when the module is enabled. */
  setup(options: Options): void;
}

/** What `settings.ts` holds for one module: the switch plus the module's own options. */
export type ModuleSettings<M> =
  M extends SlackModule<infer Options> ? { enabled: boolean } & Options : never;

export const defineModule = <Options extends object = Record<never, never>>(
  module: SlackModule<Options>,
): SlackModule<Options> => module;
