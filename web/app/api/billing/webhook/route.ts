import { NextResponse } from "next/server";
import Stripe from "stripe";
import { getStripe } from "@/lib/stripe";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  const signature = request.headers.get("stripe-signature");
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!signature || !secret) return NextResponse.json({ error: "Webhook is not configured." }, { status: 400 });

  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(await request.text(), signature, secret);
  } catch {
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 400 });
  }

  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;
    const userId = session.metadata?.user_id;
    const credits = Number(session.metadata?.credits);
    if (session.payment_status === "paid" && userId && Number.isInteger(credits) && credits > 0) {
      const admin = createAdminClient();
      const { error } = await admin.from("credit_ledger").insert({
        user_id: userId,
        delta: credits,
        reason: `Credit pack ${session.id}`,
        stripe_event_id: event.id,
      });
      if (error?.code === "23505") return NextResponse.json({ received: true });
      if (error) return NextResponse.json({ error: "Could not record credits." }, { status: 500 });
    }
  }
  return NextResponse.json({ received: true });
}
