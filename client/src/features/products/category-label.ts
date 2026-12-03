import { type ProductCategory } from '@kicks/shared';

/** Display label for a category slug, e.g. `running` → `Running`. */
export function getCategoryLabel(category: ProductCategory): string {
  return category.charAt(0).toUpperCase() + category.slice(1);
}
