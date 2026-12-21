import { describe, expect, it } from 'vitest';
import { makeChange } from './PartyInventoryTab';
import type { CurrencyDenomination } from '../systems/engine/types';

const denoms: CurrencyDenomination[] = [
  { id: 'gold', label: 'Gold', abbr: 'g', value: 100 },
  { id: 'silver', label: 'Silver', abbr: 's', value: 10 },
  { id: 'copper', label: 'Copper', abbr: 'c', value: 1 },
];

describe('party inventory coin change', () => {
  it('test_01_spends_from_total_value_when_no_higher_coin_exists', () => {
    const before = { gold: 0, silver: 15, copper: 0 };
    const after = makeChange(denoms, { ...before, gold: -1 });
    expect(after).not.toBeNull();
    expect(after).toEqual({ gold: 0, silver: 5, copper: 0 });
    const value = (coins: Record<string, number>) => denoms.reduce((sum, d) => sum + (coins[d.id] ?? 0) * d.value, 0);
    expect(after && value(before) - value(after)).toBe(100);
  });

  it('test_02_rejects_a_spend_above_total_value', () => {
    expect(makeChange(denoms, { gold: -1, silver: 5, copper: 0 })).toBeNull();
  });

  it('test_03_refuses_a_rebuild_that_would_drop_value', () => {
    const odd: CurrencyDenomination[] = [
      { id: 'big', label: 'Big', abbr: 'b', value: 10 },
      { id: 'small', label: 'Small', abbr: 's', value: 4 },
    ];
    // total 6 cannot be made from 10 and 4 without a remainder of 2.
    expect(makeChange(odd, { big: -1, small: 4 })).toBeNull();
  });
});
