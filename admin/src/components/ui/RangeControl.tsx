import type { RangeKey } from '../../lib/types';
import { RANGE_OPTIONS } from '../../lib/ranges';
import { SegmentedControl } from './SegmentedControl';

// The analytics time window (1H, 24H, 7D, 30D). A thin wrapper over SegmentedControl that keeps its API.
export function RangeControl({ range, onSelect, label = 'Analytics time range' }: { range: RangeKey; onSelect: (next: RangeKey) => void; label?: string }) {
  return <SegmentedControl label={label} options={RANGE_OPTIONS.map(option => ({ value: option.key, label: option.label }))} value={range} onChange={onSelect} />;
}
