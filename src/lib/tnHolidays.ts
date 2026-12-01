// Tamil Nadu public holidays (Negotiable Instruments Act, 1881), for the manpower holiday calendar.
// They are loaded as PENDING: a public holiday is not automatically a company holiday. An administrator
// checks each date against the Government Order and approves it before it applies to site manpower.
// The bank-only "Annual closing of accounts" (1 April) is not included.
import type { CompanyHoliday } from './manpower';

const GO_2026 = 'G.O. (Ms.) No. 708 dated 11.11.2025';
const GO_2027 = 'Press list of G.O. (Ms.) No. 613 dated 06.10.2026 - verify before approving';
const SRC = 'Tamil Nadu public holiday';

const y2026: [string, string][] = [
  ['2026-01-01', "New Year's Day"], ['2026-01-15', 'Pongal'], ['2026-01-16', 'Thiruvalluvar Day'], ['2026-01-17', 'Uzhavar Thirunal'],
  ['2026-01-26', 'Republic Day'], ['2026-02-01', 'Thai Poosam'], ['2026-03-19', "Telugu New Year's Day"], ['2026-03-21', "Ramzan (Idu'l Fitr)"],
  ['2026-03-31', 'Mahaveer Jayanthi'], ['2026-04-03', 'Good Friday'], ['2026-04-14', "Tamil New Year's Day / Dr. B.R. Ambedkar's Birthday"],
  ['2026-05-01', 'May Day'], ['2026-05-28', 'Bakrid (Idul Azha)'], ['2026-06-26', 'Muharram (Yaom-E-Shahadath)'], ['2026-08-15', 'Independence Day'],
  ['2026-08-26', "Milad-un-Nabi (Prophet's Birthday)"], ['2026-09-04', 'Krishna Jayanthi'], ['2026-09-14', 'Vinayakar Chathurthi'],
  ['2026-10-02', 'Gandhi Jayanthi'], ['2026-10-19', 'Ayutha Pooja'], ['2026-10-20', 'Vijaya Dasami'], ['2026-11-08', 'Deepavali'], ['2026-12-25', 'Christmas'],
];
const y2027: [string, string][] = [
  ['2027-01-01', "New Year's Day"], ['2027-01-15', 'Pongal'], ['2027-01-16', 'Thiruvalluvar Day'], ['2027-01-17', 'Uzhavar Thirunal'],
  ['2027-01-22', 'Thai Poosam'], ['2027-01-26', 'Republic Day'], ['2027-03-10', 'Ramzan (Idul Fitr)'], ['2027-03-26', 'Good Friday'],
  ['2027-04-07', "Telugu New Year's Day"], ['2027-04-14', "Tamil New Year's Day / Dr. B.R. Ambedkar's Birthday"], ['2027-04-19', 'Mahaveer Jayanthi'],
  ['2027-05-01', 'May Day'], ['2027-05-17', 'Bakrid (Idul Azha)'], ['2027-06-15', 'Muharram'], ['2027-08-15', 'Independence Day / Milad-un-Nabi'],
  ['2027-08-25', 'Krishna Jayanthi'], ['2027-09-04', 'Vinayakar Chathurthi (date differs between sources - check G.O.)'], ['2027-10-02', 'Gandhi Jayanthi'],
  ['2027-10-08', 'Ayutha Pooja'], ['2027-10-09', 'Vijaya Dasami'], ['2027-10-28', 'Deepavali'], ['2027-12-25', 'Christmas'],
];

export const TN_PUBLIC_HOLIDAYS: Omit<CompanyHoliday, 'status'>[] = [
  ...y2026.map(([date, name]) => ({ date, name, source: SRC, reference: GO_2026 })),
  ...y2027.map(([date, name]) => ({ date, name, source: SRC, reference: GO_2027 })),
];
/** Years for which a Tamil Nadu list is included. Other years: add them from the Government Order. */
export const TN_YEARS = [2026, 2027];
