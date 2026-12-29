import Link from "next/link";
import { CheckoutButton } from "@/components/checkout-button";

export default function PricingPage() {
  return <main className="auth-page"><header className="topbar auth-topbar"><Link className="brand" href="/"><span className="brand-mark">✳</span> photo enhanced</Link><Link className="text-link" href="/studio">Back to studio</Link></header><section className="pricing-card"><p className="eyebrow">SIMPLE, PAY-AS-YOU-GO</p><h1>Credits for your edits.</h1><p className="auth-intro">Use credits when you create an enhancement. The price and included credits will be shown here once billing is configured.</p><div className="price-option"><div><strong>Starter pack</strong><small>10 photo enhancements</small></div><span className="price-tbd">Price set in billing</span></div><CheckoutButton /><p className="pricing-foot">Secure checkout is handled by Stripe. Payments are not active until a Stripe price and webhook are configured.</p></section></main>;
}
