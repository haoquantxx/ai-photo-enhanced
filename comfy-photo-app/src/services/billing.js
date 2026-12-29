import { defaultStore as supabase } from "../db/supabase-store.js";
import { createCheckoutSession, verifyWebhook } from "../integrations/payments/stripe.js";

export async function getBillingStatus(user) {
  const sub = supabase.configured() ? await supabase.getSubscription(user) : null;
  const status = sub?.status || "inactive";
  return { status, paid: ["active", "trialing"].includes(status) };
}

export async function startCheckout(user, { priceId, origin } = {}) {
  return createCheckoutSession({
    priceId: priceId || process.env.STRIPE_PRICE_ID || "",
    successUrl: `${origin}/dashboard.html?checkout=success`,
    cancelUrl: `${origin}/dashboard.html?checkout=cancelled`,
    customerEmail: user?.email || "",
    userId: String(user?.id || ""),
  });
}

export async function handleWebhook(raw, signature) {
  if (!verifyWebhook(raw, signature)) {
    const err = new Error("Invalid Stripe signature.");
    err.status = 400;
    throw err;
  }
  const event = JSON.parse(raw);
  const obj = event.data?.object || {};
  if (["checkout.session.completed", "customer.subscription.updated", "customer.subscription.deleted"].includes(event.type)) {
    const userId = obj.metadata?.user_id || obj.client_reference_id;
    const status = event.type === "checkout.session.completed"
      ? "active"
      : (obj.status || (event.type.endsWith("deleted") ? "canceled" : "active"));
    if (userId && supabase.configured()) {
      await supabase.saveSubscription(userId, String(obj.customer || ""), String(obj.subscription || obj.id || ""), String(status));
    }
  }
  return { received: true };
}

export function isSupabaseConfigured() {
  return supabase.configured();
}
