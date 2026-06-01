/**
 * 覆盖率配置
 * 配置测试覆盖率报告
 */

import { defineConfig } from 'vitest/config'
import { resolve } from 'path'

export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html', 'lcov'],
      reportsDirectory: './coverage',

      // 包含的文件
      include: [
        'src/**/*.ts',
        '!src/**/*.test.ts',
        '!src/**/*.spec.ts',
        '!src/examples/**/*',
        '!src/**/index.ts', // 索引文件通常不包含业务逻辑
      ],

      // 排除的文件
      exclude: [
        'node_modules/',
        'dist/',
        '**/*.d.ts',
        '**/types/**', // 类型定义文件
        '**/mocks/**', // 模拟文件
        '**/fixtures/**', // 夹具文件
      ],

      // 覆盖率阈值
      thresholds: {
        statements: 80,
        branches: 70,
        functions: 80,
        lines: 80,
      },

      // 忽略未使用的文件
      skipFull: false,

      // 水印（显示在 HTML 报告中）
      watermarks: {
        statements: [50, 80],
        branches: [50, 80],
        functions: [50, 80],
        lines: [50, 80],
      },

      // 自定义覆盖率处理器
      customProviderModule: undefined,
    },
  },

  resolve: {
    alias: {
      '@': resolve(__dirname, '../src'),
    },
  },
})
