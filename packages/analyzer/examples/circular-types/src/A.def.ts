import { typedef, type Struct, type TypeDesc } from 'imsure'
import { A } from './A'
import { B } from './B'

const __B = B as TypeDesc<unknown>
const __A = A as TypeDesc<unknown>
const _A = typedef(
  {
    a: __A,
    b: __B,
  },
  __A as never,
)

export type A_def = typeof _A &
  TypeDesc<
    Struct<{
      a: A_def
      b: typeof B
    }>
  >
