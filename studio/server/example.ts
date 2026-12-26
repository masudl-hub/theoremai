/**
 * A small project for the studio to open while a real one cannot load: three
 * tools and one profile that allows two of them.
 *
 * @module
 */

import { defineProfile, registerProfile, registerTool, z } from '@theoremjs/agents';

const BOOKS = [
  { id: 'atlas', name: 'World atlas', loanDays: 7, shelf: 'reference' },
  { id: 'dune', name: 'Dune', loanDays: 21, shelf: 'fiction' },
  { id: 'emma', name: 'Emma', loanDays: 14, shelf: 'fiction' },
];

export default function register(): void {
  registerTool({
    type: 'function',
    name: 'list_books',
    description: 'Lists the books on the shelves, with how many days each may be borrowed.',
    category: 'books',
    access: 'read-only',
    paths: ['*'],
    loadTier: 'T0',
    permission: 'auto',
    input: z.object({
      shelf: z.enum(['fiction', 'reference']).optional().describe('Only books on this shelf.'),
    }),
    output: z.object({
      books: z.array(
        z.object({
          id: z.string(),
          name: z.string(),
          loanDays: z.number(),
          shelf: z.string(),
        }),
      ),
    }),
    handler: (input) => {
      const { shelf } = input as { shelf?: string };
      return { books: BOOKS.filter((book) => !shelf || book.shelf === shelf) };
    },
  });

  registerTool({
    type: 'function',
    name: 'log_loan',
    description: 'Records that a book was lent.',
    category: 'books',
    access: 'read-write',
    paths: ['*'],
    loadTier: 'T0',
    permission: 'always_confirm',
    input: z.object({
      bookId: z.string().describe('The id of the book.'),
      days: z.number().min(1).max(60).describe('How many days it is lent for.'),
    }),
    output: z.object({ bookId: z.string(), days: z.number(), renewInDays: z.number() }),
    handler: (input) => {
      const { bookId, days } = input as { bookId: string; days: number };
      const book = BOOKS.find((entry) => entry.id === bookId);
      if (!book) throw new Error(`No book with id ${bookId}`);
      return { bookId, days, renewInDays: book.loanDays };
    },
  });

  registerTool({
    type: 'function',
    name: 'remove_book',
    description: 'Removes a book from the shelves.',
    category: 'books',
    access: 'destructive',
    paths: ['*'],
    loadTier: 'T0',
    permission: 'always_confirm',
    input: z.object({ bookId: z.string().describe('The id of the book.') }),
    output: z.object({ removed: z.string() }),
    handler: (input) => ({ removed: (input as { bookId: string }).bookId }),
  });

  registerProfile(
    defineProfile({
      type: 'host',
      id: 'reading-desk',
      tools: { allow: ['list_books', 'log_loan'] },
    }),
  );
}
