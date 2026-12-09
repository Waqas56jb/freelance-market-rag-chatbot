import AssistantPortrait from "../components/AssistantPortrait";

/* Design only: nothing typed here is checked or stored. Real sign-in comes with the server. */
export default function Login({ onSignIn }) {
  function handleSubmit(e) {
    e.preventDefault();
    onSignIn();
  }

  return (
    <div className="login">
      <div className="login__card">
        <div className="login__cover">
          <AssistantPortrait />
          <h1>Assistant admin</h1>
          <p>Australia Freelance Market</p>
        </div>
        <form className="login__form" onSubmit={handleSubmit}>
          <label className="field">
            <span>Email</span>
            <input className="input" type="email" autoComplete="username" placeholder="you@company.com" />
          </label>
          <label className="field">
            <span>Password</span>
            <input className="input" type="password" autoComplete="current-password" placeholder="Your password" />
          </label>
          <button className="btn" type="submit">Sign in</button>
          <p className="hint" style={{ textAlign: "center" }}>Forgot your password? Ask the site owner to reset it.</p>
        </form>
      </div>
    </div>
  );
}
