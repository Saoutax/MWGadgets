import { oxfmtConfig } from '@saoutax/config/oxfmt';
import { defineConfig } from 'oxfmt';

export default defineConfig({
    ...oxfmtConfig,
    ignorePatterns: [
        'node_modules/',
        'dist/',
        '.dist-staging-*/',
        '.dist-lock/',
        '.dist-backup/',
        'pnpm-lock.yaml',
        'pnpm-workspace.yaml',
        '.vscode/settings.json',
    ],
});
