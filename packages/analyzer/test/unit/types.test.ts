/**
 * 类型定义单元测试
 */

import { describe, it, expect } from 'vitest'
import type {
  // 核心类型
  Location,
  MetaSymbol,
  FieldDefinition,
  TypeDefinition,
  TypeReferenceInfo,
  ObservedFieldNode,
  AssignedField,
  RuleDefinition,
  // 内部配置类型
  AnalyzerOptions,
  AnalysisContext,
  FunctionCallInfo,
  ObjectExpressionInfo,
  TypeExtractionResult,
} from '@/types'
import { CONSTANTS, ErrorCodes, WarningCodes } from '@/types'

describe('共享类型定义验证', () => {
  describe('核心类型', () => {
    it('Location 类型', () => {
      const location: Location = {
        filePath: '/src/test.ts',
        startLine: 1,
        endLine: 10,
        startColumn: 1,
        endColumn: 20,
      }

      expect(location).toHaveProperty('filePath')
      expect(location).toHaveProperty('startLine')
      expect(location).toHaveProperty('endLine')
      expect(location).toHaveProperty('startColumn')
      expect(location).toHaveProperty('endColumn')
    })

    it('MetaSymbol 类型', () => {
      const metaSymbol: MetaSymbol = {
        name: '@type',
        location: {
          filePath: '/src/test.ts',
          startLine: 5,
          endLine: 5,
          startColumn: 10,
          endColumn: 15,
        },
      }

      expect(metaSymbol.name).toMatch(/^@/)
      expect(metaSymbol).toHaveProperty('location')
    })

    it('FieldDefinition 类型', () => {
      const field: FieldDefinition = {
        name: 'id',
        typeId: 'string',
        location: {
          filePath: '/src/test.ts',
          startLine: 2,
          endLine: 2,
          startColumn: 3,
          endColumn: 10,
        },
        description: '用户ID',
      }

      expect(field.name).toBe('id')
      expect(field.typeId).toBe('string')
      expect(field.description).toBe('用户ID')
    })

    it('TypeDefinition 类型', () => {
      const typeDef: TypeDefinition = {
        id: '/src/test.ts:1:1:User',
        name: 'User',
        kind: 'struct',
        fields: [],
        location: {
          filePath: '/src/test.ts',
          startLine: 1,
          endLine: 10,
          startColumn: 1,
          endColumn: 20,
        },
        isTopLevel: true,
      }

      expect(typeDef.id).toMatch(/:/)
      expect(typeDef.kind).toBe('struct')
      expect(typeDef.isTopLevel).toBe(true)
    })

    it('TypeReferenceInfo 类型', () => {
      const localRef: TypeReferenceInfo = {
        id: '/src/test.ts:1:1:User',
        name: 'User',
        source: 'local',
        location: {
          filePath: '/src/test.ts',
          startLine: 1,
          endLine: 1,
          startColumn: 1,
          endColumn: 10,
        },
      }

      const externalRef: TypeReferenceInfo = {
        id: '__builtin__:0:0:string',
        name: 'string',
        source: 'external',
        externalInfo: {
          module: '__builtin__',
          originalName: 'string',
        },
      }

      expect(localRef.source).toBe('local')
      expect(externalRef.source).toBe('external')
      expect(externalRef.externalInfo?.module).toBe('__builtin__')
    })

    it('ObservedFieldNode 类型', () => {
      const node: ObservedFieldNode = {
        fullPath: 'order.address',
        name: 'address',
        typeId: 'Address',
        location: {
          filePath: '/src/test.ts',
          startLine: 15,
          endLine: 15,
          startColumn: 5,
          endColumn: 12,
        },
      }

      expect(node.fullPath).toBe('order.address')
      expect(node.name).toBe('address')
      expect(node.typeId).toBe('Address')
    })

    it('AssignedField 类型', () => {
      const assignedField: AssignedField = {
        fullPath: 'order.total',
        fieldPathNodes: [
          { name: 'order', typeId: 'Order' },
          { name: 'total', typeId: 'number' },
        ],
        typeId: 'number',
        location: {
          filePath: '/src/test.ts',
          startLine: 20,
          endLine: 20,
          startColumn: 5,
          endColumn: 15,
        },
        assignmentType: 'direct',
      }

      expect(assignedField.fullPath).toBe('order.total')
      expect(assignedField.fieldPathNodes).toHaveLength(2)
      expect(assignedField.assignmentType).toBe('direct')
    })

    it('RuleDefinition 类型', () => {
      const rule: RuleDefinition = {
        id: '/src/test.ts:20:1:calcTotal',
        name: 'calcTotal',
        targetTypeId: 'Order',
        targetTypeName: 'Order',
        observedFieldTree: {
          fullPath: '',
          name: '',
          typeId: 'Order',
          location: {
            filePath: '/src/test.ts',
            startLine: 20,
            endLine: 20,
            startColumn: 1,
            endColumn: 10,
          },
        },
        assignedFields: [],
        location: {
          filePath: '/src/test.ts',
          startLine: 20,
          endLine: 30,
          startColumn: 1,
          endColumn: 50,
        },
      }

      expect(rule.id).toMatch(/:/)
      expect(rule.name).toBe('calcTotal')
      expect(rule.targetTypeId).toBe('Order')
    })
  })

  describe('内部配置类型', () => {
    it('AnalyzerOptions 类型', () => {
      const options: AnalyzerOptions = {
        skipExternalTypes: false,
        excludePatterns: ['**/*.test.ts'],
      }

      expect(options.skipExternalTypes).toBe(false)
      expect(options.excludePatterns).toContain('**/*.test.ts')
    })

    it('AnalysisContext 类型', () => {
      const mockContext: AnalysisContext = {
        projectRoot: '/src',
        options: {},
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
      }

      expect(mockContext.projectRoot).toBe('/src')
      expect(mockContext.parsedFiles).toBeInstanceOf(Map)
      expect(mockContext.errors).toBeInstanceOf(Array)
    })

    it('FunctionCallInfo 类型', () => {
      const call: FunctionCallInfo = {
        functionName: 'typedef',
        location: {
          filePath: '/src/test.ts',
          startLine: 1,
          endLine: 1,
          startColumn: 1,
          endColumn: 8,
        },
        arguments: [
          {
            text: '{ name: string }',
            location: {
              filePath: '/src/test.ts',
              startLine: 1,
              endLine: 1,
              startColumn: 9,
              endColumn: 24,
            },
          },
        ],
      }

      expect(call.functionName).toBe('typedef')
      expect(call.arguments).toHaveLength(1)
    })

    it('ObjectExpressionInfo 类型', () => {
      const obj: ObjectExpressionInfo = {
        properties: [
          {
            name: 'name',
            value: {
              type: 'literal',
              value: 'John',
              location: {
                filePath: '/src/test.ts',
                startLine: 2,
                endLine: 2,
                startColumn: 10,
                endColumn: 16,
              },
            },
            location: {
              filePath: '/src/test.ts',
              startLine: 2,
              endLine: 2,
              startColumn: 3,
              endColumn: 16,
            },
          },
        ],
        location: {
          filePath: '/src/test.ts',
          startLine: 1,
          endLine: 3,
          startColumn: 1,
          endColumn: 2,
        },
      }

      expect(obj.properties).toHaveLength(1)
      expect(obj.properties[0].name).toBe('name')
    })

    it('TypeExtractionResult 类型', () => {
      const result: TypeExtractionResult = {
        typeDefinition: {
          id: '/src/test.ts:1:1:User',
          name: 'User',
          kind: 'struct',
          fields: [],
          location: {
            filePath: '/src/test.ts',
            startLine: 1,
            endLine: 10,
            startColumn: 1,
            endColumn: 20,
          },
          isTopLevel: true,
        },
        errors: [],
      }

      expect(result.typeDefinition?.name).toBe('User')
      expect(result.errors).toHaveLength(0)
    })
  })

  describe('常量', () => {
    it('CONSTANTS 定义', () => {
      expect(CONSTANTS.BUILTIN_MODULE).toBe('__builtin__')
      expect(CONSTANTS.ANONYMOUS_TYPE_NAME).toBe('@anonymous')
      expect(CONSTANTS.META_SYMBOL_PREFIX).toBe('@')
      expect(CONSTANTS.META_SYMBOLS).toContain('@type')
      expect(CONSTANTS.VERSION).toBe('1.0.0')
    })
  })

  describe('枚举', () => {
    it('ErrorCodes 枚举', () => {
      expect(ErrorCodes.FILE_NOT_FOUND).toBe('FILE_NOT_FOUND')
      expect(ErrorCodes.TYPE_EXTRACTION_ERROR).toBe('TYPE_EXTRACTION_ERROR')
      expect(ErrorCodes.RULE_EXTRACTION_ERROR).toBe('RULE_EXTRACTION_ERROR')
    })

    it('WarningCodes 枚举', () => {
      expect(WarningCodes.UNSUPPORTED_FEATURE).toBe('UNSUPPORTED_FEATURE')
      expect(WarningCodes.DEPRECATED_SYNTAX).toBe('DEPRECATED_SYNTAX')
      expect(WarningCodes.AMBIGUOUS_REFERENCE).toBe('AMBIGUOUS_REFERENCE')
    })
  })

  describe('类型兼容性', () => {
    it('核心类型应能被正确赋值', () => {
      const internalLocation: Location = {
        filePath: '/src/test.ts',
        startLine: 1,
        endLine: 1,
        startColumn: 1,
        endColumn: 10,
      }

      const externalLocation: Location = internalLocation

      expect(externalLocation).toEqual(internalLocation)
    })

    it('元符号名称必须以 @ 开头', () => {
      const validMetaSymbols: MetaSymbol['name'][] = ['@type', '@diff', '@or', '@async']

      validMetaSymbols.forEach((name) => {
        expect(name).toMatch(/^@/)
      })
    })

    it('类型ID格式应正确', () => {
      const localTypeId = '/src/test.ts:1:1:User'
      const externalTypeId = '__builtin__:0:0:string'
      const anonymousTypeId = '/src/test.ts:5:10:@anonymous'

      expect(localTypeId).toMatch(/^[^:]+:\d+:\d+:[^:]+$/)
      expect(externalTypeId).toMatch(/^[^:]+:0:0:[^:]+$/)
      expect(anonymousTypeId).toContain('@anonymous')
    })

    it('赋值类型枚举值应正确', () => {
      const validAssignmentTypes: AssignedField['assignmentType'][] = [
        'direct',
        'methodCall',
        'asyncCall',
      ]

      validAssignmentTypes.forEach((type) => {
        expect(['direct', 'methodCall', 'asyncCall']).toContain(type)
      })
    })
  })
})
