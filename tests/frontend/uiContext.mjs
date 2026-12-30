import { runInNewContext as run } from 'node:vm';
import * as localization from '../../web/frontend/src/lib/locale.ts';

// Component tests execute either a single extracted function or transpiled CommonJS.
// Provide the same locale and formatter in both environments.
export function runInNewContext(code, context = {}, options) {
  const load = context.require;
  context.ui ??= localization.ui;
  context.locale ??= localization.locale;
  context.sourceLabel ??= localization.sourceLabel;
  context.require = name => {
    if (name === '../lib/locale.ts' || name === './locale.ts' || name === './lib/locale.ts') return localization;
    if (load) return load(name);
    throw new Error(`Unexpected import: ${name}`);
  };
  return run(code, context, options);
}
