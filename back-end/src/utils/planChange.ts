import type Stripe from 'stripe';

/** Subscriptions in any other state can still take a payment, now or later. */
const ENDED = ['canceled', 'incomplete_expired'];

export type PlanStep =
  | { kind: 'checkout' }
  | { kind: 'change'; subscriptionId: string; itemId: string }
  | { kind: 'billing' }
  | { kind: 'refuse'; message: string };

/** How to move a customer to `priceId`. Only someone with no running subscription may start a new one. */
export function planStep(subscriptions: Stripe.Subscription[], priceId: string): PlanStep {
  const running = subscriptions.filter(subscription => !ENDED.includes(subscription.status));
  if (!running.length) return { kind: 'checkout' };
  if (running.length > 1) return { kind: 'refuse', message: 'You have more than one subscription. Open billing from your account and cancel the one you don’t want, then change your plan.' };
  const [subscription] = running;
  const items = subscription.items.data;
  // A failed payment, a planned cancellation or the same price is sorted out on the billing page.
  if (!['active', 'trialing'].includes(subscription.status) || subscription.cancel_at_period_end || items.length !== 1 || items[0].price.id === priceId) return { kind: 'billing' };
  return { kind: 'change', subscriptionId: subscription.id, itemId: items[0].id };
}

/**
 * The subscription that decides someone's plan. An event about one subscription must not take away a plan
 * that another one is still paying for.
 */
export function currentSubscription(subscriptions: Stripe.Subscription[], storedId: string | null | undefined, eventSubscription: Stripe.Subscription): Stripe.Subscription {
  const paid = subscriptions.filter(subscription => subscription.status === 'active');
  return paid.find(subscription => subscription.id === storedId)
    ?? paid.find(subscription => subscription.id === eventSubscription.id)
    ?? paid[0]
    ?? subscriptions.find(subscription => subscription.id === (storedId || eventSubscription.id))
    ?? eventSubscription;
}
