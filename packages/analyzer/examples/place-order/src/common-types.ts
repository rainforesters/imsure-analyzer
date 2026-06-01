import { string, typedef } from 'imsure'

export const money = typedef({
  '@type': string,
  '@value': () => '0.00',
  '@adjust': (self) => {
    // 仅演示，实际使用请注意精度
    return parseFloat(self).toFixed(2)
  },
})
