/**
 * 测试模拟
 * 提供各种模拟对象和函数，用于测试
 */

import type {
  AnalysisContext,
  AnalysisResult,
  AnalyzerOptions,
  AssignedField,
  FieldDefinition,
  Location,
  ObservedFieldNode,
  RuleDefinition,
  TypeDefinition,
} from '@/types'
import { vi } from 'vitest'

/**
 * 创建模拟位置
 */
export function createMockLocation(overrides: Partial<Location> = {}): Location {
  return {
    filePath: '/mock/file.ts',
    startLine: 1,
    startColumn: 1,
    endLine: 10,
    endColumn: 20,
    ...overrides,
  }
}

/**
 * 创建模拟字段定义
 */
export function createMockFieldDefinition(
  overrides: Partial<FieldDefinition> = {},
): FieldDefinition {
  return {
    name: 'mockField',
    typeId: 'string',
    location: createMockLocation(),
    description: '模拟字段',
    ...overrides,
  }
}

/**
 * 创建模拟类型定义
 */
export function createMockTypeDefinition(overrides: Partial<TypeDefinition> = {}): TypeDefinition {
  return {
    id: '/mock/file.ts:1:1:MockType',
    name: 'MockType',
    kind: 'struct',
    fields: [
      createMockFieldDefinition({ name: 'id' }),
      createMockFieldDefinition({ name: 'name' }),
    ],
    location: createMockLocation(),
    isTopLevel: true,
    isExported: true,
    ...overrides,
  }
}

/**
 * 创建模拟装饰类型
 */
export function createMockDecoratedType(overrides: Partial<TypeDefinition> = {}): TypeDefinition {
  return {
    id: '/mock/file.ts:1:1:DecoratedType',
    name: 'DecoratedType',
    kind: 'decorated',
    metaSymbols: [
      {
        name: '@type',
        location: createMockLocation({ startLine: 2, endLine: 2 }),
      },
    ],
    originalTypeId: 'string',
    location: createMockLocation(),
    isTopLevel: true,
    ...overrides,
  }
}

/**
 * 创建模拟观察字段节点
 */
export function createMockObservedFieldNode(
  overrides: Partial<ObservedFieldNode> = {},
): ObservedFieldNode {
  return {
    fullPath: 'mock.path',
    name: 'path',
    typeId: 'MockType',
    location: createMockLocation(),
    children: [
      {
        fullPath: 'mock.path.child',
        name: 'child',
        typeId: 'string',
        location: createMockLocation({ startLine: 2, endLine: 2 }),
      },
    ],
    metaSymbols: [
      {
        name: '@diff',
        location: createMockLocation({ startLine: 1, endLine: 1 }),
      },
    ],
    ...overrides,
  }
}

/**
 * 创建模拟赋值字段
 */
export function createMockAssignedField(overrides: Partial<AssignedField> = {}): AssignedField {
  return {
    fullPath: 'mock.field',
    fieldPathNodes: [
      { name: 'mock', typeId: 'MockType' },
      { name: 'field', typeId: 'string' },
    ],
    typeId: 'string',
    location: createMockLocation(),
    assignmentType: 'direct',
    ...overrides,
  }
}

/**
 * 创建模拟规则定义
 */
export function createMockRuleDefinition(overrides: Partial<RuleDefinition> = {}): RuleDefinition {
  return {
    id: '/mock/file.ts:1:1:mockRule',
    name: 'mockRule',
    targetTypeId: 'MockType',
    targetTypeName: 'MockType',
    observedFieldTree: createMockObservedFieldNode({ fullPath: '', name: '' }),
    assignedFields: [createMockAssignedField()],
    location: createMockLocation(),
    ...overrides,
  }
}

/**
 * 创建模拟分析结果
 */
