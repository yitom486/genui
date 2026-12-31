import type { GenUiRenderers } from '@yitom/genui-react'
import { StarRating } from '@/components/motion/star-rating'
import type { definitions } from './definitions'

const Rating: GenUiRenderers<typeof definitions>['StarRating'] = ({ props, runtime }) => {
  const value = runtime.state.rating ?? 0
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 5) {
    return <span role="status">书单评分需要 0 至 5 的整数</span>
  }
  return <StarRating value={value} readOnly={props.readOnly} sound={false}
    disabled={Boolean(runtime.streaming || runtime.submitting)}
    onValueChange={score => runtime.setField('rating', score)} />
}
export default Rating
