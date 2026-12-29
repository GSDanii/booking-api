import prettier from 'eslint-config-prettier';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

const relativeImports = [
  { regex: '(^|/)\\.\\.(/|$)', message: 'Use the #/ alias instead of going up.' },
  { regex: '^\\./[^/]+/', message: 'Use the #/ alias to go into another folder.' },
];

const database = [
  { regex: '^(typeorm|mysql2)(/|$)', message: 'Only models talk to the database.' },
  { regex: '^#/db/', message: 'Only models talk to the database.' },
];

const webLayer = [
  { regex: '^express(/|$)', message: 'Models know nothing about HTTP.' },
  {
    regex: '^#/(controllers|routes|middlewares|views)/',
    message: 'Models cannot depend on the layers that use them.',
  },
];

// A later block replaces the options of this rule, so each one repeats what still applies.
const restrict = (files, patterns) => ({
  files,
  rules: {
    'no-restricted-imports': ['error', { patterns: [...relativeImports, ...patterns] }],
  },
});

export default defineConfig(
  { ignores: ['dist/', 'coverage/'] },
  tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/consistent-type-assertions': ['error', { assertionStyle: 'never' }],
      'no-restricted-syntax': [
        'error',
        {
          selector: 'CallExpression[callee.property.name=/^(then|catch|finally)$/]',
          message: 'Use async/await.',
        },
      ],
    },
  },
  restrict(['**/*.{ts,js}'], []),
  restrict(['src/models/**/*.ts'], webLayer),
  restrict(['src/views/**/*.ts', 'src/controllers/**/*.ts'], database),
  {
    files: ['**/*.js'],
    extends: [tseslint.configs.disableTypeChecked],
  },
  prettier,
);
