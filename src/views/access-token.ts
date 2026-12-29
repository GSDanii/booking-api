export function accessTokenView(accessToken: string, expiresIn: number) {
  return { accessToken, tokenType: 'Bearer', expiresIn };
}
