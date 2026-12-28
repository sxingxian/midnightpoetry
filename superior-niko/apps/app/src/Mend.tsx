import { Component, type ReactNode } from 'react';

const MENDED = 'niko-mended';
/** True once a minute at most, so a page that stays broken is not loaded again and again. */
function mayReload(): boolean {
  if (!navigator.onLine) return false;
  try {
    if (Date.now() - Number(sessionStorage.getItem(MENDED) ?? 0) < 60_000) return false;
    sessionStorage.setItem(MENDED, String(Date.now()));
    return true;
  } catch { return false; } // no storage: ask instead, since a loop couldn't be stopped
}

/** A screen that can't be shown would leave the whole app blank. The usual reason is an update that went live while
 * the app was open: its older files are gone. Loading the page again brings the new ones, at the address the person
 * was going to. If that doesn't help, say so and leave the next try to them. */
export class Mend extends Component<{ children: ReactNode }, { broken: '' | 'reload' | 'ask' }> {
  state = { broken: '' as '' | 'reload' | 'ask' };
  static getDerivedStateFromError() { return { broken: 'reload' as const }; }
  componentDidCatch() { if (mayReload()) window.location.reload(); else this.setState({ broken: 'ask' }); }
  render() {
    if (!this.state.broken) return this.props.children;
    return (
      <>
        <div className="bg" />
        {this.state.broken === 'ask' && (
          <div className="mend" role="alert">
            <div className="g">
              <h1>This page didn’t load</h1>
              <p className="sub">{navigator.onLine ? 'Something went wrong on the way. Try it once more.' : 'You seem to be offline. Try again once you’re connected.'}</p>
              <button className="pri" onClick={() => window.location.reload()}>Try again</button>
            </div>
          </div>
        )}
      </>
    );
  }
}
