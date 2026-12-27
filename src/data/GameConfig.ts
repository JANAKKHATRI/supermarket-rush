export const CONFIG = {
  startMoney: 400,
  openMinute: 8 * 60,
  closeMinute: 20 * 60,
  daySeconds: 260,          // real seconds for one 08:00-20:00 day
  caseSize: 12,
  deliverySeconds: 14,
  rent: 25,
  utilities: 10,
  bankruptAt: -100,
  playerWalk: 3.6,
  playerSprint: 5.8,
  reach: 2.7,
};
export const WAGES = { cashier: 18, stocker: 28, cleaner: 15, manager: 40 };
export type Role = keyof typeof WAGES;
