import { typedef, type Struct, type TypeDesc } from 'imsure'
import { A } from './A'
import { B } from './B'

const __A = A as TypeDesc<unknown>
const __B = B as TypeDesc<unknown>
const _B = typedef(
  {
    a: __A,
    b: __B,
  },
  __B as never,
)

export type B_def = typeof _B &
  TypeDesc<
    Struct<{
      a: typeof A
      b: B_def
    }>
  >
