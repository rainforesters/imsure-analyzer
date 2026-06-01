import demo from './demo.json'
import fsm from './fsm.json'
import placeOrder from './place-order.json'
import circularTypes from './circular-types.json'

// 定义示例数据类型
export interface ExampleData {
  data: any
  name: string
  description: string
  nameKey?: string // 多语言 key
  descriptionKey?: string // 多语言 key
  sourceUrl?: string // 项目源码链接
  demoUrl?: string // 演示链接
}

export const examples: ExampleData[] = [
  {
    data: demo,
    name: '电商示例',
    description: '购物车、商品、SKU等电商业务模型',
    nameKey: 'examples.ecommerce.name',
    descriptionKey: 'examples.ecommerce.description',
    sourceUrl: 'https://github.com/rainforesters/imsure-demo/tree/main/src',
    demoUrl: 'https://rainforesters.github.io/imsure-demo/',
  },
  {
    data: fsm,
    name: '状态机示例',
    description: '状态机类型依赖和数据流示例',
    nameKey: 'examples.fsm.name',
    descriptionKey: 'examples.fsm.description',
    sourceUrl: `${import.meta.env.VITE_REPO_URL}/tree/main/packages/analyzer/examples/fsm/src`,
  },
  {
    data: placeOrder,
    name: '下单示例',
    description: '订单地址、快递、运费等业务模型',
    nameKey: 'examples.order.name',
    descriptionKey: 'examples.order.description',
    sourceUrl: `${import.meta.env.VITE_REPO_URL}/tree/main/packages/analyzer/examples/place-order/src`,
  },
  {
    data: circularTypes,
    name: '循环依赖示例',
    description: 'A和B类型相互引用示例',
    nameKey: 'examples.circular.name',
    descriptionKey: 'examples.circular.description',
    sourceUrl: `${import.meta.env.VITE_REPO_URL}/tree/main/packages/analyzer/examples/circular-types/src`,
  },
]
