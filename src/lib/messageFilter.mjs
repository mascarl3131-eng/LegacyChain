// Only exempt complete benign words from substring checks. Splitting avoids
// joining letters across an exemption and still checks the rest of the message.
const BENIGN_WORDS = [
  'violons?', 'violoncelles?', 'violoncellistes?', 'violonistes?', 'violins?', 'violinists?',
  'violets?', 'violettes?', 'violett', 'violino', 'violines', 'violão', 'violões',
  'skills?', 'skilled', 'skillful(?:ly)?', 'skilful(?:ly)?', 'whatever', 'grapes?', 'grapefruit',
  'drapes?', 'therap(?:eutic|eutics|eute|eutes)', 'ch[âa]teaux?', 'hâte',
];
const WORD_CHAR = String.raw`[\p{L}\p{M}\p{N}]`;
export const BENIGN_PATTERN = new RegExp(`(?<!${WORD_CHAR})(?:${BENIGN_WORDS.join('|')})(?!${WORD_CHAR})`, 'iu');

const BANNED_WORDS = ['hate', 'kill', 'murder', 'racist', 'fuck', 'shit', 'bitch', 'terrorist'];

export function isBanned(input) {
  return input.normalize('NFC').toLowerCase().split(BENIGN_PATTERN)
    .some(fragment => BANNED_WORDS.some(word => fragment.includes(word)));
}
