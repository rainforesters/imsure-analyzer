/**
 * 示例项目夹具
 * 用于测试的完整示例项目结构
 */

import { createTestProject } from '../setup'

/**
 * 创建简单示例项目
 */
export async function createSimpleProject(dirPath: string): Promise<void> {
  const files = {
    'package.json': JSON.stringify(
      {
        name: 'sample-project',
        version: '1.0.0',
        type: 'module',
      },
      null,
      2,
    ),

    'tsconfig.json': JSON.stringify(
      {
        compilerOptions: {
          target: 'ES2020',
          module: 'ESNext',
          strict: true,
          esModuleInterop: true,
          skipLibCheck: true,
        },
        include: ['src/**/*'],
      },
      null,
      2,
    ),

    'src/common/types.ts': `
// 基础类型定义
export const Money = typedef({
  '@type': float64,
});

export const Address = typedef({
  id: string,
  street: string,
  city: string,
  country: string,
});

export const User = typedef({
  id: string,
  name: string,
  email: string,
  address: Address,
  metadata: typedef({
    created: number,
    updated: number,
    version: string,
  }),
});
`,

    'src/orders/order.ts': `
import { Money, User } from '../common/types';

export const OrderItem = typedef({
  productId: string,
  name: string,
  quantity: number,
  price: Money,
  total: Money,
});

export const Order = typedef({
  id: string,
  userId: string,
  user?: User,
  items: OrderItem[],
  subtotal: Money,
  tax: Money,
  total: Money,
  shipping: typedef({
    address: Address,
    method: string,
    cost: Money,
  }),
  status: 'pending' | 'processing' | 'completed' | 'cancelled',
  createdAt: number,
  updatedAt: number,
});

// 计算订单总金额
ruledef(
  Order,
  'calculateTotals',
  {
    items: {
      quantity: true,
      price: true,
    },
    tax: true,
    shipping: {
      cost: true,
    },
  },
  (order) => {
    // 计算商品总额
    let subtotal = 0;
    for (const item of order.items) {
      item.total = item.quantity * item.price;
      subtotal += item.total;
    }
    
    order.subtotal = subtotal;
    order.total = subtotal + order.tax + order.shipping.cost;
  }
);

// 更新订单状态时更新时间戳
ruledef(
  Order,
  'updateTimestamps',
  {
    status: { '@diff': true },
  },
  (order) => {
    order.updatedAt = Date.now();
  }
);

// 异步计算运费
ruledef(
  Order,
  'calculateShipping',
  {
    shipping: {
      address: {
        country: true,
        city: true,
      },
      method: true,
    },
  },
  async (order) => {
    order.shipping.cost = await ShippingService.calculate({
      country: order.shipping.address.country,
      city: order.shipping.address.city,
      method: order.shipping.method,
    });
  }
);
`,

    'src/orders/invoice.ts': `
import { Money, Order } from './order';

export const Invoice = typedef({
  id: string,
  orderId: string,
  order?: Order,
  amount: Money,
  taxAmount: Money,
  totalAmount: Money,
  paid: boolean,
  paymentDate?: number,
  items: typedef({
    description: string,
    quantity: number,
    unitPrice: Money,
    total: Money,
  })[],
});

// 从订单生成发票
ruledef(
  Invoice,
  'generateFromOrder',
  {
    order: {
      items: true,
      subtotal: true,
      tax: true,
      total: true,
    },
  },
  (invoice) => {
    if (!invoice.order) return;
    
    invoice.amount = invoice.order.subtotal;
    invoice.taxAmount = invoice.order.tax;
    invoice.totalAmount = invoice.order.total;
    
    invoice.items = invoice.order.items.map(item => ({
      description: item.name,
      quantity: item.quantity,
      unitPrice: item.price,
      total: item.total,
    }));
  }
);

// 标记发票为已支付
ruledef(
  Invoice,
  'markAsPaid',
  {
    paid: { '@diff': true },
  },
  (invoice) => {
    if (invoice.paid) {
      invoice.paymentDate = Date.now();
    }
  }
);
`,

    'src/users/profile.ts': `
import { User } from '../common/types';

export const UserProfile = typedef({
  user: User,
  preferences: typedef({
    theme: 'light' | 'dark' | 'auto',
    language: string,
    notifications: bool,
  }),
  stats: typedef({
    totalOrders: number,
    totalSpent: Money,
    lastActive: number,
  }),
});

// 更新用户活跃时间
ruledef(
  UserProfile,
  'updateLastActive',
  {
    '@or': true,
    user: {
      name: { '@diff': true },
      email: { '@diff': true },
    },
    preferences: {
      theme: { '@diff': true },
      language: { '@diff': true },
    },
  },
  (profile) => {
    profile.stats.lastActive = Date.now();
  }
);

// 同步用户统计
ruledef(
  UserProfile,
  'syncStats',
  {
    user: {
      id: true,
    },
  },
  async (profile) => {
    const stats = await UserService.getStats(profile.user.id);
    profile.stats.totalOrders = stats.orderCount;
    profile.stats.totalSpent = stats.totalAmount;
  }
);
`,

    'src/utils/validators.ts': `
// 验证工具
export const EmailValidator = typedef({
  '@type': string,
  pattern: string,
});

export const PhoneValidator = typedef({
  '@type': string,
  pattern: string,
  countryCode: string,
});

ruledef(
  EmailValidator,
  'validate',
  {
    pattern: true,
  },
  (validator, email) => {
    const regex = new RegExp(validator.pattern);
    return regex.test(email);
  }
);

ruledef(
  PhoneValidator,
  'format',
  {
    countryCode: true,
    pattern: true,
  },
  (validator, phone) => {
    // 格式化电话号码
    return \`+\${validator.countryCode} \${phone}\`;
  }
);
`,

    'src/index.ts': `
// 主入口文件
export * from './common/types';
export * from './orders/order';
export * from './orders/invoice';
export * from './users/profile';
export * from './utils/validators';
`,
  }

  await createTestProject(dirPath, files)
}

