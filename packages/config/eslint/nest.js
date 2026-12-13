import tseslint from 'typescript-eslint';
import base from './base.js';

/**
 * NestJS relies on emitted decorator metadata for dependency injection, so
 * constructor parameter types must stay value imports, not `import type`.
 */
export default tseslint.config(...base, {
  rules: {
    '@typescript-eslint/consistent-type-imports': 'off',
    '@typescript-eslint/no-extraneous-class': 'off',
  },
});
