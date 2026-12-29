import { errors, jwtVerify, SignJWT } from 'jose';
import { z } from 'zod';
import { unauthenticated } from '#/errors/app-error.js';
import type { UserRole } from '#/models/entities/user.js';

const ALGORITHM = 'HS256';
const ISSUER = 'booking-api';

export const TOKEN_LIFETIME_SECONDS = 3600;

export interface CurrentUser {
  id: number;
  role: UserRole;
}

const claims = z.object({
  sub: z.coerce.number().int().positive(),
  role: z.enum(['MEMBER', 'ADMIN']),
});

export class AccessTokens {
  private readonly key: Uint8Array;

  constructor(secret: string) {
    this.key = new TextEncoder().encode(secret);
  }

  async issue({ id, role }: CurrentUser): Promise<string> {
    return await new SignJWT({ role })
      .setProtectedHeader({ alg: ALGORITHM })
      .setSubject(String(id))
      .setIssuer(ISSUER)
      .setIssuedAt()
      .setExpirationTime(`${String(TOKEN_LIFETIME_SECONDS)}s`)
      .sign(this.key);
  }

  async verify(token: string): Promise<CurrentUser> {
    const result = claims.safeParse(await this.readPayload(token));
    if (!result.success) throw unauthenticated();
    return { id: result.data.sub, role: result.data.role };
  }

  private async readPayload(token: string) {
    try {
      const { payload } = await jwtVerify(token, this.key, {
        algorithms: [ALGORITHM],
        issuer: ISSUER,
        requiredClaims: ['sub', 'exp'],
      });
      return payload;
    } catch (error) {
      if (error instanceof errors.JOSEError) throw unauthenticated();
      throw error;
    }
  }
}
