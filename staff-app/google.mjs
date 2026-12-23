import * as oidc from 'openid-client';

export const googleIssuer = 'https://accounts.google.com';

export function googleSignIn({ clientId, clientSecret, origin, domain }, fetchForTests) {
  const callback = new URL('/auth/google/callback', origin);
  let configuration;

  function discover() {
    configuration ??= oidc.discovery(new URL(googleIssuer), clientId, {
      client_secret: clientSecret,
      id_token_signed_response_alg: 'RS256',
    }, oidc.ClientSecretPost(), {
      execute: [oidc.enableNonRepudiationChecks],
      timeout: 10,
      ...(fetchForTests ? { [oidc.customFetch]: fetchForTests } : {}),
    }).catch(error => {
      configuration = undefined;
      throw error;
    });
    return configuration;
  }

  return {
    async begin() {
      const config = await discover();
      const state = oidc.randomState();
      const nonce = oidc.randomNonce();
      const verifier = oidc.randomPKCECodeVerifier();
      const url = oidc.buildAuthorizationUrl(config, {
        redirect_uri: callback.href,
        response_type: 'code',
        scope: 'openid email',
        hd: domain,
        state,
        nonce,
        code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
        code_challenge_method: 'S256',
        prompt: 'select_account',
      });
      return { url, state, nonce, verifier };
    },
    async complete(search, transaction) {
      const config = await discover();
      const current = new URL(callback);
      current.search = search;
      const response = await oidc.authorizationCodeGrant(config, current, {
        expectedState: transaction.state,
        expectedNonce: transaction.nonce,
        pkceCodeVerifier: transaction.verifier,
      });
      return response.claims();
    },
  };
}
