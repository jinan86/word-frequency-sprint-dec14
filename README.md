# Fastest Top-10 Word Frequency Sprint in Node

![make.fun competition](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636.svg)
![rank](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/jinan86/word-frequency-sprint-dec14/rank.svg)
![reward](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/jinan86/word-frequency-sprint-dec14/reward.svg)

Entry for the make.fun competition
[Fastest Top-10 Word Frequency Sprint in Node](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636).

The program reads the single `<id>.in` file from the input directory
(`MAKEFUN_INPUT_DIR`, default `/input`), counts lowercase `a-z` words
separated by whitespace, and writes the 10 most frequent words to
`<id>.out` in the output directory (`MAKEFUN_OUTPUT_DIR`, default
`/output`), one `word count` pair per line, ordered by count descending
and then word ascending (byte-wise lexicographic).

## Approach

`main.ts` is plain JavaScript (Node.js 22+, standard library only, no
network) with two counting paths chosen by a cheap sample of the input:

- **Byte-level hash table (default).** The file is scanned once as a
  `Buffer`. Words are hashed incrementally while scanning
  (`h = h * 27 + byte`) and stored in a custom open-addressing hash table
  backed by `Int32Array`s holding `(start, length, count, hash)` per
  entry, so no string is allocated per token. The table grows (rehashes)
  at 70% load. For words of length at most 6 the base-27 hash never
  overflows 32 bits and is injective for equal lengths, so hash+length
  equality proves word equality; longer words are always verified byte
  for byte against the stored occurrence, so hash collisions can never
  merge distinct words.
- **Native split + `Map` (very long words).** Three 4 KiB sample windows
  estimate the average word length. When it exceeds 32 characters,
  V8's native string split and `Map` hashing beat a per-byte JS scan, so
  the input is decoded as latin1, split on non-`a-z`, and counted in a
  `Map` (which also makes words like `constructor` safe).

Either way, the top 10 are selected with a bounded insertion list
instead of sorting every distinct word; candidates are compared
byte-wise and only converted to strings when they enter the list. Ties
at rank 10 are cut by the lexicographic order, counts are full 32-bit
integers, and output is deterministic.

## Testing

- All four public kit examples (`ex1-brief`, `ex2-edges`, `ex3-few`,
  `p1-practice`) match the reference outputs byte for byte.
- A fuzz harness compared the program against an independent reference
  implementation on 295 generated cases: shared-prefix word families up
  to 3,000 letters, words that are prefixes of other words, the word
  `constructor`, ties exactly at rank 10/11, fewer than 10 distinct
  words, mixed/repeated whitespace with and without leading/trailing
  whitespace, counts above 131,072, tens of thousands of distinct words
  tied at the same count, and empty input. All passed, and repeated
  runs are byte-identical.
- Several approaches were benchmarked on the 1.37 MB practice input and
  on synthetic hidden-test-like inputs (88k distinct words, 38.4k tied
  words, 7 distinct words over 430k tokens, 702 short words, long
  shared-prefix families): regex split + `Map`, regex match + `Map`,
  manual string scan + `Map`, sort + run-length counting, a plain
  object counter, and the byte-level hash table. The hybrid above was
  the fastest overall.

## Run

```sh
MAKEFUN_INPUT_DIR=/input MAKEFUN_OUTPUT_DIR=/output node main.ts
```

## License

MIT — see [LICENSE](LICENSE).
