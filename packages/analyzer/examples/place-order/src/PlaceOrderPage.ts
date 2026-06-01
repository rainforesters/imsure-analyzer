import { string, ruledef, typedef, typeinit } from 'imsure'
import { money } from './common-types'

const Order = typedef({
  address: typedef({
    id: string,
  }),
  express: typedef({
    code: string,
  }),
  freight: money,
})

const PlaceOrderPage = typedef({
  order: Order,
})

ruledef(
  PlaceOrderPage,
  'calcFreight', // 规则名
  {
    // 观察字段
    order: {
      '@or': true,
      address: {
        id: true,
      },
      express: {
        code: true,
      },
    },
  },
  async (self) => {
    self.order.freight = await Api.calcFreight({
      address_id: self.order.address.id,
      express_code: self.order.express.code,
    })
  },
)

// 初始化页面
const placeOrderPage = typeinit(PlaceOrderPage)
// 切换地址或物流
placeOrderPage.order.address.id = 'xxx'
placeOrderPage.order.express.code = 'xxx'
