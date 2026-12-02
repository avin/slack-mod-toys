/** @type {import('lint-staged').Configuration} */
export default {
  // Lint with autofix first, then format what the fixes left.
  '*.{ts,js,mjs,cjs}': ['oxlint --fix', 'oxfmt --no-error-on-unmatched-pattern'],
  '*.{json,md,css,yml,yaml}': 'oxfmt --no-error-on-unmatched-pattern',
  // Types depend on the whole project, so check it once instead of per file.
  '*.ts': () => 'tsc --noEmit',
};
