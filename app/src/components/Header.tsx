import { ConnectButton } from '@rainbow-me/rainbowkit';
import '../styles/Header.css';

export function Header() {
  return (
    <header className="app-header">
      <div className="header-inner">
        <div className="brand">
          <p className="brand-kicker">Confidential workspace</p>
          <h1 className="brand-title">ShadowLedger</h1>
          <p className="brand-subtitle">
            Encrypt access keys with FHE and keep document bodies sealed by your own access address.
          </p>
        </div>
        <div className="header-actions">
          <ConnectButton />
        </div>
      </div>
    </header>
  );
}
