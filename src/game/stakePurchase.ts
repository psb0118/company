import type { WorldState } from '../types/game';

export type StakePurchaseOutcome =
  | { status: 'completed' }
  | { status: 'rejected'; message: string }
  | { status: 'not-saved' }
  | { status: 'offer-failed'; error?: string };

export interface StakePurchaseSteps {
  /** Takes the money and records the pending purchase in my world. */
  apply: (world: WorldState) => { ok: boolean; message: string };
  /** Writes my world to the local save. */
  save: () => Promise<boolean>;
  /** Creates the offer in Firestore, which lets the seller settle. */
  createOffer: () => Promise<{ ok: boolean; error?: string }>;
  /** Undoes the purchase when the save failed. */
  refund: (world: WorldState) => { ok: boolean; message: string };
}

/**
 * Fixed order: pay in my save first, then create the seller's offer.
 *
 * - Save fails: the purchase is undone and the seller never sees an offer.
 * - Save works but the offer fails: the pending record stays. The next game
 *   load finds no offer and refunds it automatically.
 */
export async function runStakePurchase(world: WorldState, steps: StakePurchaseSteps): Promise<StakePurchaseOutcome> {
  const applied = steps.apply(world);
  if (!applied.ok) return { status: 'rejected', message: applied.message };

  const saved = await steps.save();
  if (!saved) {
    steps.refund(world);
    // Try to persist the undo as well. If it fails, the disk still holds the
    // state from before the trade, so no money is lost.
    await steps.save();
    return { status: 'not-saved' };
  }

  const offer = await steps.createOffer();
  if (!offer.ok) return { status: 'offer-failed', error: offer.error };

  return { status: 'completed' };
}
