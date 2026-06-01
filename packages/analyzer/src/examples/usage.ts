/**
 * Usage Examples
 * Demonstrates how to use the analyzer programmatically
 */

import { analyze, createAnalyzer, exportAnalysisResult } from '../index'
import type { AnalyzerOptions } from '../types'

/**
 * Basic usage example
 */
export async function basicUsageExample(): Promise<void> {
  console.log('AST Analyzer - Basic Usage Example')
  console.log('='.repeat(50))

  try {
    // Example 1: Simple analysis
    console.log('\nExample 1: Simple analysis')

    const result = await analyze(['./src'])

    console.log(`Analysis complete`)
    console.log(`   Type definitions: ${Object.keys(result.typedef.typeDefinitions).length}`)
    console.log(`   Rule definitions: ${Object.keys(result.ruledef.ruleDefinitions).length}`)

    // Example 2: Export as JSON
    console.log('\nExample 2: Export as JSON')

    const json = await exportAnalysisResult(result, {
      format: 'json',
      pretty: true,
    })

    console.log(`JSON export complete`)
    console.log(`   Size: ${(json as string).length} bytes`)

    // Example 3: Export to file
    console.log('\nExample 3: Export to file')

    await exportAnalysisResult(result, {
      format: 'yaml',
      outputPath: './analysis.yaml',
      pretty: true,
    })

    console.log(`YAML file generated: ./analysis.yaml`)

    // Example 4: Using analyzer instance
    console.log('\nExample 4: Using analyzer instance')

    const analyzer = createAnalyzer()

    // Listen to analysis progress
    analyzer.on('progress', (progress: number) => {
      console.log(`   Analysis progress: ${progress}%`)
    })

    analyzer.on('state-change', (state) => {
      console.log(`   State change: ${state.phase}`)
    })

    const detailedResult = await analyzer.analyze('./src')
    console.log(`Detailed analysis complete`)

    // Get statistics
    const stats = analyzer.getStats()
    console.log(`   Duration: ${stats.duration}ms`)
    console.log(`   File count: ${stats.fileCount}`)

    // Clean up resources
    analyzer.dispose()

    console.log('\nAll examples complete!')
    console.log('='.repeat(50))
  } catch (error) {
    console.error('Example execution failed:', error)
  }
}

/**
 * Advanced usage example
 */
export async function advancedUsageExample(): Promise<void> {
  console.log('AST Analyzer - Advanced Usage Example')
  console.log('='.repeat(50))

  try {
    // Example 1: Batch analyze multiple projects
    console.log('\nExample 1: Batch analyze multiple projects')

    const projects = ['./project1/src', './project2/src', './project3/lib']

    for (const [index, project] of projects.entries()) {
      console.log(`\n  Analyzing project ${index + 1}: ${project}`)

      const result = await analyze(project, {
        excludePatterns: ['**/*.test.ts', '**/*.spec.ts'],
      })

      const typeCount = Object.keys(result.typedef.typeDefinitions).length
      const ruleCount = Object.keys(result.ruledef.ruleDefinitions).length

      console.log(`     Types: ${typeCount}, Rules: ${ruleCount}`)
    }

    // Example 2: Custom export format
    console.log('\nExample 2: Custom export format')

    const result = await analyze('./src')

    // Export as compact JSON
    const compactJson = await exportAnalysisResult(result, {
      format: 'json',
      pretty: false,
    })

    // Export as detailed YAML
    const detailedYaml = await exportAnalysisResult(result, {
      format: 'yaml',
      pretty: true,
    })

    console.log(`Export complete`)
    console.log(`   Compact JSON: ${(compactJson as string).length} bytes`)
    console.log(`   Detailed YAML: ${(detailedYaml as string).length} bytes`)

    // Example 3: Error handling
    console.log('\nExample 3: Error handling')

    try {
      // Analyze non-existent file
      await analyze('./non-existent-path')
    } catch (error) {
      console.log(
        `Error correctly caught: ${error instanceof Error ? error.message : String(error)}`,
      )
    }

    // Example 4: Integration into build process
    console.log('\nExample 4: Integration into build process')

    const analyzer = createAnalyzer()

    // Set timeout
    const timeoutPromise = new Promise((_, reject) => {
      setTimeout(() => reject(new Error('Analysis timeout')), 30000)
    })

    // Parallel analysis
    const analysisPromise = analyzer.analyze('./src')

    try {
      const result = await Promise.race([analysisPromise, timeoutPromise])
      console.log(`Analysis completed within 30 seconds`)

      // Export analysis results for subsequent processing
      await exportAnalysisResult(result as any, {
        format: 'json',
        outputPath: './build/analysis.json',
      })

      console.log(`Analysis results saved to build directory`)
    } finally {
      analyzer.dispose()
    }

    console.log('\nAdvanced examples complete!')
    console.log('='.repeat(50))
  } catch (error) {
    console.error('Advanced example execution failed:', error)
  }
}

/**
 * API integration example
 */
