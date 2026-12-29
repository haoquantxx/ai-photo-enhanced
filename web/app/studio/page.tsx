import Link from "next/link";
import { redirect } from "next/navigation";
import { isSupabaseConfigured, createClient } from "@/lib/supabase/server";
import { signOut } from "@/app/actions/auth";
import { PhotoPicker } from "@/components/photo-picker";

export default async function StudioPage() {
  let email: string | undefined;
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) redirect("/login");
    email = user.email;
  }
  return (
    <main className="studio-shell">
      <header className="topbar studio-topbar wrap"><Link className="brand" href="/"><span className="brand-mark">✳</span> photo enhanced</Link><div className="nav-actions"><Link className="text-link" href="/login">Sign in</Link><Link className="button button-dark button-small" href="/signup">Create account</Link></div></header>
      <section className="studio wrap">
        <aside className="studio-aside"><p className="eyebrow">YOUR WORKSPACE</p><h1>Photo studio</h1><p>Start with one photo. Your projects and finished edits will live here.</p><div className="account-card"><span className="avatar">✳</span><div><strong>{email ?? "Personal workspace"}</strong><small>{email ? "Signed in" : "Preview · connect Supabase to save projects"}</small></div></div>{email ? <form action={signOut}><button className="quiet-button" type="submit">Sign out</button></form> : <Link className="quiet-link" href="/login">Already have an account? Sign in <span>↗</span></Link>}</aside>
        <div className="upload-panel"><div className="upload-heading"><div><p className="eyebrow">NEW EDIT</p><h2>Choose a photo</h2></div><span className="step-pill">STEP 1 OF 2</span></div><PhotoPicker /><div className="privacy-note"><span>◌</span><p>Photo selection currently creates a local preview only. Cloud upload and enhancement will be added after the image provider is connected.</p></div><div className="editor-controls"><label>Enhancement style<select defaultValue="natural"><option value="natural">Natural light</option><option value="portrait">Portrait detail</option><option value="restore">Restore an older photo</option></select></label><button className="button button-soft" disabled>Enhance photo <span>↗</span></button></div><p className="setup-note">Files are not uploaded from this preview.</p></div>
      </section>
      <footer className="footer wrap"><Link href="/">← Back to home</Link><span>Images are not uploaded from this preview.</span></footer>
    </main>
  );
}
