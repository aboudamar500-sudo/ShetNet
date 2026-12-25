import { Check, ArrowLeft, ShieldCheck } from 'lucide-react';

type Props = {
  email: string;
  onContinue: () => void;
};

export default function SuccessScreen({ email, onContinue }: Props) {
  return (
    <div className="auth-content success-content" dir="ltr">
      <div className="auth-brand">
        <div className="brand-icon">S</div>
        <span>Shet Net</span>
      </div>

      <div className="success-icon">
        <Check size={42} strokeWidth={3} />
      </div>

      <span className="auth-eyebrow">Verification complete</span>

      <h1>Verified successfully!</h1>

      <p className="auth-description">
        Your email has been verified. You are ready to continue.
      </p>

      <div className="success-email" dir="ltr">
        <ShieldCheck size={19} />
        <span>{email}</span>
      </div>

      <button
        className="auth-primary-button"
        type="button"
        onClick={onContinue}
      >
        Continue
        <ArrowLeft size={19} />
      </button>

      <div className="auth-security">
        <ShieldCheck size={18} />
        <span>Your ownership of this email address has been confirmed.</span>
      </div>
    </div>
  );
}