export async function apiIntegrationExample(): Promise<void> {
  console.log('AST Analyzer - API Integration Example')
  console.log('='.repeat(50))

  try {
    // Example 1: Integration into web service
    console.log('\nExample 1: Integration into web service')

    // Simulate Express route handler function
    async function handleAnalysisRequest(paths: string[], options?: AnalyzerOptions) {
      console.log(`   Received analysis request: ${paths.join(', ')}`)

      const startTime = Date.now()
      const result = await analyze(paths, options)
      const duration = Date.now() - startTime

      return {
        success: true,
        data: result,
        meta: {
          duration,
          typeCount: Object.keys(result.typedef.typeDefinitions).length,
          ruleCount: Object.keys(result.ruledef.ruleDefinitions).length,
        },
      }
    }

    // Simulate request handling
    const response = await handleAnalysisRequest(['./src'])

    console.log(`API call successful`)
    console.log(`   Duration: ${response.meta.duration}ms`)
    console.log(`   Type count: ${response.meta.typeCount}`)

    // Example 2: Integration into CI/CD pipeline
    console.log('\nExample 2: Integration into CI/CD pipeline')

    async function runCICDCheck() {
      console.log('   Running CI/CD check...')

      // Analyze code
      const result = await analyze('./src', {
        excludePatterns: ['**/*.test.ts', 'node_modules/**'],
      })

      // Check type definitions
      const typeCount = Object.keys(result.typedef.typeDefinitions).length
      const ruleCount = Object.keys(result.ruledef.ruleDefinitions).length

      console.log(`    Found ${typeCount} type definitions`)
      console.log(`    Found ${ruleCount} rule definitions`)

      // Check for unexported types
      const unexportedTypes = Object.values(result.typedef.typeDefinitions).filter(
        (type) => !type.isExported && type.isTopLevel,
      )

      if (unexportedTypes.length > 0) {
        console.warn(`    Found ${unexportedTypes.length} unexported top-level types`)
        // Can be treated as warning or error in CI/CD
      }

      // Export report
      await exportAnalysisResult(result, {
        format: 'json',
        outputPath: './reports/analysis.json',
      })

      return {
        passed: true,
        metrics: {
          typeCount,
          ruleCount,
          unexportedTypes: unexportedTypes.length,
        },
      }
    }

    const ciResult = await runCICDCheck()
    console.log(`CI/CD check ${ciResult.passed ? 'passed' : 'failed'}`)
    console.log(`   Metrics: ${JSON.stringify(ciResult.metrics, null, 2)}`)

    // Example 3: Integration into development tools
    console.log('\nExample 3: Integration into development tools')

    class DevelopmentTool {
      private analyzer: ReturnType<typeof createAnalyzer>

      constructor() {
        this.analyzer = createAnalyzer()
      }

      async analyzeWorkspace(workspacePath: string) {
        console.log(`   Analyzing workspace: ${workspacePath}`)

        const result = await this.analyzer.analyze(workspacePath)

        // Provide additional analysis for development tools
        this.analyzeForDevelopmentTools(result)

        return result
      }

      private analyzeForDevelopmentTools(result: any) {
        // Analyze type dependency graph
        const typeDeps = result.typedef.typeDependencies
        console.log(`   Type dependency graph contains ${Object.keys(typeDeps).length} nodes`)

        // Analyze rule complexity
        const rules = result.ruledef.ruleDefinitions
        let totalAssignments = 0
        let totalObservedFields = 0

        Object.values(rules).forEach((rule: any) => {
          totalAssignments += (rule.assignedFields || []).length
          totalObservedFields += this.countObservedFields(rule.observedFieldTree)
        })

        console.log(
          `   Average assignments per rule: ${(totalAssignments / Object.keys(rules).length).toFixed(1)}`,
        )
        console.log(
          `   Average observed fields per rule: ${(totalObservedFields / Object.keys(rules).length).toFixed(1)}`,
        )
      }

      private countObservedFields(node: any): number {
        let count = node.children ? node.children.length : 0
        if (node.children) {
          node.children.forEach((child: any) => {
            count += this.countObservedFields(child)
          })
        }
        return count
      }

      dispose() {
        this.analyzer.dispose()
      }
    }

    const devTool = new DevelopmentTool()
    await devTool.analyzeWorkspace('./src')
    devTool.dispose()

    console.log('\nAPI Integration examples complete!')
    console.log('='.repeat(50))
  } catch (error) {
    console.error('API Integration example execution failed:', error)
  }
}

/**
 * Run all examples
 */
export async function runAllExamples(): Promise<void> {
  console.log('AST Analyzer - Complete Example Suite')
  console.log('='.repeat(60))

  try {
    await basicUsageExample()
    await advancedUsageExample()
    await apiIntegrationExample()

    console.log('\nAll examples completed successfully!')
    console.log('='.repeat(60))
    console.log('\nNext steps:')
    console.log('  1. Run CLI: npx ast-analyzer analyze ./src')
    console.log('  2. View documentation: Check README.md for more information')
    console.log('  3. Integration usage: Refer to examples above to integrate into your project')
  } catch (error) {
    console.error('Example suite execution failed:', error)
    process.exit(1)
  }
}

// If this file is run directly, run all examples
if (require.main === module) {
  runAllExamples().catch((error) => {
    console.error('Example execution failed:', error)
    process.exit(1)
  })
}
