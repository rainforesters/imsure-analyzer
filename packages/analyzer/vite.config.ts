import { defineConfig } from 'vite'
import { resolve } from 'path'
import { readFileSync } from 'fs'

const packageJson = JSON.parse(readFileSync(resolve(__dirname, 'package.json'), 'utf-8'))

export default defineConfig({
  build: {
    lib: {
      entry: {
        index: resolve(__dirname, 'src/index.ts'),
        cli: resolve(__dirname, 'src/cli.ts'),
      },
      formats: ['es', 'cjs'],
      fileName: (format, entryName) => {
        if (format === 'es') {
          return `${entryName}.js`
        }
        return `${entryName}.${format}.js`
      },
    },
    rollupOptions: {
      external: [
        ...Object.keys(packageJson.dependencies || {}),
        ...Object.keys(packageJson.devDependencies || {}),
        'fs',
        'fs/promises',
        'path',
        'url',
        'util',
        'os',
        'child_process',
        'stream',
        'readline',
      ],
      output: {
        globals: {
          'ts-morph': 'tsMorph',
          yaml: 'yaml',
          commander: 'commander',
        },
      },
    },
    target: 'node16',
    minify: false,
    sourcemap: true,
  },
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'), // 确保这里指向正确的目录
    },
  },
})
console.log('Resolve path:', resolve(__dirname, 'src'))
