/**
 * @kicks/shared
 *
 * Shared TypeScript types and Zod schemas consumed by both `@kicks/client`
 * and `@kicks/server`. Export new modules from this entry point, e.g.:
 *
 *   export * from './schemas/product.js';
 *
 * Use `.js` extensions in relative imports (NodeNext module resolution).
 */
export { z } from 'zod';
export * from './constants/currency.js';
export * from './schemas/auth.js';
export * from './schemas/cart.js';
export * from './schemas/checkout.js';
export * from './schemas/order.js';
export * from './schemas/payment.js';
export * from './schemas/product.js';
export * from './types/api.js';
export * from './validation/field-errors.js';
