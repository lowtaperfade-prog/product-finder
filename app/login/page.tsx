export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const configured = Boolean(process.env.APP_PASSWORD);
  return (
    <div className="login-wrap">
      <form className="card login" method="post" action="/api/login">
        <div className="brand" style={{ padding: 0 }}>
          <div className="brand-mark">◆</div>
          Product Finder
        </div>
        {!configured ? (
          <div className="notice bad">
            Set an <code>APP_PASSWORD</code> environment variable in Vercel, then redeploy.
          </div>
        ) : null}
        {error ? <div className="notice bad">Wrong password.</div> : null}
        <input className="input" type="password" name="password" placeholder="Password" autoFocus required />
        <button className="btn" type="submit">
          Log in
        </button>
      </form>
    </div>
  );
}
