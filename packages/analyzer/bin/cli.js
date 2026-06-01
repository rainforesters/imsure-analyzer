#!/usr/bin/env node

/**
 * CLI 入口文件
 * 用于在 package.json 中配置的二进制文件
 */

// 设置 unhandledRejection 处理器
process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Promise Rejection:', reason)
  process.exit(1)
})

// 设置 uncaughtException 处理器
process.on('uncaughtException', (error) => {
  console.error('Uncaught Exception:', error)
  process.exit(1)
})

// 导入并运行 CLI
import('../dist/cli.js')
  .then((res) => {
    return res.runCli()
  })
  .catch((error) => {
    console.error('CLI startup failed:', error)
    process.exit(1)
  })