/**
 * 创建复杂示例项目（用于性能测试）
 */
export async function createComplexProject(dirPath: string, scale = 10): Promise<void> {
  const files: Record<string, string> = {}

  // 基础配置文件
  files['package.json'] = JSON.stringify(
    {
      name: 'complex-project',
      version: '1.0.0',
      type: 'module',
    },
    null,
    2,
  )

  files['tsconfig.json'] = JSON.stringify(
    {
      compilerOptions: {
        target: 'ES2020',
        module: 'ESNext',
        strict: true,
        esModuleInterop: true,
        skipLibCheck: true,
      },
      include: ['src/**/*'],
    },
    null,
    2,
  )

  // 创建多个模块
  for (let i = 0; i < scale; i++) {
    files[`src/module${i}/types.ts`] = `
// 模块 ${i} 类型定义
export const BaseType${i} = typedef({
  id: string,
  name: string,
  value: number,
  metadata: typedef({
    created: number,
    tags: string[],
    active: bool,
  }),
});

export const ExtendedType${i} = typedef({
  ...BaseType${i},
  extra: string,
  nested: typedef({
    level1: typedef({
      level2: typedef({
        level3: string,
      }),
    }),
  }),
});

export const ComplexType${i} = typedef({
  base: BaseType${i},
  items: ExtendedType${i}[],
  config: typedef({
    enabled: bool,
    threshold: number,
    options: string[],
  }),
});
`

    files[`src/module${i}/rules.ts`] = `
import { BaseType${i}, ExtendedType${i}, ComplexType${i} } from './types';

// 基本规则
ruledef(
  BaseType${i},
  'update${i}',
  {
    name: { '@diff': true },
    value: true,
    metadata: {
      tags: true,
    },
  },
  (obj) => {
    obj.metadata.created = Date.now();
    obj.value = obj.value * 2;
  }
);

// 嵌套规则
ruledef(
  ExtendedType${i},
  'process${i}',
  {
    nested: {
      level1: {
        level2: {
          level3: true,
        },
      },
    },
    extra: true,
  },
  (obj) => {
    obj.nested.level1.level2.level3 = obj.nested.level1.level2.level3.toUpperCase();
    obj.extra = obj.extra.trim();
  }
);

// 复杂规则
ruledef(
  ComplexType${i},
  'complex${i}',
  {
    '@or': true,
    base: {
      value: true,
      metadata: {
        active: true,
      },
    },
    items: {
      extra: true,
    },
    config: {
      enabled: true,
      threshold: true,
    },
  },
  async (obj) => {
    // 更新配置
    if (obj.config.threshold > 100) {
      obj.config.enabled = false;
    }
    
    // 处理项目
    for (const item of obj.items) {
      item.extra = await ProcessService.transform(item.extra);
    }
    
    // 更新基础值
    if (obj.base.metadata.active) {
      obj.base.value += 10;
    }
  }
);

// 验证规则
ruledef(
  ComplexType${i},
  'validate${i}',
  {
    config: {
      options: true,
    },
  },
  (obj) => {
    if (obj.config.options.length === 0) {
      throw new Error('至少需要一个选项');
    }
    
    return obj.config.options.length > 0;
  }
);
`

    files[`src/module${i}/index.ts`] = `
export * from './types';
export * from './rules';
`
  }

  // 主入口文件
  files['src/index.ts'] = `
// 主入口文件
${Array.from({ length: scale }, (_, i) => `export * from './module${i}';`).join('\n')}
`

  await createTestProject(dirPath, files)
}

