import Link from "next/link";
import { signUp } from "@/app/actions/auth";

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const query = await searchParams;
  return <main className="auth-page"><Link className="brand" href="/"><span className="brand-mark">✳</span> photo enhanced</Link><section className="auth-card"><p className="eyebrow">YOUR PHOTO WORKSPACE</p><h1>Create an account</h1><p className="auth-intro">Save your projects, compare edits, and keep your work together.</p>{query.error && <p className="form-error">{query.error}</p>}<form action={signUp} className="auth-form"><label>Email<input name="email" type="email" autoComplete="email" required /></label><label>Password<input name="password" type="password" autoComplete="new-password" minLength={8} required /><small>Use at least 8 characters.</small></label><button className="button button-dark" type="submit">Create account <span>↗</span></button></form><p className="auth-foot">Already have an account? <Link href="/login">Sign in</Link></p></section></main>;
}
