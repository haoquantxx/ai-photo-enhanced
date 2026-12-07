import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getStripe } from "@/lib/stripe";

export async function POST() {
  const price = process.env.STRIPE_CREDIT_PACK_PRICE_ID;
  if (!price) return NextResponse.json({ error: "Billing is not configured yet." }, { status: 503 });
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in before purchasing credits." }, { status: 401 });

  const origin = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  const stripe = getStripe();
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    line_items: [{ price, quantity: 1 }],
    customer_email: user.email,
    client_reference_id: user.id,
    metadata: { user_id: user.id, credits: process.env.STRIPE_CREDIT_PACK_CREDITS ?? "10" },
    success_url: `${origin}/studio?payment=success`,
    cancel_url: `${origin}/studio?payment=cancelled`,
  });
  return NextResponse.json({ url: session.url });
}