/**
 * 创建有错误的示例项目（用于错误处理测试）
 */
export async function createErrorProject(dirPath: string): Promise<void> {
  const files = {
    'package.json': JSON.stringify(
      {
        name: 'error-project',
        version: '1.0.0',
      },
      null,
      2,
    ),

    'src/valid.ts': `
// 有效的代码
export const ValidType = typedef({
  id: string,
  name: string,
});

ruledef(
  ValidType,
  'validRule',
  {
    name: true,
  },
  (obj) => {
    obj.name = obj.name.toUpperCase();
  }
);
`,

    'src/syntax-error.ts': `
// 语法错误 - 缺少右括号
export const ErrorType = typedef({
  id: string,
  name: string, // 这里应该有右括号

ruledef(
  ErrorType,
  'errorRule',
  {
    name: true,
  },
  (obj) => {
    obj.name = obj.name.toUpperCase()
  }
)
`,

    'src/semantic-error.ts': `
// 语义错误 - 引用不存在的类型
export const SemanticType = typedef({
  id: string,
  name: NonExistentType, // 不存在的类型
});

ruledef(
  SemanticType,
  'semanticRule',
  {
    name: true,
  },
  (obj) => {
    obj.name = obj.name.toUpperCase();
  }
);
`,

    'src/invalid-ruledef.ts': `
// 无效的 ruledef 调用
export const AnotherType = typedef({
  id: string,
});

// 参数不足
ruledef(AnotherType, 'invalidRule');

// 参数类型错误
ruledef(AnotherType, 123, {}, () => {});

// 缺少回调函数
ruledef(AnotherType, 'noCallback', {}, 'not a function');
`,

    'src/circular-dependency.ts': `
// 循环依赖
const TypeA = typedef({
  b: TypeB,
});

const TypeB = typedef({
  a: TypeA,
});

ruledef(
  TypeA,
  'circularRule',
  {
    b: {
      a: true,
    },
  },
  (a) => {
    a.b.a = a;
  }
);
`,
  }

  await createTestProject(dirPath, files)
}

/**
 * 创建最小示例项目（用于快速测试）
 */
export async function createMinimalProject(dirPath: string): Promise<void> {
  const files = {
    'minimal.ts': `
// 最小示例
const Minimal = typedef({
  value: number,
});

ruledef(
  Minimal,
  'increment',
  {
    value: true,
  },
  (obj) => {
    obj.value += 1;
  }
);
`,
  }

  await createTestProject(dirPath, files)
}