export function createMockAnalysisResult(overrides: Partial<AnalysisResult> = {}): AnalysisResult {
  const mockTypeDef = createMockTypeDefinition()
  const mockRuleDef = createMockRuleDefinition()

  return {
    typedef: {
      typeDefinitions: {
        [mockTypeDef.id]: mockTypeDef,
      },
      typeDependencies: {
        [mockTypeDef.id]: ['string'],
      },
      typeRegistry: {
        [mockTypeDef.id]: {
          id: mockTypeDef.id,
          name: mockTypeDef.name,
          source: 'local',
          location: mockTypeDef.location,
        },
        string: {
          id: 'string',
          name: 'string',
          source: 'external',
          externalInfo: {
            module: '__builtin__',
            originalName: 'string',
          },
        },
      },
      fileToTypes: {
        '/mock/file.ts': [mockTypeDef.id],
      },
    },
    ruledef: {
      ruleDefinitions: {
        [mockRuleDef.id]: mockRuleDef,
      },
      fieldDependencies: [
        {
          observedField: 'mock.path',
          affectedField: 'mock.field',
          ruleId: mockRuleDef.id,
          ruleName: mockRuleDef.name,
          targetTypeId: mockRuleDef.targetTypeId,
          targetTypeName: mockRuleDef.targetTypeName,
        },
      ],
      typeToRules: {
        [mockRuleDef.targetTypeId]: [mockRuleDef.id],
      },
      fileToRules: {
        '/mock/file.ts': [mockRuleDef.id],
      },
    },
    meta: {
      version: '1.0.0',
      sourceFiles: ['/mock/file.ts'],
    },
    ...overrides,
  }
}

/**
 * 创建模拟分析上下文
 */
export function createMockAnalysisContext(
  overrides: Partial<AnalysisContext> = {},
): AnalysisContext {
  return {
    projectRoot: '/mock/project',
    options: {
      skipExternalTypes: false,
      excludePatterns: [],
    },
    parsedFiles: new Map(),
    symbolReferenceRegistry: new Map(),
    typeRegistry: new Map(),
    typeDefinitions: new Map(),
    fileToTypes: new Map(),
    typeDependencies: new Map(),
    ruleDefinitions: new Map(),
    typeToRules: new Map(),
    fileToRules: new Map(),
    fieldDependencies: [],
    analysisStack: [],
    errors: [],
    warnings: [],
    ...overrides,
  }
}

/**
 * 创建模拟文件内容
 */
export function createMockSourceFileContent(): string {
  return `
// 模拟 TypeScript 文件
import { SomeType } from './other';

export const MockType = typedef({
  id: string,
  name: string,
  metadata: typedef({
    created: number,
    updated: number,
  }),
});

ruledef(
  MockType,
  'updateName',
  {
    name: { '@diff': true },
    metadata: {
      updated: true,
    },
  },
  (obj) => {
    obj.metadata.updated = Date.now();
    obj.name = obj.name.trim();
  }
);

export const Decorated = typedef({
  '@type': float64,
  precision: number,
});
`
}

/**
 * 模拟文件系统
 */
export function mockFileSystem(files: Record<string, string>): {
  readFile: ReturnType<typeof vi.fn>
  writeFile: ReturnType<typeof vi.fn>
  stat: ReturnType<typeof vi.fn>
  readdir: ReturnType<typeof vi.fn>
  mkdir: ReturnType<typeof vi.fn>
  access: ReturnType<typeof vi.fn>
} {
  const fsMock = {
    readFile: vi.fn(async (filePath: string) => {
      if (files[filePath]) {
        return files[filePath]
      }
      throw new Error(`文件不存在: ${filePath}`)
    }),

    writeFile: vi.fn(async (filePath: string, content: string) => {
      files[filePath] = content
    }),

    stat: vi.fn(async (filePath: string) => {
      if (files[filePath] !== undefined) {
        return {
          isFile: () => true,
          isDirectory: () => false,
          size: files[filePath].length,
          mtime: new Date(),
        }
      }
      throw new Error(`文件不存在: ${filePath}`)
    }),

    readdir: vi.fn(async (dirPath: string) => {
      const dirFiles = Object.keys(files)
        .filter((path) => path.startsWith(dirPath))
        .map((path) => ({
          name: path.split('/').pop() || '',
          isFile: () => true,
          isDirectory: () => false,
        }))
      return dirFiles
    }),

    mkdir: vi.fn(async (dirPath: string) => {
      // 模拟创建目录
      return
    }),

    access: vi.fn(async (filePath: string) => {
      if (files[filePath] !== undefined) {
        return
      }
      throw new Error(`无法访问文件: ${filePath}`)
    }),
  }

  return fsMock
}

