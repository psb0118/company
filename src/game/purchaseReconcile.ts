import type { MarketOffer } from './listing';
import { pendingPurchasesOf, refundStakePurchase, resolvePendingPurchase } from './holdings';
import type { WorldState } from '../types/game';

export interface PurchaseLookup {
  /** False when the offer could not be read (network or permission error). */
  ok: boolean;
  /** null means the offer no longer exists. */
  offer: Pick<MarketOffer, 'status'> | null;
}

export type PurchaseAction = 'keep' | 'complete' | 'refund' | 'skip';

/**
 * What to do with a saved purchase record when the game opens.
 *
 * - `skip`: the read failed. Never refund on an unknown state.
 * - `keep`: the seller has not settled yet.
 * - `complete`: the seller settled, so only the pending marker is cleared.
 * - `refund`: the offer is missing (never created or deleted) or refused.
 */
export function decidePurchaseAction(lookup: PurchaseLookup): PurchaseAction {
  if (!lookup.ok) return 'skip';
  if (!lookup.offer) return 'refund';
  if (lookup.offer.status === 'pending') return 'keep';
  if (lookup.offer.status === 'settled') return 'complete';
  return 'refund';
}

export interface ReconcileResult {
  refunded: number;
  refundTotal: number;
  completed: number;
}

export interface ReconcileDeps {
  lookup: (sellerUid: string) => Promise<PurchaseLookup>;
}

/**
 * Applies the decision to my world. Runs when the game opens, so a purchase
 * whose offer never reached the seller is paid back without a user action.
 */
export async function reconcilePurchasesWith(world: WorldState, deps: ReconcileDeps): Promise<ReconcileResult> {
  let refunded = 0;
  let refundTotal = 0;
  let completed = 0;
  for (const pending of pendingPurchasesOf(world)) {
    const action = decidePurchaseAction(await deps.lookup(pending.sellerUid));
    if (action === 'keep' || action === 'skip') continue;
    if (action === 'complete') {
      resolvePendingPurchase(world, pending.sellerUid);
      completed += 1;
      continue;
    }
    const result = refundStakePurchase(world, pending.sellerUid);
    if (result.ok) {
      refunded += 1;
      refundTotal += pending.price;
    }
  }
  return { refunded, refundTotal, completed };
}
