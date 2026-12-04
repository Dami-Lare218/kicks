import type { PublicUser } from '@kicks/shared';

declare module 'express-serve-static-core' {
  interface Request {
    /** Set by `requireAuth` once the Bearer token has been verified. */
    user?: PublicUser;
  }
}
