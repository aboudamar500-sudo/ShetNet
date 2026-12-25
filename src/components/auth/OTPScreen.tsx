import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ShieldCheck, RefreshCw, Mail } from 'lucide-react';

type Props = {
  email: string;
  onVerify: (code: string) => void;
  onResend: () => void;
  loading?: boolean;
  error?: string;
};

export default function OTPScreen({
  email,
  onVerify,
  onResend,
  loading = false,
  error = '',
}: Props) {
  const [code, setCode] = useState('');
  const [countdown, setCountdown] = useState(30);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (countdown <= 0) return;

    const timer = window.setTimeout(() => {
      setCountdown(value => value - 1);
    }, 1000);

    return () => window.clearTimeout(timer);
  }, [countdown]);

  const handleResend = () => {
    if (countdown > 0 || loading) return;

    setCode('');
    setCountdown(30);
    onResend();
    inputRef.current?.focus();
  };

  const handleChange = (value: string) => {
    setCode(value.replace(/\D/g, '').slice(0, 8));
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();

    if (code.length === 8 && !loading) {
      onVerify(code);
    }
  };

  return (
    <div className="auth-content" dir="ltr">
      <div className="auth-brand">
        <div className="brand-icon">S</div>
        <span>Shet Net</span>
      </div>

      <div className="auth-icon">
        <ShieldCheck size={30} />
      </div>

      <span className="auth-eyebrow">Email verification</span>

      <h1>Verify your email</h1>

      <p className="auth-description">
        We sent an 8-digit verification code to your email address.
      </p>

      <div className="otp-email">
        <Mail size={17} />
        <span dir="ltr">{email}</span>
      </div>

      <form className="auth-form" onSubmit={handleSubmit}>
        <label htmlFor="otp-code">Verification code</label>

        <div className="otp-input-wrapper" dir="ltr">
          <input
            ref={inputRef}
            id="otp-code"
            className="otp-input"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={8}
            value={code}
            onChange={event => handleChange(event.target.value)}
            placeholder="--------"
            aria-label="Enter the 8-digit verification code"
            disabled={loading}
            autoFocus
          />

          <div className="otp-slots" aria-hidden="true">
            {Array.from({ length: 8 }, (_, index) => (
              <div
                key={index}
                className={`otp-slot ${code[index] ? 'filled' : ''} ${
                  code.length === index ? 'active' : ''
                }`}
              >
                {code[index] || ''}
              </div>
            ))}
          </div>
        </div>

        {error && <p className="auth-error">{error}</p>}

        <button
          className="auth-primary-button"
          type="submit"
          disabled={code.length !== 8 || loading}
        >
          {loading ? 'Verifying...' : 'Verify code'}
          <ArrowLeft size={19} />
        </button>
      </form>

      <div className="otp-resend">
        <span>Didn't receive the code?</span>

        <button
          type="button"
          onClick={handleResend}
          disabled={countdown > 0 || loading}
        >
          <RefreshCw size={15} />
          {countdown > 0
            ? `Resend in ${countdown} seconds`
            : 'Resend code'}
        </button>
      </div>

      <div className="auth-security">
        <ShieldCheck size={18} />
        <span>Never share your verification code with anyone.</span>
      </div>
    </div>
  );
}
