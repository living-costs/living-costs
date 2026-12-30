// How a bucket's name is shown. A bucket is named after its statement text, which banks print in
// capitals, so it is shown in ordinary case. Display only: the stored name, search and sorting
// don't use this.

/**
 * The name to show. Only a name that is still one of the bucket's own statement texts changes, so
 * one the user typed stays as typed. A word stays in capitals when it has a digit, has no vowel
 * (initials, such as HMRC) or is in `keepCapitals`.
 * @param {{displayName:string, keys:string[]}} bucket
 * @param {string[]} keepCapitals
 * @returns {string}
 */
export function shownName({ displayName, keys }, keepCapitals) {
  if (!keys.includes(displayName)) return displayName;
  return displayName.split(' ').map((word) => {
    const plain = word.normalize('NFD').replace(/\p{M}/gu, '');
    if (/\d/.test(word) || keepCapitals.includes(word) || !/[AEIOUY]/i.test(plain)) return word;
    return word.toLowerCase().replace(/\p{L}/u, (letter) => letter.toUpperCase());
  }).join(' ');
}
