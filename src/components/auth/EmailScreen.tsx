import { useState } from 'react';
import { Mail, ArrowLeft, ShieldCheck } from 'lucide-react';

type Props = {
  onContinue: (email: string) => void;
};

export default function EmailScreen({ onContinue }: Props) {
  const [email, setEmail] = useState('');

  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  return (
    <div className="auth-content" dir="ltr">
      <div className="auth-brand">
        <div className="brand-icon">S</div>
        <span>Shet Net</span>
      </div>

      <div className="auth-icon">
        <Mail size={30} />
      </div>

      <span className="auth-eyebrow">Create a new account</span>

      <h1>Welcome to Shet Net</h1>

      <p className="auth-description">
        Enter your email address to receive a secure verification code and get started.
      </p>

      <form
        className="auth-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (validEmail) onContinue(email.trim());
        }}
      >
        <label htmlFor="email">Email address</label>

        <div className="email-input">
          <Mail size={19} />
          <input
            id="email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="example@email.com"
            autoComplete="email"
            required
          />
        </div>

        <button className="auth-primary-button" disabled={!validEmail}>
          Send verification code
          <ArrowLeft size={19} />
        </button>
      </form>

      <div className="auth-security">
        <ShieldCheck size={18} />
        <span>Your information is protected and your email will never be shared.</span>
      </div>

      <p className="auth-footer">
        By continuing, you agree to our Terms of Service and Privacy Policy.
      </p>
    </div>
  );
}
