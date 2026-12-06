/**
 * Loans and dues (FR-ACC-5). Each loan is an account of type `loan` whose
 * balance is derived from the ledger like any other: positive means the other
 * side owes you, negative means you owe them.
 */
import type { Poisha } from './money';

export type LoanDirection = 'owes_you' | 'you_owe' | 'settled';

export function loanDirection(balance: Poisha): LoanDirection {
  return balance > 0 ? 'owes_you' : balance < 0 ? 'you_owe' : 'settled';
}

export interface LoanTotals {
  /** Sum of positive balances: what others owe you. */
  owedToYou: Poisha;
  /** Sum of negative balances, as a positive number: what you owe. */
  youOwe: Poisha;
  /** owedToYou − youOwe. */
  net: Poisha;
  open: number;
}

export function loanTotals(balances: Iterable<Poisha>): LoanTotals {
  let owedToYou = 0;
  let youOwe = 0;
  let open = 0;
  for (const b of balances) {
    if (b > 0) owedToYou += b;
    else if (b < 0) youOwe -= b;
    if (b !== 0) open++;
  }
  return { owedToYou, youOwe, net: owedToYou - youOwe, open };
}

/** Opening balance from what the user typed: an amount plus who owes whom. */
export function loanOpening(
  amount: Poisha,
  direction: 'owes_you' | 'you_owe',
): Poisha {
  const a = Math.abs(amount);
  return direction === 'you_owe' ? -a : a;
}
