const PREFIX = '[slack-mod-toys]';

export const createLogger = (scope?: string) => {
  const prefix = scope ? `${PREFIX} [${scope}]` : PREFIX;
  return {
    info: (...args: unknown[]) => console.info(prefix, ...args),
    warn: (...args: unknown[]) => console.warn(prefix, ...args),
    error: (...args: unknown[]) => console.error(prefix, ...args),
  };
};
