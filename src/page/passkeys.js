/* sign-in pages and the "Windows Security" window: see where it is used below.
   mode: 'off'   = passkeys are off (the default): passkey requests are answered "no passkey" at once, so the site
                   carries on with the password. The one exception is a security key used as a second step for an
                   account (the site names the account's key) right after you clicked: that still reaches Windows.
         'on'    = passkeys allowed: only requests you did not ask for are refused (background, or "any passkey" without a click)
         'nofix' = tests only: nothing changed
   ua:   Google's sign-in only: look like Firefox (Google refuses Electron browsers) */
(function (MODE, UA) {
  'use strict';
  return (w, { look, same, setFn, setGet }) => {
    const DE = w.DOMException, P = w.Promise;
    const no = () => P.reject(new DE('The operation either timed out or was not allowed.', 'NotAllowedError'));
    if (UA) {
      const N = w.Navigator.prototype;
      const val = { userAgent: UA, appVersion: UA.slice(8), vendor: '', userAgentData: undefined, platform: UA.includes('Windows') ? 'Win32' : 'Linux x86_64', oscpu: UA.includes('Windows') ? 'Windows NT 10.0; Win64; x64' : 'Linux x86_64' };
      for (const k of Object.keys(val)) {
        const g = Object.getOwnPropertyDescriptor({ get [k]() { return val[k]; } }, k).get;
        const d = Object.getOwnPropertyDescriptor(N, k);
        if (d && d.get) { same(g, d.get); try { Object.defineProperty(N, k, Object.assign({}, d, { get: g })); } catch (e) {} }
        else { look(g, 'get ' + k, 0, 'function get ' + k + '() { [native code] }'); try { Object.defineProperty(N, k, { get: g, configurable: true, enumerable: true }); } catch (e) {} }
      }
      try { delete w.chrome; } catch (e) {}
      // Chrome's passkeys live inside Chrome and aren't reachable here: straight to the password
      try { Object.defineProperty(w, 'PublicKeyCredential', { value: undefined, configurable: true, writable: true }); } catch (e) {}
    }
    if (MODE !== 'nofix') {
      const CC = w.CredentialsContainer && w.CredentialsContainer.prototype;
      setFn(CC, 'get', orig => ({ get(opts) {
        if (opts && opts.publicKey) {
          const ac = w.navigator.userActivation, youAsked = !!(ac && ac.isActive);
          if (opts.mediation === 'conditional') {
            // the background "passkey autofill" request: waits forever (no list to show), like Chrome when you pick nothing
            return new P((res, rej) => { const s = opts.signal; if (s) { if (s.aborted) return rej(s.reason || new DE('The operation was aborted.', 'AbortError')); s.addEventListener('abort', () => rej(s.reason || new DE('The operation was aborted.', 'AbortError')), { once: true }); } });
          }
          if (UA || opts.mediation === 'immediate') return no();
          // a request for "any passkey" (no account named) or one you didn't ask for (no click or key just before):
          // answered as if you pressed Cancel. Passkeys off: only an account's own security key after a click goes through.
          const named = Array.isArray(opts.publicKey.allowCredentials) && opts.publicKey.allowCredentials.length > 0;
          if (MODE === 'off' ? !(named && youAsked) : (!named && !youAsked)) return no();
        }
        return orig.apply(this, arguments);
      } }).get);
      const PKC = w.PublicKeyCredential;
      if (PKC) {
        setFn(PKC, 'isConditionalMediationAvailable', () => ({ isConditionalMediationAvailable() { return P.resolve(false); } }).isConditionalMediationAvailable);
        if (MODE === 'off') setFn(PKC, 'isUserVerifyingPlatformAuthenticatorAvailable', () => ({ isUserVerifyingPlatformAuthenticatorAvailable() { return P.resolve(false); } }).isUserVerifyingPlatformAuthenticatorAvailable);
        setFn(PKC, 'getClientCapabilities', orig => ({ getClientCapabilities() {
          return orig.apply(this, arguments).then(c => { const o = Object.assign({}, c, { conditionalGet: false }); if (MODE === 'off') { o.passkeyPlatformAuthenticator = false; o.userVerifyingPlatformAuthenticator = false; o.hybridTransport = false; } return o; });
        } }).getClientCapabilities);
      }
    }
  };
})