/**
 * 模拟 Logger
 */
export function mockLogger(): {
  debug: ReturnType<typeof vi.fn>
  info: ReturnType<typeof vi.fn>
  warn: ReturnType<typeof vi.fn>
  error: ReturnType<typeof vi.fn>
  setLevel: ReturnType<typeof vi.fn>
} {
  return {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    setLevel: vi.fn(),
  }
}

/**
 * 模拟 AstParser
 */
export function mockAstParser(): {
  initialize: ReturnType<typeof vi.fn>
  parseAll: ReturnType<typeof vi.fn>
  getSourceFile: ReturnType<typeof vi.fn>
  getAllSourceFiles: ReturnType<typeof vi.fn>
  findNodesByKind: ReturnType<typeof vi.fn>
  findFunctionCalls: ReturnType<typeof vi.fn>
  getImports: ReturnType<typeof vi.fn>
  getExports: ReturnType<typeof vi.fn>
  hasSyntaxErrors: ReturnType<typeof vi.fn>
  getNodeInfo: ReturnType<typeof vi.fn>
  dispose: ReturnType<typeof vi.fn>
} {
  const mockSourceFile = {
    getFilePath: () => '/mock/file.ts',
    getFullText: () => 'mock source content',
    getPreEmitDiagnostics: () => [],
    getImportDeclarations: () => [],
    getExportDeclarations: () => [],
    getDefaultExportSymbol: () => null,
    getExportAssignments: () => [],
  }

  return {
    initialize: vi.fn().mockResolvedValue(undefined),
    parseAll: vi.fn().mockResolvedValue(new Map()),
    getSourceFile: vi.fn().mockReturnValue(mockSourceFile),
    getAllSourceFiles: vi.fn().mockReturnValue([mockSourceFile]),
    findNodesByKind: vi.fn().mockReturnValue([]),
    findFunctionCalls: vi.fn().mockReturnValue([]),
    getImports: vi.fn().mockReturnValue([]),
    getExports: vi.fn().mockReturnValue([]),
    hasSyntaxErrors: vi.fn().mockReturnValue(false),
    getNodeInfo: vi.fn().mockReturnValue({
      kind: 1,
      kindName: 'SyntaxKind',
      text: 'mock',
      location: createMockLocation(),
      childCount: 0,
    }),
    dispose: vi.fn(),
  }
}

/**
 * 模拟进度回调
 */
export function mockProgressCallback(): ReturnType<typeof vi.fn> {
  return vi.fn()
}

/**
 * 模拟事件监听器
 */
export function mockEventListeners(): {
  onStateChange: ReturnType<typeof vi.fn>
  onProgress: ReturnType<typeof vi.fn>
  onError: ReturnType<typeof vi.fn>
  onWarning: ReturnType<typeof vi.fn>
  onFileParsed: ReturnType<typeof vi.fn>
  onTypeFound: ReturnType<typeof vi.fn>
  onRuleFound: ReturnType<typeof vi.fn>
} {
  return {
    onStateChange: vi.fn(),
    onProgress: vi.fn(),
    onError: vi.fn(),
    onWarning: vi.fn(),
    onFileParsed: vi.fn(),
    onTypeFound: vi.fn(),
    onRuleFound: vi.fn(),
  }
}

/**
 * 模拟分析器选项
 */
export function createMockAnalyzerOptions(
  overrides: Partial<AnalyzerOptions> = {},
): AnalyzerOptions {
  return {
    skipExternalTypes: false,
    excludePatterns: [],
    ...overrides,
  }
}

/**
 * 模拟导出选项
 */
export function createMockExportOptions(overrides: any = {}): any {
  return {
    format: 'json' as const,
    pretty: true,
    outputPath: undefined,
    ...overrides,
  }
}

/**
 * 模拟 CLI 参数
 */
export function createMockCliArgs(args: string[] = []): string[] {
  return ['node', 'cli.js', ...args]
}

/**
 * 模拟子进程执行结果
 */
export function createMockExecResult(overrides: any = {}): any {
  return {
    stdout: '模拟输出',
    stderr: '',
    ...overrides,
  }
}
