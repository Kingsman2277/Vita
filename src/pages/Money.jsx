import { lazy } from 'react'
import SegmentShell from '../components/SegmentShell'
import { MONEY_SEGMENTS } from '../lib/nav'
const MoneyHub = lazy(() => import('./MoneyHub'))
const Sort = lazy(() => import('./Sort'))
const Finance = lazy(() => import('./Finance'))
const Budget = lazy(() => import('./Budget'))
const Summary = lazy(() => import('./Summary'))

export default function Money() {
  return (
    <SegmentShell
      base="/money"
      segments={MONEY_SEGMENTS}
      views={{ hub: MoneyHub, sort: Sort, expenses: Finance, budget: Budget, insights: Summary }}
    />
  )
}
