/** @module The form a character has in a domain name, but for the few that `built/domain-table.ts` lists. */

export function fold(char: string): string {
  // why: Both cases of a Cherokee letter are kept as the older one, which is the capital.
  if (/[\u13a0-\u13f5]/.test(char)) return char;
  if (/[\u13f8-\u13fd\uab70-\uabbf]/.test(char)) return char.toUpperCase();
  return char.normalize('NFKC').toLowerCase().normalize('NFKC');
}
