import { oxlintConfig } from '@saoutax/config/oxlint';
import { defineConfig, type OxlintConfig } from 'oxlint';

export default defineConfig<OxlintConfig>({
    ...oxlintConfig,
    plugins: [...(oxlintConfig.plugins ?? []), 'react'],
    env: {
        builtin: true,
        browser: true,
        node: true,
    },
    globals: {
        $: 'readonly',
        mw: 'readonly',
        OO: 'readonly',
    },
    ignorePatterns: [
        'dist/**',
        'node_modules/**',
        '.dist-staging-*/**',
        '.dist-lock/**',
        '.dist-backup/**',
    ],
    rules: {
        ...oxlintConfig.rules,
        'import/no-unassigned-import': ['warn', { allow: ['**/*.scss', '**/*.css'] }],
        'react/react-in-jsx-scope': 'off',
        'typescript/no-floating-promises': 'error',
        'typescript/no-misused-promises': 'error',
    },
});
