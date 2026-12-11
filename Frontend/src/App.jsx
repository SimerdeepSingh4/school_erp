import { useState } from 'react'
import {
  ArrowRight,
  Eye,
  EyeOff,
  LockKeyhole,
  UserRound,
} from 'lucide-react'
import { Button } from './components/ui/button.jsx'
import studyAnimation from './assets/study.gif'

const App = () => {
  const [showPassword, setShowPassword] = useState(false)
  const [status, setStatus] = useState('')

  const handleSubmit = (event) => {
    event.preventDefault()
    setStatus('Authentication is not connected to the API yet.')
  }

  return (
    <main className="login-page">
      <section className="login-shell" aria-label="School ERP sign in">
        <div className="login-showcase">
          <div className="showcase-topbar">
            <span className="school-mark" aria-hidden="true">
              <span>S</span>
            </span>
            <span>School ERP</span>
          </div>

          <div className="showcase-copy">
            <p className="eyebrow">One place for your school</p>
            <h1>
              <span>School work,</span>
              <span>clearly organised.</span>
            </h1>
          </div>

          <img
            className="showcase-image"
            src={studyAnimation}
            alt=""
            aria-hidden="true"
          />

          <p className="showcase-footer">
            Secure access for authorised school staff
          </p>
        </div>

        <div className="login-form-panel">
          <div className="mobile-brand">
            <span className="school-mark" aria-hidden="true">
              <span>S</span>
            </span>
            <span>School ERP</span>
          </div>

          <div className="form-wrap">
            <div className="form-heading">
              <p className="eyebrow">Welcome back</p>
              <h2>Sign in to your account</h2>
            </div>

            <form className="login-form" onSubmit={handleSubmit}>
              <label htmlFor="username">Username or email</label>
              <div className="input-shell">
                <UserRound size={19} aria-hidden="true" />
                <input
                  id="username"
                  name="username"
                  type="text"
                  autoComplete="username"
                  placeholder="name@school.edu"
                  required
                />
              </div>

              <div className="password-label-row">
                <label htmlFor="password">Password</label>
                <a href="#forgot-password">Forgot password?</a>
              </div>
              <div className="input-shell">
                <LockKeyhole size={19} aria-hidden="true" />
                <input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  required
                />
                <button
                  className="password-toggle"
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                >
                  {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
              </div>

              <label className="remember-option">
                <input type="checkbox" name="remember" />
                <span>Keep me signed in on this device</span>
              </label>

              <Button className="login-button" type="submit">
                Sign in
                <ArrowRight size={18} aria-hidden="true" />
              </Button>

              <p className="form-status" role="status" aria-live="polite">
                {status}
              </p>
            </form>

          </div>

          <p className="legal-copy">
            © 2026 School ERP · Privacy · Support
          </p>
        </div>
      </section>
    </main>
  )
}

export default App
