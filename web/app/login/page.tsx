import Link from "next/link";
import { signIn } from "@/app/actions/auth";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; message?: string }> }) {
  const query = await searchParams;
  return <main className="auth-page"><Link className="brand" href="/"><span className="brand-mark">✳</span> photo enhanced</Link><section className="auth-card"><p className="eyebrow">WELCOME BACK</p><h1>Sign in</h1><p className="auth-intro">Return to your photo projects and saved edits.</p>{query.message && <p className="form-message">{query.message}</p>}{query.error && <p className="form-error">{query.error}</p>}<form action={signIn} className="auth-form"><label>Email<input name="email" type="email" autoComplete="email" required /></label><label>Password<input name="password" type="password" autoComplete="current-password" required /></label><button className="button button-dark" type="submit">Sign in <span>↗</span></button></form><p className="auth-foot">New here? <Link href="/signup">Create an account</Link></p></section></main>;
}
