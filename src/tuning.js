// Owner-editable tuning values. Edit these and push; no build step.
// Changing a value only changes how results are calculated and suggested.
// It never rewrites stored data or user decisions.

export default {
  windowMonths: 12,           // typical month: default window, the latest N complete months
  variableRange: [25, 75],    // variable: typical range as percentiles
  unusualMonthPercent: 25,    // open category: a month more than this % from its row's median is marked High or Low
  transactionMatchDays: 3,    // transfer pairs and overlapping-row matches: ± days
  coverageGapDays: 21,        // gap between batches in one account still counted as covered
  unusualMultiple: 5,         // unusual amount: more than N × the bucket median…
  unusualMinMajor: 100,       // …and at least this many major currency units
  relatedMinWordLength: 3,    // "Looks related": shared whole word of at least N letters
  relatedStopWords: ['THE', 'LTD', 'LIMITED', 'STORES', 'UK', 'CO', 'AND'],
  relatedMaxShown: 3,
  repeatingMinCount: 3,       // "Repeating amounts": same amount at least N times
  firstTenKeys: true,         // number-key shortcuts on the categorise card
  transactionsShown: 200,     // transaction lists: show at most the first N results
  copiedMessageSeconds: 5,    // typical month: how long "Copied" shows after copying for a spreadsheet
  // Bucket names are shown in ordinary case. These words stay in capitals, as do words with a
  // digit or no vowels (HMRC).
  keepCapitals: ['EE', 'IKEA', 'UK', 'BBC', 'AA', 'EDF', 'EON', 'ASDA', 'RAC', 'DIY', 'USA', 'DVLA', 'ATM', 'AXA'],
  repeatedNameColumn: 22,     // descriptions: a second copy of the name starting after character N is left out
  repeatedNameMaxLength: 500, // descriptions: text longer than N characters isn't checked for a second copy of the name
  statementCheckDay: 7,       // statement reminder: checked on this day of each month (1 to 28)
  statementEndDays: 5,        // statement reminder: a file ending within N days of the usual day is that statement
  statementRecentEnds: 6,     // statement reminder: the usual day comes from an account's latest N imports
};
